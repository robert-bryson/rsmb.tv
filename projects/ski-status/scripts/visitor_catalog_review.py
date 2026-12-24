"""Apply the December 20 visitor checks after reproducing the original priority queue."""
from collections import Counter, defaultdict
from urllib.parse import parse_qs, urlsplit

from visitor_facilities import AUDIT, PLACES, distance, inside, photo_point, read, require, rows
from visitor_precision import line_distance

FOLDER = AUDIT / 'catalog-review'
DATE = '2026-12-20'


def signed_margin(point, ring):
    return round(line_distance(point, ring) * (1 if inside(ring, point) else -1), 1)


def verify_position(item, site, places):
    """Use the same reference polygon on both sides of a move. A listing alone cannot move a pin."""
    old, new = item['origin'], item['point']
    moved = item['outcome'] == 'corrected'
    require((old != new) == moved and distance(old, new) < 500, f'Invalid move for {site["name"]}')
    if site.get('outline'):
        require(inside(site['outline'], old) and inside(site['outline'], new), 'Parking point outside lot')
    if not moved:
        return
    if item.get('host'):
        host, = (p for p in places if p.get('osm') == item['host'])
        require(host['point'] == new and host['precision'] == 'building' and item['sources'],
                'Host and tenant must agree')
    elif site['kind'] == 'Parking':
        require(site['outline'] and len(set(item['images'])) >= 2, 'Missing parking evidence')
    else:
        for control in item['footprints']:
            ring = control['ring']
            require(ring[0] == ring[-1] and inside(ring, new) and control['source'] in item
                    and control['beforeM'] == signed_margin(old, ring)
                    and control['afterM'] == signed_margin(new, ring), f'Check footprint at {site["name"]}')
        sources = {control['source'] for control in item['footprints']}
        require(sources and (len(sources) > 1 or item.get('address')),
                'Missing building evidence')


def apply_position(item, lead, site, places):
    check = dict(checkedOn=DATE, outcome=item['outcome'], note=item['note'])
    if item.get('sources'):
        check['source'] = item['sources'][0]
    if item['outcome'] == 'corrected':
        check['previous'] = site['point']
        site['point'] = item['point']
        if item.get('host'):
            host, = (p for p in places if p.get('osm') == item['host'])
            check['view'] = {k: host['aerial'][k] for k in ('provider', 'url', 'captured')}
        elif lead['provider'] == 'Esri World Imagery':
            url = lead['aerial']
            center, = parse_qs(urlsplit(url).query)['center']
            check['view'] = dict(provider=lead['provider'], url=url.replace(center, ','.join(map(str, site['point']))))
    site['positionCheck'] = check


def score(item, lead, group, site):
    old, new = item['origin'], item['point']
    def margin(key, when):
        return next((b[when + 'M'] for b in item.get('footprints', []) if b['source'] == key), '')

    def offset(key, point):
        return round(distance(point, item[key]['point']), 1) if key in item else ''

    lidar = item.get('lidar', {})
    outline = site.get('outline')
    return dict(group=group, area=item['area'], acres=lead['acres'], name=item['name'], kind=lead['kind'],
                feature=item['feature'], precision=lead['precision'], shared=int(item.get('shared', False)),
                reasons=lead['reasons'], outcome=item['outcome'], oldLon=old[0], oldLat=old[1],
                lon=new[0], lat=new[1], movedM=round(distance(old, new), 1),
                msBeforeM=margin('ms', 'before'), msAfterM=margin('ms', 'after'),
                ignBeforeM=margin('bdtopo', 'before'), ignAfterM=margin('bdtopo', 'after'),
                lotBeforeM=signed_margin(old, outline) if outline else '',
                lotAfterM=signed_margin(new, outline) if outline else '',
                listing=item.get('listing', {}).get('name', ''), listingBeforeM=offset('listing', old),
                listingAfterM=offset('listing', new), address=item.get('address', {}).get('label', ''),
                addressBeforeM=offset('address', old), addressAfterM=offset('address', new),
                views=len(item['images']), survey=lidar.get('survey', ''),
                returnsBefore=(lidar.get('before') or [''])[0], returnsAfter=(lidar.get('after') or [''])[0],
                finding=item['note'], nextCheck=item.get('nextCheck', ''), source=lead['source'],
                evidence=' | '.join(item.get('sources', [])), aerial=lead['aerial'])


def totals(block):
    counts = Counter(r['outcome'] for r in block)
    return dict(checked=len(block), confirmed=counts['confirmed'], corrected=counts['corrected'],
                deferred=counts['deferred'], multipleViews=sum(r['views'] > 1 for r in block),
                lidarSamples=sum(bool(r['returnsBefore']) for r in block),
                parking=sum(r['kind'] == 'Parking' for r in block),
                sharedMoves=sum(r['shared'] and r['movedM'] > 0 for r in block))


