"""Replay winter access decisions after freezing the parking inventory and garage positions."""
import xml.etree.ElementTree as ET
from collections import defaultdict

import visitor_base_parking as parking
from visitor_facilities import (AUDIT, DATA, distance, evidence_index, evidence_path, geometry,
                                inside, photo_bounds, read, ref, require)
from visitor_large_areas import KINDS, counts, coverage, inventory, photo_covers, pin, verify_evidence

FOLDER = AUDIT / 'parking-access'


def approach(entry, garage, elements, original, previous):
    """Use the first driveway node shared with the road. Never assign an entry lane from an aerial."""
    j = entry['junction']
    node = elements[f'node/{j["node"]}']
    road, drive = (elements[f'way/{j[key]}'] for key in ('road', 'drive'))
    point = geometry(node)[0]
    require(point == j['point'] and node['id'] in road['nodes'] and node['id'] == drive['nodes'][0]
            and road['tags'].get('highway') and drive['tags']['highway'] == 'service'
            and 'amenity' not in node.get('tags', {}), 'Changed parking junction')
    footprint = elements[garage['osm']]['nodes']
    if 'bridge' in j:
        bridge = elements[f'way/{j["bridge"]}']
        require(bridge['tags']['bridge'] == 'yes' and bridge['tags']['highway'] == 'service'
                and drive['nodes'][-1] == bridge['nodes'][0]
                and inside(previous['outline'], geometry(elements[f'node/{bridge["nodes"][-1]}'])[0]),
                'Bridge no longer connects to the garage')
    else:
        require(drive['tags']['service'] == 'driveway' and drive['nodes'][-1] in road['nodes']
                and len(set(footprint).intersection(drive['nodes'])) == 2, 'Changed deck driveway')
    sources = entry['sources']
    reference = j['reference']
    source = original('reference')
    if source.suffix == '.gpx':
        start = ET.parse(source).find('.//{*}trkpt')
        require(start is not None and [float(start.get(key)) for key in ('lon', 'lat')] == reference,
                'Changed winter track start')
    elif source.suffix == '.html':
        lon, lat = reference
        require(f'!3d{lat}!4d{lon}' in source.read_text(), 'Changed garage listing')
    else:
        raise ValueError('Unsupported junction reference')
    require(distance(point, reference) < 10 and photo_covers(sources['aerial']['url'], point, 'Esri World Imagery'),
            'Unsupported parking approach')
    return dict(name=entry['target'], kind='Access', precision='junction', point=point, osm=ref(node),
                osmTimestamp=node['timestamp'], source='large-parking-access-' + str(node['id']),
                observation=j['observation'], view=sources['aerial']['sha256'])


def restricted_site(candidate, elements, works):
    """Locate the former upper lot and lower apron for review only."""
    way = elements[f'way/{candidate["way"]}']
    nodes = [elements[f'node/{n}'] for n in way['nodes']]
    require(works['tags'].get('landuse') == 'construction', 'Recheck station roadworks')
    boundary = [geometry(elements[f'node/{n}'])[0] for n in works['nodes']]
    require(any(inside(boundary, geometry(node)[0]) for node in nodes), 'Recheck construction overlap')
    if way['tags'].get('construction:amenity') == 'parking':
        return geometry(way | dict(geometry=nodes))[0], 'former lot'
    require(way['tags'].get('motor_vehicle') == 'no', 'Recheck motor access')
    return geometry(nodes[-1])[0], 'track end'


