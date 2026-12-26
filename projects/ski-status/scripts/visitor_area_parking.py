"""Replay public winter parking reviews against the pre-review visitor inventory."""
import hashlib
import math
import re
from collections import defaultdict
from html import unescape
from statistics import median
from urllib.parse import parse_qs, unquote, urlsplit

from visitor_base_parking import gsi_point
from visitor_facilities import AUDIT, DATA, RESEARCH, distance, evidence_index, evidence_path, read, require
from visitor_large_areas import inventory, photo_covers, pin, signed_margin, verify_evidence, verify_geometry

FOLDER = AUDIT / 'area-parking'
PREFIX = 'large-area-parking-'
APPROACH_PREFIX = 'large-precision-access-'


def restore_baseline(data):
    """Remove only the area parking additions before replaying an earlier review."""
    prefixes = (PREFIX, APPROACH_PREFIX)
    data['places'] = [s for s in data['places'] if not s['sheet'].startswith(prefixes)]
    for key in list(data['sources']):
        if key.startswith(prefixes):
            del data['sources'][key]
            data.get('sourceLabels', {}).pop(key, None)


def ordered_areas(areas, catalog):
    """Rank by acreage. Use lift count only for areas without acreage."""
    def rank(area):
        row = catalog[area]
        if row.get('acres'):
            return -row['acres'], 0, area
        return 0, -(row.get('liftCount') or 0), area

    return sorted(areas, key=rank)


def queue(outputs, catalog):
    missing = (i for i, data in outputs.items() if not any(p['kind'] == 'Parking' for p in data['places']))
    return ordered_areas(missing, catalog)


def sample(url, pixel):
    """Reconstruct a point picked on a north-up export. Never sample a schematic trail plan."""
    parsed = urlsplit(url)
    if parsed.hostname == 'cyberjapandata.gsi.go.jp':
        return gsi_point(url, pixel)
    params = parse_qs(parsed.query)
    require(parsed.hostname == 'server.arcgisonline.com' and parsed.path.endswith('/World_Imagery/MapServer/export')
            and params['size'] == ['512,512'] and params['bboxSR'] == params['imageSR']
            and params['bboxSR'][0] in ('3857', '4326') and len(pixel) == 2
            and all(type(v) is int and 0 <= v < 512 for v in pixel), 'Invalid parking sample')
    w, s, e, n = map(float, params['bbox'][0].split(','))
    x = w + pixel[0] * (e - w) / 512
    y = n - pixel[1] * (n - s) / 512
    if params['bboxSR'] == ['3857']:
        x = math.degrees(x / 6378137)
        y = math.degrees(math.atan(math.sinh(y / 6378137)))
    return [round(x, 6), round(y, 6)]


def sources():
    return {i: d.get('parking', []) for f in sorted(RESEARCH.glob('resort-access-*.json'))
            for i, d in read(f)['resorts'].items()}


def review(entry, data, archive, cache, assets, access, base):
    area, rows = entry['area'], entry['additions']
    places = data['places']
    require(places and not any(p['kind'] == 'Parking' for p in places), f'Changed parking baseline at {area}')
    require(entry['review'] and entry['sources'] and (rows or entry.get('nextCheck')),
            f'Missing parking review at {area}')
    refs = entry['sources']
    for record in refs.values():
        if 'accessIndex' in record:
            original = access[record['accessIndex']]
            require(original['source'] == record['url'] and original['name'] == record['accessName'],
                    f'Changed parking guide at {area}')
        else:
            require('sha256' in record, f'Unbacked guide at {area}')
    docs = {k: v for k, v in refs.items() if 'sha256' in v}
    verify_evidence(entry | dict(sources=docs), archive, assets)
    for view in entry.get('otherViews', []):
        item = archive[area, view['sha256']]
        path = evidence_path(assets, item['relativePath'])
        require(hashlib.sha256(path.read_bytes()).hexdigest() == view['sha256'] and
                photo_covers(item['source'], view['point'], view['provider']), f'Changed overview at {area}')
    require(rows or entry.get('otherViews'), f'No aerial review at {area}')
    verify_geometry(entry | dict(additions=[r for r in rows if not r.get('aerialPoint')]), cache, assets)
    for k, row in enumerate(rows):
        point = row['point']
        require(row['kind'] == 'Parking' and row['sector'] and row['source'] in refs
                and min(distance(point, q) for q in [base] + [p['point'] for p in places]) < 10000,
                f'Invalid parking context in {area}')
        view = archive[area, row['view']]['source']
        if row.get('aerialPoint'):
            require(sample(view, row['pixel']) == point, f'Changed aerial sample at {area}')
        require(not any(p['name'] == row['name'] or (row.get('osm') and p.get('osm') == row['osm'])
                        or distance(point, p['point']) < 1 for p in places), f'Duplicate parking at {area}')
        sheet = PREFIX + str(k + 1)
        require(sheet not in data['sources'], 'Duplicate parking source')
        source = refs[row['source']]
        data['sources'][sheet] = source['url']
        if 'sourceLabels' in data:
            data['sourceLabels'][sheet] = source['label']
        if row.get('osm') and 'osmTimestamp' not in data:
            data.update(osmTimestamp=row['osmTimestamp'], attribution='© OpenStreetMap contributors',
                        license='https://opendatacommons.org/licenses/odbl/1-0/')
        site = pin(row | dict(source=sheet), entry['checkedOn'], area)
        if row.get('imagery') == 'Esri Clarity':
            site['aerial']['url'] = view
        site['sector'] = row['sector']
        places.append(site)


