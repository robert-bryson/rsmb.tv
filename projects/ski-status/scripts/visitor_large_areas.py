"""Add reviewed base-area and mountain facilities after reproducing the earlier position checks."""
import hashlib
import math
import re
from collections import Counter, defaultdict
from copy import deepcopy
from statistics import median
from urllib.parse import parse_qs, urlsplit

from visitor_catalog_review import signed_margin
from visitor_facilities import (AUDIT, DATA, crossings, distance, evidence_index, evidence_path, geometry,
                                inside, key, read, ref, require)

FOLDER = AUDIT / 'large-areas'
MANIFEST = 'manifests/20261223T174831Z.json'
KINDS = ('Access', 'Parking', 'Lodges', 'Services', 'Dining', 'Lodging', 'Shelters')
TENANTS = {'Dining': 'food', 'Services': 'services'}


def destinations(places):
    for site in places:
        yield site, site['kind'], site['name'], site['sheet']
        for kind, field in TENANTS.items():
            for name in site.get(field, []):
                yield site, kind, name, site.get('tenantSheets', {}).get(name, site['sheet'])


def cohort(outputs):
    catalog = {r['id']: r for r in read(DATA / 'areas.json')}
    eligible = [catalog[path.stem] for path, data in outputs.items()
                if catalog[path.stem].get('liftCount', 0) >= 30 and len(list(destinations(data['places']))) <= 3]
    return sorted(eligible, key=lambda r: (-r['liftCount'], -r.get('acres', 0), r['id']))


def photo_covers(url, point, provider):
    """Check the actual crop or map tile. GSI and Esri use opposite tile orders."""
    lon, lat = point
    parsed = urlsplit(url)
    japan = provider == 'GSI Japan'
    hosts = {'GSI Japan': 'cyberjapandata.gsi.go.jp', 'Esri World Imagery': 'server.arcgisonline.com',
             'Esri Clarity': 'clarity.maptiles.arcgis.com'}
    if provider not in hosts or parsed.hostname != hosts[provider]:
        return False
    if provider == 'Esri Clarity' and not parsed.path.startswith('/arcgis/rest/services/World_Imagery/MapServer/tile/'):
        return False
    if parsed.path.endswith('/export'):
        query = parse_qs(parsed.query)
        west, south, east, north = map(float, query['bbox'][0].split(','))
        if query['bboxSR'] == ['3857']:
            lon = 6378137 * math.radians(lon)
            lat = 6378137 * math.asinh(math.tan(math.radians(lat)))
        return west < lon < east and south < lat < north
    zoom, first, second = map(int, parsed.path.removesuffix('.jpg').split('/')[-3:])
    x = int((lon + 180) / 360 * 2 ** zoom)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2 ** (zoom - 1))
    return (first, second) == ((x, y) if japan else (y, x))


def verify_evidence(entry, archive, assets):
    """Require the reviewed bytes and make sure each view covers its own pin."""
    def original(digest):
        item = archive[entry['area'], digest]
        path = evidence_path(assets, item['relativePath'])
        require(hashlib.sha256(path.read_bytes()).hexdigest() == digest, f'Changed evidence {path}')
        return item['source']

    for record in [*entry['sources'].values(), *entry['extracts'].values()]:
        require(original(record['sha256']) == record['url'], f'Changed source {record["url"]}')
    for row in entry['additions']:
        require(photo_covers(original(row['view']), row.get('sitePoint', row.get('primaryPoint', row['point'])),
                             row.get('imagery', 'Esri World Imagery')), f'Wrong view for {row["name"]}')


