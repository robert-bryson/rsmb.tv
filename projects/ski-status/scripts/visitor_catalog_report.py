"""Build the local before/after viewer from checksummed sources. Requires pyproj."""
import argparse
import hashlib
import json
import math
import os
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from pyproj import Transformer

from visitor_catalog_review import CatalogReview, DATE, FOLDER
from visitor_facilities import ASSETS, CACHE, DATA, PLACES, evidence_path, read, require, require_https, rows
from visitor_winter_parking import baseline, prior_places
import visitor_arrival_review as arrival_review
import visitor_entrance_review as entrance_review
import visitor_winter_review as winter_review

CREDITS = {
    'planetarycomputer.microsoft.com': 'USDA NAIP',
    'wms.geo.admin.ch': 'swisstopo / cantons',
    'server.arcgisonline.com': 'Esri World Imagery',
    'wayback.maptiles.arcgis.com': 'Esri World Imagery Wayback',
    'imageserver.gisdata.mn.gov': 'Minnesota Geospatial Information Office',
    'data.geopf.fr': 'IGN France',
    'tiles.kartat.kapsi.fi': 'National Land Survey of Finland',
    'openmaps.gov.bc.ca': 'Province of British Columbia',
    'gis.qldc.govt.nz': 'Queenstown Lakes District Council',
}


@lru_cache(None)
def projection(code):
    return Transformer.from_crs(4326, code, always_xy=True)


def image_geometry(url, item, outline):
    parsed = urlsplit(url)
    args = {k.lower(): v[0] for k, v in parse_qs(parsed.query).items()}
    if parsed.netloc == 'wayback.maptiles.arcgis.com':
        zoom, row, column = map(int, parsed.path.split('/')[-3:])
        epsg = 3857
        limit = math.pi * 6378137
        span = 2 * limit / 2**zoom
        west, north = column * span - limit, limit - row * span
        east, south = west + span, north - span
    elif 'bbox' in args:
        code = args.get('crs') or args.get('srs') or args['bboxsr']
        epsg = int(code.split(':')[-1])
        west, south, east, north = map(float, args['bbox'].split(','))
    else:
        epsg = 4326
        west, south, east, north = map(float, parsed.path.split('/bbox/')[1].split('/')[0].split(','))
    transform = projection(epsg).transform
    scale = math.cos(math.radians(item['origin'][1]))
    width = (east - west) * {4326: scale * 111319.49, 3857: scale, 2056: 1}[epsg]

    def pixel(pt):
        x, y = transform(*pt)
        return [round((x - west) * 1000 / (east - west), 2), round((north - y) * 1000 / (north - south), 2)]

    original = pixel(item['origin'])
    current = pixel(item['point'])
    if any(v < 0 or v > 1000 for v in original + current):
        return None  # Some secondary crops exclude the corrected hotel.
    polygons = [outline] if outline else [b['ring'] for b in item.get('footprints', []) if 'ring' in b]
    files = {r['file'] for r in item.get('references', []) if r['url'] == url and 'file' in r}
    marks = [dict(point=pixel(p['point']), label=p['mark']) for p in item.get('readings', []) if p['file'] in files]
    comparisons = [pixel(p['point']) for p in item.get('anchors', [])]
    return dict(old=original, current=current, width=round(width, 1), credit=CREDITS[parsed.netloc], marks=marks,
                comparisons=[p if all(0 <= v <= 1000 for v in p) else None for p in comparisons],
                outlines=[[pixel(p) for p in polygon] for polygon in polygons])


