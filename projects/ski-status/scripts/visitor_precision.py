"""Replay the limited locations left after the aerial follow-up, in the original acreage order."""
import hashlib
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

from visitor_expansion import live_view
from visitor_facilities import AUDIT, distance, evidence_path, geometry, inside, photo_point, read, require
from visitor_followup import check_crop, trail_offset

FOLDER = AUDIT / 'precision-review'
REGIONAL = {
    'gisaerials.utahcounty.gov': ('Utah County', '/arcgis/rest/services/Imagery_WGS84_WebMercator/2025_Pictometry_WGS84/ImageServer/exportImage'),
    'gis.qldc.govt.nz': ('Queenstown Lakes District Council', '/server/rest/services/Imagery/QLDC_Aerial_Imagery/ImageServer/exportImage'),
    'minkarta.lantmateriet.se': ('Lantmäteriet', '/map/ortofoto'),
}


def checked_file(path, digest):
    blob = path.read_bytes()
    require(hashlib.sha256(blob).hexdigest() == digest, f'Changed precision reference {path.name}')
    return blob


def sweref99(point):
    """Forward Transverse Mercator series for the Swedish national grid, GRS80, UTM zone 33."""
    lon, lat = point
    require(10 < lon < 25 and 55 < lat < 70, 'Outside Swedish grid')
    phi = math.radians(lat)
    e = 0.0066943800229  # squared eccentricity
    a = math.radians(lon - 15) * math.cos(phi)
    t = math.tan(phi)**2
    c = e/(1-e) * math.cos(phi)**2
    radius = 6378137 / math.sqrt(1 - e * math.sin(phi)**2)
    arc = 6378137 * ((1 - e/4 - 3*e**2/64 - 5*e**3/256)*phi
                     - (3*e/8 + 3*e**2/32 + 45*e**3/1024)*math.sin(2*phi)
                     + (15*e**2/256 + 45*e**3/1024)*math.sin(4*phi) - 35*e**3/3072*math.sin(6*phi))
    east = radius * (a + (1-t+c)*a**3/6 + (5-18*t+t*t+72*c-58*e/(1-e))*a**5/120)
    north = arc + radius * math.tan(phi) * (a*a/2 + (5-t+9*c+4*c*c)*a**4/24
                                           + (61-58*t+t*t+600*c-330*e/(1-e))*a**6/720)
    return 500000 + .9996*east, .9996*north


def regional_view(url, point):
    require(url.startswith('https://'), 'Invalid image URL')
    host = url.split('/')[2]
    require(host in REGIONAL, 'Unknown imagery provider')
    name, path = REGIONAL[host]
    require(url.startswith(f'https://{host}{path}?'), 'Unexpected image service')
    box = re.search(r'[?&]bbox=([\d.,-]+)', url, re.I)
    require(box, 'Missing image bounds')
    w, s, e, n = map(float, box[1].split(','))
    if 'bboxSR=3857' in url:
        x, y = map(math.radians, point)
        center = [6378137*x, 6378137*math.asinh(math.tan(y))]
    elif 'SRS=EPSG:3006' in url:
        center = sweref99(point)
    else:
        require('bboxSR=4326' in url, 'Unsupported regional projection')
        center = point
    require(w < center[0] < e and s < center[1] < n, 'Pin outside regional image')
    require(abs((w + e)/2 - center[0]) < (e-w)*.01 and abs((s + n)/2 - center[1]) < (n-s)*.01,
            'Expected a centered regional view')
    return dict(provider=name, url=url)


def leader_point(blob, pixel):
    """The Nelson sheets use a viewport extending 54 pt beyond the printed page on all sides."""
    require(b'/BBox [ -54 -54 774 918 ]' in blob and b'/LPTS [ 0 1 1 1 0 0 1 0 ]' in blob,
            'Unexpected club map viewport')
    controls, = re.findall(rb'/GPTS\s*\[([-\d.\s]+)\]', blob)
    corners = list(map(float, controls.split()))
    x, y = pixel
    require(0 <= x < 3600 and 0 <= y < 4320, 'Outside club sheet')
    u, v = (x/5 + 54)/828, (y/5 + 54)/972

    def interpolate(a, b, c, d):
        return round(((1-u)*a + u*b)*(1-v) + ((1-u)*c + u*d)*v, 7)

    return [interpolate(*corners[1::2]), interpolate(*corners[::2])]


