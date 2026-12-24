"""Check remaining positions against independent buildings, height samples and site records."""
import gzip
import hashlib
import math
import re
from collections import defaultdict
from datetime import date
from statistics import mean, median

from visitor_checks import fit
from visitor_expansion import live_view
from visitor_facilities import AUDIT, distance, geometry, inside, photo_point, read, require
from visitor_followup import trail_offset
from visitor_precision import line_distance, position_tables, regional_view, sweref99

FOLDER = AUDIT / 'site-review'
ACCESS = AUDIT / 'access-review'
FIELD = AUDIT / 'field-review'


def seasonal_position(item):
    """Measure a recurring site on two NZTM crops. Neither survey shows the winter cabins."""
    frames = item['frames']
    require(item['result'] == 'site' and len(frames) == 2
            and len({f['tileSha256'] for f in frames}) == 2, 'Expected two seasonal references')
    centers = []
    for frame in frames:
        pixels = frame['pixels']
        controls = frame['controls']
        scale = frame['resolution']
        require(frame['item'] in item['sources'] and len(controls) == 4 and len(pixels) == 8
                and len(set(map(tuple, pixels))) == 8 and 0 < scale <= .2
                and all(0 <= x < 108 / scale for xy in pixels for x in xy), 'Invalid seasonal crop')
        blocks = [fit(controls, *p) for p in pixels]
        for i in (0, 4):
            require(all(1 < distance(blocks[j], blocks[j+1]) < 3 for j in (i, i+2))
                    and all(3 < distance(blocks[j], blocks[j+2]) < 6 for j in (i, i+1)),
                    'Check paired blocks')
        centers.append([round(v, 7) for v in fit(controls, *(mean(axis) for axis in zip(*pixels)))])
    gap = distance(*centers)
    require(gap < 1 and 0 < distance(item['origin'], centers[0]) < 20, 'Seasonal site mismatch')
    return centers[0], gap


def bay_position(plan, unit):
    """Register the dimensioned site drawing to a parcel. Hold two corners out of the fit."""
    controls = plan['controls']
    corners = [*controls, *plan['checks']]
    require(len(controls) >= 4 and len(plan['checks']) >= 2 and
            len({tuple(c[:2]) for c in corners}) == len({tuple(c[2]) for c in corners}) == len(corners),
            'Expected separate parcel checks')
    errors = [distance(fit(controls, x, y), ll) for x, y, ll in plan['checks']]
    require(max(errors) < .5 and all(distance(fit(controls, x, y), ll) < .5 for x, y, ll in controls),
            'Drawing disagrees with parcel')
    bay = plan['bays'][unit]
    a, b, c, d = bay['corners']
    left, right = bay['fraction']
    require(0 <= left < right <= 1, 'Invalid bay width')

    def project(start, end, fraction):
        xy = [x + fraction*(y-x) for x, y in zip(start, end, strict=True)]
        return [round(v, 7) for v in fit(controls, *xy)]

    ring = [project(a, b, left), project(a, b, right), project(d, c, right), project(d, c, left)]
    center = [round(sum(values)/4, 7) for values in zip(*ring)]
    require(5 < distance(*ring[:2]) < 9 and 14 < distance(*ring[1:3]) < 19 and inside(ring, center),
            'Implausible commercial bay')
    return center, ring + ring[:1], errors


