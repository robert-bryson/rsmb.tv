"""Build offline review pages from the dated flights and checked regional imagery."""
import argparse
import json
import math
from collections import Counter
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from visitor_checks import fit
from visitor_expansion import Expansion, FOLDER, live_view, statistics
from visitor_facilities import AUDIT, CACHE, DATA, distance, evidence_path, photo_bounds, read, require, rows
from visitor_followup import FOLDER as FOLLOWUP, FollowUp, summary
from visitor_precision import FOLDER as PRECISION, checked_file, summary as position_summary, sweref99
from visitor_site_review import ACCESS, FIELD, FOLDER as SITES, offset, roof_samples, samples
from visitor_snapshots import before_area_parking
from visitor_winter_parking import baseline


def report(cache):
    lodges = read(DATA / 'resort-lodges.json')['lodges']
    old = read(AUDIT / 'aerial-review/review.json')
    audit = Expansion(lodges, old, cache)
    followup = FollowUp(audit)
    updates = {(r['area'], r['feature']): r for r in rows(FOLLOWUP / 'locations.csv')}
    positions = rows(PRECISION / 'locations.csv')
    latest_sites = rows(SITES / 'locations.csv')
    access = rows(ACCESS / 'locations.csv')
    field = rows(FIELD / 'locations.csv')
    current = updates | {(r['area'], r['feature']): r for r in positions + latest_sites + access + field}
    destinations = []
    counts = Counter()
    scores = rows(FOLDER / 'coverage.csv')
    require([r['area'] for r in scores] == audit.order, 'Refresh aerial scorecards before rendering')
    originals = baseline()
    for score in scores:
        area = score['area']
        data = before_area_parking(area, originals)
        # Later base reviews added pins without OSM features and tenants on existing hosts.
        sites = {s['osm']: s for s in data['places'] if not s['sheet'].startswith('large-')}
        results = []
        for row in audit.review[area]:
            ident = row['feature']
            status = row['result']
            counts[status] += 1
            change = audit.corrections[area] if status == 'corrected' else None
            point = [float(row['lon']), float(row['lat'])]
            ref = change['lodge']['coordinates'] if change else point
            photo = change['view'] if change else row['view']
            source = audit.source(area, photo, ref, row['zoom'])
            name = change['lodge']['name'] if change else row['name']
            latest = current.get((area, ident))
            site = sites.get(latest['currentFeature'] if latest else ident, {})
            labels = [name for field in ('services', 'food') for name in site.get(field, [])
                      if not site.get('tenantSheets', {}).get(name, '').startswith('large-')]
            record = dict(name=name, primary=row['primary'] == '1', point=ref, note=row['note'], kind=row['kind'],
                          status=status, photo=photo, source=source, labels=labels, outline=site.get('outline'))
            if row['esriRecheck']:
                record['second'] = live_view('ES', point, row['esriRecheck'], {})['url']
            if site:
                record['evidence'] = data['sources'][site['sheet']]
                if latest:
                    require(site['aerial']['result'] == latest['result'] and site['aerial']['url'] == latest['aerial']
                            and site['point'] == [float(latest['lon']), float(latest['lat'])], f'Stale review in {area}')
                else:
                    require(site['aerial'] == dict(result=status, **source), f'Changed site in {area}')
            elif status == 'retired':
                host, = (d for d in rows(AUDIT / 'review.csv') if d['area'] == area and d['osm'] == ident)
                record['evidence'] = data['sources'][sites[host['host']]['sheet']]
            else:
                require(ident == 'primary' or change, f'Missing site {area} / {ident}')
                if latest:
                    require(lodges[area]['coordinates'] == [float(latest['lon']), float(latest['lat'])],
                            f'Stale primary for {area}')
                record['evidence'] = updates.get((area, ident), {}).get('evidence', lodges[area]['source'])
            if change:
                audit.source(area, row['view'], point)
                record.update(previous=point, oldPhoto=row['view'], evidence=change['sources'][0],
                              moved=score['movedM'], note=change['basis'])
            results.append(record)
        destinations.append(dict(id=area, name=audit.areas[area]['name'], score=score, places=results))
    require(audit.used == audit.photos.keys(), 'Missing review photos')
    photos = {k: dict(bounds=photo_bounds(v), captured=v['captured'], url=v['url']) for k, v in audit.photos.items()}
    for row in scores:
        if row['roofOffsetM']:
            row['roofOffsetM'] = float(row['roofOffsetM'])
    original = dict(areas=destinations, previous=len(old), photos=photos, counts=counts, stats=statistics(scores),
                    picks={r['area']: [int(r['x']), int(r['y'])] for r in audit.sample if r['x']},
                    checked=audit.images['checkedOn'])
    second = second_pass(followup, destinations, photos, updates)
    third = position_report(cache, second, positions)
    fourth = site_report(cache, third, latest_sites)
    return original, second, third, fourth, site_report(cache, fourth, access, ACCESS)


