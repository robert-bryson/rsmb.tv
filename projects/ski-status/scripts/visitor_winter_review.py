"""Revisit only the deferred catalog positions, preserving the original measurements."""
from collections import Counter, defaultdict
import re
from urllib.parse import urlsplit

from visitor_catalog_review import apply_position, score, signed_margin
from visitor_facilities import ASSETS, AUDIT, PLACES, distance, read, require

FOLDER = AUDIT / 'winter-review'
MANIFEST = ASSETS / 'manifests/20261220T203740Z.json'
IMAGE_HOSTS = {'planetarycomputer.microsoft.com', 'openmaps.gov.bc.ca', 'server.arcgisonline.com'}


def merge_evidence(item, prior):
    urls = [r['url'] for r in item['references']]
    require(urls and len(set(urls)) == len(urls) and all(
        urlsplit(url).scheme == 'https' and urlsplit(url).netloc for url in urls), 'Invalid winter sources')
    for ref in item['references']:
        if 'file' in ref:
            require(re.fullmatch('[a-f0-9]{64}', ref['sha256']), 'Invalid evidence checksum')
    aerials = [r['url'] for r in item['references'] if r.get('kind') == 'aerial'
               or ('kind' not in r and urlsplit(r['url']).netloc in IMAGE_HOSTS)]
    return dict(item, images=list(dict.fromkeys(aerials + prior['images'])), sources=urls,
                footprints=item.get('controls', []))


def verify(item):
    old, new = item['origin'], item['point']
    state = item['outcome']
    require(state in ('deferred', 'confirmed', 'corrected') and bool(item.get('nextCheck')) == (state == 'deferred')
            and item['scope'] and item['note'] and (old != new) == (state == 'corrected')
            and distance(old, new) < 250, f'Invalid winter decision at {item["area"]}')
    if old == new:
        require(not any(k in item for k in ('kind', 'label', 'controls', 'roofPicks')), 'Unexpected site change')
        return
    require(len(set(item['sources'] + item['images'])) >= 3, 'Missing independent references')
    if 'address' in item:
        address = item['address']
        require(address['url'] in item['sources'] and distance(address['point'], new) < .25,
                'Changed address target')
    if 'roofPicks' in item:
        # A remote cabin without a mapped footprint. Keep the two independent image readings.
        picks = item['roofPicks']
        require(len({urlsplit(p['url']).netloc for p in picks}) >= 2 and all(
            p['url'] in item['images'] and distance(new, p['point']) < 3 < distance(old, p['point'])
            for p in picks), 'Cabin must match both roof picks')
        return
    require(item['footprints'], 'Missing roof outline')
    for control in item['footprints']:
        ring = control['ring']
        require(len(ring) >= 4 and ring[0] == ring[-1] and control['feature']
                and signed_margin(old, ring) == control['beforeM']
                and signed_margin(new, ring) == control['afterM'] > 0,
                f'Check winter roof at {item["area"]}')


def tally(block):
    counts = Counter(row['outcome'] for row in block)
    return dict(checked=len(block), confirmed=counts['confirmed'], corrected=counts['corrected'],
                deferred=counts['deferred'], parking=sum(row['kind'] == 'Parking' for row in block))


def comparisons(item):
    """Measure displacement against the same reference on both sides of each move."""
    if item['outcome'] != 'corrected':
        return
    base = dict(area=item['area'], name=item.get('label', item['name']))
    for b in item['footprints']:
        yield dict(base, measure='signed margin (m)', source=b['provider'], reference=b['feature'],
                   before=b['beforeM'], after=b['afterM'])
    for p in item.get('roofPicks', []):
        yield dict(base, measure='roof offset (m)', source=p['url'], reference=','.join(map(str, p['pixel'])),
                   before=round(distance(p['point'], item['origin']), 1),
                   after=round(distance(p['point'], item['point']), 1))
    if 'lidar' in item:
        survey = item['lidar']
        for i, label in enumerate(('all', 'ground', 'building')):
            yield dict(base, measure=label + ' returns', source=survey['survey'], reference='3 m radius',
                       before=survey['before'][i], after=survey['after'][i])


