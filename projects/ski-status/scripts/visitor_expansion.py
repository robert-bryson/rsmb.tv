"""Replay the facility imagery review against the actual map coordinates, including the pilot."""
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from statistics import median

from visitor_facilities import (AUDIT, DATA, distance, geometry, inside, inventory, osm,
                                photo_bounds, photo_point, read, require, rows)

FOLDER = AUDIT / 'aerial-expansion'
RESULTS = ('aligned', 'edge', 'unclear', 'conflict', 'corrected', 'retired')
PROVIDERS = {'ES': 'Esri World Imagery', 'CL': 'Esri Clarity', 'JP': 'GSI Japan', 'CH': 'swisstopo', 'AT': 'basemap.at',
             'FR': 'IGN France', 'ON': 'Ontario Imagery', 'FNSB': 'Fairbanks North Star Borough'}
TOTALS = ('pins', 'entries', 'lots', 'primary', 'separate', 'locations', 'dated', *RESULTS)


def live_view(code, point, zoom, services):
    """Reconstruct the center tile or public viewer for a visual-only check."""
    lon, lat = point
    if code in ('FNSB', 'ON'):
        origin = 'gisportal.fnsb.gov' if code == 'FNSB' else 'ws.lioservices.lrc.gov.on.ca'
        url = services[code]
        require(url.startswith(f'https://{origin}/') and not zoom, 'Invalid local imagery')
        match = re.search(r'/export\?bbox=([-.,\d]+)&bboxSR=3857&imageSR=3857&', url)
        require(match, 'Expected a Web Mercator export')
        w, s, e, n = map(float, match[1].split(','))
        require(w < 6378137 * math.radians(lon) < e and s < 6378137 * math.asinh(math.tan(math.radians(lat))) < n,
                'Marker outside local image')
    else:
        z = int(zoom)
        require(code in PROVIDERS and 12 <= z <= 19, 'Unknown aerial view')
        x = math.floor((lon + 180) / 360 * 2**z)
        y = math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2**(z-1))
        url = {
            'ES': f'https://www.arcgis.com/apps/mapviewer/index.html?basemap=satellite&center={lon},{lat}&level={z}',
            'CL': f'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            'JP': f'https://maps.gsi.go.jp/#{z}/{lat}/{lon}/&base=seamlessphoto&ls=seamlessphoto&disp=1',
            'CH': f'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg',
            'AT': f'https://maps.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
            'FR': ('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&'
                   'LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&'
                   f'TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg'),
        }[code]
    return dict(provider=PROVIDERS[code], url=url)


def check_location(row, site):
    ring = site.get('outline')
    digest = hashlib.sha256(json.dumps(ring, separators=(',', ':')).encode()).hexdigest() if ring else ''
    require(row['name'] == site['name'] and row['kind'] == site['kind']
            and [float(row['lon']), float(row['lat'])] == site['point'] and digest == row['outlineSha256'],
            f"Revisit changed marker or outline at {row['area']} / {row['name']}")


def measure(sample, image, point):
    if sample['excluded']:
        require(not sample['x'] and not sample['y'], 'Excluded roofs cannot be measured')
        return ''
    ref = photo_point(image, [int(sample['x']), int(sample['y'])])
    return round(distance(ref, point), 1)


def statistics(block):
    offsets = sorted(r['roofOffsetM'] for r in block if r['roofOffsetM'] != '')
    return dict(sampled=sum(r['sample'] != '' for r in block), measured=len(offsets),
                medianM=round(median(offsets), 1) if offsets else '',
                p90M=offsets[math.ceil(.9 * len(offsets))-1] if offsets else '',
                maxM=max(offsets, default=''))