def line_distance(point, path):
    return trail_offset(point, {'runs': [dict(name='line', path=path)]}, 'line')[0]


def aisle_point(item, outline):
    host = item['host']
    require(host['tags'].get('service') == 'parking_aisle' and host['tags'].get('highway') == 'service',
            'Not a mapped parking aisle')
    j = item['segment']
    a, b = item['fraction']
    require(0 <= j < len(host['ring']) - 1 and 0 < a < b, 'Invalid aisle segment')
    start, end = host['ring'][j:j+2]
    point = [round(x + a*(y-x)/b, 7) for x, y in zip(start, end)]
    require(inside(outline, point), 'Aisle point outside lot')
    return point


def building_point(item, image, listings):
    place = item['host']
    ring = place['ring']
    shape = geometry(dict(type='way', geometry=[dict(lon=x, lat=y) for x, y in ring]))
    require(shape and place['tags'].get('building'), 'Invalid building')
    if 'pixel' in item:
        point = photo_point(image, item['pixel'])
        require(inside(ring, point) and distance(point, item['point']) < 30, 'Target outside mapped building')
    elif item.get('center'):
        point = shape[0]
        match = listings.get(item.get('listing'), {})
        require(not inside(ring, item['point']) and (place['tags'].get('name') == item['name'] or
                (match.get('type') == 'places' and match['name'].startswith(item['name'])
                 and inside(ring, match['point']))), 'Missing named building match')
    else:
        point = item['point']
        if item['basis'] == 'frontage':
            require(line_distance(point, ring) <= 1, 'Ticket point away from facade')
        else:
            require(inside(ring, point), 'Pin outside host')
    return point


def summary(block):
    return dict(locations=len(block), visitorPins=sum(r['feature'] != 'primary' for r in block),
                primary=sum(int(r['primary']) for r in block), lots=sum(r['kind'] == 'Parking' for r in block),
                beforeSite=sum(r['before'] == 'site' for r in block), beforeEdge=sum(r['before'] == 'edge' for r in block),
                moved=sum(float(r['movedM']) > 0 for r in block),
                **{k: sum(r['result'] == k for r in block) for k in ('corrected', 'aligned', 'site')},
                pending=sum(bool(r['nextCheck']) for r in block))