def compare_roofs(lodges):
    """Keep the original sample fixed, including exclusions and disputed reference picks."""
    comparison = []
    for old in rows(AUDIT / 'field-review/roofs.csv'):
        pt = lodges[old['area']]['coordinates']
        prior = [float(old[k]) for k in ('lon', 'lat')]
        after = ''
        if old['roofOffsetM']:
            image = dict(provider='USDA NAIP', url=old['aerial'], captured=old['captured'])
            ref = photo_point(image, [int(old[k]) for k in ('x', 'y')])
            require(round(distance(ref, prior), 1) == float(old['roofOffsetM']), 'Changed reference pick')
            after = round(distance(ref, pt), 1)
        comparison.append(dict(area=old['area'], name=old['name'], sample=old['sample'],
                               movedM=round(distance(pt, prior), 1), beforeM=old['roofOffsetM'],
                               afterM=after, captured=old['captured'], x=old['x'], y=old['y'], aerial=old['aerial']))
    return comparison


class CatalogReview:
    def __init__(self, lodges):
        queue = rows(AUDIT / 'field-review/audit-priorities.csv')
        order = list(dict.fromkeys(r['area'] for r in queue))
        self.current = lodges
        self.primary = lodges.copy()
        self.decisions = defaultdict(list)
        self.locations = []
        files = sorted(FOLDER.glob('batch-*.json'))
        require(len(files) == (len(order) + 9) // 10, 'Missing catalog batches')
        for group, path in enumerate(files, 1):
            areas = order[10 * (group - 1):10 * group]
            require(path.name == f'batch-{group:02}.json', 'Incorrect review group')
            for item, lead in zip(read(path), (r for r in queue if r['area'] in areas), strict=True):
                area = lead['area']
                require(all(item[k] == lead[k] for k in ('area', 'feature', 'name'))
                        and item['origin'] == [float(lead[k]) for k in ('lon', 'lat')], 'Changed priority order')
                require(item['outcome'] in ('confirmed', 'corrected', 'deferred')
                        and bool(item.get('nextCheck')) == (item['outcome'] == 'deferred')
                        and item['note'] and item['images'] and item['places'] and item['buildings'],
                        f'Incomplete review for {area}')
                if item.get('shared') and item['outcome'] == 'corrected':
                    previous = item['previousLodge']
                    source = lead['aerial'] if lead['provider'] == 'USDA NAIP' else item['sources'][0]
                    require(lodges[area] == dict(previous, coordinates=item['point'], checkedOn=DATE, source=source)
                            and distance(previous['coordinates'], item['origin']) < .25, f'Check shared lodge {area}')
                    self.primary[area] = previous
                self.decisions[area].append((group, item, lead))

    def restore(self, area, data):
        # Pilot areas are hand edited. Undo this layer before replaying earlier checks.
        for _, item, lead in self.decisions.get(area, []):
            site, = (p for p in data['places'] if p.get('osm', '') == item['feature']
                     and p.get('positionCheck', {}).get('previousName', p['name']) == item['name'])
            check = site.pop('positionCheck', None)
            if check:
                require(check.get('previous', site['point']) == item['origin'], f'Changed original point at {area}')
                site['point'] = item['origin']
                if 'previousName' in check:
                    site['name'] = check['previousName']
                if 'previousKind' in check:
                    require(check['previousKind'] == lead['kind'], f'Changed original category at {area}')
                    site['kind'] = check['previousKind']

    def apply(self, outputs, partial=False):
        for area, decisions in self.decisions.items():
            path = PLACES / (area + '.json')
            if partial and path not in outputs:
                continue
            data = outputs[path]
            seen = set()
            for group, item, lead in decisions:
                site, = (p for p in data['places'] if p.get('osm', '') == item['feature'] and p['name'] == item['name'])
                require(site['point'] == item['origin'] and site['precision'] == lead['precision']
                        and site['kind'] == lead['kind'] and site['name'] not in seen
                        and data['sources'][site['sheet']] == lead['source']
                        and (site.get('aerial') or data['imagery'])['url'] == lead['aerial'],
                        f'Changed review target {area} / {site["name"]}')
                seen.add(site['name'])
                verify_position(item, site, data['places'])
                apply_position(item, lead, site, data['places'])
                self.locations.append(score(item, lead, group, site))

    def reports(self):
        by_area = defaultdict(list)
        groups = defaultdict(list)
        for record in self.locations:
            by_area[record['area']].append(record)
            groups[record['group']].append(record)
        coverage = [dict(group=block[0]['group'], area=area, acres=block[0]['acres'], **totals(block))
                    for area, block in by_area.items()]
        batches = []
        done = 0
        for group, block in groups.items():
            done += len(block)
            batches.append(dict(group=group, areas=len({r['area'] for r in block}), **totals(block),
                                cumulative=done, unchecked=len(self.locations) - done))
        remaining = [r for r in self.locations if r['nextCheck']]
        corrections = [r for r in self.locations if r['outcome'] == 'corrected']
        print('Visitor catalog review', len(coverage), 'areas', totals(self.locations))
        return [('catalog-review/' + name, values) for name, values in [
            ('locations', self.locations), ('coverage', coverage), ('batches', batches), ('remaining', remaining),
            ('corrections', corrections), ('roof-comparison', compare_roofs(self.current))]]