def office_position(item):
    """Verify building vertices and the separate roof pick on matching SWEREF 99 TM views."""
    topo, ortho = item['footprintMap'], item['ortho']
    extent = '&WIDTH=960&HEIGHT=640&SRS=EPSG:3006&BBOX=650996,7592392,651116,7592472'
    require(topo.startswith('https://minkarta.lantmateriet.se/map/topowebb?') and
            ortho.startswith('https://minkarta.lantmateriet.se/map/ortofoto?') and
            all(url.endswith(extent) and url in item['sources'] for url in (topo, ortho)),
            'Unexpected Swedish map extent')

    def grid(xy):
        return complex(650996 + xy[0]/8, 7592472 - xy[1]/8)

    ring, pixels = item['outline'], item['buildingPixels']
    require(len(pixels) == len(ring) == 5 and ring[0] == ring[-1] and pixels[0] == pixels[-1]
            and all(abs(complex(*sweref99(ll)) - grid(xy)) < .05 for ll, xy in zip(ring, pixels)),
            'Building corners disagree with national map')
    center = sum(map(grid, pixels[:-1]))/4
    point = item['point']
    delta = abs(center - grid(item['roofPixel']))
    require(abs(complex(*sweref99(point)) - center) < .05 and delta < 2 and inside(ring, point)
            and 4 < line_distance(point, ring) < 6 and distance(item['origin'], point) < 45,
            'Check ticket office roof and former marker')
    return point, delta


def lodging_buildings(item, audit, measurements):
    """Keep room blocks separate from the grounds marker and registration."""
    addresses = read(FIELD / 'eagle-addresses.json')['features']
    photos = [catalog[key] for key, catalog in zip(item['frames'],
              (audit.images['photos'], audit.expansion.photos), strict=True)]
    require(item['result'] == 'site' and item['buildingSource'] in item['sources']
            and all(p['url'] in item['sources'] for p in photos)
            and photos[0]['captured'] < photos[1]['captured'], 'Missing building references')
    blocks = item['buildings']
    require(len({b['osm'] for b in blocks}) == len(blocks) == len(addresses)
            and [b['label'] for b in blocks] == list('BCDEF'), 'Check Eagle Ridge building list')
    for block, feature in zip(blocks, addresses, strict=True):
        attrs = feature['attributes']
        ref = [feature['geometry'][k] for k in ('x', 'y')]
        require(attrs['sub_id1'] == block['label'] and attrs['anumber'] == 445
                and attrs['loc_desc'] == 'EAGLE RIDGE RESORT' and attrs['source'] == 'COOK'
                and attrs['status'] == 'Active' and 'https://www.openstreetmap.org/' + block['osm'] in item['sources'],
                'Wrong building address')
        ring = block['outline']
        center, _ = geometry(dict(type='way', geometry=[dict(lon=x, lat=y) for x, y in ring]))
        roofs = [photo_point(p, xy) for p, xy in zip(photos, block['pixels'], strict=True)]
        require(ring[0] == ring[-1] and center == block['point'] and not inside(ring, item['point'])
                and all(inside(ring, pt) and distance(center, pt) < 5 for pt in [ref, *roofs, center])
                and sum(inside(b['outline'], ref) for b in blocks) == 1, 'Building and address disagree')
        measurements.append(dict(area=item['area'], label=block['label'], osm=block['osm'], lon=center[0],
                                 lat=center[1], addressId=attrs['add_id'], addressOffsetM=round(distance(center, ref), 1),
                                 roof2023M=round(distance(center, roofs[0]), 1), roof2025M=round(distance(center, roofs[1]), 1),
                                 target='building', entranceVerified='no'))
        yield {k: block[k] for k in ('label', 'osm', 'point', 'outline')}


def walkway_position(item, audit):
    """Use the finer flight for the path between the two lodging blocks."""
    marks = []
    frames = (audit.images['photos'], audit.expansion.photos)
    first, second = [catalog[pick['frame']] for pick, catalog in zip(item['photos'], frames, strict=True)]
    require(first['captured'] < second['captured'] and first['resolutionM'] < second['resolutionM'],
            'Check flight dates and image resolution')
    for pick, photo in zip(item['photos'], (first, second), strict=True):
        require(photo['url'] == pick['url'] and photo['url'] in item['sources']
                and photo_point(photo, pick['pixel']) == pick['point'], 'Changed walkway reference')
        marks.append(pick['point'])
    point, check = marks
    delta = distance(point, check)
    require(delta < 3 and line_distance(point, item['path']) < 3 and inside(item['outline'], point)
            and len(item['blocks']) == 2 and all(not inside(ring, point) and line_distance(point, ring) < 15
                                                  for ring in item['blocks'])
            and 200 < distance(point, item['registration']) < 250 and distance(point, item['origin']) < 40,
            'Walkway does not match grounds or aerials')
    return point, delta