def position_tables(folder, label, order, review, results, scores, group_size=10):
    coverage, batches = [], []
    for j, area in enumerate(order):
        block = [r for r in results if r['area'] == area]
        require(len(block) == len(review[area]), f'Missing review for {area}')
        coverage.append(dict(group=j//group_size+1, rank=j+1, area=area,
                             acres=scores[area]['acres'], **summary(block)))
    for j in range(0, len(order), group_size):
        areas = order[j:j+group_size]
        block = [r for r in results if r['area'] in areas]
        batches.append(dict(group=j//group_size+1, first=areas[0], last=areas[-1], areas=len(areas), **summary(block)))
    queue = [{k: r[k] for k in ('group', 'area', 'currentName', 'currentFeature', 'result', 'basis', 'nextCheck')}
             for r in results if r['nextCheck']]
    print(label, len(coverage), 'areas,', summary(results))
    return [(f'{folder}/{name}', rows) for name, rows in
            [('locations', results), ('coverage', coverage), ('batches', batches), ('queue', queue)]]


class Precision:
    def __init__(self, followup):
        self.audit = followup
        self.cache = followup.expansion.cache / 'precision-review'
        self.images = read(FOLDER / 'imagery.json')
        self.review = defaultdict(list)
        self.results = []
        pending = [(prev, first) for area in followup.order for prev, first in followup.review[area]
                   if prev.get('nextCheck')]
        self.order = list(dict.fromkeys(item['area'] for item, _ in pending))
        entries = read(FOLDER / 'review.json')
        require(len(entries) == len(pending), 'Incomplete precision queue')
        for item, (prev, first) in zip(entries, pending):
            area = prev['area']
            require(item['group'] == self.order.index(area)//10 + 1 and item['before'] == prev['result']
                    and all(item[k] == prev[k] for k in ('area', 'name', 'feature', 'point')),
                    f'Stale precision review at {area}')
            require(item['result'] in ('aligned', 'corrected', 'site') and item['observation'].strip()
                    and item['basis'] in ('roof', 'frontage', 'aisle', 'parking', 'site', 'mapped', 'lift', 'unit', 'topographic')
                    and (item['result'] == 'site') == bool(item.get('nextCheck'))
                    and all(re.fullmatch(r'https://[^/\s]+/\S*', url)
                            for url in [item['support'], *item.get('references', [])]), 'Incomplete precision decision')
            self.review[area].append((item, first, prev))
        require(sorted(key for item in entries for key in item.get('surveys', [])) == sorted(self.images['photos'])
                and sorted(item['plan'] for item in entries if 'plan' in item) == sorted(self.images['plans']),
                'Missing or unused precision evidence')
        # Earlier passes must see the original primary markers, even on a partial rebuild.
        self.current = followup.expansion.primary
        followup.expansion.primary = {**self.current, **{i['area']: i['previousLodge'] for i in entries
                                                       if 'previousLodge' in i}}

    def restore_pilot(self, area, data):
        for item, first, _ in self.review.get(area, []):
            if 'pixel' in item and item['feature'] != 'primary':
                site, = (p for p in data['places'] if p['osm'] == item['feature'])
                target = building_point(item, self.audit.expansion.photos[first['view']], {})
                require(site['point'] in (item['point'], target), 'Unexpected pilot location')
                site['point'] = item['point']

    def references(self, item, point):
        offset = ''
        for key in item.get('surveys', []):
            photo = self.images['photos'][key]
            require(key.startswith(item['area'] + '-') and key.endswith(photo['captured']), 'Wrong survey')
            checked_file(evidence_path(self.cache, Path(item['area']) / (key + '.jpg')), photo['sha256'])
            check_crop(photo, point)
        if 'plan' in item:
            plan = self.images['plans'][item['plan']]
            require(plan['url'] == item['support'], 'Mismatched operator plan')
            blob = checked_file(evidence_path(self.cache / 'plans', plan['file']), plan['sha256'])
            if 'leader' in item:
                end = leader_point(blob, item['leader']['pixel'])
                require(end == item['leader']['point'], 'Recheck club leader')
                offset = round(distance(point, end), 1)
        return offset

    def apply(self, area, data, network, maps, assets):
        if area not in self.review:
            return
        pins = {p['osm']: p for p in data['places']}
        last = {r['feature']: r for r in self.audit.results if r['area'] == area}
        for item, first, previous in self.review[area]:
            ident, status = item['feature'], item['result']
            prior = last[ident]
            site = pins.get(ident)
            start = item['point']
            point = start
            require(prior['result'] == item['before'] and (ident == 'primary' or
                    site and site['point'] == start and site['aerial']['result'] == prior['result']),
                    f'Wrong baseline at {area}')
            host = item.get('host')
            image = self.audit.expansion.photos.get(first['view'])
            if 'lift' in item:
                sheet = maps[item['sheet']]
                require(ident == 'primary' and sheet['id'] == area and sheet['url'] == item['support']
                        and status == 'site', 'Unsupported ski-pass area')
                checked_file(assets / sheet['asset'], item['sheetHash'])
                lift, = (x for x in network['lifts'] if x['name'] == item['lift'])
                point = lift['path'][0]
            elif 'fraction' in item:
                point = aisle_point(item, site['outline'])
            elif host:
                point = building_point(item, image, self.audit.matches)
            moved = round(distance(point, start), 1)
            require((status != 'corrected' or moved > 0) and (not moved or status != 'aligned'), 'Invalid movement')
            source = dict(provider=prior['provider'], url=prior['aerial'])
            if prior['captured']:
                source['captured'] = prior['captured']
            if 'regional' in item:
                source = regional_view(item['regional'], point)
            elif item.get('view') == 'original':
                source = check_crop(image, point)
            elif 'view' in item or moved:
                code = item.get('view', 'ES19')
                source = live_view(code[:2], point, code[2:], {})
            if 'previousLodge' in item:
                lodge = self.current[area]
                require(prior['primary'] and item['previousLodge']['coordinates'] == start
                        and lodge['coordinates'] == point and lodge['name'] == item.get('newName', item['name'])
                        and lodge['checkedOn'] == self.images['checkedOn']
                        and lodge.get('approximate', False) == (ident == 'primary')
                        and lodge['source'] == (item['support'] if 'lift' in item else
                                                source['url'] if ident == 'primary' else
                                                'https://www.openstreetmap.org/' + host['osm']),
                        'Stale primary marker')
            if site:
                if item.get('center'):
                    require(host['osm'] not in pins and not any(k in site for k in ('outline', 'services', 'food'))
                            and not prior['primary'], 'Unsafe host replacement')
                    site.update(osm=host['osm'], osmTimestamp=host['timestamp'])
                site.update(point=point, precision=item.get('precision', site['precision']),
                            aerial=dict(result=status, **source, observation=item['observation'], support=item['support']))
                if 'mapNote' in item:
                    site['note'] = item['mapNote']
            map_offset = self.references(item, point)
            d0 = d1 = check_date = ''
            if 'checkPixel' in item:
                other = self.audit.images['photos'][previous['alternate']]
                check_date = other['captured']
                roof = photo_point(other, item['checkPixel'])
                d0, d1 = (round(distance(loc, roof), 1) for loc in (start, point))
                require(inside(host['ring'], roof) and d1 < d0, 'Alternate survey disagrees')
            offset = boundary = ''
            if 'trail' in item:
                offset = trail_offset(point, network, item['trail'])[0]
            elif 'road' in item:
                offset = line_distance(point, item['road'])
                boundary = line_distance(point, site['outline'])
                require(inside(site['outline'], point) and min(offset, boundary) > 20, 'Recheck parking clearance')
            elif item['basis'] == 'frontage':
                offset = line_distance(point, host['ring'])
            elif 'related' in item:
                desk = pins[item['related']]
                require(desk['aerial']['result'] == 'aligned' and desk['precision'] == 'building', 'Check registration')
                offset = round(distance(point, desk['point']), 1)
            self.results.append(dict(group=item['group'], area=area, name=item['name'],
                currentName=item.get('newName', item['name']), kind=prior['kind'], primary=prior['primary'],
                feature=ident, currentFeature=site['osm'] if site else ident, before=prior['result'], result=status,
                basis=item['basis'], oldLon=start[0], oldLat=start[1], lon=point[0], lat=point[1], movedM=moved,
                checkDate=check_date, beforeCheckM=d0, afterCheckM=d1, leaderOffsetM=map_offset,
                reference=item.get('trail') or item.get('related') or
                ('road' if 'road' in item else 'wall' if item['basis'] == 'frontage' else ''),
                referenceM=offset, boundaryM=boundary,
                provider=source['provider'], captured=source.get('captured', ''), aerial=source['url'],
                original=prior['aerial'], support=item['support'],
                geometry='https://www.openstreetmap.org/'+host['osm'] if host else '',
                observation=item['observation'], nextCheck=item.get('nextCheck', '')))
        require(len({p['osm'] for p in data['places']}) == len(pins), f'Duplicate host in {area}')

    def progress(self, later=()):
        """Keep denominators fixed. A second visit replaces the previous grade of the same observation."""
        grades = {(area, row['feature']): row['result'] for area, block in self.audit.expansion.review.items()
                  for row in block}
        for stage, updates in [('expansion', []), ('followup', self.audit.results), ('precision', self.results), *later]:
            for row in updates:
                key = row['area'], row['feature']
                require(grades[key] == row['before'], f'Wrong previous result at {key}')
                grades[key] = row['result']
            for scope in ('all observations', 'active visitor pins'):
                subset = [(area, grade) for (area, ident), grade in grades.items()
                          if scope == 'all observations' or ident != 'primary' and grade != 'retired']
                counts = Counter(grade for _, grade in subset)
                yield dict(stage=stage, scope=scope, areas=len({area for area, grade in subset}),
                           locations=len(subset), **{k: counts[k] for k in
                           ('aligned', 'corrected', 'site', 'edge', 'unclear', 'conflict', 'retired')})

    def reports(self):
        tables = position_tables(FOLDER.name, 'Position review', self.order, self.review, self.results,
                                 self.audit.expansion.scores)
        return tables + [('precision-review/progress', list(self.progress()))]
