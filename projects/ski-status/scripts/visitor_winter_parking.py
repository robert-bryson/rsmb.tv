"""Reconcile the remaining approximate visitor parking markers against winter plans and orthophotos."""
import json
import math
import re
from collections import Counter, defaultdict
from copy import deepcopy
from datetime import date
from statistics import median
from urllib.parse import parse_qs, urlsplit
from xml.etree import ElementTree

from visitor_area_parking import ordered_areas
from visitor_facilities import AUDIT, DATA, distance, evidence_index, read, ref, require, require_https, rows
from visitor_large_areas import check_ring, inventory
from visitor_parking_precision import FOLDER as PRECISION, checked, clearance, image_link, image_point, outline

FOLDER = AUDIT / 'winter-parking'
SNOW = AUDIT / 'parking-snow'
GROUND = AUDIT / 'parking-ground'
ONSITE = AUDIT / 'parking-onsite'
PHOTO_REVIEWS = (GROUND, ONSITE)
REVIEWS = (FOLDER, SNOW, *PHOTO_REVIEWS)
GEOGRAPHIC = {
    'Kartverket': ('https://wms.geonorge.no/skwms1/wms.topo?', 'topo'),
    'Province of British Columbia': ('https://openmaps.gov.bc.ca/ecwp/ecw_wms.dll?', 'bc_bc_bc_xc1m_bcalb_1995_2004'),
}
PROVINCIAL = {
    'USGS': ('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?', None),
    'South Tyrol 2023': ('https://geoservices.buergernetz.bz.it/mapproxy/p_bz-Orthoimagery/wms?', 'Aerial-2023-RGB'),
    'Trentino 2015': ('https://siat.provincia.tn.it/geoserver/stem/ecw-rgb-2015/wms?', 'stem:ecw-rgb-2015'),
    'Veneto AGEA 2024': ('https://idt2-geoserver.regione.veneto.it/geoserver/ows?', 'rv:ortofoto_agea_2024'),
    'Ontario Imagery': ('https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_Imagery/'
                        'Ontario_Imagery_Web_Map_Service/MapServer/export?', None)
}
ORTHOPHOTOS = {'USDA NAIP', 'GSI Japan', 'swisstopo', 'IGN France', 'basemap.at', *PROVINCIAL}


def queue(outputs, catalog):
    return [(area, p['name']) for area in ordered_areas(outputs, catalog) for p in outputs[area]['places']
            if p['kind'] == 'Parking' and p['precision'] == 'site']


def extent(view):
    prefix, layer = PROVINCIAL[view['provider']]
    params = parse_qs(urlsplit(view['url']).query)
    require(view['url'].startswith(prefix), 'Unexpected provincial source')
    if layer:
        require(params['REQUEST'] == ['GetMap'] and params['CRS'] == ['EPSG:3857']
                and params['WIDTH'] == params['HEIGHT'] == ['512'] and params['LAYERS'] == [layer],
                'Wrong WMS layer or frame')
        return 512, list(map(float, params['BBOX'][0].split(',')))
    side = 512 if view['provider'] == 'USGS' else 580
    require(params['size'] == [f'{side},{side}'] and params['imageSR'] == params['bboxSR'] == ['3857'],
            'Wrong aerial export')
    return side, list(map(float, params['bbox'][0].split(',')))


def geographic_bounds(view):
    prefix, layer = GEOGRAPHIC[view['provider']]
    args = parse_qs(urlsplit(view['url']).query)
    require(view['url'].startswith(prefix) and args['SRS'] == ['EPSG:4326'] and args['REQUEST'] == ['GetMap']
            and args['LAYERS'] == [layer] and args['WIDTH'] == args['HEIGHT'] == ['512'], 'Wrong geographic export')
    return list(map(float, args['BBOX'][0].split(',')))


def provincial_point(view, x, y):
    side, (west, south, east, north) = extent(view)
    lon = math.degrees((west + x * (east - west) / side) / 6378137)
    lat = math.degrees(math.atan(math.sinh((north - y * (north - south) / side) / 6378137)))
    return [round(lon, 7), round(lat, 7)]


