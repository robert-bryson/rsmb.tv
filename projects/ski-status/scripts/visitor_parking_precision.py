"""Recheck parking geometry after the area survey. Preserve the original inventory and reference targets."""
import hashlib
import re
from collections import Counter
from statistics import median
from urllib.parse import parse_qs, urlsplit

from visitor_area_parking import APPROACH_PREFIX, FOLDER as SURVEY, PREFIX, sample
from visitor_catalog_review import signed_margin
from visitor_expansion import live_view
from visitor_facilities import (AUDIT, DATA, distance, evidence_index, evidence_path, exterior, inside, photo_point,
                                read, ref, require, rows)
from visitor_large_areas import check_boundaries, check_ring, inventory, photo_covers

FOLDER = AUDIT / 'parking-precision'


def queue():
    # The survey already orders areas by descending acreage, then lifts for areas without acreage.
    return [r for r in rows(SURVEY / 'locations.csv')
            if r['precision'] in ('area', 'site') or float(r['offsetM'] or 0) >= 20]


def ring(elements, ids):
    require(len(ids) >= 4 and ids[0] == ids[-1] and len(set(ids[:-1])) == len(ids) - 1,
            'Invalid parking ring')
    return [[elements[f'node/{n}'][axis] for axis in ('lon', 'lat')] for n in ids]


def outline(elements, feature, point):
    """Join split ways by their node IDs, retaining islands and rejecting ambiguous exteriors."""
    el = elements[feature]
    tags = el['tags']
    require(tags.get('amenity') == 'parking' and tags.get('access') not in ('private', 'no')
            and tags.get('parking') not in ('underground', 'multi-storey'), f'Invalid surface parking {feature}')
    if el['type'] == 'way':
        outer, inner = [el], []
    else:
        require(el['type'] == 'relation' and tags.get('type') == 'multipolygon'
                and all(m['type'] == 'way' and m['role'] in ('outer', 'inner') for m in el['members']),
                f'Invalid lot relation {feature}')
        outer, inner = ([elements[f"way/{m['ref']}"] for m in el['members'] if m['role'] == role]
                        for role in ('outer', 'inner'))
    if len(outer) > 1 and all(w['nodes'][0] == w['nodes'][-1] for w in outer):
        sections = [ring(elements, w['nodes']) for w in outer]
        matches = [s for s in sections if inside(s, point)]
        require(len(matches) == 1 and not inner, f'Ambiguous lot section {feature}')
        check_ring(matches[0])
        return matches[0], []
    nodes = exterior(dict(type='relation', members=[
        dict(type='way', role='outer', geometry=w['nodes']) for w in outer]))
    shell = ring(elements, nodes)
    holes = [ring(elements, w['nodes']) for w in inner]
    check_boundaries(shell, holes)
    return shell, holes


def clearance(point, shell, holes):
    return min([signed_margin(point, shell)] + [-signed_margin(point, hole) for hole in holes])


def image_point(view, pixel):
    if view['provider'] == 'USDA NAIP':
        return photo_point(view, pixel)
    return sample(view['url'], pixel)


def image_link(view, point):
    """Keep the original geographic crop in the archive and link the marker to its actual imagery."""
    code, url = view['provider'], view['url']
    if code == 'USDA NAIP':
        west, south, east, north = map(float, url.split('/bbox/')[1].split('/')[0].split(','))
        photo_point(view, [450, 450])
        # Some NAIP item IDs have a processing date after the flight date.
        item = parse_qs(urlsplit(url).query)['item'][0]
        dates = re.search(r'_(\d{8})(?:_\d{8})?$', item)
        require(west < point[0] < east and south < point[1] < north
                and dates and dates[1] == view['captured'].replace('-', ''),
                'Wrong NAIP frame or date')
        return dict(provider=code, url=url, captured=view['captured'])
    if code == 'Esri World Imagery':
        require(photo_covers(url, point, code), 'Wrong aerial export')
        return live_view('ES', point, 18, {})
    if code == 'GSI Japan':
        require(photo_covers(url, point, code), 'Wrong Japanese orthophoto')
        return live_view('JP', point, view['zoom'], {})
    if code == 'Ontario Imagery':
        return live_view('ON', point, '', {'ON': url})
    link = live_view(view['code'], point, view['zoom'], {})
    require(link['url'] == url and link['provider'] == code, 'Wrong orthophoto tile')
    return link


