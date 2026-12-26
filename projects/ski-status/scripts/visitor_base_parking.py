"""Review winter parking at the bases left without a parking destination after the pairs pass."""
import math
from collections import defaultdict
from statistics import median
from urllib.parse import urlsplit

from visitor_facilities import AUDIT, DATA, crossings, distance, evidence_index, read, require
from visitor_large_areas import (KINDS, counts, coverage, expand, inventory, metrics, signed_margin,
                                 verify_evidence, verify_geometry)

FOLDER = AUDIT / 'base-parking'


def gsi_point(url, pixel):
    """Reproduce an approximate site digitized on an original 256-pixel GSI tile."""
    parsed = urlsplit(url)
    require(parsed.hostname == 'cyberjapandata.gsi.go.jp' and parsed.path.startswith('/xyz/seamlessphoto/17/')
            and len(pixel) == 2 and all(isinstance(p, int) and 0 <= p < 256 for p in pixel), 'Invalid GSI sample')
    x, y = map(int, parsed.path.removesuffix('.jpg').split('/')[-2:])
    lon = (x + pixel[0] / 256) / 2**17 * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - (y + pixel[1] / 256) / 2**16))))
    return [round(lon, 6), round(lat, 6)]


def parking_queue(outputs, sectors, catalog):
    def rank(area):
        row = catalog[area]
        return -(row.get('acres') or 0), -row['liftCount'], area

    for area in sorted(sectors, key=rank):
        for sector, level in sectors[area].items():
            if level == 'base' and not any(p['kind'] == 'Parking' and p['sector'] == sector
                                           for p in outputs[area]['places']):
                yield area, sector


def review(data, entry, sectors, archive, cache, assets):
    area, sector = entry['area'], entry['sector']
    places = data['places']
    before = [s for s in places if s['sector'] == sector]
    require(sectors[sector] == 'base' and before and not counts(before)['Parking'],
            f'Changed parking baseline at {area} {sector}')
    added, held = entry['additions'], entry['withheld']
    require(entry['use'] in ('lift', 'village', 'limited') if added else entry['use'] == 'unresolved',
            f'Missing access classification at {sector}')
    require(entry['review'] and entry['sources'] and (added or held)
            and (entry['nextCheck'] or (added and not held)), f'Missing parking decision at {sector}')
    for row in added + held:
        if 'sitePoint' in row:
            # A long lot may also span a station apron. Use the visitor section at the published latitude.
            lon, lat = row['comparison']
            xs = crossings(row['outline'], lat)
            left, right = min(zip(xs[::2], xs[1::2]), key=lambda pair: abs(sum(pair) / 2 - lon))
            require(row['sitePoint'] == [round((left + right) / 2, 7), lat]
                    and distance(row['sitePoint'], row['comparison']) < 50, 'Unverified parking section')
        point = row.get('sitePoint', row['point'])
        require(row['kind'] == 'Parking' and row['sector'] == sector and row['observation']
                and row['source'] in entry['sources'] and min(distance(p['point'], point) for p in before) < 1000
                and ('comparison' not in row or row['referenceSource'] in entry['sources']),
                f'Invalid parking evidence for {row["name"]}')
    verify_evidence(entry | dict(additions=added + held), archive, assets)
    for row in added:
        if row.get('aerialPoint'):
            view = archive[area, row['view']]['source']
            require(row['point'] == gsi_point(view, row['pixel']), 'Changed parking sample')
    verify_geometry(entry | dict(additions=[r for r in added if not r.get('aerialPoint')]), cache, assets, extra=held)
    if added:
        expand(data, entry | dict(existing=[dict(name=p['name'], sector=p['sector']) for p in places],
                                  sectors=sectors, followUp=[]))
    require(not {s.get('osm') for s in places}.intersection(r['osm'] for r in held), 'Published withheld parking')
    return before, [s for s in places if s['sector'] == sector]


