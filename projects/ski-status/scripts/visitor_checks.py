"""Compare selected drawings with reviewed locations and report catalog agreement."""
import csv
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / 'research/visitor-facilities'


def records(name):
    with (AUDIT / name).open(encoding='utf-8') as source:
        return list(csv.DictReader(source))


def fit(points, x, y):
    # Least-squares affine fit, centered to avoid losing precision in the intercept.
    mx, my = (mean(r[axis] for r in points) for axis in (0, 1))
    offsets = [(a - mx, b - my, ll) for a, b, ll in points]
    xx = sum(a*a for a, b, ll in offsets)
    xy = sum(a*b for a, b, ll in offsets)
    yy = sum(b*b for a, b, ll in offsets)
    det = xx*yy - xy*xy
    if det <= 0:
        raise ValueError('Control points do not span two axes')

    def predict(axis):
        z = mean(ll[axis] for a, b, ll in offsets)
        xz = sum(a*(ll[axis] - z) for a, b, ll in offsets)
        yz = sum(b*(ll[axis] - z) for a, b, ll in offsets)
        return z + ((x - mx)*(xz*yy - yz*xy) + (y - my)*(yz*xx - xz*xy)) / det
    return predict(0), predict(1)


def residuals(places):
    if len(places) < 5:
        return []
    delta = []
    for index, (x, y, point) in enumerate(places):
        lon, lat = fit(places[:index] + places[index + 1:], x, y)
        delta.append(111195 * math.hypot((lon - point[0]) * math.cos(math.radians(lat)), lat - point[1]))
    return delta


def aerial_residuals(places):
    """Fit only translation, uniform scale and rotation on the parking aerial, leaving one lot out."""
    if len(places) < 4:
        return []
    errors = []
    for index, (x, y, (lon, lat)) in enumerate(places):
        others = places[:index] + places[index + 1:]
        x0, y0 = (mean(p[k] for p in others) for k in (0, 1))
        lon0, lat0 = (mean(p[2][k] for p in others) for k in (0, 1))
        east = 111195 * math.cos(math.radians(lat0))
        # Reverse image y to give both coordinate systems a northward second axis.
        pairs = [(complex(u - x0, y0 - v), complex((lng - lon0) * east, (phi - lat0) * 111195))
                 for u, v, (lng, phi) in others]
        factor = sum(z.conjugate() * point for z, point in pairs) / sum(abs(z)**2 for z, _ in pairs)
        actual = complex((lon - lon0) * east, (lat - lat0) * 111195)
        errors.append(abs(factor * complex(x - x0, y0 - y) - actual))
    return errors


def report(title, values):
    if values:
        p90 = sorted(values)[math.ceil(len(values) * 0.90) - 1]
        print(f'{title}: n={len(values)}, median {median(values):.1f} m, p90 {p90:.1f} m, max {max(values):.1f} m')


def sample_report(path):
    maps = {r['sheet']: r['id'] for r in records('maps.csv')}
    samples = defaultdict(list)
    for row in records(path):
        samples[row['sheet'], row.get('panel', '')].append(row)
    seen, placed = 0, 0
    for (sheet, panel), sample in samples.items():
        area = maps[sheet]
        data = json.loads((ROOT / 'data/resort-places' / f'{area}.json').read_text())
        features = {p['name']: p['point'] for p in data['places']}
        points = [(int(s['x']), int(s['y']), features[s['destination']]) for s in sample if s['destination']]
        print(f'{sheet} {panel}'.rstrip(), f'{len(points)}/{len(sample)} labels located')
        if panel == 'Aerial':
            report('  Leave-one-out aerial residual', aerial_residuals(points))
        else:
            report('  Leave-one-out drawing residual', residuals(points))
        seen += len(sample)
        placed += len(points)
    print(f'{placed}/{seen} on selected sheets')
    return placed, seen


def main():
    sample_report('spot-checks.csv')
    report('Pre-reuse lodge offset', [float(c['offsetM']) for c in records('controls.csv') if c.get('offsetM')])
    sample_report('village-review/spot-checks.csv')
    report('Same-feature village offset', [float(r['preReuseOffsetM']) for r in
           records('village-review/coverage.csv') if r['preReuseOffsetM']])
    roofs = [r for r in records('aerial-review/coverage.csv') if r['afterRoofM']]
    report('NAIP roof center to earlier lodge', [float(r['beforeRoofM']) for r in roofs])
    report('NAIP roof center to current lodge', [float(r['afterRoofM']) for r in roofs])
    expansion = records('aerial-expansion/coverage.csv')
    print(f'{len(expansion)} additional areas, {sum(int(r["locations"]) for r in expansion)} locations checked')
    report('Expansion sample, roof center to original primary',
           [float(r['roofOffsetM']) for r in expansion if r['roofOffsetM']])
    followup = records('aerial-followup/locations.csv')
    report('Second review, distance to marker at that time',
           [float(r['roofOffsetM']) for r in followup if r['roofOffsetM']])
    report('Follow-up named listing offsets, including alternate listings',
           [float(value) for r in followup for value in r['listingOffsetsM'].split(' / ') if value])
    latest = records('precision-review/locations.csv')
    print(f'{len(latest)} precision checks, {sum(float(r["movedM"]) > 0 for r in latest)} moved, '
          f'{sum(bool(r["nextCheck"]) for r in latest)} still limited')
    for r in latest:
        if r['afterCheckM']:
            print(r['currentName'], 'to alternate roof reference', r['beforeCheckM'], '→', r['afterCheckM'], 'm')
        if r['leaderOffsetM']:
            print(r['currentName'], 'to trail end of map leader', r['leaderOffsetM'], 'm')

    sites = records('site-review/locations.csv')
    print(f"{len(sites)} site checks, {sum(r['result'] == 'corrected' for r in sites)} moved, "
          f"{sum(r['result'] == 'aligned' for r in sites)} confirmed in place, "
          f"{sum(bool(r['nextCheck']) for r in sites)} still limited")
    for r in records('site-review/measurements.csv'):
        if r['checkM']:
            print(r['location'], 'to second survey', r['pinToRoofM'], '→', r['checkM'], 'm')
    for r in sites:
        if r['afterWaypointM']:
            print(r['currentName'], 'to independent waypoint', r['beforeWaypointM'], '→', r['afterWaypointM'], 'm')

    access = records('access-review/locations.csv')
    print(f"{len(access)} access checks, {sum(float(r['movedM']) > 0 for r in access)} moved, "
          f"{sum(r['result'] == 'corrected' for r in access)} resolved, "
          f"{sum(bool(r['nextCheck']) for r in access)} still limited")
    plan = json.loads((AUDIT / 'access-review/peaks-west.json').read_text())
    for x, y, point in plan['checks']:
        lon, lat = fit(plan['controls'], x, y)
        error = 111195 * math.hypot((lon - point[0])*math.cos(math.radians(lat)), lat - point[1])
        print('Peaks West, withheld parcel vertex', x, y, 'residual', round(error, 3), 'm')
    for r in access:
        if r['comparison']:
            print(r['currentName'], r['comparison'], r['differenceM'], 'm')


if __name__ == '__main__':
    main()