def offset(point, east, north):
    """Convert small local offsets in metres using WGS84 radii of curvature."""
    phi = math.radians(point[1])
    e2 = .00669437999014
    den = 1 - e2 * math.sin(phi)**2
    prime = 6378137 / math.sqrt(den)
    meridian = prime * (1-e2) / den
    return [round(point[0] + math.degrees(east / prime / math.cos(phi)), 7),
            round(point[1] + math.degrees(north / meridian), 7)]


def samples(cache, key, survey):
    require(re.fullmatch(r'[a-z0-9-]+', key), 'Invalid survey name')
    raw = gzip.decompress((cache / (key + '.csv.gz')).read_bytes())
    require(hashlib.sha256(raw).hexdigest() == survey['sha256'], f'Changed height samples at {key}')
    return [tuple(int(a)/1000 for a in row.split(b',')) for row in raw.splitlines()]


def center(points, angle):
    """Midrange on the two roof axes, discarding the outer 3% on each end."""
    require(len(points) >= 20, 'Too few returns for a roof')
    co, si = math.cos(math.radians(angle)), math.sin(math.radians(angle))

    def midpoint(values):
        values = sorted(values)
        j = .03 * (len(values)-1)
        i = int(j)
        low = values[i] + (j-i)*(values[i+1]-values[i])
        high = values[-1-i] + (j-i)*(values[-2-i]-values[-1-i])
        require(1.5 < high-low < 45, 'Implausible roof span')
        return (low+high)/2

    u = midpoint(x*co + y*si for x, y in points)
    v = midpoint(y*co - x*si for x, y in points)
    return (round(u*co-v*si, 2), round(u*si+v*co, 2))


def profile(samples, survey, east, north):
    """Check both sides of a manually identified ridge against absolute elevations."""
    theta = math.radians(survey['angle'])
    sides = [[], []]
    for x, y, z in samples:
        across = (x-east)*math.cos(theta) + (y-north)*math.sin(theta)
        if abs(across) > .12:
            sides[across > 0].append((across, z))

    def fit(side):
        require(len(side) >= 20, 'Too few samples on one roof face')
        mx, mz = (sum(values)/len(side) for values in zip(*side))
        spread = sum((x-mx)**2 for x, z in side)
        require(spread > 1, 'Roof face too narrow')
        slope = sum((x-mx)*(z-mz) for x, z in side)/spread
        intercept = mz - slope*mx
        residual = median(abs(z-(intercept + slope*x)) for x, z in side)
        return slope, intercept, residual

    left, right = map(fit, sides)
    require(left[0] > .35 and right[0] < -.35 and abs(left[1]-right[1]) < 1
            and max(left[2], right[2]) < .3, 'Height samples do not form a pitched roof')
    return dict(riseA=round(left[0], 2), riseB=round(right[0], 2),
                faceResidualM=round(max(left[2], right[2]), 2))


def roof_samples(values, survey):
    west, south, east, north = survey['box']
    low, high = survey['height']
    return [(x, y, z) for x, y, z, h in values
            if west <= x <= east and south <= y <= north and low <= h <= high]