def checked(record, area, files, assets):
    item = files[area, record['sha256']]
    path = evidence_path(assets, item['relativePath'])
    require(item['source'] == record['url'] and path.stat().st_size == item['byteCount']
            and hashlib.sha256(path.read_bytes()).hexdigest() == record['sha256'], f'Changed evidence at {area}')
    return path


def garage_approach(data, pin, case, elements, guide, files, assets):
    """Verify the garage independently of the road waypoint. Keep the two targets searchable."""
    area, link = case['area'], case['approach']
    lon, lat = link['garageReference']
    require(guide and f'to={lat:.8f},{lon:.8f}' in guide.read_text() and distance(pin['point'], [lon, lat]) < 10,
            'Garage directory target changed')
    garage, road, drive, node = (elements[link[key]] for key in ('building', 'road', 'drive', 'node'))
    point = [node['lon'], node['lat']]
    require(garage['tags'].get('parking') == 'multi-storey' and inside(ring(elements, garage['nodes']), pin['point'])
            and node['id'] in road['nodes'] and road['tags'].get('highway')
            and drive['tags'].get('highway') == 'service' and drive['nodes'][0] == node['id']
            and all(w['tags'].get('access') not in ('private', 'no') for w in (road, drive))
            and link['point'] == point and pin['parkingPoint'] == 'garage', 'Invalid garage approach')
    if link.get('door'):
        door = elements[link['door']]
        require(drive['nodes'][-1] == door['id'] and door['id'] in garage['nodes']
                and door['tags']['amenity'] == 'parking_entrance', 'Drive does not reach garage')
    else:
        require(node['id'] in garage['nodes'] and road['nodes'][-1] == node['id']
                and road['tags'].get('oneway') == 'yes' and drive['tags'].get('service') == 'parking_aisle',
                'Missing inbound aisle connection')
    view = link['view']
    checked(view, area, files, assets)
    sheet = APPROACH_PREFIX + str(node['id'])
    require(sheet not in data['sources'] and all(p.get('osm') != ref(node) and p['name'] != link['name']
            for p in data['places']), 'Duplicate garage approach')
    data['sources'][sheet] = 'https://www.openstreetmap.org/' + ref(node)
    data['sourceLabels'][sheet] = 'Road connection to the parking garage'
    pin['parkingAccess'] = dict(checkedOn=case['checkedOn'], note=link['note'], target=link['name'],
                                source=data['sources'][pin['sheet']])
    data['places'].append(dict(name=link['name'], sector=pin['sector'], kind='Access', precision='junction',
        osm=ref(node), osmTimestamp=node['timestamp'], point=point, sheet=sheet,
        aerial=dict(**image_link(view, point), checkedOn=case['checkedOn'], result='aligned',
                    observation=link['observation'])))


