"""Reconcile visitor labels against local geographic features. Never georeference a schematic resort drawing."""
import argparse
import csv
import hashlib
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date as calendar_date
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
RESEARCH = ROOT / 'research'
AUDIT = RESEARCH / 'visitor-facilities'
CACHE = ROOT.parents[1] / '.cache/ski-status-facilities'
PLACES = DATA / 'resort-places'
ASSETS = CACHE.parent / 'ski-status-nas/assets'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def key(text):
    bare = ''.join(c for c in unicodedata.normalize('NFKD', text.casefold())
                   if not unicodedata.combining(c) and c not in "’'")
    return ' '.join(re.findall(r'[^\W_]+', bare))


def ref(feature):
    return f"{feature['type']}/{feature['id']}"


def osm(url):
    match = re.search(r'openstreetmap\.org/((?:way|node|relation)/\d+)', url)
    return match[1] if match else None


def distance(p, q):
    return 111195 * math.hypot((p[0] - q[0]) * math.cos(math.radians(p[1])), p[1] - q[1])


def crossings(ring, y):
    return sorted(a + (y - b) * (c - a) / (d - b)
                  for (a, b), (c, d) in zip(ring, ring[1:]) if (b > y) != (d > y))


def inside(ring, point):
    return sum(x > point[0] for x in crossings(ring, point[1])) % 2 == 1


def exterior(feature):
    if feature['type'] == 'way':
        return feature.get('geometry', [])
    # A multipolygon is usable only if every way forms one unambiguous exterior.
    members = [m for m in feature.get('members', []) if m['type'] == 'way']
    if not members or any(m['role'] != 'outer' or not m.get('geometry') for m in members):
        return []
    parts = [m['geometry'] for m in members]
    path = list(parts.pop())
    while parts:
        choices = [j for j, line in enumerate(parts) if path[-1] in (line[0], line[-1])]
        if len(choices) != 1 or path[-1] == path[0]:
            return []
        line = parts.pop(choices[0])
        path.extend(line[1:] if line[0] == path[-1] else line[-2::-1])
    return path


def geometry(feature):
    if feature['type'] == 'node':
        return [feature['lon'], feature['lat']], []
    points = exterior(feature)
    if not all(points):
        return None
    ring = [[p['lon'], p['lat']] for p in points]
    if len(ring) < 4 or ring[0] != ring[-1]:
        return None
    # Midpoint of the widest horizontal span through the middle of the footprint.
    ys = [p[1] for p in ring]
    y = round((min(ys) + max(ys)) / 2, 7)
    xs = crossings(ring, y)
    if not xs or len(xs) % 2:
        return None
    left, right = max(zip(xs[::2], xs[1::2]), key=lambda pair: pair[1] - pair[0])
    point = [round((left + right) / 2, 7), y]
    return (point, ring) if inside(ring, point) else None


def category(t):
    if t.get('access') in {'private', 'no'} or t.get('disused') == 'yes':
        return None
    a, b, tour = t.get('amenity'), t.get('building'), t.get('tourism')
    if a == 'parking':
        return 'Parking'
    if a in {'restaurant', 'cafe', 'bar', 'pub', 'food_court', 'fast_food'}:
        return 'Dining'
    if a == 'shelter' or tour in {'alpine_hut', 'wilderness_hut'}:
        return 'Shelters'
    if tour in {'hotel', 'hostel', 'guest_house'} or b in {'hotel', 'apartments', 'chalet'}:
        return 'Lodging'
    if t.get('aerialway') == 'station':
        return 'Access'
    if t.get('shop') or a in {'ski_school', 'ski_rental'} or tour == 'information':
        return 'Services'
    if b and b not in {'no', 'construction', 'ruins'}:
        return 'Lodges'
    return None


def labels(folder):
    native = folder / 'native'
    if native.exists():
        for page, text in enumerate(native.read_text(errors='replace').split('\f'), 1):
            for line in re.split(r'\s{2,}|\n', text):
                if line.strip():
                    yield key(line), f'pdf{page}'
    for page in sorted(folder.glob('*.json')):
        rows = sorted((r for r in read(page) if r['confidence'] >= 0.5), key=lambda r: r['y'])
        for row in rows:
            yield key(row['text']), 'ocr' + page.stem
        # Two-line labels are suggestions, never proof by themselves.
        for n, row in enumerate(rows):
            for lower in rows[n + 1:]:
                dy = lower['y'] - row['y']
                if dy > 48:
                    break
                if dy >= 9 and abs(lower['x'] - row['x']) <= 32:
                    yield key(row['text'] + ' ' + lower['text']), 'stack' + page.stem


def inventory(*, include_pilot=False):
    records = {}
    for name in ['2026', '2026-27']:
        document = read(RESEARCH / f'resort-access-{name}.json')
        for area, data in document['resorts'].items():
            if data.get('trailMaps'):
                records[area] = dict(data, season=document['season'])
    pilot = {r['area'] for r in read(RESEARCH / 'map-pilot/maps.json').values()}
    areas = {r['id']: r for r in read(DATA / 'areas.json')}

    def rank(area):
        r = areas[area]
        return -(r.get('acres', 0) if r.get('skiing', 'downhill') in ('both', 'downhill') else 0), area

    ids = records.keys() if include_pilot else records.keys() - pilot
    return {i: records[i] for i in sorted(ids, key=rank)}


