"""Replay the second look at every conflict and unclear location in the expansion."""
import hashlib
import math
import re
from collections import Counter, defaultdict
from statistics import median

from visitor_expansion import live_view
from visitor_facilities import (AUDIT, category, distance, geometry, inside, photo_bounds,
                                photo_point, read, require)

FOLDER = AUDIT / 'aerial-followup'
OPEN = ('unclear', 'conflict')
LIMITED = (*OPEN, 'site', 'edge')
RESULTS = ('aligned', 'corrected', 'site', 'edge', *OPEN)


def check_crop(photo, point):
    west, south, east, north = photo_bounds(photo)
    require(west < point[0] < east and south < point[1] < north, 'Marker outside follow-up crop')
    return {field: photo[field] for field in ('provider', 'url', 'captured')}


def check_replacement(item, comparisons):
    """Only use a reproducible building interior, never a nearby business pin."""
    target = item['replacement']
    ring = target['ring']
    require(re.fullmatch(r'way/[1-9]\d*', target['osm']) and target['osm'] != item['feature']
            and target['tags'].get('building') and category(target['tags'])
            and target['source'].startswith('https://') and item.get('support'), 'Unsupported replacement')
    shape = geometry(dict(type='way', geometry=[dict(lon=x, lat=y) for x, y in ring]))
    require(shape and shape[0] == target['point'] and not inside(ring, item['point']), 'Changed replacement geometry')
    if not target['tags'].get('name'):
        tags = target['tags']
        address = ' '.join(tags.get(k, '') for k in ('addr:housenumber', 'addr:street')).strip()
        require(any(c['type'] == 'places' and c['name'] and
                    (inside(ring, c['point']) or (address and c.get('address') == address
                     and c['name'] == item['name'] and distance(c['point'], shape[0]) < 25))
                    for c in comparisons), 'Unnamed replacement lacks a matching business or address')
    return target


def local_view(code, point, url):
    if code == 'ON':
        return live_view(code, point, '', {code: url})
    patterns = {
        'FI': ('NLS Finland', r'https://tiles\.kartat\.kapsi\.fi/ortokuva\?FORMAT=image/jpeg&VERSION=1\.1\.1'
               r'&SERVICE=WMS&REQUEST=GetMap&STYLES=&SRS=EPSG:3857&WIDTH=352&HEIGHT=352&BBOX=([-.,\d]+)'),
        'VT': ('Vermont VCGI', r'https://maps\.vcgi\.vermont\.gov/arcgis/rest/services/EGC_services/'
               r'IMG_VCGI_CLR(?:2016_2020|2021_2025)_SP_NOCACHE/ImageServer/exportImage\?bbox=([-.,\d]+)'
               r'&bboxSR=3857&imageSR=3857&size=397,397&format=jpg&f=image'),
    }
    provider, pattern = patterns[code]
    match = re.fullmatch(pattern, url)
    require(match, 'Invalid regional orthophoto')
    w, s, e, n = map(float, match[1].split(','))
    lon, lat = map(math.radians, point)
    require(w < 6378137 * lon < e and s < 6378137 * math.asinh(math.tan(lat)) < n, 'Off orthophoto')
    return dict(provider=provider, url=url)


def map_reference(blob, check):
    """Read a single full-page, unrotated GeoPDF viewport. Do not fit a schematic."""
    require(b'/BBox[0 0 2592 4320]' in blob and b'/LPTS[0 1 0 0 1 0 1 1]' in blob
            and (check['width'], check['height']) == (5184, 8640), 'Changed club map viewport')
    control, = re.findall(rb'/GPTS\[([-.0-9 ]+)\]', blob)
    corners = list(map(float, control.split()))
    x, y = check['pixel']
    u, v = x / check['width'], y / check['height']
    require(0 <= u <= 1 and 0 <= v <= 1, 'Map symbol outside viewport')
    def interpolate(a, b, c, d):
        return round((1-u) * ((1-v)*a + v*b) + u * ((1-v)*d + v*c), 7)
    return [interpolate(*corners[1::2]), interpolate(*corners[::2])]


def trail_offset(point, network, name):
    """Return the distance and east/north offsets to the closest point on a named trail."""
    lon, lat = point
    scale = 111195 * math.cos(math.radians(lat))
    candidates = []
    for line in network.get('runs', []) + network.get('trails', []):
        if line.get('name') != name:
            continue
        path = [((x-lon)*scale, (y-lat)*111195) for x, y in line['path']]
        for (x, y), (u, v) in zip(path, path[1:]):
            dx, dy = u-x, v-y
            length2 = dx*dx + dy*dy
            t = min(1, max(0, -(x*dx+y*dy) / length2)) if length2 else 0
            east, north = x+t*dx, y+t*dy
            candidates.append((math.hypot(east, north), east, north))
    require(candidates, f'Missing reference trail {name}')
    return [round(n, 1) for n in min(candidates)]


