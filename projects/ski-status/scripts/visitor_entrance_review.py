"""Check winter entrances and frontages without replacing earlier survey measurements."""
from collections import defaultdict
from datetime import date

from visitor_facilities import ASSETS, AUDIT, DATA, distance, read, require
from visitor_winter_review import FollowupReview, merge_evidence, tally, verify

FOLDER = AUDIT / 'entrance-review'
MANIFEST = ASSETS / 'manifests/20261220T221533Z.json'
BATCH_SIZE = 3


def verify_entrance(item):
    verify(item)
    refs = [ref for ref in item['references'] if 'file' in ref]
    images = {ref['file'] for ref in refs if ref['kind'] == 'aerial'}
    kinds = {ref['kind'] for ref in refs}
    require(images and kinds.intersection({'plan', 'photo'}) and item['evidence'].strip()
            and len({r['file'] for r in refs}) == len(refs), 'Missing entrance evidence')
    readings = item.get('readings', [])
    for pick in readings:
        require(pick['file'] in images and len(pick['pixel']) == 2 and pick['mark']
                and all(isinstance(v, int) and v >= 0 for v in pick['pixel'])
                and distance(pick['point'], item['point']) < 150, 'Invalid entrance reading')
    if item['outcome'] == 'corrected':
        require('plan' in kinds and item['footprints'] and any(p['point'] == item['point'] for p in readings)
                and all(b['beforeM'] < 0 < b['afterM'] for b in item['footprints']),
                'Entrance correction needs a plan, roof reading and matching outline')
    if item['outcome'] == 'confirmed':
        require(len(readings) >= 2 and len({(p['file'], *p['pixel']) for p in readings}) == len(readings),
                'Confirmation needs distinct readings')
        # A frontage is checked against the roof. A gravel row is bracketed by its visible edges.
        if item['scope'] == 'counter frontage':
            files = {p['file'] for p in readings}
            dates = {r.get('captured') for r in refs if r['file'] in files}
            require(len(dates) >= 2 and all(isinstance(d, str) and date.fromisoformat(d).isoformat() == d for d in dates)
                    and max(distance(item['point'], p['point']) for p in readings) <= 5,
                    'Counter must match the roof on both dates')
        else:
            west, east = sorted(readings, key=lambda p: p['point'][0])
            require(item['scope'] == 'parking row' and west['file'] == east['file']
                    and west['pixel'][1] == east['pixel'][1]
                    and west['point'][0] < item['point'][0] < east['point'][0]
                    and abs(item['point'][1] - west['point'][1]) < .00001, 'Pin outside measured row')


def measurements(item):
    base = dict(area=item['area'], name=item['name'])
    for b in item['footprints']:
        yield dict(base, measure='signed margin (m)', target=b['provider'], source=b['feature'],
                   captured='', x='', y='', lon='', lat='', beforeM=b['beforeM'], afterM=b['afterM'])
    sources = {ref['file']: ref for ref in item['references'] if 'file' in ref}
    for pick in item.get('readings', []):
        point = pick['point']
        ref = sources[pick['file']]
        yield dict(base, measure='offset (m)', target=pick['mark'], source=ref['url'], captured=ref.get('captured', ''),
                   x=pick['pixel'][0], y=pick['pixel'][1], lon=point[0], lat=point[1],
                   beforeM=round(distance(item['origin'], point), 1), afterM=round(distance(item['point'], point), 1))


class BatchedFollowup(FollowupReview):
    """Revisit a queue of open positions and preserve the preceding scorecard."""

    def __init__(self, prior):
        self.prior = prior
        self.locations = []
        self.decisions = []
        acres = {a['id']: a.get('acres', '') for a in read(DATA / 'areas.json')}
        pending = [(item, lead) for _, item, lead in prior.decisions if item['outcome'] == 'deferred']
        # Include reported freeride terrain. Preserve the prior order for missing acreages.
        pending.sort(key=lambda pair: -(acres[pair[0]['area']] or 0))
        files = sorted(self.folder.glob('batch-*.json'))
        size = self.batch_size
        require(len(files) == (len(pending) + size - 1) // size, f'Missing {self.folder.name} batches')
        for group, path in enumerate(files, 1):
            require(path.name == f'batch-{group:02}.json', f'Out of order {path}')
            block = pending[(group - 1) * size:group * size]
            for item, (old, lead) in zip(read(path), block, strict=True):
                require(all(item[k] == old[k] for k in ('area', 'feature', 'name'))
                        and item['origin'] == old['point'], f'Changed target in {path}')
                item = merge_evidence(item, old)
                self.validate(item)
                self.decisions.append((group, item, dict(lead, acres=acres[item['area']])))

    def apply(self, outputs, partial=False):
        super().apply(outputs, partial)
        notes = {(r['area'], r['name']): r['evidence'] for _, r, _ in self.decisions}
        for row in self.locations:
            row['observation'] = notes[row['area'], row['name']]

    def current_rows(self, batches=None):
        current = self.prior.current_rows()
        by_key = {(r['area'], r['originalName']): r for r in current}
        require(len(by_key) == len(current), 'Duplicate visitor checks')
        group_key = self.stage + 'Group'
        for row in current:
            row[self.previous_stage + 'Outcome'] = row['outcome']
            row[group_key] = ''
            row.setdefault('scope', '')
        groups = defaultdict(list)
        for row in self.locations:
            groups[row['group']].append(row)
        done = 0
        for group, block in groups.items():
            for row in block:
                previous = by_key[row['area'], row['originalName']]
                require(previous['outcome'] == 'deferred' and not previous[group_key], 'Overlapping decisions')
                previous[group_key] = group
                previous.update({key: row[key] for key in (
                    'scope', 'outcome', 'lon', 'lat', 'movedM', 'finding', 'nextCheck', 'evidence')})
            if batches is None:
                continue
            done += len(block)
            total = tally(current)
            batches.append(dict(group=group, areas=len({r['area'] for r in block}), **tally(block),
                                cumulative=done, unchecked=len(self.locations) - done,
                                catalogConfirmed=total['confirmed'], catalogCorrected=total['corrected'],
                                catalogOpen=total['deferred']))
        return current

    def reports(self):
        batches = []
        current = self.current_rows(batches)
        areas = defaultdict(list)
        for row in self.locations:
            areas[row['area']].append(row)
        coverage = [dict(group=block[0]['group'], area=area, acres=block[0]['acres'], **tally(block))
                    for area, block in areas.items()]
        print(self.stage.title(), 'review', len(coverage), 'areas', tally(self.locations), 'catalog', tally(current))
        return [(self.folder.name + '/' + name, values) for name, values in [
            ('locations', self.locations), ('coverage', coverage), ('batches', batches), ('current', current),
            ('measurements', [r for _, item, _ in self.decisions for r in self.measure(item)]),
            ('remaining', [r for r in self.locations if r['nextCheck']]),
            ('corrections', [r for r in self.locations if r['outcome'] == 'corrected'])]]


class EntranceReview(BatchedFollowup):
    folder = FOLDER
    stage = 'entrance'
    previous_stage = 'winter'
    batch_size = BATCH_SIZE
    validate = staticmethod(verify_entrance)
    measure = staticmethod(measurements)