class Expansion:
    def __init__(self, primary, earlier, cache):
        self.cache = cache
        self.primary = primary
        self.areas = {r['id']: r for r in read(DATA / 'areas.json')}
        self.order = [i for i in inventory(include_pilot=True) if i not in earlier]
        self.review = defaultdict(list)
        for row in rows(FOLDER / 'review.csv'):
            self.review[row['area']].append(row)
        require(self.order == list(self.review), 'Changed acreage order or aerial inventory')
        self.corrections = read(FOLDER / 'corrections.json')
        self.images = read(FOLDER / 'imagery.json')
        self.photos = self.images['photos']
        self.used = set()
        self.sample = rows(FOLDER / 'sample.csv')
        self.picks = {r['area']: r for r in self.sample}
        eligible = [(r['group'], area) for area in self.order for r in self.review[area]
                    if r['primary'] == '1' and r['view'] in self.photos]
        require([(r['group'], r['area']) for r in self.sample] == eligible,
                'Every primary marker with a dated crop needs a measurement or an exclusion')
        self.scores = {}

    def check_building(self, area, data, polygon):
        # The mapped restaurant polygon at Donner has an amenity tag but no building tag.
        lodge = self.corrections[area]['lodge']
        site, = (r for r in data['places'] if r['osm'] == osm(lodge['source']))
        center, ring = geometry(polygon)
        require(inside(ring, center) and center == site['point'] == lodge['coordinates']
                and site['name'] == lodge['name'], f'Changed corrected lodge {area}')
        site['precision'] = 'building'

    def source(self, area, code, point, zoom=''):
        if code in PROVIDERS:
            return live_view(code, point, zoom, self.images['localServices'])
        require(not zoom and code in self.photos and re.fullmatch(re.escape(area) + r'-(?:\d+|basecheck)', code),
                f'Unknown or mismatched crop {code}')
        photo = self.photos[code]
        west, south, east, north = photo_bounds(photo)
        require(west < point[0] < east and south < point[1] < north, f'Off image {code}')
        if code not in self.used:
            path = self.cache / 'aerial-wide' / area / (code + '.jpg')
            require(hashlib.sha256(path.read_bytes()).hexdigest() == photo['sha256'], f'Changed aerial {code}')
            self.used.add(code)
        return {k: photo[k] for k in ('provider', 'url', 'captured')}

    def apply(self, area, data, decisions):
        rank = self.order.index(area) + 1
        group = (rank - 1) // 10 + 1
        review = self.review[area]
        pins = {site['osm']: site for site in data['places']}
        require(len(pins) == len(data['places']), f'Duplicate location at {area}')
        lodge = self.primary.get(area)
        change = self.corrections.get(area)
        require(sum(r['result'] == 'corrected' for r in review) == int(bool(change)), f'Correction count at {area}')
        original = change['previousLodge'] if change else lodge
        count = Counter()
        providers = set()
        sample = offset = moved = ''
        for row in review:
            status, ident = row['result'], row['feature']
            key = f'{area} / {ident}'
            require(int(row['group']) == group and status in RESULTS and row['primary'] in ('0', '1'), key)
            require(row['note'] or status in ('aligned', 'edge'), f'Missing observation for {key}')
            if row['esriRecheck']:
                require(12 <= int(row['esriRecheck']) <= 19, f'Invalid second view at {key}')
            main = row['primary'] == '1'
            separate = ident == 'primary'
            before = [float(row['lon']), float(row['lat'])]
            source = self.source(area, row['view'], before, row['zoom'])
            providers.add(source['provider'])
            count.update([status])
            count['dated'] += 'captured' in source
            if status == 'retired':
                # A stale, freestanding service pin now resolves to its documented host.
                entry, = (d for d in decisions if d['osm'] == ident)
                require(not main and ident not in pins and entry['label'].startswith('directory-host')
                        and any(s['osm'] == entry['host'] and entry['name'] in s.get('services', [])
                                for s in data['places']), f'Missing reassigned service at {key}')
                continue
            if separate:
                require(main and original, f'Missing primary at {key}')
                site = dict(point=lodge['coordinates'], name=lodge['name'], kind='Lodges')
            else:
                target = osm(lodge['source']) if status == 'corrected' else ident
                require(target in pins, f'Missing visitor pin at {key}')
                site = pins.pop(target)
            if main:
                require(original and distance(original['coordinates'], before) < .25
                        and distance(lodge['coordinates'], site['point']) < .25, f'Stale lodge at {key}')
                if area in self.picks:
                    pick = self.picks[area]
                    require(int(pick['group']) == group, f'Changed roof sample at {key}')
                    sample = pick['excluded'] or 'measured'
                    offset = measure(pick, self.photos[row['view']], original['coordinates'])
            if status == 'corrected':
                require(main and change and lodge == change['lodge'] and change['basis'] and change['sources']
                        and row['name'] == original['name'] and before == original['coordinates']
                        and (separate or ident == osm(original['source'])), f'Incorrect correction {key}')
                source = self.source(area, change['view'], site['point'])
                if 'roofPixel' in change:
                    require(lodge.get('approximate') and lodge['source'] == source['url']
                            and photo_point(source, change['roofPixel']) == site['point'], f'Changed roof {key}')
                moved = round(distance(before, site['point']), 1)
            else:
                check_location(row, site)
            if not separate:
                site['aerial'] = dict(result=status, **source)
            count['primary'] += main
            count['separate'] += separate
        require(not pins and count['primary'] == int(bool(lodge))
                and len(review) == len(data['places']) + count['separate'] + count['retired'],
                f'Unreviewed locations at {area}')
        info = self.areas[area]
        acres = info.get('acres', '') if info.get('skiing', 'downhill') in ('both', 'downhill') else ''
        sites = data['places']
        labels = sum(1 + len(s.get('food', [])) + len(s.get('services', [])) for s in sites)
        score = dict(group=group, rank=rank, area=area, acres=acres, pins=len(sites), entries=labels,
                     lots=sum('outline' in s for s in sites), primary=count['primary'], separate=count['separate'],
                     locations=len(review), dated=count['dated'], **{k: count[k] for k in RESULTS},
                     providers=' / '.join(sorted(providers)), sample=sample, roofOffsetM=offset, movedM=moved)
        follow = next((r for status in ('conflict', 'unclear', 'edge') for r in review if r['result'] == status), None)
        score['nextCheck'] = (f"Recheck {follow['name']}. " +
                              (follow['note'] or 'Verify the edge or entrance on a closer view.')) if follow else ''
        self.scores[area] = score

    def reports(self):
        results = [self.scores[area] for area in self.order]
        require(self.used == self.photos.keys(), 'Unused imagery')
        batches = []
        for i in range(0, len(results), 10):
            block = results[i:i+10]
            totals = {field: sum(s[field] for s in block) for field in TOTALS}
            batches.append(dict(group=block[0]['group'], first=block[0]['area'], last=block[-1]['area'],
                                areas=len(block), **totals, **statistics(block)))
        print('Aerial expansion', len(results), 'areas,', len(self.used), 'dated crops,', statistics(results))
        return [('aerial-expansion/coverage', results), ('aerial-expansion/batches', batches)]