class FollowupReview:
    """Replay a set of decisions only on positions deferred by the preceding review."""

    def apply(self, outputs, partial=False):
        for group, item, lead in self.decisions:
            area = item['area']
            path = PLACES / (area + '.json')
            if partial and path not in outputs:
                continue
            places = outputs[path]['places']
            site, = (p for p in places if p['name'] == item['name'] and p.get('osm', '') == item['feature'])
            require(site['point'] == item['origin'] and site['positionCheck']['outcome'] == 'deferred',
                    f'Original position changed at {area}')
            apply_position(item, lead, site, places)
            check = site['positionCheck']
            if 'label' in item:
                check['previousName'] = site['name']
                site['name'] = item['label']
            if 'kind' in item:
                check['previousKind'] = site['kind']
                site['kind'] = item['kind']
            if 'related' in item:
                target, = (p for p in places if p['name'] == item['related'])
                require(target is not site and site['kind'] == 'Lodging', 'Invalid check-in point')
                check['checkIn'] = target['name']
            row = score(item, lead, group, site)
            row.update(originalName=item['name'], originalKind=lead['kind'], name=site['name'], kind=site['kind'],
                       scope=item['scope'], checkIn=check.get('checkIn', ''), outlines=len(item['footprints']),
                       roofPicks=len(item.get('roofPicks', [])))
            for when in ('before', 'after'):
                row[when + 'MarginsM'] = ' | '.join(str(b[when + 'M']) for b in item['footprints'])
            self.locations.append(row)


class WinterReview(FollowupReview):
    def __init__(self, catalog):
        self.catalog = catalog
        self.locations = []
        self.decisions = []
        pending = [(item, lead) for block in catalog.decisions.values() for _, item, lead in block
                   if item['outcome'] == 'deferred']
        order = list(dict.fromkeys(item['area'] for item, _ in pending))
        files = sorted(FOLDER.glob('batch-*.json'))
        require(len(files) == (len(order) + 9) // 10, 'Missing winter review batches')
        for group, path in enumerate(files, 1):
            areas = order[10 * (group - 1):10 * group]
            require(path.name == f'batch-{group:02}.json', 'Winter batches out of order')
            group_pending = ((p, lead) for p, lead in pending if p['area'] in areas)
            for item, (prior, lead) in zip(read(path), group_pending, strict=True):
                require(all(item[k] == prior[k] for k in ('area', 'feature', 'name'))
                        and item['origin'] == prior['point'] and not prior.get('shared'), 'Changed winter target')
                item = merge_evidence(item, prior)
                verify(item)
                self.decisions.append((group, item, lead))

    def current_rows(self):
        # Preserve the original cohort order and avoid counting the 28 follow-ups twice.
        latest = {(r['area'], r['originalName']): r for r in self.locations}
        current = []
        for old in self.catalog.locations:
            row = latest.get((old['area'], old['name']), old)
            current.append(dict(area=old['area'], originalName=old['name'], name=row['name'], kind=row['kind'],
                                feature=row['feature'], catalogGroup=old['group'], winterGroup=row['group'] if row is not old else '',
                                priorOutcome=old['outcome'], outcome=row['outcome'], lon=row['lon'], lat=row['lat'],
                                movedM=row['movedM'], finding=row['finding'], nextCheck=row['nextCheck'],
                                source=row['source'], evidence=row['evidence']))
        return current

    def reports(self):
        groups, areas = defaultdict(list), defaultdict(list)
        for row in self.locations:
            groups[row['group']].append(row)
            areas[row['area']].append(row)
        coverage = [dict(group=block[0]['group'], area=area, acres=block[0]['acres'], **tally(block))
                    for area, block in areas.items()]
        batches = []
        done = 0
        resolved = [r for r in self.catalog.locations if r['outcome'] != 'deferred']
        for group, block in groups.items():
            done += len(block)
            checked = self.locations[:done]
            total = tally(resolved + checked)
            left = len(self.locations) - done
            batches.append(dict(group=group, areas=len({r['area'] for r in block}), **tally(block),
                                cumulative=done, unchecked=left, catalogConfirmed=total['confirmed'],
                                catalogCorrected=total['corrected'], catalogOpen=total['deferred'] + left))
        measurements = [m for _, item, _ in self.decisions for m in comparisons(item)]
        print('Winter review', len(coverage), 'areas', tally(self.locations))
        return [('winter-review/' + name, values) for name, values in [
            ('locations', self.locations), ('coverage', coverage), ('batches', batches),
            ('current', self.current_rows()), ('measurements', measurements),
            ('remaining', [r for r in self.locations if r['nextCheck']]),
            ('corrections', [r for r in self.locations if r['outcome'] == 'corrected'])]]