def sample(view, pixel):
    """Recover a WGS84 point from the archived image. European and Japanese tiles use different axis orders."""
    provider = view['provider']
    if provider in ('USDA NAIP', 'Esri World Imagery'):
        return image_point(view, pixel)
    if provider in GEOGRAPHIC:
        west, south, east, north = geographic_bounds(view)
        require(len(pixel) == 2 and all(type(n) is int and 0 <= n < 512 for n in pixel), 'Invalid geographic pixel')
        return [round(west + pixel[0] * (east - west) / 512, 7), round(north - pixel[1] * (north - south) / 512, 7)]
    if provider in PROVINCIAL:
        side, _ = extent(view)
        require(len(pixel) == 2 and all(type(n) is int and 0 <= n < side for n in pixel), 'Invalid export pixel')
        return provincial_point(view, *pixel)
    require(provider in ORTHOPHOTOS and len(pixel) == 2
            and all(type(n) is int and 0 <= n < 256 for n in pixel), 'Invalid orthophoto pixel')
    parsed = urlsplit(view['url'])
    if provider == 'IGN France':
        args = parse_qs(parsed.query)
        zoom, x, y = [int(args[key][0]) for key in ('TILEMATRIX', 'TILECOL', 'TILEROW')]
    else:
        zoom, x, y = map(int, parsed.path.rsplit('.', 1)[0].split('/')[-3:])
        if provider == 'basemap.at':
            x, y = y, x
    require(zoom == view['zoom'] and 16 <= zoom <= 19, 'Unexpected tile level')
    lon = (x + pixel[0] / 256) / 2**zoom * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - (y + pixel[1] / 256) / 2**(zoom - 1)))))
    return [round(lon, 7), round(lat, 7)]


def winter_link(view, point):
    if view['provider'] in GEOGRAPHIC:
        west, south, east, north = geographic_bounds(view)
        require(west < point[0] < east and south < point[1] < north, 'Point outside geographic export')
        return dict(provider=view['provider'], url=view['url'])
    if view['provider'] in PROVINCIAL:
        side, _ = extent(view)
        west, north = provincial_point(view, 0, 0)
        east, south = provincial_point(view, side, side)
        require(west < point[0] < east and south < point[1] < north, 'Point outside provincial image')
        return dict(provider=view['provider'], url=view['url'])
    return image_link(view, point)


def check_extra(view, point):
    url = view['url']
    if view['provider'] == 'Copernicus Sentinel-2':
        parsed = urlsplit(url)
        args = parse_qs(parsed.query)
        capture = date.fromisoformat(view['captured'])
        require(url.startswith('https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/')
                and parsed.path.endswith('/512x512.jpg') and args['collection'] == ['sentinel-2-l2a']
                and args['assets'] == ['B04', 'B03', 'B02'] and capture.month in (12, 1, 2, 3)
                and re.match(r'S2[ABC]_MSIL2A_' + capture.strftime('%Y%m%d') + 'T', args['item'][0]),
                'Invalid winter scene or acquisition date')
        west, south, east, north = map(float, parsed.path.split('/bbox/')[1].split('/')[0].split(','))
        require(west < point[0] < east and south < point[1] < north, 'Point outside winter scene')
    elif view['provider'] == 'NRCan terrain':
        args = parse_qs(urlsplit(url).query)
        require(url.startswith('https://datacube.services.geo.ca/wrapper/ogc/elevation-hrdem-mosaic?')
                and args['REQUEST'] == ['GetMap'] and args['CRS'] == ['EPSG:3857']
                and args['LAYERS'] == ['dtm-hillshade'] and args['WIDTH'] == args['HEIGHT'] == ['512'],
                'Invalid terrain layer')
        west, south, east, north = map(float, args['BBOX'][0].split(','))
        x = 6378137 * math.radians(point[0])
        y = 6378137 * math.asinh(math.tan(math.radians(point[1])))
        require(west < x < east and south < y < north, 'Point outside terrain layer')
    elif view['provider'] == 'Esri Wayback':
        require(url.startswith('https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/')
                and 'captured' not in view and view.get('release')
                and date.fromisoformat(view['release']).isoformat() == view['release'], 'Invalid Wayback tile')
        zoom, row, column = map(int, url.split('/')[-3:])
        x = (point[0] + 180) / 360
        y = (1 - math.asinh(math.tan(math.radians(point[1]))) / math.pi) / 2
        require(15 <= zoom <= 19 and int(x * 2**zoom) == column and int(y * 2**zoom) == row,
                'Point outside historical tile')
    else:
        return winter_link(view, point)