def report(reports, tags, entry, before, after, archive, catalog):
    points = entry['additions']
    sources = entry['sources']
    totals = counts(after)
    reports['bases'].append(dict(**tags, acres=catalog.get('acres', ''), lifts=catalog['liftCount'],
        **coverage(before, after), **{k: totals[k] for k in KINDS},
        garages=sum(p.get('parkingPoint') == 'garage' for p in points),
        entrances=sum(p.get('parkingPoint') == 'entrance' for p in points),
        withheld=len(entry['withheld']), checkedOn=entry['checkedOn'],
        status='mapped' if points else 'deferred', use=entry['use'], names=' | '.join(p['name'] for p in points),
        review=entry['review'], nextCheck=entry['nextCheck'], sources=' | '.join(s['url'] for s in sources.values())))
    for status, rows in [('mapped', points), ('withheld', entry['withheld'])]:
        for row in rows:
            point, ring = row.get('sitePoint', row['point']), row.get('outline')
            holes = row.get('parkingHoles', [])
            ref = row.get('comparison')
            def margin(position):
                if not ring or not position:
                    return ''
                return min([signed_margin(position, ring)] + [-signed_margin(position, h) for h in holes])

            reports['locations'].append(dict(**tags, name=row['name'], status=status,
                precision='site' if row.get('precision') == 'site' else row.get('parkingPoint', row.get('precision', '')),
                lon=point[0], lat=point[1], osm=row.get('osm', ''), relation=row.get('parkingRelation', ''),
                islands=len(holes), marginM=margin(point),
                nearestBasePinM=round(min(distance(p['point'], point) for p in before), 1),
                referenceLon=ref[0] if ref else '', referenceLat=ref[1] if ref else '',
                referenceUse=('placement' if 'sitePoint' in row else 'comparison') if ref else '',
                referenceMarginM=margin(ref),
                offsetM=round(distance(point, ref), 1) if ref else '',
                referenceSource=sources[row['referenceSource']]['url'] if ref else '',
                checkedOn=entry['checkedOn'], source=sources[row['source']]['url'],
                observation=row['observation'], imagery=row.get('imagery', 'Esri World Imagery'),
                viewSha256=row['view'], aerial=archive[entry['area'], row['view']]['source']))


def summary(reports, batch, area=None):
    def matches(r):
        return r['batch'] == batch and (area is None or r['area'] == area)

    bases = [b for b in reports['bases'] if matches(b)]
    locations = [r for r in reports['locations'] if matches(r) and r['status'] == 'mapped']
    offsets = [r['offsetM'] for r in locations if r['offsetM'] != '']
    fields = ('destinationsBefore', 'destinations', 'pinsAdded', 'lotsAdded', 'garages', 'entrances', 'sitesAdded', 'withheld')
    return dict(batch=batch, bases=len(bases), mapped=sum(bool(b['Parking']) for b in bases),
                **{k: sum(b[k] for b in bases) for k in fields}, islands=sum(r['islands'] for r in locations),
                comparisons=len(offsets), medianOffsetM=round(median(offsets), 1) if offsets else '')


def apply(outputs, cache, assets, sectors, partial):
    groups = [read(path) for path in sorted(FOLDER.glob('batch-*.json'))]
    catalog = {r['id']: r for r in read(DATA / 'areas.json')}
    if not partial:
        queue = list(parking_queue(outputs, sectors, catalog))
        actual = [(b['area'], b['sector']) for group in groups for b in group['bases']]
        require([len(group['bases']) for group in groups] == [9, 5, 10, 10]
                and actual == queue, 'Changed parking queue')
    reports = defaultdict(list)
    for number, group in enumerate(groups, 1):
        archive = evidence_index(assets, group['manifest'])
        for entry in group['bases']:
            area = entry['area']
            if partial and area not in outputs:
                continue
            before, after = review(outputs[area], entry, sectors[area], archive, cache, assets)
            if not partial:
                tags = dict(batch=number, area=area, sector=entry['sector'])
                report(reports, tags, entry, before, after, archive, catalog[area])
        if not partial:
            areas = dict.fromkeys(b['area'] for b in group['bases'])
            reports['batches'].append(dict(**summary(reports, number), areas=len(areas)))
            for area in areas:
                reports['areas'].append(dict(area=area, **summary(reports, number, area)))
    if partial:
        return []
    reports['current'] = list(inventory(outputs))
    reports['sectors'] = list(sector_inventory(outputs, sectors))
    return [(FOLDER.name + '/' + name, rows) for name, rows in reports.items()]


def sector_inventory(outputs, sectors, *, junctions=False):
    for area, levels in sorted(sectors.items()):
        for sector, level in levels.items():
            local = [p for p in outputs[area]['places'] if p['sector'] == sector]
            kinds = counts(local)
            row = dict(area=area, sector=sector, level=level, **metrics(local), **{k: kinds[k] for k in KINDS})
            if junctions:
                row['junctions'] = sum(p['precision'] == 'junction' for p in local)
            yield row