def second_pass(audit, destinations, photos, updates):
    selected, counts = [], Counter()
    images = {}
    for area in destinations:
        key = area['id']
        if key not in audit.review:
            continue
        pins = []
        for item, prior in audit.review[key]:
            row = updates[key, item['feature']]
            first = area['places'][audit.expansion.review[key].index(prior)]
            previous = first['photo']
            if previous in photos:
                images[previous] = photos[previous]
            alternate = audit.alternate(item, prior)
            if alternate:
                code = item['alternate']
                images[code] = dict(alternate, bounds=photo_bounds(alternate), folder='aerial-followup')
            point = [float(row['lon']), float(row['lat'])]
            view = audit.source(item, prior, point, alternate)
            require(view['url'] == row['aerial'], 'Stale follow-up imagery')
            photo = item['view']
            if photo in photos:
                images[photo] = photos[photo]
            comparisons = []
            for uid in item.get('comparison', []):
                match = audit.matches[uid]
                kind = 'places.place' if match['type'] == 'places' else 'buildings.building'
                comparisons.append(dict(match, url='https://explore.overturemaps.org/?mode=inspect&feature=' + kind + '.' + uid))
            status = row['result']
            counts[status] += 1
            pins.append(dict(first, status=status, before=item['before'], note=row['observation'],
                             previous=item['point'], point=point, moved=float(row['movedM']), oldPhoto=previous,
                             oldSource=first['source'], source=view, photo=photo, alternate=item.get('alternate'),
                             nextCheck=row['nextCheck'], support=row['support'], comparisons=comparisons,
                             offsets=row['listingOffsetsM'], pick=item.get('roofPixel'), roof=row['roofOffsetM'],
                             footprint=item.get('replacement', {}).get('ring'), regional=item.get('regionalViews', [])))
        score = dict(area['score'], group=str(audit.review[key][0][0]['group']), locations=len(pins))
        selected.append(dict(area, score=score, places=pins))
    numeric = [dict(r, primary=int(r['primary']), roofOffsetM=float(r['roofOffsetM']) if r['roofOffsetM'] else '')
               for r in updates.values()]
    return dict(areas=selected, photos=images, counts=counts, stats=summary(numeric), picks={},
                checked=audit.images['checkedOn'], followUp=True)


def diagram_lines(network, center):
    """Local terrain gives the non-photographic diagrams a reference frame."""
    for kind in ('runs', 'trails', 'lifts'):
        for line in network.get(kind, []):
            path = line['path']
            near = [i for i, point in enumerate(path) if distance(center, point) < 350]
            if near:
                yield dict(lift=kind == 'lifts', name=line.get('name', ''),
                           path=path[max(0, near[0]-1):near[-1]+2])


