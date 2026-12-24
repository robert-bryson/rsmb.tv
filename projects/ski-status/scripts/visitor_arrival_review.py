"""Compare winter visitor locations with published waypoints, addresses and photo tags."""
from datetime import date
from urllib.parse import urlsplit

from visitor_entrance_review import BatchedFollowup
from visitor_facilities import ASSETS, AUDIT, distance, require
from visitor_winter_review import verify

FOLDER = AUDIT / 'arrival-review'
MANIFEST = ASSETS / 'manifests/20261221T000054Z.json'


def verify_arrival(item):
    verify(item)
    refs = {r['file']: r for r in item['references'] if 'file' in r}
    anchors = item['anchors']
    require(anchors and item['evidence'].strip() and any(r['kind'] == 'aerial' for r in refs.values()),
            'Missing arrival evidence')
    for point in anchors:
        require(point['kind'] in ('operator', 'address', 'street', 'photo tag', 'camera', 'tourism', 'directory')
                and point['file'] in refs and point['label'] and distance(point['point'], item['origin']) < 1000,
                'Invalid arrival reference')
        if point['kind'] in ('camera', 'photo tag'):
            require(date.fromisoformat(point['captured']) <= date(2026, 12, 20), 'Invalid photograph date')
    if item['outcome'] == 'deferred':
        return
    # The published accommodation destination can establish the complex without identifying reception.
    waypoint = [p for p in anchors if p['kind'] == 'tourism']
    maps = [p for p in anchors if p['kind'] == 'directory']
    require(len(waypoint) == 1 and item['point'] == waypoint[0]['point'] and item.get('entranceCheck')
            and len({urlsplit(refs[p['file']]['url']).hostname for p in maps}) >= 3
            and all(distance(item['point'], p['point']) < 20 < distance(item['origin'], p['point']) for p in maps)
            and {b['source'] for b in item['footprints']} == {'bdtopo', 'ms', 'buildings'}
            and all(b['beforeM'] < 0 < b['afterM'] for b in item['footprints']),
            'Unsupported accommodation placement')


def measurements(item):
    base = dict(area=item['area'], name=item['name'])
    files = {r['file']: r['url'] for r in item['references'] if 'file' in r}
    for anchor in item['anchors']:
        point = anchor['point']
        yield dict(base, measure='offset (m)', kind=anchor['kind'], target=anchor['label'],
                   source=files[anchor['file']], captured=anchor.get('captured', ''), lon=point[0], lat=point[1],
                   beforeM=round(distance(item['origin'], point), 1), afterM=round(distance(item['point'], point), 1))
    for outline in item['footprints']:
        yield dict(base, measure='signed margin (m)', kind='outline', target=outline['provider'],
                   source=outline['feature'], captured='', lon='', lat='',
                   beforeM=outline['beforeM'], afterM=outline['afterM'])


class ArrivalReview(BatchedFollowup):
    folder = FOLDER
    stage = 'arrival'
    previous_stage = 'entrance'
    batch_size = 2
    validate = staticmethod(verify_arrival)
    measure = staticmethod(measurements)

    def apply(self, outputs, partial=False):
        super().apply(outputs, partial)
        by_key = {(r['area'], r['name']): r for _, r, _ in self.decisions}
        for row in self.locations:
            item = by_key[row['area'], row['name']]
            row.update(anchors=len(item['anchors']), entranceCheck=item.get('entranceCheck', ''))

    def current_rows(self, batches=None):
        current = super().current_rows(batches)
        doors = {(r['area'], r['originalName']): r['entranceCheck'] for r in self.locations}
        for row in current:
            row['entranceCheck'] = doors.get((row['area'], row['originalName']), '')
        return current

    def reports(self):
        # A successful position correction can still leave a more specific entrance question.
        questions = [dict(group=r['group'], area=r['area'], name=r['name'], outcome=r['outcome'],
                          scope=r['scope'], followUp=r['entranceCheck'] or r['nextCheck'])
                     for r in self.locations if r['entranceCheck'] or r['nextCheck']]
        return super().reports() + [('arrival-review/access', questions)]