def compare(entry, row, reference, archive, assets):
    """Verify the actual destination coordinates in the cited page, not the map viewport."""
    source = entry['sources'][reference['source']]
    item = archive[entry['area'], source['sha256']]
    page = evidence_path(assets, item['relativePath']).read_text(errors='replace')
    lon, lat = reference['point']
    pair = rf'(?<![\d.]){re.escape(str(lat))}0*(?:!4d|[^\d\n]{{1,40}}){re.escape(str(lon))}0*(?!\d)'
    require(re.search(pair, unescape(unquote(page))) and reference['type'] in
            ('parking', 'address', 'terminal', 'section'), f'Changed parking reference at {entry["area"]}')
    if 'comparison' in row:
        require(row['comparison'] == reference['point'] and row['referenceSource'] == source['url'],
                f'Conflicting parking reference at {entry["area"]}')
    return dict(referenceType=reference['type'], referenceLon=lon, referenceLat=lat,
                offsetM=round(distance(row['point'], reference['point']), 1),
                referenceMarginM=signed_margin(reference['point'], row['outline']) if row['precision'] == 'lot' else '',
                referenceSource=source['url'], referenceNote=reference['description'])


def results(reports, entry, number, catalog, base, archive, references, assets):
    area = entry['area']
    rows = entry['additions']
    tags = dict(batch=number, area=area, checkedOn=entry['checkedOn'])
    archived = sum('sha256' in r for r in entry['sources'].values())
    reports['areas'].append(dict(**tags, acres=catalog.get('acres', ''), lifts=catalog.get('liftCount', ''),
        status='mapped' if rows else 'deferred', added=len(rows), lots=sum(r['precision'] == 'lot' for r in rows),
        garages=sum(r.get('parkingPoint') == 'garage' for r in rows),
        entrances=sum(r.get('parkingPoint') == 'entrance' for r in rows),
        sites=sum(r['precision'] == 'site' for r in rows), sectors=' | '.join(dict.fromkeys(r['sector'] for r in rows)),
        archivedSources=archived, priorLinksOnly=len(entry['sources']) - archived,
        review=entry['review'], nextCheck=entry.get('nextCheck', ''),
        sources=' | '.join(r['url'] for r in entry['sources'].values()),
        otherViews=' | '.join(archive[area, im['sha256']]['source'] for im in entry.get('otherViews', []))))
    for row in rows:
        point, ring = row['point'], row.get('outline')
        reference = references.pop((area, row['name']), None)
        require(reference or 'comparison' not in row, f'Missing reference for {area}')
        comparison = compare(entry, row, reference, archive, assets) if reference else dict(
            referenceType='', referenceLon='', referenceLat='', offsetM='', referenceMarginM='',
            referenceSource='', referenceNote='')
        reports['locations'].append(dict(**tags, sector=row['sector'], name=row['name'],
            precision=row.get('parkingPoint', row['precision']), lon=point[0], lat=point[1],
            osm=row.get('osm', ''), marginM=signed_margin(point, ring) if ring and row['precision'] == 'lot' else '',
            baseDistanceM=round(distance(base, point), 1), **comparison, observation=row['observation'],
            source=entry['sources'][row['source']]['url'], imagery=row.get('imagery', 'Esri World Imagery'),
            viewSha256=row['view'], aerial=archive[area, row['view']]['source']))


def apply(outputs, cache, assets, partial=False):
    batches = [read(path) for path in sorted(FOLDER.glob('batch-*.json'))]
    catalog = {c['id']: c for c in read(DATA / 'areas.json')}
    bases = read(DATA / 'resort-bases.json')['bases']
    access = sources()
    if not partial:
        controls = read(FOLDER / 'references.json')
        references = {(r['area'], r['name']): r for r in controls}
        require(len(controls) == len(references), 'Duplicate parking reference')
        expected = queue(outputs, catalog)
        covered = len(outputs) - len(expected)
        order = [r['area'] for g in batches for r in g['areas']]
        require(order == expected and all(len(g['areas']) == min(10, len(order) - 10*i)
                                          for i, g in enumerate(batches)), 'Changed area parking queue')
    reports = defaultdict(list)
    for number, group in enumerate(batches, 1):
        archive = evidence_index(assets, group['manifest'])
        for entry in group['areas']:
            area = entry['area']
            if partial and area not in outputs:
                continue
            base = bases.get(area, {}).get('coordinates') or outputs[area]['places'][0]['point']
            review(entry, outputs[area], archive, cache, assets, access.get(area, []), base)
            if not partial:
                results(reports, entry, number, catalog[area], base, archive, references, assets)
        if not partial:
            rows = [r for r in reports['areas'] if r['batch'] == number]
            locations = [r for r in reports['locations'] if r['batch'] == number]
            margins = [r['marginM'] for r in locations if r['precision'] == 'lot']
            mapped = sum(bool(r['added']) for r in rows)
            covered += mapped
            reports['batches'].append(dict(batch=number, areas=len(rows), mapped=mapped,
                deferred=len(rows) - mapped, cumulativeAreas=covered, remainingGaps=len(outputs) - covered,
                **{k: sum(r[k] for r in rows) for k in ('added', 'lots', 'garages', 'entrances', 'sites')},
                minLotMarginM=min(margins, default=''), medianLotMarginM=round(median(margins), 1) if margins else '',
                parkingReferences=sum(r['referenceType'] == 'parking' for r in locations),
                areasWithoutArchivedGuide=sum(not r['archivedSources'] for r in rows)))
    if partial:
        return []
    require(not references, 'Unmatched parking references')
    reports['current'] = list(inventory(outputs))
    return [(FOLDER.name + '/' + name, rows) for name, rows in reports.items()]