def review(data, entry, archive, assets, previous, reports):
    area, sector = entry['area'], entry['sector']
    places = data['places']
    before = [p for p in places if p['sector'] == sector]
    hosts = [p for p in before if p['name'] in entry['hosts']]
    require(hosts and [p['name'] for p in hosts] == entry['hosts'] and entry['review'] and entry['nextCheck']
            and entry['note'] and entry['decision'] in ('private', 'valet', 'restricted', 'approach'),
            f'Incomplete access decision at {sector}')
    sources = entry['sources']
    verify_evidence(entry | dict(extracts={}, additions=[]), archive, assets)

    def original(key):
        return evidence_path(assets, archive[area, sources[key]['sha256']]['relativePath'])

    tags = dict(area=area, sector=sector, checkedOn=entry['checkedOn'])
    elements = {ref(e): e for e in read(original('map'))['elements']} if 'map' in sources else {}
    if entry['decision'] == 'approach':
        garage, = hosts
        require(previous and garage.get('parkingPoint') == 'garage' and garage['point'] == previous['point']
                and garage['osm'] == previous['osm'] and data['sources'][garage['sheet']] == sources['parking']['url'],
                'Changed garage position or source')
        row = approach(entry, garage, elements, original, previous)
        site = pin(row, entry['checkedOn'], area)
        site['sector'] = sector
        require(site['sheet'] not in data['sources'] and all(p.get('osm') != site['osm'] for p in places),
                'Duplicate parking approach')
        data['sources'][site['sheet']] = sources.get('winter', sources['access'])['url']
        data['sourceLabels'][site['sheet']] = 'Vehicle approach to ' + garage['name']
        places.append(site)
        point, reference, operator = site['point'], entry['junction']['reference'], previous['comparison']
        reports['positions'].append(dict(**tags, name=site['name'], osm=site['osm'], lon=point[0], lat=point[1],
            entryLane='unverified', garage=garage['name'], garageToJunctionM=round(distance(garage['point'], point), 1),
            directoryLon=operator[0], directoryLat=operator[1], directorySource=sources['parking']['url'],
            garageToDirectoryM=round(distance(garage['point'], operator), 1),
            junctionToDirectoryM=round(distance(point, operator), 1), reference=entry['junction']['referenceType'],
            referenceLon=reference[0], referenceLat=reference[1], junctionToReferenceM=round(distance(point, reference), 1),
            referenceSource=sources['reference']['url'], aerial=sources['aerial']['url']))
    else:
        require(not previous and not counts(before)['Parking'] and 'junction' not in entry
                and len([p for p in places if p['kind'] == 'Parking' and p['name'] == entry['target']]) == 1,
                f'Invalid alternative at {sector}')
        if entry['decision'] == 'restricted':
            for candidate in entry['candidates']:
                point, precision = restricted_site(candidate, elements, elements[entry['worksArea']])
                require(photo_covers(sources['aerial']['url'], point, 'Esri World Imagery')
                        and all(p.get('osm') != f'way/{candidate["way"]}' for p in places), 'Invalid withheld site')
                reports['restricted'].append(dict(**tags, **candidate, precision=precision, lon=point[0], lat=point[1],
                    worksArea=entry['worksArea'], stationGuide=sources['access']['url'], works=sources['excavation']['url']))
        else:
            aerial = hosts[0]['aerial']
            west, south, east, north = photo_bounds(aerial)
            lon, lat = hosts[0]['point']
            require(west < lon < east and south < lat < north and aerial['url'] == sources['aerial']['url'],
                    'Changed lodge aerial')
    for host in hosts:
        require('parkingAccess' not in host, 'Duplicate parking decision')
        host['parkingAccess'] = dict(checkedOn=entry['checkedOn'], note=entry['note'], target=entry['target'],
                                     source=sources['access']['url'])
    after = [p for p in places if p['sector'] == sector]
    totals = counts(after)
    require(totals['Parking'] == counts(before)['Parking'], 'Access changed parking inventory')
    reports['bases'].append(dict(**tags, decision=entry['decision'], **coverage(before, after),
        junctionsAdded=sum(p['precision'] == 'junction' for p in after) - sum(p['precision'] == 'junction' for p in before),
        **{kind: totals[kind] for kind in KINDS}, target=entry['target'], review=entry['review'],
        nextCheck=entry['nextCheck'], sources=' | '.join(s['url'] for s in sources.values())))


def apply(outputs, assets, sectors, partial):
    batch = read(FOLDER / 'batch-01.json')
    archive = evidence_index(assets, batch['manifest'])
    # The two requested garages are the only prior comparisons over 50 m.
    garages = {(b['area'], b['sector']): p for path in sorted(parking.FOLDER.glob('batch-*.json'))
               for b in read(path)['bases'] for p in b['additions'] if p.get('parkingPoint') == 'garage'
               and 'comparison' in p and distance(p['point'], p['comparison']) > 50}
    if not partial:
        catalog = {r['id']: r for r in read(DATA / 'areas.json')}
        queue = list(parking.parking_queue(outputs, sectors, catalog)) + list(garages)
        queue.sort(key=lambda pair: (-(catalog[pair[0]].get('acres') or 0), pair[0]))
        require(queue == [(r['area'], r['sector']) for r in batch['bases']], 'Changed parking access queue')
    reports = defaultdict(list)
    for entry in batch['bases']:
        area, sector = entry['area'], entry['sector']
        if partial and area not in outputs:
            continue
        require(sectors[area][sector] == 'base', 'Not a base area')
        review(outputs[area], entry, archive, assets, garages.get((area, sector)), reports)
    if partial:
        return []
    reports['current'] = list(inventory(outputs))
    reports['sectors'] = list(parking.sector_inventory(outputs, sectors, junctions=True))
    return [(FOLDER.name + '/' + name, rows) for name, rows in reports.items()]