def measure(cache, key, survey, area, origin):
    require(survey['area'] == area and survey['origin'] == origin, 'Survey origin changed')
    values = samples(cache, key, survey)
    near = [h for x, y, z, h in values if math.hypot(x, y) <= 1.2]
    record = dict(area=area, survey=survey['name'], project=survey.get('project', survey['name']),
                  captured=survey.get('captured', ''), samples=len(values), nearby=len(near),
                  heightM=round(median(near), 2) if near else '', selected='', eastM='', northM='',
                  roofLon='', roofLat='', pinToRoofM='', riseA='', riseB='', faceResidualM='')
    if 'box' in survey:
        selected = roof_samples(values, survey)
        dx, dy = center([(x, y) for x, y, _ in selected], survey['angle'])
        if survey.get('profile'):
            record.update(profile(selected, survey, dx, dy))
        target = offset(origin, dx, dy)
        record.update(selected=len(selected), eastM=dx, northM=dy, roofLon=target[0], roofLat=target[1],
                      pinToRoofM=round(distance(origin, target), 1))
    return record


def target(item, readings, network):
    """Check the locations supported by surveys, plans or building outlines."""
    start = item['origin']
    point = start
    status = item['result']
    check = item['basis']
    ring = item.get('outline')
    if check == 'lidar':
        require(readings and all(r['selected'] for r in readings), 'Missing roof measurement')
        main = readings[0]
        roof = [main['roofLon'], main['roofLat']]
        if status == 'corrected':
            require(1 < distance(start, roof) <= 15 and main['selected'] >= 60 and main['riseA'],
                    'Unsupported lidar move')
            point = roof
            for name in item.get('trails', []):
                require(trail_offset(point, network, name)[0] < 65, 'Roof away from expected trail')
        else:
            require(status == 'aligned' and main['heightM'] != '' and main['heightM'] > 2
                    and distance(start, roof) < 4, 'Pin not over sampled roof')
        for r in readings[1:]:
            delta = distance(point, [r['roofLon'], r['roofLat']])
            require(delta < 1.5, 'Surveys disagree')
        if 'waypoint' in item:
            require(distance(point, item['waypoint']) < min(6, distance(start, item['waypoint'])),
                    'Independent hut waypoint disagrees')
    elif check == 'plan':
        plan = read(ACCESS / 'peaks-west.json')
        point, bay, _ = bay_position(plan, item['unit'])
        require(plan['area'] == item['area'] and plan['bays'][item['unit']]['feature'] == item['feature']
                and plan['service'] in item['sources'] and bay == ring and not inside(bay, start)
                and all(plan['drawing'] + '#page=' + str(plan[k]) in item['sources'] for k in ('sitePage', 'bayPage'))
                and status == 'corrected' and 1 < distance(start, point) < 15,
                'Wrong storefront or unsupported move')
    elif check in ('footprint', 'construction'):
        require(status == 'aligned' and ring and len(ring) >= 4 and ring[0] == ring[-1]
                and inside(ring, start) and all(distance(start, x) < 110 for x in ring),
                'Pin outside supporting building')
    elif check == 'garage parcel':
        require(status == 'site' and inside(ring, start) and inside(item['parcel'], start)
                and len(item['drives']) == 2, 'Check the garage parcel and both approaches')
    else:
        require(status == 'site', 'Missing physical evidence')
    return point


