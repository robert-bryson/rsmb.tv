"""Measure the reviewed winter map sample. All inputs are local and pinned by maps.json.

Vision output is a candidate list. Pixel positions never create coordinates or
update the map. PDF layer readers below apply only to these exact exports.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import unicodedata

import numpy as np
from PIL import Image
import pypdf

from visitor_snapshots import pilot_inventory

ROOT = Path(__file__).resolve().parents[1]
PILOT = ROOT / 'research/map-pilot'
METERS = 111195


def read(path):
    return json.loads(path.read_text())


def save_rows(path, fields, rows):
    with path.open('w', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=fields.split(), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def normalized(name):
    text = unicodedata.normalize('NFKD', name.casefold())
    plain = ''.join(c for c in text if not unicodedata.combining(c) and c not in "'’")
    return ' '.join(''.join(c if c.isalnum() else ' ' for c in plain).split())


def extract(files, cache):
    images = cache / 'render'
    images.mkdir(exist_ok=True, parents=True)
    reader = cache / 'read-labels'
    subprocess.run(['swiftc', '-module-cache-path', cache / 'swift-cache', ROOT / 'scripts/read-resort-map.swift',
                    '-o', reader], check=True)
    for key, path in files.items():
        output = images / (key + '.png')
        if path.suffix == '.pdf':
            subprocess.run(['pdftotext', '-layout', path, cache / (key + '.text')], check=True)
            if key == 'cortina1':  # Native-text hut directory
                continue
            subprocess.run(['pdftoppm', '-scale-to', '3400', '-singlefile', '-png', path, images / key], check=True)
        else:
            image = Image.open(path).convert('RGB')
            image.thumbnail((3400, 3400))
            image.save(output)
        subprocess.run([reader, output], check=True)


def candidates(key, path, cache):
    result = {}
    if key != 'cortina1':
        for hit in read(cache / 'render' / (key + '.png.json')):
            label = normalized(hit['text'])
            if label not in result or hit['confidence'] > result[label]['confidence']:
                result[label] = {k: hit[k] for k in ('x', 'y', 'angle', 'confidence')}
    if path.suffix == '.pdf':
        text = (cache / (key + '.text')).read_text()
        for cell in re.split(r' {2,}|[\r\n\f]', text):
            result[normalized(cell)] = {'native': 1}
    return result


def label_test(files, sheets, cache, views, out, pilot):
    grouped = defaultdict(dict)
    counts, by_sheet = {}, {}
    for key, path in files.items():
        lookup = candidates(key, path, cache)
        lookup.pop('', None)
        counts[key] = len(lookup)
        by_sheet[key] = set(lookup)
        if key.endswith('0') or key in ('nelson1', 'nelson2', 'nelson3'):
            for text, hit in lookup.items():
                grouped[sheets[key]['area']].setdefault(text, {'sheet': key, **hit})
    rows = []
    result = {}
    for area, lookup in grouped.items():
        result[area] = {}
        for kind in ('lift', 'trail'):
            names = views[area].get(kind + 'Names', [])
            for name in names:
                key = normalized(name)
                # Numerals alone can also label sectors, contour heights, or a map key.
                hit = lookup.get(key) if any(c.isalpha() for c in key) else None
                rows.append(dict(area=area, kind=kind, name=name, **(hit or {})))
            result[area][kind] = [sum('sheet' in r for r in rows if r['area'] == area and r['kind'] == kind), len(names)]
    save_rows(out / 'labels.csv', 'area kind name sheet native x y angle confidence', rows)
    return {'matches': result, 'uniqueTextCandidates': counts, 'visitors': visitor_test(sheets, by_sheet, out, pilot)}


def distance(a, b):
    return METERS * math.hypot((a[0] - b[0]) * math.cos(math.radians(a[1])), a[1] - b[1])


def visitor_test(sheets, labels, out, pilot):
    targets = defaultdict(dict)
    inventory = {}
    for area in {m['area'] for m in sheets.values()}:
        places = pilot[area]['places']
        inventory[area] = places
        for site in places:
            for label in [site['name'], *site.get('food', []), *site.get('services', [])]:
                targets[area].setdefault(label, []).append(site)
    rows = []
    with (PILOT / 'visitor-inventory.csv').open() as stream:
        for row in csv.DictReader(stream):
            sheet = row['sheet']
            area = sheets[sheet]['area']
            match = targets[area].get(row['target'], [])
            if row['target'] and len(match) != 1:
                raise ValueError('Review missing or ambiguous target ' + row['target'])
            rows.append(dict(sheet=sheet, category=row['category'], name=row['name'],
                             exact=int(normalized(row['name']) in labels[sheet]),
                             osm=match[0]['osm'] if match else '', level=match[0]['precision'] if match else ''))
    save_rows(out / 'visitors.csv', 'sheet category name exact osm level', rows)
    offsets, outside, seen = [], [], set()
    with (PILOT / 'building-checks.csv').open() as stream:
        for row in csv.DictReader(stream):
            site, = [p for p in inventory[row['area']] if short_id(p['osm']) == row['building']]
            if row['node'] in seen:
                raise ValueError('Repeated POI check ' + row['node'])
            seen.add(row['node'])
            delta = distance(site['point'], [float(row['lon']), float(row['lat'])])
            offsets.append(delta)
            if row['inside'] != 'True':
                outside.append(row['name'])
    controls = {}
    for name, source in read(PILOT / 'sources.json')['LTS'].items():
        site, = [item for item in inventory[sheets['gardena0']['area']] if item['osm'] == source['osm']]
        controls[name] = round(distance(site['point'], source['point']), 1)
    return dict(italianOffsets=controls, inventory=len(rows), exact=sum(r['exact'] for r in rows),
                placed=sum(bool(r['osm']) for r in rows), nodeOffsets=distribution(offsets), outside=outside)


def short_id(key):
    return key[0] + key.split('/')[1]


def rings(feature):
    # This pilot has only one relation, all exterior ways. Never fill
    # an unseen courtyard if a later revision introduces interior rings.
    parts = feature.get('members', [feature])
    if any(part.get('role', 'outer') != 'outer' for part in parts):
        raise ValueError('Review new multipolygon roles')
    pending = [[(p['lon'], p['lat']) for p in part['geometry']] for part in parts]
    while pending:
        path = pending.pop()
        while path[0] != path[-1]:
            part = next((p for p in pending if path[-1] in (p[0], p[-1])), None)
            if not part:
                raise ValueError('Unclosed source polygon')
            pending.remove(part)
            path.extend((part if path[-1] == part[0] else part[::-1])[1:])
        yield path


def inside(point, feature):
    x, y = point
    return any(sum((ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax
                   for (ax, ay), (bx, by) in zip(path, path[1:])) % 2 for path in rings(feature))


def verify_anchors(cache, sheets, out, pilot):
    sources = read(PILOT / 'sources.json')
    with (PILOT / 'building-checks.csv').open() as stream:
        checks = list(csv.DictReader(stream))
    with (PILOT / 'visitor-inventory.csv').open() as stream:
        inventory = list(csv.DictReader(stream))
    suggestions = []
    for key in sources['OSM']:
        area = sheets[key + '0']['area']
        data = pilot[area]
        features = {}
        for suffix in (['base', 'osm'] if key in sources['base'] else ['osm']):
            raw = read(cache / (key + '.' + suffix))
            if raw['osm3s']['timestamp_osm_base'] != data['osmTimestamp']:
                raise ValueError('Review changed OpenStreetMap extract for ' + area)
            features.update((item['type'][0] + str(item['id']), item) for item in raw['elements'])
        # Name-only baseline. Score against the separately reviewed target,
        # allowing a venue's node as well as its documented host.
        for target in (row for row in inventory if row['sheet'][:-1] == key):
            candidates = [ref for ref, obj in features.items()
                          if normalized(obj['tags'].get('name', '')) == normalized(target['name'])]
            if not candidates:
                continue
            outcome = 'ambiguous'
            if len(candidates) == 1:
                ref = candidates[0]
                host = next((p for p in data['places'] if target['target'] in
                             [p['name'], *p.get('food', []), *p.get('services', [])]), None)
                valid = host and (ref == short_id(host['osm']) or (target['category'] == 'dining' and
                         any(c['node'] == ref and c['building'] == short_id(host['osm']) for c in checks)))
                outcome = 'correct' if valid else 'wrong type or location'
            suggestions.append(dict(sheet=target['sheet'], name=target['name'],
                                    osm=' '.join(sorted(candidates)), result=outcome))
        for site in data['places']:
            ref = short_id(site['osm'])
            if site['precision'] == 'junction':
                hits = [road['geometry'][road['nodes'].index(int(ref[1:]))] for road in features.values()
                        if 'highway' in road['tags'] and int(ref[1:]) in road.get('nodes', [])]
                if len(hits) < 2 or any([pt['lon'], pt['lat']] != site['point'] for pt in hits):
                    raise ValueError('Check road junction ' + ref)
                continue
            feature = features[ref]
            if ref.startswith('n'):
                valid = site['point'] == [feature['lon'], feature['lat']]
            else:
                valid = inside(site['point'], feature)
                if site.get('outline'):
                    valid &= site['outline'] == [list(p) for p in next(rings(feature))]
                if site['precision'] == 'building':
                    valid &= 'building' in feature['tags']
            if not valid or feature['tags'].get('access') in ('no', 'private'):
                raise ValueError('Check site ' + ref)
        for row in (c for c in checks if c['area'] == area):
            node = features[row['node']]
            point = (node['lon'], node['lat'])
            if point != (float(row['lon']), float(row['lat'])) or str(inside(point, features[row['building']])) != row['inside']:
                raise ValueError('Recheck ' + row['name'])
    save_rows(out / 'name-suggestions.csv', 'sheet name osm result', suggestions)
    path = read(ROOT / 'data/terrain-supplements.json')['areas']['nelson-nordic-ski-club']['extensions'][0]
    way, = [e for e in read(cache / 'extend.osm')['elements'] if e['id'] == path['id']]
    before, after = (way['nodes'].index(n) for n in (1484400038, 5220282455))
    if path['path'] != [[round(p['lon'], 6), round(p['lat'], 6)] for p in way['geometry'][before:after + 1][::-1]]:
        raise ValueError('Recheck Great Northern Trail extent')


def station_test(views, out):
    summary = defaultdict(Counter)
    rows, errors = [], []
    with (PILOT / 'station-pairs.csv').open() as stream:
        for row in csv.DictReader(stream):
            area = row['area']
            record = dict(area=area, id=row['id'], result='no unique number')
            if row['osm']:
                start, end, valley, top = [(float(row[k + 'Lon']), float(row[k + 'Lat']))
                                           for k in ('start', 'end', 'valley', 'mountain')]
                if not any(l['name'] == row['mapped'] and l['path'][0] == list(start) and l['path'][-1] == list(end)
                           for l in views[area]['lifts']):
                    raise ValueError('Recheck local geometry for ' + row['id'])
                ordered = [distance(start, valley), distance(end, top)]
                swapped = [distance(start, top), distance(end, valley)]
                errors.extend(ordered)
                record.update(zip(('valley', 'mountain', 'reversedStart', 'reversedEnd'),
                                  (round(d, 1) for d in ordered + swapped)))
                record['result'] = ('within 100 m' if max(ordered) <= 100 else
                                    'reversed only' if max(swapped) <= 100 else 'review')
            summary[area][record['result']] += 1
            rows.append(record)
    save_rows(out / 'station-errors.csv', 'area id valley mountain reversedStart reversedEnd result', rows)
    return {'candidates': summary, 'ordered': distribution(errors)}


def distribution(values):
    median, p90, largest = np.percentile(values, [50, 90, 100])
    return dict(n=len(values), median=round(float(median), 1), p90=round(float(p90), 1),
                maximum=round(float(largest), 1), within20=sum(float(d) <= 20 for d in values))


def transform(page):
    viewport = page['/VP'][0].get_object()
    measure = viewport['/Measure']
    bounds = np.array(viewport['/BBox'], dtype=float).reshape(2, 2)
    page_pts = bounds[0] + np.diff(bounds, axis=0) * np.array(measure['/LPTS'], float).reshape(-1, 2)
    lon_lat = np.array(measure['/GPTS'], float).reshape(-1, 2)[:, ::-1]
    model = np.linalg.lstsq(np.c_[page_pts, np.ones(len(page_pts))], lon_lat, rcond=None)[0]
    return lambda xy: np.c_[xy, np.ones(len(xy))] @ model


def fernie(page, view):
    resources = page['/Resources']['/Properties']
    assert resources['/OC9']['/Name'] == 'Chairlift_Lines'
    assert resources['/OC7']['/Name'] == 'Fernie_Resort_Bound'
    convert = transform(page)
    content = page.get_contents().get_data().decode('latin1')
    layer = content.split('/OC /OC9 BDC')[1].split('EMC')[0]
    pairs = []
    for line in layer.splitlines():
        if not line.endswith(' S'):
            continue
        points = re.findall(r'([-\d.]+) ([-\d.]+) [ml]\b', line)
        a, b = convert(np.array([points[0], points[-1]], float))
        choices = []
        for lift in view['lifts']:
            path = lift['path']
            for start, end in ((a, b), (b, a)):
                errors = [distance(start, path[0]), distance(end, path[-1])]
                choices.append((sum(errors), lift['name'], errors))
        _, name, errors = min(choices)
        pairs.append(dict(nearest=name, errors=[round(e, 1) for e in errors], accepted=max(errors) <= 100))
    accepted = [pair for pair in pairs if pair['accepted']]
    assert len(accepted) == len({pair['nearest'] for pair in accepted})
    return {'lifts': pairs, 'accepted': distribution([d for pair in accepted for d in pair['errors']])}


def nelson_strokes(page):
    resources = page['/Resources']
    stream = page.get_contents().get_data().decode('latin1')
    forms = [resources['/XObject'][ref] for key, ref in re.findall(r'/OC (/\w+) BDC\s+(/\w+) Do', stream)
             if resources['/Properties'][key]['/Name'].startswith('Trails - ')]
    form, = forms
    data = form.get_data().decode('latin1')
    assert '0.480000000 0 0 -0.480000000 0 864 cm' in data
    assert '1 0 0 1 -112.499999 -112.499999 cm' in data
    # A fill can follow a stroke without another width command. Only
    # continuous move/line sequences ending in S describe centerlines.
    points, active = [], False
    for line in data.splitlines():
        if ' w ' in line:
            active = line.startswith('9.44881889 w ')
        if active and (line.endswith(' m') or (points and line.endswith(' l'))):
            if line.endswith(' m'):
                points = []
            x, y = map(float, line.split()[:2])
            points.append((x * .48 - 54, 918 - y * .48))
        else:
            if line == 'S' and len(points) >= 2:
                yield np.array(points)
            points = []


# Hand-read junction dots on the two 1000 x 1200 preview sheets. Endpoints
# of a simplified path are a weak proxy for a junction. Keep both measures.
DOTS = {
    'nelson2': [(821, 141), (709, 576), (496, 695), (21, 1097)],
    'nelson3': [(78, 110), (331, 497), (702, 617), (835, 961), (897, 1032), (945, 1127)],
}


def nelson(page, view, key):
    # Compare unique vertices within the printed frame to the closest mapped
    # ski segment. Repeated outlines and halo strokes do not increase weight.
    xy = np.unique(np.concatenate(list(nelson_strokes(page))), axis=0)
    inside = ((xy >= 0) & (xy <= [720, 864])).all(axis=1)
    test = transform(page)(xy[inside])
    scale = METERS * np.array([math.cos(math.radians(49.39)), 1])
    paths = [np.array(t['path']) * scale for t in view['trails'] if t['use'] == 'nordic']
    starts = np.concatenate([p[:-1] for p in paths])
    delta = np.concatenate([np.diff(p, axis=0) for p in paths])
    length2 = np.maximum((delta ** 2).sum(axis=1), 1e-10)
    def nearest(point):
        v = point - starts
        t = np.clip((v * delta).sum(axis=1) / length2, 0, 1)
        return float(np.linalg.norm(v - t[:, None] * delta, axis=1).min())

    endpoints = np.concatenate([p[[0, -1]] for p in paths])
    dots = transform(page)(np.array(DOTS[key]) * [.72, -.72] + [0, 864])
    return {'vertices': distribution([nearest(point) for point in test * scale]),
            'dots': [dict(segment=round(nearest(point), 1),
                          endpoint=round(float(np.linalg.norm(endpoints - point, axis=1).min()), 1))
                     for point in dots * scale]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets-root', type=Path, required=True)
    parser.add_argument('--cache', type=Path, required=True, help='Private OCR scratch directory')
    parser.add_argument('--extract', action='store_true', help='Render and run Vision again (macOS, Poppler, Swift)')
    parser.add_argument('--verify-anchors', action='store_true', help='Check original local OSM extracts')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    views = read(ROOT / 'data/resort-mountains.json')
    sheets = read(PILOT / 'maps.json')
    files = {key: args.assets_root / item['file'] for key, item in sheets.items()}
    for key, path in files.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != sheets[key]['sha256']:
            raise ValueError('Changed sheet, verify edition and layers before use: ' + key)
    if args.extract:
        extract(files, args.cache)
    pilot = pilot_inventory(sheets)
    if args.verify_anchors:
        verify_anchors(args.cache, sheets, args.out, pilot)
    summary = label_test(files, sheets, args.cache, views, args.out, pilot)
    summary['stations'] = station_test(views, args.out)
    for key in ('nelson2', 'nelson3', 'fernie3'):
        page = pypdf.PdfReader(files[key]).pages[0]
        view = views[sheets[key]['area']]
        summary[key] = fernie(page, view) if key == 'fernie3' else nelson(page, view, key)
        if key == 'nelson2':
            baseline = [line for line in view['trails'] if line['name'] != 'Euphrates Rail Trail']
            summary['beforeExtension'] = nelson(page, {'trails': baseline}, key)
    (args.out / 'results.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