def revise(data, old, case, files, assets):
    area = old['area']
    pin, = [p for p in data['places'] if p['sheet'].startswith(PREFIX) and p['name'] == old['name']]
    origin = pin['point']
    require(pin['kind'] == 'Parking' and origin == [float(old['lon']), float(old['lat'])]
            and pin.get('parkingPoint', pin['precision']) == old['precision']
            and old['source'] == data['sources'][pin['sheet']], f'Changed initial parking at {area}')
    view = case['view']
    checked(view, area, files, assets)
    require(view['sha256'] != old['viewSha256'] and case['observation'], f'Missing second view at {area}')
    guide = checked(case['guide'], area, files, assets) if case.get('guide') else None
    if case.get('plan'):
        checked(case['plan'], area, files, assets)
    elements = {}
    if case.get('extract'):
        doc = read(checked(case['extract'], area, files, assets))
        elements = {ref(t): t for t in doc['elements']}
    if case.get('referenceBuilding'):
        building = elements[case['referenceBuilding']]
        footprint = ring(elements, building['nodes'])
        require(building['tags'].get('building') == 'service' and inside(
            footprint, [float(old['referenceLon']), float(old['referenceLat'])]), 'Changed reference building')
    for other in case.get('additionalViews', []):
        checked(other, area, files, assets)
        image_link(other, origin)
    point = image_point(view, case['pixel']) if 'pixel' in case else origin
    method = case['method']
    require(method in ('mapped', 'section', 'retain', 'site', 'garage') and distance(origin, point) < 400,
            f'Invalid review at {area}')
    if method == 'mapped':
        feature = case['feature']
        shell, holes = outline(elements, feature, point)
        require(not any(p is not pin and p.get('osm') == feature for p in data['places']), 'Duplicate feature')
        pin.pop('aerialPoint', None)
        pin.pop('parkingPoint', None)
        pin.update(osm=feature, osmTimestamp=elements[feature]['timestamp'], outline=shell, precision='lot')
        if holes:
            pin['parkingHoles'] = holes
    elif method == 'section':
        require(old['precision'] in ('area', 'site') and view['provider'] == 'USDA NAIP',
                'Parking section needs a dated orthophoto')
        shell = [photo_point(view, pixel) for pixel in case['boundary']]
        check_ring(shell)
        for key in ('osm', 'osmTimestamp', 'parkingPoint'):
            pin.pop(key, None)
        pin.update(aerialPoint=True, outline=shell, precision='lot')
    elif method == 'garage':
        require(guide and old['precision'] in ('site', 'area'), 'Missing garage evidence')
        if building_id := case.get('garageBuilding') or case.get('approach', {}).get('building'):
            # Keep multi-use buildings as points, even when the full footprint is available.
            building = elements[building_id]
            tags = building['tags']
            require(pin.get('aerialPoint') and tags.get('building') and inside(ring(elements, building['nodes']), point),
                    'Point outside garage building')
            if case.get('approach'):
                capacity = tags.get('capacity', '')
                require(capacity.isdigit() and int(capacity) > 0 and capacity in guide.read_text(),
                        'Unconfirmed garage capacity')
            else:
                require(tags.get('building:levels') == case.get('levels') and case.get('levels')
                        and case.get('floorSign') and case['floorSign'] in guide.read_text()
                        and case.get('plan'), 'Missing operator confirmation of parking floors')
            pin.pop('aerialPoint')
            pin.update(osm=ref(building), osmTimestamp=building['timestamp'])
        else:
            marker = elements[pin['osm']]
            require(marker['type'] == 'node' and marker['tags']['amenity'] == 'parking'
                    and [marker['lon'], marker['lat']] == point and case.get('guide')
                    and pin.get('parkingPoint') == 'area', 'Unverified garage point')
        pin.update(precision='point', parkingPoint='garage')
    elif method == 'site':
        require(old['precision'] in ('area', 'site') and case.get('nextCheck'), 'Missing winter limits')
        if case.get('outsideFeature'):
            shell, holes = outline(elements, pin['osm'], origin)
            require(clearance(origin, shell, holes) > 0 and clearance(point, shell, holes) < 0,
                    'Expected a separate parking area')
            for key in ('osm', 'osmTimestamp', 'parkingPoint'):
                pin.pop(key, None)
            pin['aerialPoint'] = True
    else:
        require(origin == point and old['precision'] in ('lot', 'garage'), 'Invalid retained location')
    if pin.get('osm') and 'osmTimestamp' not in data:
        data.update(osmTimestamp=pin['osmTimestamp'], attribution='© OpenStreetMap contributors',
                    license='https://opendatacommons.org/licenses/odbl/1-0/')
    if not any(p.get('osm') for p in data['places']):
        for key in ('osmTimestamp', 'attribution', 'license'):
            data.pop(key, None)
    require(not any(distance(p['point'], point) < 1 for p in data['places'] if p is not pin), 'Duplicate pin')
    if 'outline' in pin:
        require(clearance(point, pin['outline'], pin.get('parkingHoles', [])) > 0, f'Pin outside parking at {area}')
    pin['point'] = point
    pin['aerial'] = dict(**image_link(view, point), checkedOn=case['checkedOn'], observation=case['observation'],
                         result='site' if pin['precision'] == 'site' else 'aligned')
    if case.get('guide'):
        pin['aerial']['support'] = case['guide']['url']
    if case.get('approach'):
        garage_approach(data, pin, case, elements, guide, files, assets)
    return pin