def names(tags):
    for field in ('name', 'name:en', 'alt_name', 'official_name', 'short_name', 'name:fr', 'name:de', 'name:it'):
        for name in tags.get(field, '').split(';'):
            if len(key(name)) >= 3:
                yield name.strip()


def load_geo(cache, *, supplemental=False):
    """Keep the original name-only experiment independent of the close-up base surveys."""
    by_area = defaultdict(dict)
    anchors = {}
    for group, spec in read(AUDIT / 'geography.json')['groups'].items():
        if group.startswith('base-') != supplemental:
            continue
        f = cache / 'geo' / (group + '.json')
        result = read(f)
        if group.startswith('anchors-'):
            anchors.update((ref(item), item) for item in result['elements'])
            continue
        if 'remark' in result:
            raise ValueError(f'Partial results in {f}')
        boxes = [(i, *map(float, box.split(','))) for i, box in spec['areas'].items()]
        for feat in result['elements']:
            tags = feat.get('tags', {})
            if not category(tags) or not (supplemental or tags.get('name') or next(names(tags), None)):
                continue
            shape = geometry(feat)
            if not shape:
                continue
            (x, y), ring = shape
            if tags.get('amenity') == 'parking' and not ring:
                continue
            for i, south, west, north, east in boxes:
                if west <= x <= east and south <= y <= north:
                    by_area[i][ref(feat)] = feat
    return by_area, anchors


def sheet_labels(cache, sheets, season):
    text = {}
    def preference(item):
        edition = item[1]['edition']
        return edition == season, edition == 'undated', edition, '-new' in item[0]
    for name, sheet in sorted(sheets.items(), key=preference, reverse=True):
        if 'sha' not in sheet:
            continue
        for line, method in labels(cache / 'text' / sheet['sha']):
            if line:
                text.setdefault(line, (name, method))
    return text


def match(name, index):
    if name in index:
        return (*index[name], 'exact')
    if len(name) < 5:
        return None
    pattern = f' {name} '
    for phrase, evidence in index.items():
        if pattern in f' {phrase} ':
            return (*evidence, 'contains')
    return None


def proposals(area, record, features, text):
    directory = {key(row['name']): (kind, n) for kind in ('lodges', 'parking')
                 for n, row in enumerate(record.get(kind, []))}
    for ident, feat in features.items():
        tags = feat['tags']
        kind = category(tags)
        tests = []
        for name in names(tags):
            word = key(name)
            for source, index in [('map', text), ('directory', directory)]:
                found = match(word, index)
                if not found:
                    continue
                sheet, page, rule = found
                if source == 'directory' and (sheet == 'parking') != (kind == 'Parking'):
                    continue
                tests.append((rule != 'exact', source != 'map', name, sheet, page, rule))
        if tests:
            _, _, name, sheet, page, rule = min(tests)
            yield dict(area=area, osm=ident, name=name, kind=kind, sheet=sheet, page=page, rule=rule)


def rows(path):
    with path.open(encoding='utf-8') as handle:
        return list(csv.DictReader(handle))