def build(manifest, destination, winter_manifest=None, entrance_manifest=None, arrival_manifest=None):
    def local_url(path):
        return quote(Path(os.path.relpath(path, destination.parent)).as_posix())

    manifests = [m for m in (manifest, winter_manifest, entrance_manifest, arrival_manifest) if m]
    inventory = {(r['areaId'], r['source']): (r, evidence_path(m.parent.parent, r['relativePath']))
                 for m in manifests for r in read(m)['files']}
    catalog = CatalogReview(read(DATA / 'resort-lodges.json')['lodges'])
    folder = FOLDER
    decisions = [review for block in catalog.decisions.values() for review in block]
    areas = {a['id']: a['name'] for a in read(DATA / 'areas.json')}
    # Replay the historical layer for the original report, including superseded names.
    originals = baseline()
    outputs = {}
    for area in catalog.decisions:
        path = PLACES / (area + '.json')
        outputs[path] = prior_places(area, read(path), originals)
        catalog.restore(area, outputs[path])
    catalog.apply(outputs)
    if winter_manifest:
        folder = winter_review.FOLDER
        winter = winter_review.WinterReview(catalog)
        winter.apply(outputs)
        decisions = winter.decisions
    if entrance_manifest:
        require(winter_manifest, 'Entrance review needs winter evidence')
        folder = entrance_review.FOLDER
        entrances = entrance_review.EntranceReview(winter)
        entrances.apply(outputs)
        decisions = entrances.decisions
    if arrival_manifest:
        require(entrance_manifest, 'Arrival review needs entrance evidence')
        folder = arrival_review.FOLDER
        arrivals = arrival_review.ArrivalReview(entrances)
        arrivals.apply(outputs)
        decisions = arrivals.decisions
        require(all(prior_places(path.stem, read(path), originals) == data for path, data in outputs.items()),
                'Stale published positions')
    cards = []
    for (_, item, _), row in zip(decisions, rows(folder / 'locations.csv'), strict=True):
        area = row['area']
        require(area == item['area'] and row['name'] == item.get('label', item['name']), 'Out of order')
        places = outputs[PLACES / (area + '.json')]['places']
        site, = (p for p in places if p['name'] == row['name'] and p.get('osm', '') == row['feature'])
        require(site['point'] == item['point'] and site['positionCheck']['outcome'] == row['outcome'], 'Stale check')
        frames = []
        for url in [row['source'], *row['evidence'].split(' | ')]:
            if url:
                require_https(url)
        for url in item['images']:
            require_https(url)
            record, path = inventory[area, url]
            require(hashlib.sha256(path.read_bytes()).hexdigest() == record['sha256'], f'Changed source {path}')
            frame = image_geometry(url, item, site.get('outline'))
            if frame:
                frames.append(dict(frame, file=local_url(path),
                                   source=url, captured=record.get('captured'), layer=record['kind'] == 'reference-map'))
        require(frames, f'No image showing both positions for {area}')
        evidence = []
        for ref in item.get('references', []):
            if 'file' not in ref:
                continue
            record, path = inventory[area, ref['url']]
            if record['kind'] in ('visitor-plan', 'visitor-photo'):
                require(hashlib.sha256(path.read_bytes()).hexdigest() == ref['sha256'], 'Changed local source')
                evidence.append(dict(file=local_url(path),
                                     kind='Plan' if record['kind'] == 'visitor-plan' else 'Photo'))
        comparisons = []
        if arrival_manifest:
            comparisons = [r for r in arrival_review.measurements(item) if r['kind'] != 'outline']
            for comparison in comparisons:
                require_https(comparison['source'])
            require(all(any(f['comparisons'][i] for f in frames) for i in range(len(comparisons))),
                    f'No view for a comparison point at {area}')
        cards.append(dict(row, resort=areas[area], frames=frames, localEvidence=evidence, comparisons=comparisons))
    template = Path(__file__).with_suffix('.html').read_text(encoding='utf-8')
    if arrival_manifest:
        template = template.replace('Visitor position review', 'Winter arrival review')
    elif entrance_manifest:
        template = template.replace('Visitor position review', 'Visitor entrance review')
    elif winter_manifest:
        template = template.replace('Visitor position review', 'Winter visitor review')
    payload = json.dumps(dict(date=DATE, cards=cards), ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    destination.write_text(template.replace('__REVIEW_DATA__', payload), encoding='utf-8')
    print(destination, len(cards), 'positions,', sum(len(c['frames']) for c in cards), 'local views')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--manifest', type=Path, default=ASSETS / 'manifests/20261220T194010Z.json')
    cli.add_argument('--winter', action='store_true', help='Show the follow-up on the remaining positions')
    cli.add_argument('--winter-manifest', type=Path, default=winter_review.MANIFEST)
    cli.add_argument('--entrances', action='store_true', help='Show the entrance and signage review')
    cli.add_argument('--entrance-manifest', type=Path, default=entrance_review.MANIFEST)
    cli.add_argument('--arrivals', action='store_true', help='Compare visitor positions with winter arrival evidence')
    cli.add_argument('--arrival-manifest', type=Path, default=arrival_review.MANIFEST)
    cli.add_argument('--output', type=Path)
    args = cli.parse_args()
    name = 'arrival' if args.arrivals else 'entrance' if args.entrances else 'winter' if args.winter else 'catalog'
    output = args.output or CACHE / f'{name}-review.html'
    build(args.manifest, output, args.winter_manifest if args.winter or args.entrances or args.arrivals else None,
          args.entrance_manifest if args.entrances or args.arrivals else None,
          args.arrival_manifest if args.arrivals else None)