def result(old, case, pin, batch):
    start = [float(old['lon']), float(old['lat'])]
    end = pin['point']
    shape, holes = pin.get('outline'), pin.get('parkingHoles', [])
    comparison = [float(old['referenceLon']), float(old['referenceLat'])] if old['referenceType'] else None
    return dict(batch=batch, area=old['area'], sector=pin['sector'], name=pin['name'], checkedOn=case['checkedOn'],
                before=old['precision'], after=pin.get('parkingPoint', pin['precision']), method=case['method'],
                oldLon=start[0], oldLat=start[1], lon=end[0], lat=end[1], movedM=round(distance(start, end), 1),
                oldMarginM=clearance(start, shape, holes) if shape else '',
                marginM=clearance(end, shape, holes) if shape else '',
                referenceType=old['referenceType'], referenceLon=old['referenceLon'], referenceLat=old['referenceLat'],
                priorOffsetM=old['offsetM'],
                offsetM=round(distance(end, comparison), 1) if comparison else '',
                referenceMarginM=clearance(comparison, shape, holes) if comparison and shape else '',
                priorReferenceNote=old['referenceNote'], referenceSource=old['referenceSource'],
                observation=case['observation'], nextCheck=case.get('nextCheck', ''),
                osm=pin.get('osm', ''), source=old['source'], additionalGuide=case.get('guide', {}).get('url', ''),
                provider=case['view']['provider'], captured=case['view'].get('captured', ''),
                aerial=case['view']['url'], originalAerial=old['aerial'], sha256=case['view']['sha256'],
                otherViews=' | '.join(v['url'] for v in case.get('additionalViews', [])),
                plan=case.get('plan', {}).get('url', ''))


def apply(outputs, assets, partial=False):
    pending = queue()
    batches = sorted(FOLDER.glob('batch-*.json'))
    locations, totals, approaches = [], [], []
    for number, path in enumerate(batches, 1):
        group = read(path)
        files = evidence_index(assets, group['manifest'])
        selected = pending[:10]
        require(len(group['reviews']) == len(selected) and selected, 'Changed parking review batch')
        del pending[:10]
        for old, case in zip(selected, group['reviews']):
            area = old['area']
            require((case['area'], case['name']) == (area, old['name']), 'Changed parking queue')
            if partial and area not in outputs:
                continue
            pin = revise(outputs[area], old, case, files, assets)
            locations.append(result(old, case, pin, number))
            if link := case.get('approach'):
                original = [float(old['referenceLon']), float(old['referenceLat'])]
                reference = link['garageReference']
                approaches.append(dict(area=area, garage=pin['name'], approach=link['name'],
                    lon=link['point'][0], lat=link['point'][1], originalTarget=old['referenceType'],
                    originalOffsetM=old['offsetM'], approachToOriginalM=round(distance(link['point'], original), 1),
                    garageReferenceLon=reference[0], garageReferenceLat=reference[1],
                    garageOffsetM=round(distance(pin['point'], reference), 1), garageSource=case['guide']['url'],
                    originalSource=old['referenceSource'], road=link['road'], drive=link['drive'], node=link['node'],
                    aerial=link['view']['url'], observation=link['observation']))
        if not partial:
            current = [r for r in locations if r['batch'] == number]
            methods = Counter(r['method'] for r in current)
            margins = [r['marginM'] for r in current if r['after'] == 'lot']
            totals.append(dict(batch=number, areas=len(current), moved=sum(r['movedM'] > 0 for r in current),
                mappedLots=methods['mapped'], tracedSections=methods['section'], garages=methods['garage'],
                retained=methods['retain'], approximate=methods['site'], cumulativeReviewed=len(locations),
                cumulativeMoved=sum(r['movedM'] > 0 for r in locations),
                approaches=sum('approach' in case for case in group['reviews']),
                minMarginM=min(margins, default=''), medianMarginM=round(median(margins), 1) if margins else '',
                remainingApproximate=sum(r['method'] == 'site' for r in locations)
                                     + sum(r['precision'] in ('site', 'area') for r in pending)))
    if partial:
        return []
    require(not pending, 'Incomplete parking review')
    catalog = {r['id']: r for r in read(DATA / 'areas.json')}
    followups = []
    for r in locations:
        if r['nextCheck']:
            resort = catalog[r['area']]
            followups.append(dict(batch=r['batch'], area=r['area'], resort=resort['name'],
                acres=resort.get('acres', ''), sector=r['sector'], name=r['name'],
                check='winter limits' if r['method'] == 'site' else 'access terms',
                lon=r['lon'], lat=r['lat'], movedM=r['movedM'], nextCheck=r['nextCheck'],
                source=r['source'], aerial=r['aerial']))
    return [(FOLDER.name + '/' + name, records) for name, records in
            [('locations', locations), ('batches', totals), ('approaches', approaches),
             ('followups', followups), ('current', list(inventory(outputs)))]]