def side(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def intersects(a, b, c, d):
    """Include touching edges. A parking island cannot share the lot boundary."""
    for axis in (0, 1):
        if max(a[axis], b[axis]) < min(c[axis], d[axis]) or max(c[axis], d[axis]) < min(a[axis], b[axis]):
            return False
    return side(a, b, c) * side(a, b, d) <= 0 and side(c, d, a) * side(c, d, b) <= 0


def check_ring(ring):
    """Reject open, repeated, degenerate or crossing edges in traced and mapped rings."""
    require(len(ring) >= 4 and ring[0] == ring[-1]
            and len(set(map(tuple, ring[:-1]))) == len(ring) - 1, 'Invalid parking ring')
    edges = list(zip(ring, ring[1:]))
    require(any(side(*edges[0], c) for c in ring[2:-1]), 'Empty parking section')
    for i, (a, b) in enumerate(edges):
        for j, (c, d) in enumerate(edges[i + 2:], i + 2):
            if i == 0 and j == len(edges) - 1:
                continue
            require(not intersects(a, b, c, d), 'Self-intersecting parking section')


def check_boundaries(shell, holes):
    """A concave exterior can cut an island even when all its vertices are inside."""
    check_ring(shell)
    for i, hole in enumerate(holes):
        check_ring(hole)
        require(inside(shell, hole[0]), 'Invalid parking island')
        for other in [shell, *holes[:i]]:
            require(not any(intersects(a, b, c, d) for a, b in zip(hole, hole[1:])
                            for c, d in zip(other, other[1:])), 'Crossing parking island')
        for other in holes[:i]:
            require(not inside(other, hole[0]) and not inside(hole, other[0]), 'Nested parking island')


def parking_geometry(relation, outer, elements, nodes):
    """Keep disjoint sections separate. Only assign islands to a single, closed outer way."""
    members = relation['members']
    outer_ids = [m['ref'] for m in members if m['role'] == 'outer']
    inner_ids = [m['ref'] for m in members if m['role'] == 'inner']
    require(relation['type'] == 'relation' and relation['tags'].get('type') == 'multipolygon'
            and relation['tags'].get('amenity') == 'parking'
            and relation['tags'].get('access') not in ('private', 'no')
            and all(m['type'] == 'way' and m['role'] in ('outer', 'inner') for m in members)
            and outer['type'] == 'way' and outer['id'] in outer_ids
            and (not inner_ids or len(outer_ids) == 1), f'Invalid parking section {ref(relation)}')
    point, ring = geometry(outer)
    holes = []
    for way_id in inner_ids:
        way = next(el for el in elements if el['type'] == 'way' and el['id'] == way_id)
        hole = [[nodes[i]['lon'], nodes[i]['lat']] for i in way['nodes']]
        require(len(hole) >= 4 and hole[0] == hole[-1],
                f'Invalid parking island {way_id}')
        holes.append(hole)
    check_boundaries(ring, holes)
    if holes:
        # Repeat the footprint midpoint rule across the usable spans, excluding all islands.
        y = point[1]
        xs = sorted(x for part in [ring, *holes] for x in crossings(part, y))
        left, right = max(zip(xs[::2], xs[1::2]), key=lambda pair: pair[1] - pair[0])
        point = [round((left + right) / 2, 7), y]
    return point, ring, holes


def verify_geometry(entry, cache, assets, *, extra=()):
    """Compare the exact snapshot, including unnamed lots, with the reviewed geometry."""
    grouped = defaultdict(dict)
    for row in [*entry['additions'], *extra]:
        group = grouped[row['group']]
        require(row['osm'] not in group, f"Duplicate geometry at {row['osm']}")
        group[row['osm']] = row
    for group, selected in grouped.items():
        if group in entry['extracts']:
            digest = entry['extracts'][group]['sha256']
            path = evidence_path(cache, f'large-areas/{digest}.json')
            if not path.exists():
                path = evidence_path(assets, f"visitor-geography/{entry['area']}/{digest}.json")
            require(hashlib.sha256(path.read_bytes()).hexdigest() == digest, f'Changed extract {group}')
        else:
            path = evidence_path(cache, f'geo/{group}.json')
        doc = read(path)
        require('remark' not in doc, f'Incomplete extract {group}')
        # The OSM map API gives ways as node references and timestamps per object.
        nodes = {r['id']: r for r in doc['elements'] if r['type'] == 'node'} if 'osm3s' not in doc else {}
        for feature in doc['elements']:
            row = selected.pop(ref(feature), None)
            if row is None:
                continue
            if nodes and feature['type'] == 'way':
                feature['geometry'] = [nodes[n] for n in feature['nodes']]
            tags = feature.get('tags', {})
            holes = []
            if parent := row.get('parkingRelation'):
                relation = next(r for r in doc['elements'] if ref(r) == parent)
                require(row['kind'] == 'Parking', f'Invalid parking section {parent}')
                point, ring, holes = parking_geometry(relation, feature, doc['elements'], nodes)
                expected = (point, ring)
                tags = relation['tags'] | tags
            else:
                expected = geometry(feature)
            timestamp = doc.get('osm3s', {}).get('timestamp_osm_base', feature.get('timestamp'))
            require(row['osmTimestamp'] == timestamp
                    and expected == (row['point'], row.get('outline', []))
                    and holes == row.get('parkingHoles', [])
                    and (tags.get('name') or tags.get('name:en') or '') == row.get('mappedName', '')
                    and tags.get('access') not in ('private', 'no')
                    and (row.get('kind') != 'Parking' or tags.get('amenity') ==
                         ('parking_entrance' if row.get('parkingPoint') == 'entrance' else 'parking'))
                    and (row.get('parkingPoint') != 'garage' or tags.get('parking') in ('underground', 'multi-storey')),
                    f'Changed feature {row["osm"]}')
        require(not selected, f'Missing features {list(selected)}')


def pin(row, checked_on, area):
    point, ring = row.get('primaryPoint', row['point']), row.get('outline')
    precision = row['precision']
    name = row['name']
    if 'primaryPoint' in row:
        lodge = read(DATA / 'resort-lodges.json')['lodges'][area]
        require(ring and lodge['source'] == 'https://www.openstreetmap.org/' + row['osm']
                and lodge['name'] == name and lodge['coordinates'] == point, f'Changed primary lodge at {name}')
    parking_point = row.get('parkingPoint')
    if row.get('aerialPoint'):
        require(precision == 'site' and not ring and not parking_point and 'osm' not in row
                and row['imagery'] in ('GSI Japan', 'Esri World Imagery'), f'Invalid aerial pin at {name}')
    elif parking_point == 'area':
        require(precision == 'site' and row['osm'].startswith('way/' if ring else 'node/'),
                f'Invalid parking area at {name}')
        point = row.get('sitePoint', point)
    elif parking_point:
        point_source = row['osm'].startswith('node/') and not ring
        garage_way = parking_point == 'garage' and row['osm'].startswith('way/') and bool(ring)
        require(row['kind'] == 'Parking' and (point_source or garage_way) and precision == 'point'
                and parking_point in ('garage', 'entrance'), f'Invalid parking point at {name}')
    require('sitePoint' not in row or parking_point == 'area', f'Unexpected site pin at {name}')
    if parking_point or row.get('aerialPoint'):
        require(row['kind'] == 'Parking', f'Invalid parking kind at {name}')
    elif row['kind'] == 'Parking':
        require(precision == 'lot' and ring, f'Missing lot outline at {name}')
    elif precision == 'junction':
        require(row['kind'] == 'Access' and row['osm'].startswith('node/') and not ring,
                f'Invalid access junction at {name}')
    else:
        require(precision in ('site', 'building' if ring else 'point'), f'Invalid precision at {name}')
    if ring:
        require(len(ring) >= 4 and ring[0] == ring[-1] and inside(ring, point), f'Outside outline at {name}')
    require(row['observation'] and re.fullmatch('[a-f0-9]{64}', row['view']), f'Missing imagery at {name}')
    lon, lat = point
    view = f'https://www.arcgis.com/apps/mapviewer/index.html?basemap=satellite&center={lon},{lat}&level=18'
    provider = row.get('imagery', 'Esri World Imagery')
    if provider == 'GSI Japan':
        view = f'https://maps.gsi.go.jp/#17/{lat}/{lon}/&base=seamlessphoto&ls=seamlessphoto&disp=1'
    origin = ('aerialPoint',) if row.get('aerialPoint') else ('osm', 'osmTimestamp')
    item = {k: row[k] for k in ('name', 'kind', *origin, 'point', 'precision')}
    item.update(point=point, sheet=row['source'], aerial=dict(result='site' if precision == 'site' else 'aligned',
                provider=provider, url=view, checkedOn=checked_on, observation=row['observation']))
    if precision == 'lot':
        check_boundaries(ring, row.get('parkingHoles', []))
        item['outline'] = ring
    if holes := row.get('parkingHoles'):
        require(precision == 'lot' and all(not inside(h, point) for h in holes), f'Pin on island at {name}')
        item['parkingHoles'] = holes
    if parking_point:
        item['parkingPoint'] = parking_point
    return item


def expand(data, entry):
    sources = entry['sources']
    for sheet, record in sources.items():
        require(sheet not in data['sources'] and sheet.startswith('large-') and record['url'].startswith('https://')
                and re.fullmatch('[a-f0-9]{64}', record['sha256']), f'Bad source {sheet}')
        data['sources'][sheet] = record['url']
        data['sourceLabels'][sheet] = record['label']
    places = data['places']
    require([p['name'] for p in places] == [p['name'] for p in entry['existing']], 'Changed original facilities')
    for row in entry['additions']:
        require(row['source'] in sources and row.get('referenceSource', row['source']) in sources,
                f'Missing evidence for {row["name"]}')
    places.extend(pin(row, entry['checkedOn'], entry['area']) for row in entry['additions'])
    for site, row in zip(places, entry['existing'] + entry['additions'], strict=True):
        site['sector'] = row['sector']
        for tenant in row.get('tenants', []):
            require(tenant['source'] in sources, f'Missing tenant source for {tenant["name"]}')
            site.setdefault(TENANTS[tenant['kind']], []).append(tenant['name'])
            site.setdefault('tenantSheets', {})[tenant['name']] = tenant['source']
    require({s['sector'] for s in places} == set(entry['sectors'])
            and set(entry['sectors'].values()) <= {'base', 'mountain'}, 'Unassigned sector')
    osm_ids = [s['osm'] for s in places if 'osm' in s]
    require(len(set(osm_ids)) == len(osm_ids) and len(places) == len({tuple(s['point']) for s in places}),
            'Repeated location, attach services to the existing site')
    names = set()
    for site, kind, name, sheet in destinations(places):
        require(kind in KINDS and sheet in data['sources'] and key(name) not in names, f'Invalid destination {name}')
        names.add(key(name))
    for held in entry['followUp']:
        require(held['nextCheck'] and held['sources'] and set(held['sources']) <= sources.keys(), 'Missing follow-up')


def metrics(places):
    counts = Counter(s['precision'] for s in places)
    return dict(pins=len(places), destinations=sum(1 for _ in destinations(places)),
                buildings=counts['building'], points=counts['point'], lots=counts['lot'], sites=counts['site'])


def coverage(before, after):
    old, new = metrics(before), metrics(after)
    result = {}
    for field in new:
        result[field + 'Before'] = old[field]
        result[field + 'Added'] = new[field] - old[field]
        result[field] = new[field]
    return result


def counts(places):
    return Counter(kind for _, kind, _, _ in destinations(places))


def inventory(outputs):
    for area, data in sorted(outputs.items()):
        places = data['places']
        kinds = counts(places)
        yield dict(area=area, **metrics(places), junctions=sum(s['precision'] == 'junction' for s in places),
                   **{k: kinds[k] for k in KINDS})


def base_count(places, sectors):
    return len({s['sector'] for s in places if sectors[s['sector']] == 'base'})


def apply(outputs, networks, cache, assets, partial=False):
    import visitor_single_bases

    batches = [read(path) for path in sorted(FOLDER.glob('batch-*.json'))]
    reviews = [r for group in batches for r in group]
    by_id = {path.stem: data for path, data in outputs.items()}
    queue = cohort(outputs)
    if not partial:
        require(len(batches) == 4 and all(len(group) == 4 for group in batches)
                and [r['area'] for r in reviews] == [a['id'] for a in queue], 'Changed large-area queue')
    archive = evidence_index(assets, MANIFEST)
    reports = defaultdict(list)
    for index, entry in enumerate(reviews):
        area = entry['area']
        if partial and area not in by_id:
            continue
        data = by_id[area]
        verify_evidence(entry, archive, assets)
        verify_geometry(entry, cache, assets)
        before = deepcopy(data['places'])
        expand(data, entry)
        if partial:
            continue
        for old, current in zip(before, data['places']):
            old['sector'] = current['sector']
        after, sectors = data['places'], entry['sectors']
        group = 1 + index // 4
        tags = dict(batch=group, area=area)
        changes = coverage(before, after)
        scope = dict(basesBefore=base_count(before, sectors), bases=base_count(after, sectors),
                     mountainSectors=list(sectors.values()).count('mountain'))
        offsets = [round(distance(r['point'], r['comparison']), 1) for r in entry['additions'] if 'comparison' in r]
        reports['coverage'].append(dict(**tags, rank=index + 1, lifts=queue[index]['liftCount'], **changes, **scope,
                                        comparisons=len(offsets), medianOffsetM=round(median(offsets), 1) if offsets else '',
                                        categoriesBefore=len(counts(before)), categories=len(counts(after)),
                                        followUps=len(entry['followUp'])))
        for kind in KINDS:
            old, new = counts(before)[kind], counts(after)[kind]
            reports['categories'].append(dict(**tags, category=kind, before=old, added=new-old, after=new))
        for sector, level in sectors.items():
            start = [s for s in before if s['sector'] == sector]
            end = [s for s in after if s['sector'] == sector]
            kinds = counts(end)
            reports['bases'].append(dict(**tags, sector=sector, level=level, **coverage(start, end),
                                         **{k: kinds[k] for k in KINDS}))
        rows = {r['osm']: r for r in entry['additions']}
        for site, kind, name, sheet in destinations(after):
            sector = site['sector']
            reports['destinations'].append(dict(**tags, sector=sector, level=sectors[sector], kind=kind, name=name,
                added=int(sheet in entry['sources']), host=site['name'] if name != site['name'] else '',
                precision=site['precision'], osm=site['osm'], source=data['sources'][sheet]))
        for site in after:
            row = rows.get(site['osm'], {})
            point, view = site['point'], site['aerial']
            ring, comparison = row.get('outline'), row.get('comparison')
            lifts = networks[area]['lifts']
            # A station can be at either end. This is a network cross-check, not an accuracy estimate.
            ends = ((distance(point, lift['path'][end]), lift['name'], label)
                    for lift in lifts for end, label in ((0, 'start'), (-1, 'end')))
            nearest = min(ends, default=None) if site['kind'] == 'Access' else None
            check = site.get('positionCheck', {})
            reports['locations'].append(dict(**tags, sector=site['sector'], name=site['name'], kind=site['kind'],
                added=int(bool(row)), precision=site['precision'], lon=point[0], lat=point[1], osm=site['osm'],
                marginM=signed_margin(point, ring) if ring else '',
                referenceLon=comparison[0] if comparison else '', referenceLat=comparison[1] if comparison else '',
                referenceM=round(distance(point, comparison), 1) if comparison else '',
                referenceSource=data['sources'][row.get('referenceSource', site['sheet'])] if comparison else '',
                nearestLift=nearest[1] if nearest else '', endpoint=nearest[2] if nearest else '',
                liftEndpointM=round(nearest[0], 1) if nearest else '',
                imagery=view['result'], positionReview=check.get('outcome', ''),
                checkedOn=check.get('checkedOn', view.get('checkedOn', data['checkedOn'])),
                observation=check.get('note', view.get('observation', '')), source=data['sources'][site['sheet']],
                aerial=check.get('view', view)['url'], viewSha256=row.get('view', '')))
        for held in entry['followUp']:
            reports['followups'].append(dict(**tags, target=held['target'], nextCheck=held['nextCheck'],
                sources=' | '.join(data['sources'][sheet] for sheet in held['sources'])))
    sectors_by_area = {r['area']: r['sectors'] for r in reviews}
    if partial:
        return visitor_single_bases.apply(by_id, cache, assets, sectors_by_area, None)
    single_bases = {(r['area'], r['sector']) for r in reports['bases']
                    if r['level'] == 'base' and r['destinations'] == 1}
    reports['single-destination-bases'] = [r for r in reports['destinations']
                                           if (r['area'], r['sector']) in single_bases]
    for number in range(1, 1 + len(batches)):
        group = [r for r in reports['coverage'] if r['batch'] == number]
        comparisons = [r['referenceM'] for r in reports['locations'] if r['batch'] == number and r['referenceM'] != '']
        totals = {k: sum(r[k] for r in group) for k in (*changes, *scope, 'followUps')}
        reports['batches'].append(dict(batch=number, areas=len(group), **totals,
            comparisons=len(comparisons), medianOffsetM=round(median(comparisons), 1) if comparisons else ''))
    reports['current'] = list(inventory(by_id))
    previous = [('large-areas/' + name, rows) for name, rows in reports.items()]
    return previous + visitor_single_bases.apply(by_id, cache, assets, sectors_by_area,
                                                  reports['single-destination-bases'])