def check_reference(case, files, assets):
    control = case.get('reference', {})
    if not control:
        return
    if not ('placemark' in control or 'parkingId' in control):
        prior, = [r for name in ('base-parking', 'parking-precision') for r in rows(AUDIT / name / 'locations.csv')
                  if r['area'] == case['area'] and r['name'] == case['before']['name']]
        require(prior['referenceSource'] == control['source']
                and control['point'] == [float(prior['referenceLon']), float(prior['referenceLat'])]
                and control['type'] == (prior.get('referenceUse') or prior['referenceType']), 'Changed reference')
        return
    record, = [e for e in case['guides'] if e['url'] == control['source']]
    path = checked(record, case['area'], files, assets)
    if 'placemark' in control:
        tree = ElementTree.parse(path)
        marker, = [m for m in tree.findall('.//{*}Placemark') if m.findtext('{*}name') == control['placemark']]
        point = marker.findtext('{*}Point/{*}coordinates').strip().split(',')
        require(list(map(float, point[:2])) == control['point'], 'Changed parking placemark')
    else:
        # The Zao availability map links to both lots and stations. Keep these as comparison targets.
        text = path.read_text()
        stations, _ = json.JSONDecoder().raw_decode(text.split('var parkData = ')[1])
        station, = [s for s in stations if s['id'] == control['parkingId']]
        x, y = control['point']
        require(station['parking_name'] == control['label'] and f'!2d{x}!3d{y}!' in station['google_map_url'],
                'Changed Zao map target')


def ground_summary(case):
    kinds = Counter(control['kind'] for control in case['controls'])
    return dict(groundEvidence=case['groundEvidence'], cameraPositions=kinds['camera'],
                parkingCoordinates=kinds['parking'])


def onsite_summary(case):
    return dict(operatorSource=case['operatorSource'], onsiteEvidence=case['onsiteEvidence'],
                winterPhotos=len(case['photos']), cameraPositions=sum('point' in p for p in case['photos']),
                contact=case['contact'], question=case['question'], outreach='not sent')


def onsite_photos(case, end, files, assets):
    """Keep winter observations distinct from GPS measurements and private correspondence."""
    guides = {g['url'] for g in case['guides']}
    require(case['operatorSource'] in guides and case['contact'] in guides and case['question'].strip()
            and case['onsiteEvidence'], 'Missing operator reference or follow-up')
    require(case['photos'], 'Missing winter photograph')
    seen = set()
    for photo in case['photos']:
        image = photo['image']
        require_https(photo['page'])
        require_https(image['url'])
        require(photo['page'] == image['url'] or photo['page'] in guides, 'Unverified photograph source')
        require(image['sha256'] not in seen and all(photo[k].strip() for k in ('timing', 'caption', 'credit', 'alt')),
                'Missing or duplicated winter photograph')
        seen.add(image['sha256'])
        checked(image, case['area'], files, assets)
        lon, lat, gap = '', '', ''
        if 'point' in photo:
            lon, lat = photo['point']
            require(-180 <= lon <= 180 and -90 <= lat <= 90, 'Invalid camera coordinates')
            require(date.fromisoformat(photo['captured']) <= date.fromisoformat(case['checkedOn']),
                    'Photo taken after parking review')
            gap = round(distance(end, photo['point']), 1)
        yield dict(area=case['area'], name=case['before']['name'], page=photo['page'], image=image['url'],
                   credit=photo['credit'], timing=photo['timing'], caption=photo['caption'],
                   cameraLon=lon, cameraLat=lat, cameraDistanceM=gap)


COORDINATE = re.compile(r"(?<![+\d.-])([+-]?\d+\.\d+)(?![\d.])(?:['°]?\s*([NSEW])\b)?")