def summary(block):
    counts = Counter(r['result'] for r in block)
    offsets = sorted(r['roofOffsetM'] for r in block if r['roofOffsetM'] != '')
    return dict(locations=len(block), pins=sum(r['feature'] != 'primary' for r in block),
                primary=sum(r['primary'] for r in block), lots=sum(r['kind'] == 'Parking' for r in block),
                beforeConflicts=sum(r['before'] == 'conflict' for r in block),
                beforeUnclear=sum(r['before'] == 'unclear' for r in block),
                **{key: counts[key] for key in RESULTS}, needsFollowUp=sum(counts[k] for k in LIMITED),
                paired=sum(bool(r['alternateDate']) for r in block), measured=len(offsets),
                medianM=round(median(offsets), 1) if offsets else '',
                p90M=offsets[math.ceil(.9 * len(offsets)) - 1] if offsets else '')


class FollowUp:
    def __init__(self, expansion):
        self.expansion = expansion
        self.images = read(FOLDER / 'imagery.json')
        self.matches = read(FOLDER / 'comparison.json')['features']
        self.review = defaultdict(list)
        self.results = []
        pending = [r for area in expansion.order for r in expansion.review[area] if r['result'] in OPEN]
        self.order = list(dict.fromkeys(r['area'] for r in pending))
        entries = read(FOLDER / 'review.json')
        require(len(entries) == len(pending), 'Review every flagged location exactly once')
        for item, prior in zip(entries, pending):
            area = prior['area']
            require(item['group'] == self.order.index(area) // 10 + 1
                    and all(item[k] == prior[k] for k in ('area', 'feature', 'name'))
                    and item['before'] == prior['result']
                    and item['point'] == [float(prior['lon']), float(prior['lat'])], f'Stale follow-up in {area}')
            require(item['result'] in RESULTS and item['observation'].strip()
                    and (item['result'] in LIMITED) == bool(item.get('nextCheck'))
                    and (item['result'] == 'corrected') == ('replacement' in item)
                    and ('alternate' in item) == (prior['view'] in expansion.photos)
                    and ('support' not in item or re.fullmatch(r'https://[^/\s]+/\S*', item['support'])),
                    f'Incomplete follow-up for {area} / {item["name"]}')
            self.review[area].append((item, prior))
        require(sorted(i['alternate'] for i in entries if 'alternate' in i) == sorted(self.images['photos'])
                and {uid for i in entries for uid in i.get('comparison', [])} == self.matches.keys()
                and {i['area'] + '/' + i['feature'] for i in entries if i['view'] in ('ON', 'FI', 'VT')}
                == self.images['localServices'].keys(), 'Orphan or missing follow-up evidence')

    def alternate(self, item, prior):
        if 'alternate' not in item:
            return None
        area, code = item['area'], item['alternate']
        photo = self.images['photos'][code]
        require(re.fullmatch(re.escape(area) + r'-\d+', code)
                and photo['captured'][:4] != self.expansion.photos[prior['view']]['captured'][:4],
                f'Expected a different survey year at {area}')
        path = self.expansion.cache / 'aerial-followup' / area / (code + '.jpg')
        require(hashlib.sha256(path.read_bytes()).hexdigest() == photo['sha256'], f'Changed crop {code}')
        return check_crop(photo, item['point'])

    def source(self, item, prior, point, alternate):
        code = item['view']
        if code == 'US':
            require(alternate, 'Missing alternate crop')
            return check_crop(alternate, point)
        if code == 'original':
            require(point == item['point'], 'Original view is for the original marker')
            return self.expansion.source(item['area'], prior['view'], point, prior['zoom'])
        if code in self.expansion.photos:
            return self.expansion.source(item['area'], code, point)
        if code in ('FI', 'ON', 'VT'):
            return local_view(code, point, self.images['localServices'][item['area'] + '/' + item['feature']])
        require(re.fullmatch(r'(ES|CH|AT|JP|CL)1[789]', code), f'Unknown follow-up source {code}')
        return live_view(code[:2], point, code[2:], {})

    def apply(self, area, data, maps, assets, network):
        if area not in self.review:
            return
        pins = {p['osm']: p for p in data['places']}
        for item, prior in self.review[area]:
            ident, status = item['feature'], item['result']
            main = prior['primary'] == '1'
            site = pins.get(ident)
            before = item['point']
            matches = [self.matches[uid] for uid in item.get('comparison', [])]
            for match in matches:
                require(match['provider'] and match['license'] and
                        ((match['type'] == 'buildings' and inside(match['ring'], before))
                         or (match['type'] == 'places' and match['name'] and match['provider'] != 'osm')),
                        f'Invalid comparison at {area}')
            if site:
                require(site['point'] == before and site['aerial']['result'] == item['before'], 'Wrong starting pin')
            else:
                require(main and ident == 'primary' and self.expansion.primary[area]['coordinates'] == before,
                        f'Missing separate marker in {area}')
            if status == 'corrected':
                target = check_replacement(item, matches)
                require(site and not main and target['osm'] not in pins and not site.get('outline')
                        and not site.get('food') and not site.get('services'), 'Unsafe reassignment')
                site.update(osm=target['osm'], point=target['point'], precision='building')
                if target['timestamp'] != data['osmTimestamp']:
                    site['osmTimestamp'] = target['timestamp']
            point = site['point'] if site else before
            for name, offset in item.get('trails', {}).items():
                require(trail_offset(point, network, name) == offset, f'Recheck position near {name} at {area}')
            for url in item.get('regionalViews', []):
                local_view('VT', point, url)
            map_offset = ''
            if 'mapCheck' in item:
                check = item['mapCheck']
                sheet = maps[check['sheet']]
                symbol = map_reference((assets / sheet['asset']).read_bytes(), check)
                require(sheet['id'] == area and symbol == check['point'] and status == 'site',
                        'Revisit geographic map reference')
                map_offset = round(distance(point, symbol), 1)
            alternate = self.alternate(item, prior)
            source = self.source(item, prior, point, alternate)
            if site:
                site['aerial'] = dict(result=status, **source, observation=item['observation'])
                if 'support' in item:
                    site['aerial']['support'] = item['support']
            roof = ''
            if 'roofPixel' in item:
                require(status in ('aligned', 'corrected', 'edge') and prior['kind'] != 'Parking', 'Invalid roof')
                roof = round(distance(point, photo_point(source, item['roofPixel'])), 1)
            # Place listings can refer to another door or even another building. Preserve disagreements.
            offsets = [round(distance(point, m['point']), 1) for m in matches if m['type'] == 'places']
            old = self.expansion.source(area, prior['view'], before, prior['zoom'])
            self.results.append(dict(
                group=item['group'], area=area, name=item['name'], kind=prior['kind'], primary=int(main),
                feature=ident, currentFeature=site['osm'] if site else ident, before=item['before'], result=status,
                oldLon=before[0], oldLat=before[1], lon=point[0], lat=point[1], movedM=round(distance(before, point), 1),
                roofOffsetM=roof, mapSymbolOffsetM=map_offset, listingOffsetsM=' / '.join(map(str, offsets)),
                provider=source['provider'],
                captured=source.get('captured', ''), originalDate=old.get('captured', ''),
                alternateDate=alternate['captured'] if alternate else '', aerial=source['url'], original=old['url'],
                alternate=alternate['url'] if alternate else '', support=item.get('support', ''),
                evidence=data['sources'][site['sheet']] if site else self.expansion.primary[area]['source'],
                observation=item['observation'], nextCheck=item.get('nextCheck', '')))
        require(len({p['osm'] for p in data['places']}) == len(pins), f'Duplicate after follow-up at {area}')

    def reports(self):
        coverage, batches = [], []
        for rank, area in enumerate(self.order, 1):
            block = [r for r in self.results if r['area'] == area]
            require(len(block) == len(self.review[area]), f'Incomplete review of {area}')
            score = self.expansion.scores[area]
            coverage.append(dict(group=block[0]['group'], rank=rank, area=area, acres=score['acres'],
                                 areaPins=score['pins'], **summary(block)))
        for k in range(0, len(coverage), 10):
            areas = self.order[k:k+10]
            block = [r for r in self.results if r['area'] in areas]
            batches.append(dict(group=k // 10 + 1, first=areas[0], last=areas[-1], areas=len(areas), **summary(block)))
        queue = [{k: r[k] for k in ('group', 'area', 'name', 'currentFeature', 'result', 'nextCheck')}
                 for r in self.results if r['nextCheck']]
        print('Aerial follow-up', len(coverage), 'areas,', summary(self.results))
        return [('aerial-followup/locations', self.results), ('aerial-followup/coverage', coverage),
                ('aerial-followup/batches', batches), ('aerial-followup/queue', queue)]
