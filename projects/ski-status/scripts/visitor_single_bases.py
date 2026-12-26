"""Replay the successive reviews of bases with one and two visitor destinations."""
from collections import defaultdict
from copy import deepcopy
from statistics import median

from visitor_facilities import AUDIT, distance, evidence_index, inside, read, require
from visitor_large_areas import (KINDS, counts, coverage, destinations, expand, inventory, metrics,
                                 signed_margin, verify_evidence, verify_geometry)

FOLDER = AUDIT / 'single-bases'
PAIRS = AUDIT / 'two-destinations'


def review_base(data, entry, sectors, size=1):
    original = entry['original']
    sector = original['sector']
    hosts = [p for p in data['places'] if p['sector'] == sector]
    if size == 2:
        require([(h['name'], h['osm']) for h in entry['hosts']] == [(p['name'], p['osm']) for p in hosts],
                f'Changed pair at {sector}')
    require(sectors.get(sector) == 'base' and metrics(hosts)['destinations'] == size
            and hosts[0]['osm'] == original['osm'] and hosts[0]['name'] == original['name'],
            f'Changed base at {sector}')
    require((entry['additions'] or original.get('tenants') or any(h.get('tenants') for h in entry.get('hosts', [])))
            and all(row['sector'] == sector for row in entry['additions'])
            and all(sheet.startswith('large-base-' if size == 1 else 'large-pair-') for sheet in entry['sources']),
            f'Unrelated additions at {sector}')
    if outline := entry.get('hostFootprint'):
        require(inside(outline['outline'], hosts[0]['point']), f'Outside host at {sector}')
    additions = {host['osm']: host['tenants'] for host in [original, *entry.get('hosts', [])] if host.get('tenants')}
    existing = [dict(name=p['name'], sector=p['sector'], tenants=additions.get(p['osm'], [])) for p in data['places']]
    before = deepcopy(hosts)
    expand(data, dict(entry, existing=existing, sectors=sectors))
    after = [p for p in data['places'] if p['sector'] == sector]
    return before, after


def report_base(reports, tags, entry, data, before, after):
    additions = {p['osm']: p for p in entry['additions']}
    footprints = {k: p['outline'] for k, p in additions.items() if 'outline' in p}
    if host := entry.get('hostFootprint'):
        footprints[before[0]['osm']] = host['outline']
    original, updated = counts(before), counts(after)
    offsets = []
    by_id = {p['osm']: p for p in after}
    for ref in entry['comparisons']:
        require(ref['osm'] in by_id and ref['source'] in entry['sources'], 'Unrelated waypoint')
        site = by_id[ref['osm']]
        target = ref.get('destination', site['name'])
        require(target in {name for _, _, name, _ in destinations([site])},
                f'Unrelated waypoint for {site["name"]}')
        ring = footprints.get(site['osm'])
        lon, lat = ref['point']
        separation = round(distance(site['point'], ref['point']), 1)
        offsets.append(separation)
        reports['comparisons'].append(dict(**tags, name=site['name'], osm=site['osm'],
            pinAdded=int(site['osm'] in additions), referenceFor=target,
            pinLon=site['point'][0], pinLat=site['point'][1], referenceLon=lon, referenceLat=lat,
            offsetM=separation, referenceMarginM=signed_margin(ref['point'], ring) if ring else '',
            source=data['sources'][ref['source']]))
    delta = coverage(before, after)
    reports['bases'].append(dict(**tags, original=' | '.join(name for _, _, name, _ in destinations(before)), **delta,
        sharedAdded=delta['destinationsAdded'] - delta['pinsAdded'],
        categoriesBefore=len(original), categories=len(updated), **{k: updated[k] for k in KINDS},
        comparisons=len(offsets), medianOffsetM=round(median(offsets), 1) if offsets else '',
        followUps=len(entry['followUp'])))
    for kind in KINDS:
        reports['categories'].append(dict(**tags, category=kind, before=original[kind],
            added=updated[kind] - original[kind], after=updated[kind]))
    for site, kind, name, sheet in destinations(after):
        reports['destinations'].append(dict(**tags, kind=kind, name=name, added=int(sheet in entry['sources']),
            host=site['name'] if name != site['name'] else '', precision=site['precision'],
            osm=site['osm'], source=data['sources'][sheet]))
    for site in after:
        row, view = additions.get(site['osm'], {}), site['aerial']
        ring, point = footprints.get(site['osm']), site['point']
        outline = row if row else entry.get('hostFootprint', {})
        reports['locations'].append(dict(**tags, name=site['name'], kind=site['kind'], added=int(bool(row)),
            precision=site['precision'], lon=point[0], lat=point[1], osm=site['osm'],
            footprint=outline['osm'] if ring else '',
            marginM=signed_margin(point, ring) if ring else '', imagery=view['result'],
            checkedOn=view.get('checkedOn', data['checkedOn']), observation=view.get('observation', ''),
            source=data['sources'][site['sheet']], aerial=view['url'], viewSha256=row.get('view', '')))
    if 'hosts' in entry:
        parking = [site for site in after if site['kind'] == 'Parking']
        reports['parking'].append(dict(**tags, before=original['Parking'], added=updated['Parking'] - original['Parking'],
            after=len(parking), outlines=sum('outline' in site for site in parking),
            entrances=sum(site.get('parkingPoint') == 'entrance' for site in parking),
            garages=sum(site.get('parkingPoint') == 'garage' for site in parking),
            names=' | '.join(site['name'] for site in parking), review=entry['parkingReview']))
    for row in entry['followUp']:
        reports['followups'].append(dict(**tags, target=row['target'], nextCheck=row['nextCheck'],
            sources=' | '.join(data['sources'][key] for key in row['sources'])))