def check_coordinate_source(content, control, area):
    """Read complete signed values from the archive, including any hemisphere after the excerpt."""
    excerpt = control['excerpt']
    expected = control['point'] if control.get('longitudeFirst') else control['point'][::-1]
    axes = ('EW', 'NS') if control.get('longitudeFirst') else ('NS', 'EW')
    tokens = list(COORDINATE.finditer(excerpt))
    require(len(tokens) == 2, f'Expected two coordinates at {area}')
    for token, axis, coordinate in zip(tokens, axes, expected, strict=True):
        number, direction = token.groups()
        if direction:
            require(direction in axis and not number.startswith(('+', '-')), f'Changed coordinate source at {area}')
        value = float(number) * (-1 if direction in ('S', 'W') else 1)
        require(math.isclose(value, coordinate, abs_tol=1e-8, rel_tol=0), f'Changed coordinate source at {area}')

    # Match the full tokens again in the source. A cropped sign, decimal or hemisphere changes the point.
    for match in re.finditer(re.escape(excerpt), content):
        if all((full := COORDINATE.match(content, match.start() + token.start())) and full[0] == token[0]
               for token in tokens):
            return
    raise ValueError(f'Changed coordinate source at {area}')


def ground_checks(case, end, files, assets):
    """A camera or a route destination is a comparison point, never a parking coordinate by default."""
    area, old = case['area'], case['before']
    require(case['groundEvidence'] and case['controls'], f'Missing ground checks at {area}')
    for control in case['controls']:
        kind, source, point = control['kind'], control['source'], control['point']
        require_https(source)
        x, y = point
        require(kind in ('address', 'route', 'parking', 'camera', 'facility', 'community')
                and control['note'] and -180 <= x <= 180 and -90 <= y <= 90, 'Invalid ground control')
        if kind == 'camera':
            image = control['image']
            require(control['alt'].strip(), 'Missing ground photo description')
            checked(image, area, files, assets)
            require(date.fromisoformat(control['captured']) <= date.fromisoformat(case['checkedOn']),
                    'Photo taken after parking review')
            if 'sequence' in control:
                sequence = checked(control['sequence'], area, files, assets)
                photo, = [p for p in read(sequence)['result']['data'] if p['id'] == control['photoId']]
                require(source == f"https://kartaview.org/details/{photo['sequenceId']}/{photo['sequenceIndex']}"
                        and photo['imageProcUrl'] == image['url'] and photo['shotDate'][:10] == control['captured']
                        and [float(photo['lng']), float(photo['lat'])] == point, 'Changed ground photo')
            elif 'commons' in control:
                index = checked(control['commons'], area, files, assets)
                photos = [v['imageinfo'][0] for v in read(index)['query']['pages'].values() if 'imageinfo' in v]
                photo, = [p for p in photos if p['url'] == image['url']]
                meta = photo['extmetadata']
                require(source == photo['descriptionurl'] and control['captured'] == meta['DateTimeOriginal']['value']
                        and control['credit'] == meta['Artist']['value'] + ' · ' + meta['LicenseShortName']['value']
                        and point == [float(meta[k]['value']) for k in ('GPSLongitude', 'GPSLatitude')],
                        'Changed Commons photograph')
            else:
                # Reviewed EXIF values are archived with the original image hash.
                require(source == image['url'] and control['metadata'] == 'EXIF GPS', 'Missing GPS photograph')
        else:
            document, = [r for r in case['guides'] if r['url'] == source]
            content = checked(document, area, files, assets).read_text(encoding='utf-8', errors='replace')
            check_coordinate_source(content, control, area)
        yield dict(area=area, name=old['name'], kind=kind, source=source,
                   captured=control.get('captured', ''), lon=x, lat=y,
                   priorDistanceM=round(distance(old['point'], point), 1),
                   distanceM=round(distance(end, point), 1), note=control['note'])


