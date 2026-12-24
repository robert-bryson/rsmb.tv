"""Reproduce the pre-review visitor queue and roof picks without changing aerial grades."""
from collections import Counter

from visitor_expansion import measure, statistics
from visitor_facilities import PLACES, geometry, inside, inventory, osm, photo_point, require
from visitor_precision import line_distance


def catalog_checks(outputs, expansion, anchors, features, closeups, lodges):
    parking, roofs, leads = [], [], []
    counts = Counter()
    for area in inventory(include_pilot=True):
        catalog = expansion.areas[area]
        acres = catalog.get('acres', '') if catalog.get('skiing', 'downhill') in ('downhill', 'both') else ''
        data = outputs[PLACES / (area + '.json')]
        pick = expansion.picks.get(area)
        primary_point = None
        offset = outside = ''
        if pick:
            main, = (r for r in expansion.review[area] if r['primary'] == '1')
            photo = expansion.photos[main['view']]
            primary_point = lodges[area]['coordinates']
            offset = measure(pick, photo, primary_point)
            ident = osm(lodges[area]['source'])
            feature = anchors.get(ident) or features.get(area, {}).get(ident) or closeups.get(area, {}).get(ident)
            shape = geometry(feature) if feature and offset != '' else None
            pin_inside = pick_inside = ''
            if shape and shape[1]:
                ring = shape[1]
                pixel = photo_point(photo, [int(pick['x']), int(pick['y'])])
                pin_inside = 'yes' if inside(ring, primary_point) else 'no'
                pick_inside = 'yes' if inside(ring, pixel) else 'no'
                if pick_inside == 'no':
                    outside = line_distance(pixel, ring)
            roofs.append(dict(area=area, acres=acres, name=lodges[area]['name'], lon=primary_point[0], lat=primary_point[1],
                              captured=photo['captured'], x=pick['x'], y=pick['y'], roofOffsetM=offset,
                              sample=pick['excluded'] or 'measured', feature=ident or '', pinInside=pin_inside,
                              pickInside=pick_inside, pickOutsideM=outside, aerial=photo['url']))
        for pin in data['places']:
            image = pin.get('aerial') or data['imagery']
            result = image.get('result', '')
            counts['pins'] += 1
            counts['dated'] += int(bool(image.get('captured')))
            row = dict(area=area, acres=acres, name=pin['name'], kind=pin['kind'], feature=pin.get('osm', ''),
                       lon=pin['point'][0], lat=pin['point'][1], result=result, precision=pin['precision'],
                       provider=image['provider'], captured=image.get('captured', ''),
                       aerial=image['url'], source=data['sources'][pin['sheet']])
            flags = [result] if result in ('site', 'edge') else []
            margin = ''
            if pin['kind'] == 'Parking':
                ring = pin.get('outline')
                if ring:
                    require(ring[0] == ring[-1] and inside(ring, pin['point']), f'Parking pin outside lot at {area}')
                    margin = line_distance(pin['point'], ring)
                    if margin < 5:
                        flags.append('under 5 m from boundary')
                else:
                    require(pin['precision'] == 'site', f'Missing parking outline at {area}')
                    flags.append('no outline')
                parking.append(dict(**row, inside='yes' if ring else '', marginM=margin))
            roof = offset if pin['point'] == primary_point else ''
            if roof != '' and roof > 15:
                flags.append('over 15 m from roof pick')
            if roof != '' and outside != '' and outside > 5:
                flags.append('roof pick over 5 m outside footprint')
            if flags:
                leads.append(dict(**row, marginM=margin, roofOffsetM=roof, reasons=' | '.join(flags)))
    print('Pre-review pins', dict(counts), 'parking', len(parking), 'prior roof picks', statistics(roofs))
    return [('field-review/' + name, table) for name, table in
            [('parking', parking), ('roofs', roofs), ('audit-priorities', leads)]]