def position_report(cache, second, positions):
    previous = {a['id']: a for a in second['areas']}
    manifest = read(PRECISION / 'imagery.json')
    networks = read(DATA / 'resort-mountains.json')
    photos = {}
    selected = []
    for item, row in zip(read(PRECISION / 'review.json'), positions, strict=True):
        area = item['area']
        src = previous[area]
        old, = (pin for pin in src['places'] if pin['name'] == row['name'])
        require(item['name'] == row['name'] and item['point'] == old['point'] and row['before'] == old['status']
                and row['observation'] == item['observation'], f'Stale precision decision at {area}')
        if not selected or area != selected[-1]['id']:
            selected.append(dict(src, places=[], score=dict(src['score'], group=row['group'])))
        frames = []
        for key in (old['oldPhoto'], old.get('alternate'), *item.get('surveys', [])):
            if key in second['photos']:
                photos[key] = second['photos'][key]
            elif key in manifest['photos']:
                image = manifest['photos'][key]
                checked_file(cache / 'precision-review' / area / (key + '.jpg'), image['sha256'])
                photos[key] = dict(bounds=photo_bounds(image), captured=image['captured'],
                                   folder='precision-review', url=image['url'])
            else:
                continue
            frames.append(key)
        host = item.get('host', {})
        references = list(filter(None, [row['geometry'], *item.get('references', [])]))
        lines = [] if frames else list(diagram_lines(networks[area], item['point']))
        selected[-1]['places'].append(dict(old, name=row['currentName'], originalName=row['name'],
            before=row['before'], status=row['result'], basis=row['basis'], previous=old['point'],
            point=[float(row['lon']), float(row['lat'])], moved=float(row['movedM']), note=row['observation'],
            oldSource=old['source'], source=dict(provider=row['provider'], url=row['aerial']),
            support=row['support'], regional=references, offsets='', frames=frames, nextCheck=row['nextCheck'],
            lines=lines, footprint=host.get('ring'), road=item.get('road'),
            leader=item.get('leader', {}).get('point'),
            pick=item.get('checkPixel'), roof=row['afterCheckM'], priorRoof=row['beforeCheckM'],
            checkDate=row['checkDate'], photo=old.get('alternate')))
    return dict(areas=selected, photos=photos, counts=Counter(r['result'] for r in positions),
                stats=position_summary(positions), picks={}, checked=manifest['checkedOn'],
                followUp=True, precision=True)