def revise(data, case, files, assets, folder=FOLDER):
    area, old, method = case['area'], case['before'], case['method']
    pin, = [p for p in data['places'] if p['name'] == old['name'] and p['kind'] == 'Parking']
    require(pin == old and old['precision'] == 'site' and case['source'] == data['sources'][pin['sheet']],
            f'Changed parking baseline at {area}')
    view = case['view']
    require(case['observation'] and method in ('mapped', 'section', 'site') and case['guides']
            and (method != 'site' or case.get('nextCheck')), f'Incomplete winter check at {area}')
    require(view['sha256'] != case['original']['sha256'], 'Expected a new parking image')
    if method != 'site':
        require(any(v['sha256'] not in (view['sha256'], case['original']['sha256']) for v in case['otherViews']),
                'Missing corroborating image for parking outline')
    for item in [case['original'], view, *case['guides'], *case['otherViews']]:
        checked(item, area, files, assets)
    check_reference(case, files, assets)
    end = sample(view, case['pixel']) if 'pixel' in case else old['point']
    for other in case['otherViews']:
        check_extra(other, end if folder in PHOTO_REVIEWS else old['point'])
    require(distance(end, old['point']) < 300 and
            all(distance(end, p['point']) >= 1 for p in data['places'] if p is not pin), 'Invalid winter pin')
    if method == 'mapped':
        doc = read(checked(case['extract'], area, files, assets))
        elements = {ref(el): el for el in doc['elements']}
        feature = case['feature']
        require(feature == pin.get('osm'), 'Wrong parking feature')
        shell, holes = outline(elements, feature, end)
        pin.update(outline=shell, osmTimestamp=elements[feature]['timestamp'], precision='lot')
        pin.pop('parkingPoint')
        if holes:
            pin['parkingHoles'] = holes
    elif method == 'section':
        require(view['provider'] in ORTHOPHOTOS or view['provider'] in GEOGRAPHIC,
                'Expected a government frame for a traced section')
        shell = [sample(view, p) for p in case['boundary']]
        check_ring(shell)
        pin.update(outline=shell, precision='lot')
    if method != 'mapped' and (method == 'section' or end != old['point']):
        for key in ('osm', 'osmTimestamp', 'parkingPoint'):
            pin.pop(key, None)
        pin['aerialPoint'] = True
    if not any(p.get('osm') for p in data['places']):
        for key in ('osmTimestamp', 'license', 'attribution'):
            data.pop(key, None)
    if 'outline' in pin:
        require(clearance(end, pin['outline'], pin.get('parkingHoles', [])) > 0, f'Outside parking at {area}')
    # Preserve earlier catalog decisions. The winter image and observation describe the current pin.
    pin.update(point=end, aerial=dict(**winter_link(view, end), method='winter', checkedOn=case['checkedOn'],
        observation=case['observation'], result='site' if method == 'site' else 'aligned'))
    if view['provider'] == 'Kartverket':
        # The topographic map supplies the trace. Keep the independent photograph visible too.
        photo = next((v for v in case['otherViews'] if v['provider'] == 'Esri World Imagery'), None)
        require(photo, f'Missing aerial confirmation at {area}')
        pin['aerial']['photo'] = image_link(photo, end)
    support = next((e['url'] for e in case['guides'] if e['url'] != case['source']), None)
    if support:
        pin['aerial']['support'] = support
    return pin


def result(case, pin, batch, resort, folder=FOLDER):
    old, new = case['before']['point'], pin['point']
    shell, holes = pin.get('outline'), pin.get('parkingHoles', [])
    control = case.get('reference', {})
    target = control.get('point')
    row = dict(batch=batch, area=case['area'], resort=resort['name'], acres=resort.get('acres', ''),
        sector=pin.get('sector', ''), name=pin['name'], checkedOn=case['checkedOn'],
        method=case['method'], after=pin['precision'], oldLon=old[0], oldLat=old[1], lon=new[0], lat=new[1],
        movedM=round(distance(old, new), 1), oldMarginM=clearance(old, shell, holes) if shell else '',
        marginM=clearance(new, shell, holes) if shell else '', referenceType=control.get('type', ''),
        priorOffsetM=round(distance(old, target), 1) if target else '',
        offsetM=round(distance(new, target), 1) if target else '', referenceSource=control.get('source', ''),
        referenceMarginM=clearance(target, shell, holes) if target and shell else '',
        referenceLon=target[0] if target else '', referenceLat=target[1] if target else '',
        observation=case['observation'], nextCheck=case.get('nextCheck', ''), source=case['source'],
        additionalGuide=pin['aerial'].get('support', ''), guides=' | '.join(t['url'] for t in case['guides']),
        provider=case['view']['provider'], captured=case['view'].get('captured', ''), aerial=case['view']['url'],
        otherViews=' | '.join(t['url'] for t in case['otherViews']), originalAerial=case['original']['url'],
        osm=pin.get('osm', ''))
    if folder == ONSITE:
        row.update(onsite_summary(case))
    elif folder == GROUND:
        row.update(ground_summary(case))
    elif folder == SNOW:
        dates = {v['captured'] for v in case['otherViews'] if v['provider'] == 'Copernicus Sentinel-2'}
        require(len(dates) >= 2 and case['winterEvidence'], 'Missing winter comparison')
        row.update(winterDates=' | '.join(sorted(dates)), winterEvidence=case['winterEvidence'])
    return row