class SiteReview:
    def __init__(self, precision, sites=None):
        self.precision = precision
        self.previous = sites or precision
        self.folder = {None: FOLDER, FOLDER: ACCESS, ACCESS: FIELD}[sites.folder if sites else None]
        self.group_size = {FOLDER: 10, ACCESS: 3, FIELD: 2}[self.folder]
        self.cache = precision.cache.parent / 'site-review'
        self.surveys = {} if sites else read(FOLDER / 'surveys.json')
        self.review = defaultdict(list)
        self.results = []
        self.measurements = []
        self.buildings = []
        pending = ([item for area in sites.order for item in sites.review[area] if item.get('nextCheck')]
                   if sites else [item for area in precision.order for item, _, _ in precision.review[area]
                                  if item.get('nextCheck')])
        self.order = list(dict.fromkeys(i['area'] for i in pending))
        entries = read(self.folder / 'review.json')
        if self.folder == ACCESS:
            # Keep the published primary point separate from the historical lift-terminal check.
            self.current = precision.current
            precision.current = {**self.current, **{entry['area']: entry['previousLodge'] for entry in entries
                                                    if 'previousLodge' in entry}}
        if sites:
            for entry in entries:
                require(date.fromisoformat(entry['checkedOn']).isoformat() == entry['checkedOn']
                        and entry['support'] in entry['sources'], 'Invalid access review date or source')
        require(len(entries) == len(pending), 'Incomplete site review')
        for item, old in zip(entries, pending, strict=True):
            area = old['area']
            require(item['area'] == area and item['feature'] == old['feature']
                    and item['group'] == self.order.index(area)//self.group_size + 1
                    and item['result'] in ('site', 'aligned', 'corrected')
                    and bool(item.get('nextCheck')) == (item['result'] == 'site')
                    and item['observation'].strip() and item['sources']
                    and all(re.fullmatch(r'https://[^/\s]+/\S*', s) for s in item['sources']),
                    f'Incomplete or reordered review for {area}')
            self.review[area].append(item)
        require(sorted(k for i in entries for k in i.get('surveys', [])) == sorted(self.surveys),
                'Missing or duplicate survey')

    def restore_pilot(self, area, data):
        for item in self.review.get(area, []):
            if item['currentFeature'] != 'primary' and item['point'] != item['origin']:
                pin, = (p for p in data['places'] if p['osm'] == item['currentFeature'])
                require(pin['point'] in (item['origin'], item['point']), 'Unexpected pilot point')
                pin['point'] = item['origin']

    def apply(self, area, data, network):
        if area not in self.review:
            return
        previous = {r['feature']: r for r in self.previous.results if r['area'] == area}
        pins = {p['osm']: p for p in data['places']}
        for item in self.review[area]:
            prior = previous[item['feature']]
            origin = item['origin']
            require(item['name'] == prior['currentName'], 'Unexpected facility name')
            status = item['result']
            ident = item['currentFeature']
            require(prior['currentFeature'] == ident and prior['result'] == 'site'
                    and [prior['lon'], prior['lat']] == origin, 'Previous position changed')
            readings = [measure(self.cache, key, self.surveys[key], area, origin)
                        for key in item.get('surveys', [])]
            comparison, gap = '', ''
            if item['basis'] == 'ticket office':
                require(ident == 'primary' and status == 'corrected', 'Expected a primary office correction')
                point, gap = office_position(item)
                comparison = 'Building center to aerial roof'
            elif item['basis'] == 'seasonal site':
                point, gap = seasonal_position(item)
                comparison = 'LINZ 2025–26 to 2025 block centers'
            elif item['basis'] == 'walkway':
                require(status == 'site' and item['registration'] == pins[item['registrationFeature']]['point']
                        and prior['aerial'] == item['photos'][1]['url'],
                        'Keep lodging access separate from registration')
                point, gap = walkway_position(item, self.precision.audit)
                comparison = '2023 path to 2025 path'
            else:
                point = target(item, readings, network)
            partial = item['basis'] in ('walkway', 'seasonal site')
            require(point == item['point'] and (point != origin) == (status == 'corrected' or partial),
                    'Site decision differs from measurement')
            for index, reading in enumerate(readings):
                reading['location'] = item['name']
                reading['checkM'] = (round(distance(point, [reading['roofLon'], reading['roofLat']]), 1)
                                     if index and reading['selected'] else '')
            self.measurements.extend(readings)
            if ident == 'primary':
                if self.folder == ACCESS:
                    require(self.current[area] == dict(coordinates=point, name=item['name'],
                            kind=item['previousLodge']['kind'], source=item['regional'], checkedOn=item['checkedOn'])
                            and item['regional'] in item['sources'], 'Stale primary correction')
                else:
                    require(self.precision.current[area]['coordinates'] == point and status == 'site',
                            'Unexpected primary marker')
            else:
                site = pins[ident]
                require(site['point'] == origin and site['aerial']['result'] == 'site'
                        and (point == origin or not site.get('outline') and not prior['primary']),
                        'Unexpected site baseline')
                site['point'] = point
                site['aerial'].update(result=status, observation=item['observation'])
                if 'buildings' in item:
                    require(site['kind'] == 'Lodging' and site['precision'] == 'site', 'Expected lodging grounds')
                    site.update(buildings=list(lodging_buildings(item, self.precision.audit, self.buildings)),
                                buildingSource=item['buildingSource'])
                if self.folder != FOLDER:
                    site['aerial']['checkedOn'] = item['checkedOn']
                if item['basis'] == 'seasonal site':
                    require(item['regional'] in item['sources'], 'Missing regional reference')
                    site['aerial'].update(regional_view(item['regional'], point))
                    site['precision'] = 'site'
                if status != 'site':
                    site['aerial']['method'] = item['basis']
                if item['basis'] == 'plan':
                    require(prior['aerial'] == live_view('ES', origin, '18', {})['url'], 'Wrong plan basemap')
                    site['aerial'].update(live_view('ES', point, '18', {}))
                if item.get('support'):
                    require(item['support'] in item['sources'], 'Unreviewed support link')
                    site['aerial']['support'] = item['support']
            fields = {k: prior[k] for k in ('area', 'name', 'currentName', 'kind', 'primary', 'feature',
                          'currentFeature', 'provider', 'captured', 'aerial', 'geometry')}
            fields['support'] = item.get('support', prior['support'])
            if ident != 'primary':
                fields['aerial'] = site['aerial']['url']
            elif 'regional' in item:
                fields['aerial'] = regional_view(item['regional'], point)['url']
            if self.folder != FOLDER:
                fields.update(checkedOn=item['checkedOn'], comparison=comparison,
                              differenceM=round(gap, 1) if comparison else '')
            outline = item.get('outline')
            if 'drives' in item:
                boundary = pins[ident]['outline']
                require(item.get('outline', boundary) == boundary, 'Changed garage outline')
                ends = []
                for drive in item['drives']:
                    on_edge = [pt for pt in (drive[0], drive[-1]) if pt in boundary]
                    require(len(on_edge) == 1 and not inside(boundary, drive[-1] if on_edge[0] == drive[0] else drive[0]),
                            'Check garage approach')
                    ends.append(on_edge[0])
                require(len(ends) == 2 and distance(*ends) > 30, 'Expected distinct approaches')
            waypoint = item.get('waypoint')
            self.results.append(dict(group=item['group'], **fields, before=prior['result'],
                result=status, basis=item['basis'], oldLon=origin[0], oldLat=origin[1], lon=point[0], lat=point[1],
                movedM=round(distance(origin, point), 1), surveys=len(readings),
                beforeWaypointM=round(distance(origin, waypoint), 1) if waypoint else '',
                afterWaypointM=round(distance(point, waypoint), 1) if waypoint else '',
                marginM=line_distance(point, outline) if outline else '', sources=' | '.join(item['sources']),
                observation=item['observation'], nextCheck=item.get('nextCheck', '')))

    def reports(self):
        stage = self.folder.name.replace('-', ' ')
        tables = position_tables(self.folder.name, stage.capitalize(), self.order, self.review, self.results,
                                 self.precision.audit.expansion.scores, self.group_size)
        history = [(stage, self.results)]
        earlier = self.previous
        while isinstance(earlier, SiteReview):
            history.insert(0, (earlier.folder.name.replace('-', ' '), earlier.results))
            earlier = earlier.previous
        if self.folder == FOLDER:
            tables.append(('site-review/measurements', self.measurements))
        if self.folder == FIELD:
            tables.append(('field-review/buildings', self.buildings))
        return tables + [(self.folder.name + '/progress', list(self.precision.progress(history)))]
