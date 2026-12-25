"""Offline audit. Requires NumPy for lidar, Pillow for GPS photos and pyproj for the entrance review."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import numpy as np

from visitor_catalog_review import CatalogReview, FOLDER, signed_margin
from visitor_facilities import ASSETS, DATA, evidence_index, evidence_path, read, require
from visitor_parking_precision import checked
import visitor_arrival_review as arrival_review
import visitor_entrance_review as entrance_review
import visitor_winter_review as winter_review

MANIFEST = ASSETS / 'manifests/20261220T194010Z.json'


def polygons(feature, source, origin):
    geo = feature['geometry']
    for polygon in [geo['coordinates']] if geo['type'] == 'Polygon' else geo['coordinates']:
        ring = [[round(x, 7), round(y, 7)] for x, y, *_ in polygon[0]]
        if source == 'bdtopo' and abs(ring[0][0] - origin[1]) < .1:
            ring = [[y, x] for x, y in ring]
        yield ring


def matches(control, item, path):
    source = control['source']
    data = read(path)
    for i, record in enumerate(data.get('list', data.get('features', []))):
        props = record['properties']
        if (props.get('id') or props.get('cleabs') or str(i)) != control['feature']:
            continue
        for ring in polygons(record, source, item['origin']):
            if 'ring' in control and ring != control['ring']:
                continue
            if all(signed_margin(item[key], ring) == control[metric]
                   for key, metric in [('origin', 'beforeM'), ('point', 'afterM')]):
                return True
    return False


def sample(points, origin, point):
    # Local coordinates in the archived extracts are east and north metres relative to the old pin.
    x = (point[0] - origin[0]) * 111319.49 * math.cos(math.radians(origin[1]))
    y = (point[1] - origin[1]) * 111319.49
    local = points[(points[:, 0] - x)**2 + (points[:, 1] - y)**2 <= 9]
    if not len(local):
        return None
    return [len(local), int((local[:, 3] == 2).sum()), int((local[:, 3] == 6).sum())]


def check_pixel(pick):
    """Reproject the two native 512 px frames used for the cabin without an outline."""
    query = {k.lower(): v[0] for k, v in parse_qs(urlsplit(pick['url']).query).items()}
    left, bottom, right, top = map(float, query['bbox'].split(','))
    x, y = pick['pixel']
    require(0 <= x < 512 and 0 <= y < 512, 'Invalid roof reading')
    lon = left + (right - left) * x / 512
    lat = top - (top - bottom) * y / 512
    if query.get('bboxsr') == '3857':
        require(query['size'] == '512,512', 'Unexpected Esri crop')
        lon = math.degrees(lon / 6378137)
        lat = math.degrees(math.atan(math.sinh(lat / 6378137)))
    else:
        require(query['srs'] == 'EPSG:4326' and query['width'] == query['height'] == '512', 'Unexpected BC crop')
    require([round(lon, 7), round(lat, 7)] == pick['point'], 'Changed roof reading')


def check_readings(item, records, base):
    from PIL import Image
    from visitor_catalog_report import image_geometry

    references = {r['file']: r for r in item['references'] if 'file' in r}
    for ref in references.values():
        if 'captured' not in ref:
            continue
        stamp = ref['captured'].replace('-', '')
        record = records[item['area'], ref['url']]
        require(record.get('captured') == ref['captured'], 'Changed acquisition date')
        if 'metadata' in ref:
            url = references[ref['metadata']]['url']
            path = evidence_path(base, records[item['area'], url]['relativePath'])
            require(url == record['metadata'] and stamp == str(read(path)['features'][0]['attributes']['SRC_DATE']),
                    'Date differs from Wayback metadata')
        else:
            require('_' + stamp in ref['url'].split('assets=')[0], 'Date differs from NAIP identifier')
    for pick in item.get('readings', []):
        url = references[pick['file']]['url']
        record = records[item['area'], url]
        require(record['kind'] == 'aerial-reference', 'Reading must use archived imagery')
        with Image.open(evidence_path(base, record['relativePath'])) as image:
            x, y = pick['pixel']
            require(0 <= x < image.width and 0 <= y < image.height, 'Reading outside image')
            # Project the saved WGS84 point back into the original raster, independent of display size.
            frame = image_geometry(url, dict(point=pick['point'], origin=pick['point']), None)
            require(frame and all(abs(px - unit * size / 1000) < .5
                                  for px, unit, size in zip((x, y), frame['current'], image.size, strict=True)),
                    f'Changed reading at {item["area"]}')


def check_anchor(anchor, url, path):
    """Re-read the coordinates independently from the original photo, register or page."""
    kind = anchor['kind']
    if kind == 'camera':
        from PIL import Image

        with Image.open(path) as image:
            exif = image.getexif()
            gps = exif.get_ifd(34853)
            shot = exif.get_ifd(34665)[36867][:10].replace(':', '-')
        require(shot == anchor['captured'], 'Photo date changed')

        def degrees(index):
            sign = -1 if gps[index - 1] in ('S', 'W') else 1
            return sign * sum(float(v) / 60**i for i, v in enumerate(gps[index]))
        coords = degrees(4), degrees(2)
    elif kind in ('address', 'street'):
        data = read(path)
        if 'features' in data:
            coords, = (r['geometry']['coordinates'] for r in data['features']
                       if anchor['label'].upper().startswith(r['properties']['FULLSTREET']))
        else:
            if 'results' in data:
                pt, = (r['geometry'] for r in data['results'] if anchor['label'] ==
                       r['attributes']['stn_label'] + ' ' + r['attributes']['adr_number'])
            else:
                match, = data['result']['addressMatches']
                require(match['matchedAddress'].startswith(anchor['label'].split(',')[0].upper()), 'Street changed')
                pt = match['coordinates']
            coords = pt['x'], pt['y']
    else:
        page = path.read_text(encoding='utf-8', errors='replace')
        if kind == 'photo tag':
            photo_id, = parse_qs(urlsplit(url).query)['id']
            raw, = re.findall(r'"photo-geo-models":\[\{"data":(\{[^{}]+\})', page)
            photo = json.loads(raw)
            require(photo['id'] == photo_id and photo['hasGeo'] and
                    f'"dateTaken":"{anchor["captured"]} ' in page, 'Photo metadata changed')
            coords = photo['longitude'], photo['latitude']
        else:
            lon, lat = anchor['point']
            if kind == 'tourism':
                require(f'daddr={lat},{lon}' in page, 'Changed directions destination')
            else:
                require(re.search(rf'(?<![\d.]){re.escape(str(lat))}0?0?(?![\d.]).{{1,65}}?'
                                  rf'(?<![\d.]){re.escape(str(lon))}0?0?(?![\d.])', page, re.S),
                        f'Coordinate pair missing for {anchor["label"]}')
            return
    require([round(v, 7) for v in coords] == anchor['point'], f'Changed coordinates for {anchor["label"]}')


def check_parking_photos(assets):
    """Re-read the original EXIF tags without adding Pillow to the map data generator."""
    import visitor_winter_parking as parking

    verified = set()
    for group in parking.batches(parking.GROUND):
        files = evidence_index(assets, group['manifest'])
        for case in group['reviews']:
            for control in case['controls']:
                if control.get('metadata') == 'EXIF GPS':
                    photo = checked(control['image'], case['area'], files, assets)
                    check_anchor(control | dict(label=case['area']), control['source'], photo)
                    verified.add(control['image']['sha256'])
    for group in parking.batches(parking.ONSITE):
        files = evidence_index(assets, group['manifest'])
        for case in group['reviews']:
            for photo in case['photos']:
                if 'point' in photo:
                    path = checked(photo['image'], case['area'], files, assets)
                    check_anchor(dict(kind='camera', captured=photo['captured'], point=photo['point'], label=case['area']),
                                 photo['image']['url'], path)
                    verified.add(photo['image']['sha256'])
    require(verified, 'Missing parking photos with GPS metadata')
    print(len(verified), 'distinct parking photo coordinates and capture dates verified from EXIF')


def check_followup(manifest, sources, verified, stage):
    records = {(r['areaId'], r['source']): r for r in read(manifest)['files']}
    catalog = CatalogReview(read(DATA / 'resort-lodges.json')['lodges'])
    counts = Counter()
    winter = winter_review.WinterReview(catalog)
    review = winter if stage == 'winter' else entrance_review.EntranceReview(winter)
    if stage == 'arrival':
        review = arrival_review.ArrivalReview(review)
    for _, item, _ in review.decisions:
        area = item['area']
        old, = (old for _, old, _ in catalog.decisions[area] if old['name'] == item['name'])
        for ref in item['references']:
            if 'file' in ref:
                record = records[area, ref['url']]
                require(record['sha256'] == ref['sha256'], 'Changed follow-up evidence')
                counts['references'] += 1
        if stage != 'winter':
            check_readings(item, records, manifest.parent.parent)
            counts['readings'] += len(item.get('readings', []))
        if stage == 'arrival':
            refs = {r['file']: r['url'] for r in item['references'] if 'file' in r}
            for anchor in item['anchors']:
                url = refs[anchor['file']]
                check_anchor(anchor, url, evidence_path(manifest.parent.parent, records[area, url]['relativePath']))
                counts['anchors'] += 1
        for b in item['footprints']:
            key = b['source']
            kind = 'building-layer' if key == 'bdtopo' else 'building-extract'
            require(any(matches(b, item, f) for f in sources[area, kind, old[key]]),
                    f'Footprint mismatch at {area}')
            counts['outlines'] += 1
        for pick in item.get('roofPicks', []):
            require(sources[area, 'aerial-reference', pick['url']], 'Missing roof photo')
            check_pixel(pick)
            counts['roofPicks'] += 1
        if 'address' in item:
            address = item['address']
            path, = sources[area, 'visitor-reference', address['url']]
            data = read(path)
            if 'adresser' in data:
                point, = ([r['representasjonspunkt'][k] for k in ('lon', 'lat')]
                          for r in data['adresser'] if r['adressetekst'] == address['label'])
            else:
                point, = (r['geometry']['coordinates'] for r in data['features']
                          if r['properties']['ADDRESS_FULL'] == address['label'])
            require([round(v, 7) for v in point] == address['point'], f'Changed winter address at {area}')
            counts['addresses'] += 1
        if 'lidar' in item:
            paths = sources[area, 'lidar-extract', old['lidar']['url']]
            require(any(all(sample(points, item['origin'], item[key]) == item['lidar'][when]
                            for key, when in [('origin', 'before'), ('point', 'after')])
                        for points in (np.load(path, allow_pickle=False) for path in paths)),
                    f'Winter lidar mismatch at {area}')
            counts['surveys'] += 1
        counts['checks'] += 1
    print(len(verified), 'files including', stage, 'evidence', dict(counts))


def index_sources(manifest, sources, verified):
    base = manifest.parent.parent
    for entry in read(manifest)['files']:
        path = evidence_path(base, entry['relativePath'])
        if path not in verified:
            verified[path] = hashlib.sha256(path.read_bytes()).hexdigest()
        require(verified[path] == entry['sha256'] and path.stat().st_size == entry['byteCount'],
                f'Changed reference {path}')
        sources[entry['areaId'], entry['kind'], entry['source']].add(path)


def audit(manifest, winter_manifest=None, entrance_manifest=None, arrival_manifest=None):
    sources = defaultdict(set)
    verified = {}
    index_sources(manifest, sources, verified)
    counts = Counter()
    for file in sorted(FOLDER.glob('batch-*.json')):
        for item in read(file):
            area = item['area']
            target = area + ' / ' + item['name']
            for url in item['images']:
                require(sources[area, 'aerial-reference', url] or sources[area, 'reference-map', url],
                        f'Missing imagery for {target}')
            for control in item.get('footprints', []):
                key = control['source']
                kind = 'building-layer' if key == 'bdtopo' else 'building-extract'
                require(any(matches(control, item, f) for f in sources[area, kind, item[key]]),
                        f'Geometry mismatch at {target} from {key}')
                counts[key] += 1
            if 'address' in item:
                address = item['address']
                require(any([round(r['geometry'][k], 7) for k in ('x', 'y')] == address['point']
                            for f in sources[area, 'address-layer', address['url']] for r in (read(f).get('features') or read(f)['results'])),
                        f'Address mismatch at {target}')
                counts['addresses'] += 1
            for name in ('listing', 'tenant'):
                if name in item:
                    ref = item[name]
                    require(any(f['properties']['id'] == ref['id'] and f['properties']['@name'] == ref['name']
                                and [round(x, 7) for x in f['geometry']['coordinates']] == ref['point']
                                for path in sources[area, 'place-extract', item['places']] for f in read(path)['list']),
                            f'Listing mismatch at {target}')
                    counts['listings'] += 1
            if 'lidar' in item:
                survey = item['lidar']
                def agrees(path):
                    pts = np.load(path, allow_pickle=False)
                    return all(sample(pts, item['origin'], item[key]) == survey[when]
                               for key, when in [('origin', 'before'), ('point', 'after')])
                require(any(agrees(f) for f in sources[area, 'lidar-extract', survey['url']]),
                        f'Survey mismatch at {target}')
                counts['surveys'] += 1
            if 'transit' in item:
                feed, = sources[area, 'transit-feed', item['sources'][0]]
                reference = item['transit']
                with zipfile.ZipFile(feed) as z:
                    def table(filename):
                        with io.TextIOWrapper(z.open(filename), encoding='utf-8-sig') as f:
                            return list(csv.DictReader(f))
                    stop, = (r for r in table('stops.txt') if r['stop_id'] == reference['stop'])
                    require(table('feed_info.txt')[0]['feed_version'] == reference['feedVersion']
                            and [float(stop[k]) for k in ('stop_lon', 'stop_lat')] == reference['point'],
                            'Changed transit reference')
                counts['stops'] += 1
            counts['checks'] += 1
    print(len(verified), 'unique files verified', dict(counts))
    for stage, path in [('winter', winter_manifest), ('entrance', entrance_manifest), ('arrival', arrival_manifest)]:
        if path:
            index_sources(path, sources, verified)
            check_followup(path, sources, verified, stage)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=MANIFEST)
    parser.add_argument('--winter', action='store_true', help='Also check the winter follow-up evidence')
    parser.add_argument('--winter-manifest', type=Path, default=winter_review.MANIFEST)
    parser.add_argument('--entrances', action='store_true', help='Include winter and entrance evidence')
    parser.add_argument('--entrance-manifest', type=Path, default=entrance_review.MANIFEST)
    parser.add_argument('--arrivals', action='store_true', help='Include winter arrival comparisons and GPS checks')
    parser.add_argument('--arrival-manifest', type=Path, default=arrival_review.MANIFEST)
    parser.add_argument('--ground', action='store_true', help='Also check GPS tags on parking photos')
    args = parser.parse_args()
    audit(args.manifest, args.winter_manifest if args.winter or args.entrances or args.arrivals else None,
          args.entrance_manifest if args.entrances or args.arrivals else None,
          args.arrival_manifest if args.arrivals else None)
    if args.ground:
        check_parking_photos(args.manifest.parent.parent)