def table(path, lines, fields=None):
    with path.open('w', encoding='utf-8', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=fields or list(lines[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(lines)


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def require_https(url):
    parsed = urlsplit(url)
    require(parsed.scheme == 'https' and parsed.hostname and parsed.username is None and url.isprintable()
            and not any(char.isspace() or char == '\\' for char in url), 'Expected an HTTPS source')


def evidence_path(root, relative):
    """Keep local evidence inside its archive, including through symlinks."""
    path = (root / relative).resolve()
    require(not Path(relative).is_absolute() and path.is_relative_to(root.resolve()), 'Invalid archive path')
    return path


def checked_sources(cache, sheets, assets):
    checked = set()
    for name, record in sheets.items():
        digest = record['sha']
        if not digest or digest in checked:
            continue
        blob = assets / record['asset']
        require(hashlib.sha256(blob.read_bytes()).hexdigest() == digest, f'Changed map {name}')
        require(len(list((cache / 'text' / digest).glob('*.json'))) == int(record['pages']), f'OCR gap {name}')
        checked.add(digest)
    stamps = set()
    for group, entry in read(AUDIT / 'geography.json')['groups'].items():
        data = cache / 'geo' / (group + '.json')
        require(hashlib.sha256(data.read_bytes()).hexdigest() == entry['sha'], f'Geography changed for {group}')
        stamps.add(entry['timestamp'])
    require(len(stamps) == 1, 'Mixed OSM snapshots')
    return stamps.pop()


DIRECTORIES = {'directory', 'operator'}


def source_key(row):
    if row['label'] == 'operator':
        return 'operator-' + hashlib.sha256(row['sheet'].encode()).hexdigest()[:12]
    if row['label'] == 'directory':
        return row['sheet']
    page = re.search(r'\d+$', row['label'])[0]
    return f"{row['sheet']}-p{page}"


def source(row, record, maps):
    code = row['sheet']
    word = key(row['asRead'] or row['name'])
    if row['label'] == 'operator':
        require(code.startswith('https://') and row['match'] == 'visual', f'Invalid operator reference {row}')
        return code, 'Operator directory'
    if row['label'] == 'directory':
        group, index = re.fullmatch(r'(lodges|parking)(\d+)', code).groups()
        fact = record[group][int(index)]
        require(f' {word} ' in ' ' + key(fact['name']) + ' ', f'Changed directory entry {row}')
        return fact['source'], record['season'] + ' directory'
    sheet = maps[code]
    page = int(re.search(r'\d+$', row['label'])[0])
    require(sheet['id'] == row['area'] and 1 <= page <= int(sheet['pages']), f'Invalid reference {row}')
    version = 'Undated' if sheet['edition'] == 'undated' else sheet['edition']
    link = sheet['url']
    if sheet['format'] == 'pdf' and int(sheet['pages']) > 1:
        link = link.split('#')[0] + f'#page={page}'
    return link, f'{version} map · p. {page}'


def control(area, record, primary, features):
    """Test the independent name-only proposal before consulting the existing anchor ID."""
    if not primary or primary.get('approximate') or not osm(primary['source']):
        return None
    name = key(primary['name'])
    if not any(key(x['name']) == name for x in record.get('lodges', [])):
        return None
    ids = [ident for ident, feature in features.items() if name in map(key, names(feature['tags']))]
    outcome = 'miss' if not ids else 'ambiguous' if len(ids) > 1 else 'unique'
    return dict(area=area, name=primary['name'], expected=osm(primary['source']),
                predicted=' '.join(sorted(ids)), result=outcome, offsetM='')


def compare(test, anchors, features, baseline):
    if not test or test['result'] != 'unique':
        return
    expected, predicted = test['expected'], test['predicted']
    building = geometry(anchors[expected])
    point, _ = geometry(features[predicted])
    test['offsetM'] = round(distance(point, baseline['coordinates']), 1)
    if expected == predicted:
        test['result'] = 'same-feature'
    elif building and inside(building[1], point):
        test['result'] = 'inside-host'
    else:
        test['result'] = 'conflict'


def validate_label(row, cache, maps, text):
    if row['label'] == 'directory' or row['match'] == 'visual':
        return
    sheet = maps[row['sheet']]
    if row['sheet'] not in text:
        text[row['sheet']] = set(labels(cache / 'text' / sheet['sha']))
    word = key(row['asRead'] or row['name'])
    evidence = row['label'].replace('directory-host', 'pdf')
    lines = text[row['sheet']]
    found = (word, evidence) in lines or (row['match'] != 'exact' and
            any(f' {word} ' in f' {line} ' and method == evidence for line, method in lines))
    require(found, f'Label missing on cited page {row}')


def build(area, record, decisions, primary, maps, features, anchors, cache, stamp, date):
    data = dict(season=record['season'], checkedOn=date, osmTimestamp=stamp,
                attribution='© OpenStreetMap contributors', license='https://opendatacommons.org/licenses/odbl/1-0/',
                sources={}, sourceLabels={}, places=[])
    base = osm(primary.get('source', ''))
    shape = geometry(anchors[base]) if base in anchors else None
    text, hosts, reused, seen = {}, {}, set(), set()
    for row in sorted(decisions, key=lambda r: bool(r['host'])):
        code = source_key(row)
        ident, kind, name = (row[k] for k in ('osm', 'kind', 'name'))
        require(ident not in seen, f'Duplicate feature {row}')
        seen.add(ident)
        link, label = source(row, record, maps)
        data['sources'][code] = link
        data['sourceLabels'][code] = label
        validate_label(row, cache, maps, text)
        # Separate ID queries are only eligible when a prior record identifies this exact object.
        feature = features.get(ident) or (anchors.get(ident) if base == ident or row['match'] == 'mapped' else None)
        require(feature and category(feature.get('tags', {})), f'Missing or restricted feature {row}')
        point, ring = geometry(feature)
        if row['match'] == 'mapped':
            field, index = re.fullmatch(r'(lodges|parking)(\d+)', code).groups()
            location = record[field][int(index)]
            require(osm(location['mapSource']) == ident and
                    (inside(ring, location['coordinates']) or distance(point, location['coordinates']) < 2),
                    f'Changed access marker {row}')
        elif row['match'] == 'code':
            require(kind == 'Parking' and feature['tags']['name'] == row['asRead'], f'Changed lot code {row}')
        elif row['match'] == 'anchor':
            require(ident == base and name == primary['name'] and not primary.get('approximate'), f'Invalid reuse {row}')
        elif row['match'] == 'base-site':
            require(kind == 'Access' and row['label'] == 'directory' and not row['host'],
                    f'Invalid base site {row}')
        elif row['match'] != 'visual':
            require(key(row['asRead'] or name) in map(key, names(feature['tags'])), f'Name changed {row}')
        if row['host']:
            host, footprint = hosts[row['host']]
            assigned = row['label'].startswith('directory-host')
            approximate = assigned and row['host'] == base and primary.get('approximate') and footprint
            require(kind in ('Dining', 'Services') and (host['precision'] == 'building' or approximate),
                    f'Bad tenant {row}')
            # Explicit building assignment on a directory takes precedence over a conflicting shop node.
            require(inside(footprint, point) or assigned, f'Outside host {row}')
            host.setdefault('food' if kind == 'Dining' else 'services', []).append(name)
            if code != host['sheet']:
                host.setdefault('tenantSheets', {})[name] = code
            continue
        precision = 'point' if not ring else 'building' if feature['tags'].get('building') else 'site'
        site = dict(name=name, kind=kind, osm=ident, sheet=code)
        if row['match'] == 'base-site':
            precision = 'site'
            site['note'] = 'Approximate base area. Confirm current services and access with the resort.'
        if ident == base:
            require((ring and inside(ring, primary['coordinates'])) or distance(point, primary['coordinates']) < 1,
                    f'Anchor moved {row}')
            if ring and inside(ring, primary['coordinates']):
                point = primary['coordinates']
            if primary.get('approximate'):
                precision = 'site'
                site['note'] = 'Approximate base location. Confirm the building on the resort plan.'
        if ident == base or (shape and inside(shape[1], point)):
            reused.add(ident)
        if kind == 'Parking':
            require(ring and feature['tags'].get('amenity') == 'parking', f'Unconfirmed lot {row}')
            precision = 'lot'
            site['outline'] = ring
        require(not ring or inside(ring, point), f'Pin outside geometry {row}')
        site.update(point=point, precision=precision)
        hosts[ident] = site, ring
        data['places'].append(site)
    return data, reused


def batches(coverage):
    result = []
    for number in sorted({r['batch'] for r in coverage}):
        group = [r for r in coverage if r['batch'] == number]
        counts = Counter(r['control'] for r in group)
        row = dict(batch=number, areas=len(group), first=group[0]['area'], last=group[-1]['area'],
                   withSheets=sum(bool(r['sheets']) for r in group),
                   withPlaces=sum(bool(r['pins']) for r in group),
                   fromMaps=sum(bool(r['mapLabels']) for r in group),
                   directoryOnly=sum(bool(r['pins']) and not r['mapLabels'] for r in group),
                   unplaced=sum(not r['pins'] for r in group))
        for field in ('mapLabels', 'currentLabels', 'directoryLabels', 'pins', 'linkedToExisting',
                      'newPins', 'alreadyInAccess', 'lots', 'tenants'):
            row[field] = sum(r[field] for r in group)
        row.update(controls=len(group) - counts[''], sameFeature=counts['same-feature'],
                   insideHost=counts['inside-host'], conflict=counts['conflict'],
                   ambiguous=counts['ambiguous'], miss=counts['miss'])
        result.append(row)
    return result


def village_reports(coverage, decisions, maps, outputs, primary, anchors, linked):
    """Measure the second pass against its frozen queue, including areas still without a pin."""
    folder = AUDIT / 'village-review'
    baseline = rows(folder / 'baseline.csv')
    discoveries = Counter(r['area'] for r in rows(folder / 'pages.csv'))
    areas = {r['area'] for r in baseline}
    current = {r['area']: r for r in coverage if r['area'] in areas}
    require(list(current) == [r['area'] for r in baseline] and all(r['pins'] == '0' for r in baseline),
            'Changed order or nonempty area in village baseline')
    evidence = rows(folder / 'evidence.csv')
    approved = [(i, r['osm'], r['name']) for i in current for r in decisions[i]]
    require(approved == [(r['area'], r['osm'], r['name']) for r in evidence if r['basis'].strip()],
            'Village decision missing or out of order in evidence.csv')
    results = []
    for index, old in enumerate(baseline):
        area = old['area']
        r = current[area]
        sites = outputs.get(PLACES / (area + '.json'), {}).get('places', [])
        base = primary.get(area, {})
        ident = osm(base.get('source', ''))
        direct = any(s['osm'] == ident for s in sites)
        approximate = direct and base.get('approximate', False)
        # Compare independent point selection within the same object, before the display anchor is reused.
        offset = ''
        if direct and not approximate:
            point, _ = geometry(anchors[ident])
            offset = round(distance(point, base['coordinates']), 1)
        map_rows = [d for d in decisions[area] if d['label'] not in DIRECTORIES]
        new_map_pins = sum(not d['host'] and d['osm'] not in linked[area] for d in map_rows)
        undated = sum(maps[d['sheet']]['edition'] == 'undated' for d in map_rows)
        status = 'additional' if r['newPins'] else 'existing-only' if sites else 'held'
        next_check = old['nextCheck']
        if not next_check:
            require(sites, f'No follow-up for {area}')
            if approximate:
                next_check = f"Verify the approximate {base['name']} marker against a dated base plan."
            elif not map_rows:
                next_check = f"Find a {r['season']} base plan for the directory entries near {sites[0]['name']}."
            else:
                next_check = f"Check additional visitor facilities near {sites[0]['name']} on the next plan."
        row = dict(group=1 + index // 10, area=area, acres=old['acres'], status=status,
                   season=r['season'], pagesRead=discoveries[area],
                   addedSheets=r['sheets'] - int(old['sheets']), sheets=r['sheets'],
                   currentSheets=r['currentSheets'], mapLabels=r['mapLabels'],
                   currentLabels=r['currentLabels'], undatedLabels=undated,
                   otherDatedLabels=len(map_rows) - r['currentLabels'] - undated,
                   directoryLabels=r['directoryLabels'], pins=r['pins'], newPins=r['newPins'],
                   newMapPins=new_map_pins, newDirectoryPins=r['newPins'] - new_map_pins,
                   linkedToExisting=r['linkedToExisting'], approximateReuses=int(approximate),
                   lots=r['lots'], tenants=r['tenants'], preReuseOffsetM=offset, nextCheck=next_check)
        require(row['addedSheets'] >= 0 and r['batch'] == int(old['firstBatch']) and
                r['currentSheets'] >= int(old['currentSheets']), f'Changed inventory for {area}')
        results.append(row)
    groups = []
    for start in range(0, len(results), 10):
        part = results[start:start + 10]
        counts = Counter(r['status'] for r in part)
        offsets = [r['preReuseOffsetM'] for r in part if r['preReuseOffsetM'] != '']
        row = dict(group=part[0]['group'], first=part[0]['area'], last=part[-1]['area'], areas=len(part),
                   withNewSheets=sum(r['addedSheets'] > 0 for r in part),
                   withNewPins=counts['additional'], existingOnly=counts['existing-only'], held=counts['held'],
                   mapAreas=sum(bool(r['mapLabels']) for r in part),
                   directoryOnly=sum(bool(r['pins']) and not r['mapLabels'] for r in part))
        for field in ('addedSheets', 'mapLabels', 'currentLabels', 'otherDatedLabels', 'undatedLabels',
                      'directoryLabels', 'pins', 'newPins', 'newMapPins', 'newDirectoryPins', 'linkedToExisting',
                      'approximateReuses', 'lots', 'tenants'):
            row[field] = sum(r[field] for r in part)
        row.update(compared=len(offsets), medianOffsetM=round(median(offsets), 1) if offsets else '')
        groups.append(row)
    return [('village-review/coverage', results), ('village-review/batches', groups)]


def photo_bounds(image):
    """Only the dated, north-up NAIP crops have a known geographic bounding box and scale."""
    match = re.fullmatch(
        r'https://planetarycomputer\.microsoft\.com/api/data/v1/item/bbox/([\d.,-]+)/900x900\.jpg'
        r'\?collection=naip&item=[\w-]+&assets=image&asset_bidx=image%7C1%2C2%2C3', image['url'])
    captured = image.get('captured')
    require(image['provider'] == 'USDA NAIP' and match and isinstance(captured, str), 'Unreferenced imagery')
    require(calendar_date.fromisoformat(captured).isoformat() == captured, 'Invalid image capture date')
    west, south, east, north = map(float, match[1].split(','))
    # The report's scale bar assumes a 450 m square. A diagonal alone also
    # accepts rectangles that distort both the bar and the roof offsets.
    require(-180 <= west < east <= 180 and -90 <= south < north <= 90 and
            445 < distance([west, south], [east, south]) < 455 and
            445 < distance([west, south], [west, north]) < 455, 'Unexpected aerial extent')
    return west, south, east, north


def photo_point(image, pixel):
    west, south, east, north = photo_bounds(image)
    x, y = pixel
    require(all(type(v) is int and 0 <= v < 900 for v in (x, y)), 'Outside aerial frame')
    return [round(west + x * (east - west) / 900, 7), round(north - y * (north - south) / 900, 7)]


def aerial_label(area, item, record, maps, data, counts):
    reference = item['source']
    if reference.startswith('map:'):
        code = area + '-' + reference.removeprefix('map:')
        require(maps[code]['sha'], f'Missing sheet {code}')
        counts['mapLabels'] += 1
        counts['currentLabels'] += int(maps[code]['edition'] == record['season'])
        label = 'visual1'
    else:
        counts['directoryLabels'] += 1
        code = reference
        label = 'operator' if reference.startswith('https://') else 'directory'
    row = dict(area=area, sheet=code, name=item['name'], asRead=item.get('asRead', ''), label=label, match='visual')
    link, caption = source(row, record, maps)
    tag = source_key(row)
    data['sources'][tag] = link
    data['sourceLabels'][tag] = 'Visitor information' if label == 'operator' else caption
    return tag


def aerial_site(item, primary, geo, image):
    feature, kind = item['feature'], item['kind']
    site = dict(name=item['name'], kind=kind)
    if item.get('note'):
        site['note'] = item['note']
    if isinstance(feature, list):
        require(kind == 'Parking', 'Aerial point must be a reviewed parking site')
        return dict(site, aerialPoint=True, precision='site', point=photo_point(image, feature))
    reuse = feature == 'primary'
    if reuse:
        anchor = {k: primary[k] for k in ('source', 'coordinates', 'approximate') if k in primary}
        require(anchor and item.get('anchor') == anchor, f"Recheck changed anchor for {site['name']}")
        feature = osm(primary['source'])
        if not feature:
            require(primary['source'].startswith('https://explore.overturemaps.org/?mode=inspect&feature=buildings.building.')
                    and primary.get('approximate') and kind != 'Parking', 'Invalid building anchor')
            return dict(site, overture=primary['source'], point=primary['coordinates'], precision='site')
    obj = geo.get(feature)
    tags = obj.get('tags', {}) if obj else {}
    # An existing anchor can refer to resort grounds rather than a building (Sunlight).
    grounds = reuse and kind == 'Lodges' and tags.get('leisure') == 'resort'
    require((grounds or category(tags)) and tags.get('access') not in {'no', 'private'}
            and tags.get('disused') != 'yes', f'Missing or restricted feature {feature}')
    point, ring = geometry(obj)
    if reuse:
        require(inside(ring, primary['coordinates']), f'Moved primary feature {feature}')
        point = primary['coordinates']
    if kind == 'Parking':
        require(ring and category(obj['tags']) == 'Parking' and inside(ring, point), 'Unconfirmed lot')
        site.update(outline=ring, precision='lot')
    elif reuse:
        site['precision'] = 'building' if obj['tags'].get('building') and not primary.get('approximate') else 'site'
    elif ring:
        require(obj['tags'].get('building') and inside(ring, point), 'Unconfirmed building')
        site['precision'] = 'building'
    else:
        require(kind == category(obj['tags']) and key(item['name']) in map(key, names(obj['tags'])),
                f'Unconfirmed point {feature}')
        site['precision'] = 'point'
    return dict(site, point=point, osm=feature)


def apply_aerial(row, item, record, primary, maps, geo, cache, stamp, date):
    area, image = row['area'], item['imagery']
    require(not row['pins'] and item['observed'] and item['nextCheck'], f'Invalid aerial review for {area}')
    require(image['url'].startswith('https://') and all(url.startswith('https://') for url in item.get('support', [])),
            f'Invalid references for {area}')
    origin = primary.get('coordinates') or record['mapPin']['coordinates']
    previous = item.get('previousLodge', primary).get('coordinates')
    before = after = shift = ''
    if image['provider'] == 'USDA NAIP':
        crop = cache / 'aerial' / area / 'pc.jpg'
        require(hashlib.sha256(crop.read_bytes()).hexdigest() == image['sha256'], f'Changed imagery for {area}')
        require(distance(photo_point(image, [450, 450]), previous or origin) < 1, f'Wrong aerial for {area}')
        if previous:
            measured = photo_point(image, item['roofPixel'])
            before = round(distance(previous, measured), 2)
            after = round(distance(origin, measured), 2)
            shift = round(distance(origin, previous), 1)
            require(after <= 20 and (not shift or after < before), f'Check roof offset for {area}')
    else:
        sources = {'GSI Japan': 'https://maps.gsi.go.jp/', 'Esri World Imagery': 'https://www.arcgis.com/'}
        require(image['provider'] in sources and image['url'].startswith(sources[image['provider']])
                and 'roofPixel' not in item and 'previousLodge' not in item, f'Invalid visual check for {area}')
    data = dict(season=record['season'], checkedOn=date, sources={}, sourceLabels={}, places=[],
                imagery={k: image[k] for k in ('provider', 'url', 'captured') if k in image})
    counts = Counter()
    sites = data['places']
    for decision in item['places']:
        site = aerial_site(decision, primary, geo, image)
        require(distance(site['point'], origin) < 250 and all(site['point'] != p['point'] for p in sites),
                f'Duplicate or remote site at {area}')
        site['sheet'] = aerial_label(area, decision, record, maps, data, counts)
        for tenant in decision.get('tenants', []):
            require(site['kind'] in ('Lodges', 'Services') and tenant['kind'] in ('Dining', 'Services'),
                    f'Bad tenant at {area}')
            name = tenant['name']
            site.setdefault('food' if tenant['kind'] == 'Dining' else 'services', []).append(name)
            code = aerial_label(area, tenant, record, maps, data, counts)
            if code != site['sheet']:
                site.setdefault('tenantSheets', {})[name] = code
            counts['tenants'] += 1
        counts['linkedToExisting'] += int(decision['feature'] == 'primary')
        counts['parkingSites'] += int('aerialPoint' in site)
        sites.append(site)
    if any('osm' in p for p in sites):
        data.update(osmTimestamp=stamp, attribution='© OpenStreetMap contributors',
                    license='https://opendatacommons.org/licenses/odbl/1-0/')
    precision = Counter(p['precision'] for p in sites)
    row.update({k: counts[k] for k in ('mapLabels', 'currentLabels', 'directoryLabels', 'tenants', 'linkedToExisting')})
    row.update(pins=len(sites), newPins=len(sites) - counts['linkedToExisting'], buildings=precision['building'],
               points=precision['point'], sites=precision['site'], lots=precision['lot'], followUp='aerial-review')
    stats = dict(provider=image['provider'], captured=image.get('captured', ''), beforeRoofM=before, afterRoofM=after,
                 movedM=shift, parkingSites=counts['parkingSites'], **{k: row[k] for k in (
                     'pins', 'linkedToExisting', 'newPins', 'buildings', 'points', 'sites', 'lots', 'tenants',
                     'mapLabels', 'currentLabels', 'directoryLabels')}, nextCheck=item['nextCheck'])
    return data, stats


def aerial_batches(results):
    for start in range(0, len(results), 10):
        part = results[start:start + 10]
        batch = dict(group=part[0]['group'], first=part[0]['area'], last=part[-1]['area'], areas=len(part),
                     withPlaces=sum(bool(r['pins']) for r in part), withNewPins=sum(bool(r['newPins']) for r in part),
                     moved=sum(bool(r['movedM']) for r in part))
        for k in ('pins', 'newPins', 'linkedToExisting', 'buildings', 'points', 'sites', 'lots', 'parkingSites',
                  'tenants', 'mapLabels', 'currentLabels', 'directoryLabels'):
            batch[k] = sum(r[k] for r in part)
        for k, dest in [('beforeRoofM', 'medianBeforeRoofM'), ('afterRoofM', 'medianAfterRoofM')]:
            sample = [r[k] for r in part if r[k] != '']
            batch['roofs'] = len(sample)
            batch[dest] = round(median(sample), 1) if sample else ''
        yield batch


def run(cache, write, date, batch=None, suggest=None, assets=ASSETS):
    from visitor_expansion import Expansion
    from visitor_followup import FollowUp
    from visitor_precision import Precision
    from visitor_site_review import SiteReview
    from visitor_catalog_checks import catalog_checks
    from visitor_catalog_review import CatalogReview
    from visitor_winter_review import WinterReview
    from visitor_entrance_review import EntranceReview
    from visitor_arrival_review import ArrivalReview
    import visitor_large_areas

    records = inventory()
    maps = {x['sheet']: x for x in rows(AUDIT / 'maps.csv')}
    catalog = CatalogReview(read(DATA / 'resort-lodges.json')['lodges'])
    primary = catalog.primary.copy()
    networks = read(DATA / 'resort-mountains.json')
    decisions = defaultdict(list)
    for row in rows(AUDIT / 'review.csv'):
        decisions[row['area']].append(row)
    require(set(decisions) <= records.keys() and {s['id'] for s in maps.values()} == records.keys(),
            'Map inventory changed. Refresh the batch queue before publishing.')
    aerial = read(AUDIT / 'aerial-review/review.json')
    expansion = Expansion(primary, aerial, cache)
    followup = FollowUp(expansion)
    precision = Precision(followup)
    site_review = SiteReview(precision)
    access_review = SiteReview(precision, site_review)
    field_review = SiteReview(precision, access_review)
    primary = expansion.primary
    expected = {area for area in records if decisions[area]} | {i for i, review in aerial.items() if review['places']}
    stale = {f.stem for f in PLACES.glob('*.json') if f.stem in records and f.stem not in expected}
    require(not stale, f'Review stale files before continuing: {stale}')
    stamp = checked_sources(cache, maps, assets)
    features, anchors = load_geo(cache)
    closeups, _ = load_geo(cache, supplemental=True)
    coverage, controls, candidates, outputs, linked = [], [], [], {}, {}
    for offset, (area, record) in enumerate(records.items()):
        group = 1 + offset // 10
        if batch and batch != group:
            continue
        sheets = {k: v for k, v in maps.items() if v['id'] == area}
        originals = {int(t['index']) for t in sheets.values() if t['index']}
        require(originals == set(range(len(record['trailMaps']))), f'Changed inventory for {area}')
        base = primary.get(area, {})
        chosen = decisions[area]
        # Retain the original control sample across subsequent corrections.
        previous = aerial.get(area) or expansion.corrections.get(area, {})
        baseline = previous.get('previousLodge', base)
        test = control(area, record, baseline, features[area])
        if test:
            compare(test, anchors, features[area], baseline)
            controls.append(dict(batch=group, **test))
        geo = features[area] | closeups[area]
        # A later correction can select a polygon already in the original area survey.
        ident = osm(base.get('source', ''))
        if area in expansion.corrections and ident in geo:
            anchors[ident] = geo[ident]
        data, reuse = build(area, record, chosen, base, maps, geo,
                            anchors, cache, stamp, date)
        if area in expansion.corrections and ident:
            expansion.check_building(area, data, geo[ident])
        linked[area] = reuse
        sites = data['places']
        if sites:
            require(area in networks, f'No mountain view for {area}')
            outputs[PLACES / (area + '.json')] = data
        if suggest:
            text = sheet_labels(cache, sheets, record['season'])
            accepted = {r['osm'] for r in chosen}
            for r in proposals(area, record, features[area], text):
                if r['kind'] != 'Access' and r['osm'] not in accepted:
                    candidates.append(dict(batch=group, **r))
        kinds = Counter(r['precision'] for r in sites)
        downloaded = {v['sha'] for v in sheets.values() if v['sha']}
        map_count = sum(r['label'] not in DIRECTORIES for r in chosen)
        current = sum(r['label'] not in DIRECTORIES and sheets[r['sheet']]['edition'] == record['season']
                      for r in chosen)
        access = {osm(row.get('mapSource', '')) for field in ('lodges', 'parking') for row in record.get(field, [])}
        known = sum(p['osm'] in access and p['osm'] not in reuse for p in sites)
        follow = ('mountain-view' if area not in networks else 'obtain-map' if not downloaded else
                  'identify-facilities' if not map_count else 'more-labels')
        coverage.append(dict(batch=group, area=area, season=record['season'], references=len(originals),
                             sheets=len(downloaded), currentSheets=len({s['sha'] for s in sheets.values()
                                if s['sha'] and s['edition'] == record['season']}),
                             lodges=len(record.get('lodges', [])), parkingRecords=len(record.get('parking', [])),
                             mapLabels=map_count, currentLabels=current, directoryLabels=len(chosen) - map_count, pins=len(sites),
                             linkedToExisting=len(reuse), newPins=len(sites) - len(reuse),
                             alreadyInAccess=known,
                             buildings=kinds['building'], points=kinds['point'], sites=kinds['site'], lots=kinds['lot'],
                             tenants=len(chosen) - len(sites), control=test['result'] if test else '', followUp=follow))
    reports = []
    if not batch:
        # Compute historical results before applying the third pass to the still-empty rows.
        village = village_reports(coverage, decisions, maps, outputs, primary, anchors, linked)
        reports.extend(village)
        held = [r for r in dict(village)['village-review/coverage'] if r['status'] == 'held']
        require(list(aerial) == [r['area'] for r in held], 'Aerial review must cover the village gaps in order')
    current = {r['area']: r for r in coverage}
    results = []
    for index, (area, review) in enumerate(aerial.items()):
        if area not in current:
            continue
        base = primary.get(area, {})
        geo = features[area] | closeups[area]
        ident = osm(base.get('source', ''))
        if ident in anchors:
            geo[ident] = anchors[ident]
        data, stats = apply_aerial(current[area], review, records[area], base, maps, geo, cache, stamp, date)
        if data['places']:
            outputs[PLACES / (area + '.json')] = data
        if not batch:
            results.append(dict(group=index // 10 + 1, area=area, acres=held[index]['acres'],
                                terrain='network' if area in networks else 'base', **stats))
    if not batch:
        reports.extend([('aerial-review/coverage', results), ('aerial-review/batches', list(aerial_batches(results)))])
    # The hand-edited pilot starts with current data. Restore moved points for the historical checks.
    for area in expansion.order:
        path = PLACES / (area + '.json')
        if area not in records and not batch:
            outputs[path] = read(path)
            catalog.restore(area, outputs[path])
            field_review.restore_pilot(area, outputs[path])
            access_review.restore_pilot(area, outputs[path])
            site_review.restore_pilot(area, outputs[path])
            precision.restore_pilot(area, outputs[path])
        if path in outputs:
            expansion.apply(area, outputs[path], decisions[area])
            followup.apply(area, outputs[path], maps, assets, networks[area])
            precision.apply(area, outputs[path], networks[area], maps, assets)
            site_review.apply(area, outputs[path], networks[area])
            access_review.apply(area, outputs[path], networks[area])
            field_review.apply(area, outputs[path], networks[area])
            if area in current and area in followup.review:
                kinds = Counter(site['precision'] for site in outputs[path]['places'])
                current[area].update(buildings=kinds['building'], points=kinds['point'], sites=kinds['site'])
    reports.extend([('coverage', coverage), ('controls', controls), ('batches', batches(coverage))])
    if not batch:
        reports.extend(expansion.reports())
        reports.extend(followup.reports())
        reports.extend(precision.reports())
        reports.extend(site_review.reports())
        reports.extend(access_review.reports())
        reports.extend(field_review.reports())
        reports.extend(catalog_checks(outputs, expansion, anchors, features, closeups, catalog.primary))
    catalog.apply(outputs, partial=bool(batch))
    if not batch:
        reports.extend(catalog.reports())
    winter = WinterReview(catalog)
    winter.apply(outputs, partial=bool(batch))
    entrances = EntranceReview(winter)
    entrances.apply(outputs, partial=bool(batch))
    arrivals = ArrivalReview(entrances)
    arrivals.apply(outputs, partial=bool(batch))
    if not batch:
        reports.extend(winter.reports())
        reports.extend(entrances.reports())
        reports.extend(arrivals.reports())
    reports.extend(visitor_large_areas.apply(outputs, networks, cache, assets, partial=bool(batch)))
    for path, data in outputs.items():
        if write:
            if not path.exists() or data != read(path):
                save(path, data)
        else:
            require(read(path) == data, f'Stale data {path.name}')
    for name, result in reports:
        path = AUDIT / (name + '.csv')
        if write:
            table(path, result)
        else:
            require([{k: str(v) for k, v in x.items()} for x in result] ==
                    [r for r in rows(path) if not batch or int(r['batch']) == batch], f'Stale {name}')
    if suggest:
        table(suggest, candidates, ['batch', 'area', 'osm', 'name', 'kind', 'sheet', 'page', 'rule'])
    print(len(coverage), 'non-pilot areas checked,', len(outputs), 'with places,',
          sum(len(d['places']) for d in outputs.values()), 'pins')
    print('Controls:', dict(Counter(r['result'] for r in controls)))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--assets', type=Path, default=ASSETS)
    cli.add_argument('--cache', type=Path, default=CACHE)
    cli.add_argument('--write', action='store_true', help='Generate the reviewed data and scorecards')
    cli.add_argument('--batch', type=int, help='Verify one group of ten')
    cli.add_argument('--suggest', type=Path, help='Write unreviewed name matches outside runtime data')
    cli.add_argument('--date', default='2026-12-18', help='Review date (local YYYY-MM-DD)')
    args = cli.parse_args()
    if args.batch is not None and not 1 <= args.batch <= math.ceil(len(inventory()) / 10):
        cli.error('Batch is outside the map inventory')
    if args.batch and args.write:
        cli.error('Partial batches are read-only')
    run(args.cache, args.write, args.date, args.batch, args.suggest, args.assets)