def regional_tiles(cache, item, frames):
    """Place each source on the viewer's north-up grid, with two SVG units per metre."""
    area, point = item['area'], item['point']
    lon, lat = point
    paths = [evidence_path(cache, Path(ACCESS.name) / area / frame['file']).relative_to(cache.resolve()) for frame in frames]
    if not all((cache / path).is_file() for path in paths):
        return []  # The diagram and links remain available without the optional local images.
    tiles = []
    for frame, path in zip(frames, paths):
        checked_file(cache / path, frame['sha256'])
        url = urlsplit(frame['url'])
        params = parse_qs(url.query.lower())
        angle = 0
        if url.hostname == 'wmts.geo.admin.ch':
            z, x, y = map(int, Path(url.path).with_suffix('').parts[-3:])
            n = 2**z
            width = height = 2*math.pi*6378137*math.cos(math.radians(lat))/n
            east = (x - n*(lon+180)/360)*width
            south = (y - n*(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2)*height
        else:
            w, s, e, n = map(float, params['bbox'][0].split(','))
            if params.get('srs') == ['epsg:3006']:
                x, y = sweref99(point)
                u, v = sweref99(offset(point, 25, 0))
                angle = math.degrees(math.atan2(v-y, u-x))
                width, height, east, south = e-w, n-s, w-x, y-n
            else:
                require(params.get('imagesr') == ['4326'], 'Unknown regional image projection')
                scale = 111195*math.cos(math.radians(lat))
                width, height = (e-w)*scale, (n-s)*111195
                east, south = (w-lon)*scale, (lat-n)*111195
        tiles.append(dict(href=path.as_posix(), x=450+2*east, y=450+2*south, width=2*width, height=2*height,
                          transform=f'rotate({angle} 450 450)', preserveAspectRatio='none'))
    require(any(t['x'] < 450 < t['x']+t['width'] and t['y'] < 450 < t['y']+t['height'] for t in tiles),
            'Regional imagery misses the selected point')
    return tiles


def site_report(cache, previous, locations, folder=SITES):
    earlier = {a['id']: a for a in previous['areas']}
    access = folder == ACCESS
    surveys = {} if access else read(SITES / 'surveys.json')
    measurements = iter([] if access else rows(SITES / 'measurements.csv'))
    plan = read(ACCESS / 'peaks-west.json') if access else None
    imagery = read(ACCESS / 'imagery.json') if access else {}
    areas = []
    decisions = read(folder / 'review.json')
    for row, item in zip(locations, decisions, strict=True):
        src = earlier[row['area']]
        old, = (pin for pin in src['places'] if pin['name'] == row['currentName'])
        require(item['name'] == old['name'] and old['point'] == item['origin'] and
                item['point'] == [float(row['lon']), float(row['lat'])] and item['result'] == row['result']
                and row['observation'] == item['observation'] and old['status'] == row['before'],
                'Rebuild site review before rendering')
        if not areas or areas[-1]['id'] != src['id']:
            areas.append(dict(src, score=dict(src['score'], group=row['group']), places=[]))
        scans = []
        for key in item.get('surveys', []):
            survey = surveys[key]
            record = next(measurements)
            require(record['location'] == item['name'] and record['survey'] == survey['name'], 'Wrong survey')
            if survey.get('profile'):
                pts = roof_samples(samples(cache / 'site-review', key, survey), survey)
                dx, dy = float(record['eastM']), float(record['northM'])
                theta = math.radians(survey['angle'])
                floor = min(z for x, y, z in pts)
                record['section'] = [[round((x-dx)*math.cos(theta) + (y-dy)*math.sin(theta), 2),
                                      round(z-floor, 2)] for x, y, z in pts]
                require(len(pts) == int(record['selected']), 'Changed roof selection')
            scans.append(record)
        blocks = item.get('blocks', [])
        if item['basis'] == 'plan':
            blocks = [[fit(plan['controls'], x, y) for x, y in bay['corners']] for bay in plan['bays'].values()]
        areas[-1]['places'].append(dict(old, status=row['result'], note=row['observation'], before=row['before'],
            previous=item['origin'], point=item['point'], moved=float(row['movedM']), basis=item['basis'],
            nextCheck=row['nextCheck'], support=row['support'], regional=item['sources'], scans=scans,
            source=dict(provider=row['provider'], url=row['aerial']), approach=item.get('drives'),
            blocks=blocks, road=item.get('path'), comparison=row.get('comparison'), gap=row.get('differenceM'),
            tiles=regional_tiles(cache, item, imagery.get(row['area'], [])) if row['area'] in imagery else [],
            waypoint=item.get('waypoint'), footprint=item.get('outline', old['footprint']),
            roof=None, pick=None, offsets='', comparisons=[]))
    require(next(measurements, None) is None, 'Unused survey')
    return dict(previous, areas=areas, counts=Counter(r['result'] for r in locations), siteReview=True,
                accessReview=access, checked=decisions[0]['checkedOn'] if access else previous['checked'],
                stats=position_summary(locations))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--cache', type=Path, default=CACHE)
    cache = cli.parse_args().cache
    template = Path(__file__).with_suffix('.html').read_text(encoding='utf-8')
    stages = ('aerial-expansion', 'aerial-followup', 'precision-review', 'site-review', 'access-review')
    for name, payload in zip(stages, report(cache), strict=True):
        result = cache / (name + '.html')
        encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
        result.write_text(template.replace('__REVIEW_DATA__', encoded), encoding='utf-8')
        print(result, len(payload['areas']), 'areas,', len(payload['photos']), 'photos,', payload['counts'])


if __name__ == '__main__':
    main()
