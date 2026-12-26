"""Build the local parking comparison page using the archived images, without a map service."""
import argparse
import json
import math
import os
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

import visitor_winter_parking as winter_parking
from visitor_facilities import ASSETS, CACHE, DATA, PLACES, evidence_index, read, require, require_https, rows
from visitor_parking_precision import FOLDER, SURVEY, checked, queue


def projection(url):
    """Map WGS84 positions to a square SVG viewBox on a saved export, crop or XYZ tile."""
    parsed = urlsplit(url)
    args = parse_qs(parsed.query)
    geographic = '/bbox/' in parsed.path
    if geographic:
        west, south, east, north = map(float, parsed.path.split('/bbox/')[1].split('/')[0].split(','))
    elif 'BBOX' in args:
        geographic = args.get('SRS') == ['EPSG:4326']
        require(geographic or args.get('CRS') == ['EPSG:3857'], 'Unexpected WMS projection')
        west, south, east, north = map(float, args['BBOX'][0].split(','))
    elif 'bbox' in args:
        west, south, east, north = map(float, args['bbox'][0].split(','))
        geographic = args['bboxSR'] == ['4326']
        require(geographic or args['bboxSR'] == ['3857'], 'Unknown projection')
    else:
        if 'TILEMATRIX' in args:
            zoom, x, y = [int(args[key][0]) for key in ('TILEMATRIX', 'TILECOL', 'TILEROW')]
        else:
            zoom, x, y = [int(Path(part).stem) for part in parsed.path.split('/')[-3:]]
            if parsed.hostname in ('clarity.maptiles.arcgis.com', 'wayback.maptiles.arcgis.com', 'maps.wien.gv.at'):
                x, y = y, x
        limit = math.pi * 6378137
        span = 2 * limit / (2 ** zoom)
        west, north = x * span - limit, limit - y * span
        east, south = west + span, north - span

    def project(point):
        lon, lat = point
        if not geographic:
            lon, lat = 6378137 * math.radians(lon), 6378137 * math.asinh(math.tan(math.radians(lat)))
        return [round(640 * (lon - west) / (east - west), 2), round(640 * (north - lat) / (north - south), 2)]

    return project


def check_links(row):
    """Validate the CSV links as well as the files in the evidence manifest."""
    for key in ('source', 'additionalGuide', 'referenceSource', 'plan', 'operatorSource', 'contact'):
        if row.get(key):
            require_https(row[key])
    for url in row.get('guides', '').split(' | '):
        if url:
            require_https(url)


def check_review_row(row, review, pin, batch, resort, folder):
    check_links(row)
    if folder == FOLDER:
        require(not any(row.get(k) for k in ('question', 'contact', 'operatorSource')), 'Unexpected operator details')
        return
    expected = winter_parking.result(review, pin, batch, resort, folder)
    require(row == {key: str(value) for key, value in expected.items()}, f"Stale parking review at {review['area']}")