def summary(reports, **scope):
    def matches(r):
        return all(r[k] == v for k, v in scope.items())

    bases = [b for b in reports['bases'] if matches(b)]
    offsets = [r['offsetM'] for r in reports['comparisons'] if matches(r)]
    fields = ('pinsAdded', 'sharedAdded', 'destinationsBefore', 'destinationsAdded', 'destinations',
              'buildingsAdded', 'pointsAdded', 'lotsAdded', 'sitesAdded', 'followUps', *KINDS)
    return dict(**scope, bases=len(bases), improved=sum(b['destinationsAdded'] > 0 for b in bases),
                **{k: sum(b[k] for b in bases) for k in fields}, comparisons=len(offsets),
                medianOffsetM=round(median(offsets), 1) if offsets else '')


def replay(outputs, cache, assets, sectors, queue, folder, size):
    """Replay only the selected bases, leaving the previous scorecards intact."""
    groups = [read(path) for path in sorted(folder.glob('batch-*.json'))]
    reviews = [b for group in groups for b in group['bases']]
    if queue is not None:
        lengths = [9, 9, 9, 5] if size == 1 else [7, 6, 6, 5]
        require([len(group['bases']) for group in groups] == lengths
                and [(r['area'], r['original']['sector'], r['original']['osm']) for r in reviews]
                == [(r['area'], r['sector'], r['osm']) for r in queue], 'Changed base order')
    reports = defaultdict(list)
    for number, group in enumerate(groups, 1):
        archive = evidence_index(assets, group['manifest'])
        for entry in group['bases']:
            area = entry['area']
            if queue is None and area not in outputs:
                continue
            data = outputs[area]
            verify_evidence(entry, archive, assets)
            host = entry.get('hostFootprint')
            verify_geometry(entry, cache, assets, extra=[host] if host else [])
            before, after = review_base(data, entry, sectors[area], size)
            if queue is not None:
                tags = dict(batch=number, area=area, sector=entry['original']['sector'])
                report_base(reports, tags, entry, data, before, after)
    if queue is None:
        return []
    for number, group in enumerate(groups, 1):
        areas = dict.fromkeys(b['area'] for b in group['bases'])
        reports['batches'].append(dict(**summary(reports, batch=number), areas=len(areas)))
        for area in areas:
            reports['areas'].append(summary(reports, batch=number, area=area))
    reports['current'] = list(inventory(outputs))
    for area, levels in sorted(sectors.items()):
        places = outputs[area]['places']
        for sector, level in levels.items():
            local = [p for p in places if p['sector'] == sector]
            kinds = counts(local)
            reports['sectors'].append(dict(area=area, sector=sector, level=level, **metrics(local),
                                           **{k: kinds[k] for k in KINDS}))
    return [(folder.name + '/' + name, rows) for name, rows in reports.items()]


def apply(outputs, cache, assets, sectors, queue):
    first = replay(outputs, cache, assets, sectors, queue, FOLDER, 1)
    pairs = None
    if queue is not None:
        # The large-area pass supplies resorts in descending size order, then bases in map order.
        pairs = []
        for area, levels in sectors.items():
            for sector, level in levels.items():
                local = [s for s in outputs[area]['places'] if s['sector'] == sector]
                if level == 'base' and metrics(local)['destinations'] == 2:
                    pairs.append(dict(area=area, sector=sector, osm=local[0]['osm']))
    import visitor_base_parking
    import visitor_parking_access

    second = replay(outputs, cache, assets, sectors, pairs, PAIRS, 2)
    parking = visitor_base_parking.apply(outputs, cache, assets, sectors, partial=queue is None)
    return first + second + parking + visitor_parking_access.apply(outputs, assets, sectors, partial=queue is None)