def batches(folder=FOLDER):
    return [read(path) for path in sorted(folder.glob('batch-*.json'))]


def baseline(folder=FOLDER):
    """Original records for reproducing the earlier surveys with their original imagery."""
    return {(c['area'], c['before']['name']): c['before'] for group in batches(folder) for c in group['reviews']}


def positions_after(folder):
    """Each review starts with the unresolved sites from the preceding review."""
    stages = (PRECISION, *REVIEWS)
    require(folder in stages, 'Unknown parking review')
    return {} if folder == stages[-1] else baseline(stages[stages.index(folder) + 1])


def prior_places(area, data, originals):
    places = [deepcopy(originals.get((area, p['name']), p)) if p['kind'] == 'Parking' else p for p in data['places']]
    return data | dict(places=places)


def parking_coverage(outputs, results):
    """Count parking separately from other visitor sites, retaining areas with no parking."""
    by_area = defaultdict(list)
    for row in results:
        by_area[row['area']].append(row)
    for area, data in sorted(outputs.items()):
        parking = [p for p in data['places'] if p['kind'] == 'Parking']
        group = by_area[area]
        counts = Counter(p.get('parkingPoint', p['precision']) if p['precision'] != 'site' else 'site'
                         for p in parking)
        sections = sum(bool(p.get('aerialPoint')) and p['precision'] == 'lot' for p in parking)
        yield dict(area=area, parking=len(parking), mappedLots=counts['lot'] - sections,
                   aerialSections=sections, garages=counts['garage'], entrances=counts['entrance'],
                   reviewed=len(group), moved=sum(r['movedM'] > 0 for r in group),
                   newOutlines=sum(r['after'] == 'lot' for r in group), approximate=counts['site'])


def apply(outputs, assets, partial=False, folder=FOLDER):
    catalog = {r['id']: r for r in read(DATA / 'areas.json')}
    expected = queue(outputs, catalog)
    groups = batches(folder)
    order = [(c['area'], c['before']['name']) for group in groups for c in group['reviews']
             if not partial or c['area'] in outputs]
    require(order == expected, 'Changed winter parking queue')
    results, totals, covered, controls, photos = [], [], set(), [], []
    remaining = len(expected)
    for n, group in enumerate(groups, 1):
        cases = group['reviews']
        areas = {c['area'] for c in cases}
        require(1 <= len(cases) <= 10 and not covered.intersection(areas), 'Split winter parking batch')
        covered.update(areas)
        files = evidence_index(assets, group['manifest'])
        block = []
        for case in cases:
            area = case['area']
            if area in outputs:
                pin = revise(outputs[area], case, files, assets, folder)
                if folder == ONSITE:
                    photos.extend(dict(batch=n, **photo) for photo in onsite_photos(case, pin['point'], files, assets))
                elif folder == GROUND:
                    controls.extend(dict(batch=n, **check) for check in ground_checks(case, pin['point'], files, assets))
                elif folder == SNOW:
                    for other in case['otherViews']:
                        check_extra(other, pin['point'])
                block.append(result(case, pin, n, catalog[area], folder))
        results.extend(block)
        counts = Counter(r['method'] for r in block)
        margins = [r['marginM'] for r in block if r['after'] == 'lot']
        remaining -= len(margins)
        totals.append(dict(batch=n, areas=len(areas), locations=len(block), moved=sum(r['movedM'] > 0 for r in block),
            mapped=counts['mapped'], sections=counts['section'], approximate=counts['site'],
            minMarginM=min(margins, default=''), medianMarginM=round(median(margins), 1) if margins else '',
            reviewed=len(results), remainingApproximate=remaining))
    if partial:
        return []
    reports = [
        ('locations', results), ('batches', totals), ('current', list(inventory(outputs))),
        ('areas', list(parking_coverage(outputs, results))),
        ('followups', [r for r in results if r['method'] == 'site'])]
    if folder == GROUND:
        reports.append(('checks', controls))
    elif folder == ONSITE:
        reports.append(('photos', photos))
    return [(folder.name + '/' + key, values) for key, values in reports]