def report(assets, output, folder=FOLDER):
    catalog = {r['id']: r for r in read(DATA / 'areas.json')}
    originals = winter_parking.positions_after(folder)
    winter = folder != FOLDER
    links = {} if winter else {r['area']: r for r in rows(FOLDER / 'approaches.csv')}
    survey = {} if winter else {(r['area'], r['name']): r for r in queue()}
    files, reviews = {}, []
    for source in ([folder] if winter else [SURVEY, folder]):
        for number, path in enumerate(sorted(source.glob('batch-*.json')), 1):
            batch = read(path)
            files.update(evidence_index(assets, batch['manifest']))
            reviews.extend((number, review) for review in batch.get('reviews', []))
    results = []
    for row, (batch, review) in zip(rows(folder / 'locations.csv'), reviews, strict=True):
        area = row['area']
        require(area in catalog and area == review['area'] and row['name'] == review.get('before', review)['name'],
                'Parking cases changed')
        data = read(PLACES / (area + '.json'))
        data = winter_parking.prior_places(area, data, originals)
        if winter:
            previous = review['before']['point']
            views = [review['view'], review['original'], *review['otherViews']]
        else:
            old = survey[area, row['name']]
            previous = [float(old['lon']), float(old['lat'])]
            views = [review['view'], dict(url=old['aerial'], sha256=old['viewSha256'], provider=old['imagery']),
                     *review.get('additionalViews', [])]
        pin, = [p for p in data['places'] if p['name'] == row['name']]
        require(pin['point'] == [float(row['lon']), float(row['lat'])], 'Stale parking positions')
        check_review_row(row, review, pin, batch, catalog[area], folder)
        points = dict(current=pin['point'], previous=previous)
        if row['referenceType']:
            points['published'] = [float(row['referenceLon']), float(row['referenceLat'])]
        if approach := review.get('approach'):
            points.update(junction=approach['point'], directory=approach['garageReference'])
            views.append(approach['view'])
        controls = []
        if folder == winter_parking.GROUND:
            checks = winter_parking.ground_checks(review, pin['point'], files, assets)
            for i, (control, check) in enumerate(zip(review['controls'], checks, strict=True), 1):
                points[f'control{i}'] = control['point']
                if 'image' in control:
                    path = checked(control['image'], area, files, assets)
                    check['src'] = quote(os.path.relpath(path, output.parent))
                    check['alt'] = control['alt']
                    check['credit'] = control.get('credit') or urlsplit(check['source']).hostname
                controls.append(check)
        if folder == winter_parking.ONSITE:
            checks = winter_parking.onsite_photos(review, pin['point'], files, assets)
            for i, (photo, check) in enumerate(zip(review['photos'], checks, strict=True), 1):
                path = checked(photo['image'], area, files, assets)
                if 'point' in photo:
                    points[f'control{i}'] = photo['point']
                controls.append(dict(kind='camera' if 'point' in photo else 'photo', source=check['page'],
                                     captured=check['timing'], credit=check['credit'], note=check['caption'],
                                     alt=photo['alt'],
                                     src=quote(os.path.relpath(path, output.parent)),
                                     distanceM=check['cameraDistanceM'], lon=check['cameraLon'], lat=check['cameraLat']))
            # WordPress archives can point to the operator's human-readable contact page.
            if urlsplit(row['contact']).path == '/wp-json/wp/v2/pages':
                guide, = [g for g in review['guides'] if g['url'] == row['contact']]
                page, = read(checked(guide, area, files, assets))
                require_https(page['link'])
                require(urlsplit(page['link']).hostname == urlsplit(row['contact']).hostname,
                        'Unexpected operator contact host')
                row['contact'] = page['link']
        frames = []
        for i, view in enumerate(views):
            photo = checked(view, area, files, assets)
            project = projection(view['url'])
            coords = {label: project(point) for label, point in points.items()}
            target = 'current' if not i or (folder in winter_parking.PHOTO_REVIEWS and i != 1) else 'previous'
            require(all(0 <= v <= 640 for v in coords[target]), f'Image does not cover {area}')
            rings = []
            if pin.get('outline'):
                rings = [list(map(project, ring)) for ring in [pin['outline'], *pin.get('parkingHoles', [])]]
            date = 'release ' + view['release'] if 'release' in view else view.get('captured')
            label = [view['provider'], date, 'original' if i == 1 else '']
            frames.append(dict(src=quote(os.path.relpath(photo, output.parent)), url=view['url'],
                               label=' · '.join(filter(bool, label)), points=coords, rings=rings))
        documents = []
        if folder == winter_parking.SNOW or folder in winter_parking.PHOTO_REVIEWS:
            for guide in review['guides']:
                path = checked(guide, area, files, assets)
                if path.suffix.lower() not in ('.pdf', '.jpg', '.jpeg', '.webp', '.png'):
                    continue
                address = urlsplit(guide['url'])
                src = quote(os.path.relpath(path, output.parent))
                if address.fragment.startswith('page='):
                    src += '#' + address.fragment
                documents.append(dict(src=src, publisher=address.hostname, pdf=path.suffix.lower() == '.pdf'))
        results.append(row | dict(resort=catalog[area]['name'], acres=catalog[area].get('acres'),
                                  approach=links.get(area), frames=frames, documents=documents, controls=controls))
    template = Path(__file__).with_suffix('.html').read_text(encoding='utf-8')
    payload = json.dumps(results, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    output.write_text(template.replace('__REVIEW_DATA__', payload), encoding='utf-8')
    print(output, len(results), 'locations,', sum(len(r['frames']) for r in results), 'views')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', type=Path, default=ASSETS)
    parser.set_defaults(folder=FOLDER)
    review = parser.add_mutually_exclusive_group()
    review.add_argument('--winter', dest='folder', action='store_const', const=winter_parking.FOLDER,
                        help='Show the subsequent review of 44 approximate sites')
    review.add_argument('--snow', dest='folder', action='store_const', const=winter_parking.SNOW,
                        help='Compare winter scenes at the 15 sites reviewed for plowing')
    review.add_argument('--ground', dest='folder', action='store_const', const=winter_parking.GROUND,
                        help='Compare published points and geotagged photos at eight parking sites')
    review.add_argument('--onsite', dest='folder', action='store_const', const=winter_parking.ONSITE,
                        help='Compare winter photos with operator guidance at six parking sites')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    report(args.assets, args.output or CACHE / (args.folder.name + '.html'), args.folder)
