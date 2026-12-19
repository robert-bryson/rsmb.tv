from collections import Counter, defaultdict
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys
import unittest
from unittest.mock import patch


def module(name):
    script = Path(__file__).resolve().parents[1] / 'scripts' / (name + '.py')
    spec = spec_from_file_location(name, script)
    result = module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


visitors = module('visitor_facilities')
checks = module('visitor_checks')
with patch.dict(sys.modules, {'visitor_facilities': visitors}):
    aerial_report = module('visitor_aerial_report')


def way(*points, role='outer'):
    return dict(type='way', role=role, geometry=[dict(lon=x, lat=y) for x, y in points])


class VisitorFacilitiesTest(unittest.TestCase):
    def test_reconstructs_only_one_unbroken_exterior(self):
        a = way((1, 0), (0, 0), (0, 1))
        b = way((1, 0), (1, 1), (0, 1))
        c = way((2, 1), (3, 1), (3, 2), (2, 1))
        point, ring = visitors.geometry(dict(type='relation', members=[a, b]))
        self.assertTrue(visitors.inside(ring, point))
        self.assertEqual(point, [0.5, 0.5])
        for parts in [[a], [a, b, c], [a, b, dict(c, role='inner')], [a, dict(b, geometry=[])]]:
            self.assertIsNone(visitors.geometry(dict(type='relation', members=parts)))

    def test_keeps_points_inside_concave_buildings(self):
        feature = way((0, 0), (3, 0), (3, 3), (2, 3), (2, 1), (1, 1), (1, 3), (0, 3), (0, 0))
        point, ring = visitors.geometry(feature)
        self.assertTrue(visitors.inside(ring, point))
        self.assertFalse(visitors.inside(ring, [1.5, 1.5]))

    def test_held_out_predictions_distinguish_duplicate_names_from_wrong_objects(self):
        primary = dict(name='Café Peak', source='https://www.openstreetmap.org/way/123', coordinates=[1, 1])
        record = dict(lodges=[dict(name='Cafe Peak')])
        features = {'node/1': dict(type='node', lon=2, lat=2, tags=dict(name='Cafe Peak'))}
        test = visitors.control('resort', record, primary, features)
        visitors.compare(test, {'way/123': way((0, 0), (1, 0), (1, 1), (0, 0))}, features, primary)
        self.assertEqual(test['result'], 'conflict')
        features['node/2'] = features['node/1']
        self.assertEqual(visitors.control('resort', record, primary, features)['result'], 'ambiguous')
        self.assertIsNone(visitors.control('resort', record, dict(primary, approximate=True), features))

    def test_requires_named_or_reviewed_parking_and_ignores_private_facilities(self):
        self.assertIsNone(visitors.category(dict(amenity='parking', access='private')))
        self.assertIsNone(visitors.match('lot 1', {'lot 10': ('map', 'ocr1')}))
        self.assertEqual(visitors.match('lot 1', {'lot 1': ('map', 'ocr1')}), ('map', 'ocr1', 'exact'))

    def test_scorecard_tracks_the_full_map_inventory_and_every_reviewed_destination(self):
        expected = visitors.inventory()
        coverage = visitors.rows(visitors.AUDIT / 'coverage.csv')
        self.assertEqual([r['area'] for r in coverage], list(expected))
        decisions = defaultdict(list)
        for row in visitors.rows(visitors.AUDIT / 'review.csv'):
            decisions[row['area']].append(row)
        aerial = visitors.read(visitors.AUDIT / 'aerial-review/review.json')
        maps = {r['sheet']: r for r in visitors.rows(visitors.AUDIT / 'maps.csv')}
        for row in coverage:
            area = row['area']
            self.assertEqual(len(expected[area]['trailMaps']), int(row['references']))
            later = aerial.get(area, {}).get('places', [])
            self.assertEqual(int(row['pins']) + int(row['tenants']),
                             len(decisions[area]) + sum(1 + len(p.get('tenants', [])) for p in later))
            if decisions[area]:
                data = visitors.read(visitors.PLACES / (area + '.json'))
                hosts = {site['osm']: site for site in data['places']}
                for item in decisions[area]:
                    host = hosts[item['host'] or item['osm']]
                    sheet = host.get('tenantSheets', {}).get(item['name'], host['sheet'])
                    self.assertIn(item['name'], [host['name'], *host.get('food', []), *host.get('services', [])])
                    self.assertEqual(visitors.source_key(item), sheet)
                    url, label = visitors.source(item, expected[area], maps)
                    self.assertEqual(data['sources'][sheet], url)
                    self.assertEqual(data['sourceLabels'][sheet], label)

    def test_known_affine_geometry_predicts_an_excluded_point(self):
        points = [(x, y, [x + 2*y, 3*x - y]) for x, y in [(0, 0), (0, 2), (1, 1), (2, 0), (2, 2)]]
        self.assertLess(max(checks.residuals(points)), 0.001)

    def test_aerial_check_handles_rotation_and_detects_a_shifted_lot(self):
        points = [(x, y, [y / 100000, x / 100000]) for x, y in [(0, 0), (0, 10), (10, 10), (10, 0)]]
        self.assertLess(max(checks.aerial_residuals(points)), 0.001)
        points[0][2][1] += 0.001
        self.assertGreater(checks.aerial_residuals(points)[0], 110)
        self.assertEqual(checks.aerial_residuals(points[:3]), [])

    def test_operator_reference_cannot_be_mistaken_for_a_map(self):
        row = dict(sheet='https://example.org/dining', name='Café', asRead='', label='operator', match='visual')
        self.assertEqual(visitors.source(row, {}, {}), (row['sheet'], 'Operator directory'))
        self.assertNotEqual(visitors.source_key(row), visitors.source_key(dict(row, sheet='https://example.org/menu')))
        with self.assertRaises(ValueError):
            visitors.source(dict(row, sheet='file:///dining'), {}, {})

    def test_village_pass_preserves_order_and_counts(self):
        folder = visitors.AUDIT / 'village-review'
        queue = visitors.rows(folder / 'baseline.csv')
        results = visitors.rows(folder / 'coverage.csv')
        groups = visitors.rows(folder / 'batches.csv')
        full = {r['area']: r for r in visitors.rows(visitors.AUDIT / 'coverage.csv')}
        self.assertEqual(len(queue), 123)
        ids = [r['area'] for r in queue]
        self.assertEqual(ids, [r['area'] for r in results])
        self.assertEqual(ids, [i for i in full if i in ids])
        self.assertEqual([int(g['areas']) for g in groups], [10] * 12 + [3])
        for n, r in enumerate(results):
            area = r['area']
            self.assertEqual(int(r['group']), n // 10 + 1)
            self.assertTrue(r['nextCheck'].strip(), area)
            self.assertEqual(int(r['sheets']), int(queue[n]['sheets']) + int(r['addedSheets']))
            self.assertEqual(int(r['newPins']), int(r['newMapPins']) + int(r['newDirectoryPins']))
            self.assertEqual(int(r['mapLabels']), sum(int(r[k]) for k in
                             ('currentLabels', 'otherDatedLabels', 'undatedLabels')))
            if r['status'] == 'held':
                self.assertEqual(r['pins'], '0')
                self.assertEqual(full[area]['followUp'], 'aerial-review')
            else:
                for field in ('pins', 'newPins', 'linkedToExisting', 'lots', 'tenants', 'mapLabels', 'directoryLabels'):
                    self.assertEqual(r[field], full[area][field], area)
                self.assertEqual(r['status'], 'additional' if int(r['newPins']) else 'existing-only')
        for g in groups:
            block = [r for r in results if r['group'] == g['group']]
            self.assertEqual(len(block), sum(int(g[k]) for k in ('withNewPins', 'existingOnly', 'held')))
            self.assertEqual(len(block), sum(int(g[k]) for k in ('mapAreas', 'directoryOnly', 'held')))
            for field in ('newPins', 'linkedToExisting', 'approximateReuses', 'lots', 'tenants', 'addedSheets'):
                self.assertEqual(int(g[field]), sum(int(r[field]) for r in block))

    def test_aerial_results_preserve_the_queue_and_every_site_and_tenant_source(self):
        folder = visitors.AUDIT / 'aerial-review'
        review = visitors.read(folder / 'review.json')
        results = visitors.rows(folder / 'coverage.csv')
        gaps = [r['area'] for r in visitors.rows(visitors.AUDIT / 'village-review/coverage.csv') if r['status'] == 'held']
        self.assertEqual(gaps, list(review))
        self.assertEqual(gaps, [r['area'] for r in results])
        full = {r['area']: r for r in visitors.rows(visitors.AUDIT / 'coverage.csv')}
        self.assertEqual([int(g['areas']) for g in visitors.rows(folder / 'batches.csv')], [10, 10, 1])
        records = visitors.inventory()
        maps = {r['sheet']: r for r in visitors.rows(visitors.AUDIT / 'maps.csv')}
        primary = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        for index, row in enumerate(results):
            area = row['area']
            entry = review[area]
            data = visitors.read(visitors.PLACES / (area + '.json'))
            self.assertEqual(int(row['group']), 1 + index // 10)
            self.assertTrue(entry['observed'] and row['nextCheck'])
            self.assertEqual(data['imagery']['url'], entry['imagery']['url'])
            self.assertEqual(int(row['pins']), len(data['places']))
            for field in ('pins', 'newPins', 'linkedToExisting', 'lots', 'sites', 'tenants', 'mapLabels', 'directoryLabels'):
                self.assertEqual(row[field], full[area][field], area)
            evidence = dict(sources={}, sourceLabels={})
            counts = Counter()
            for item, site in zip(entry['places'], data['places'], strict=True):
                self.assertEqual(site['name'], item['name'])
                for d in [item, *item.get('tenants', [])]:
                    tag = visitors.aerial_label(area, d, records[area], maps, evidence, counts)
                    self.assertEqual(site.get('tenantSheets', {}).get(d['name'], site['sheet']), tag)
                    self.assertIn(d['name'], [site['name'], *site.get('services', []), *site.get('food', [])])
                if item['feature'] == 'primary':
                    self.assertEqual(site['point'], primary[area]['coordinates'])
                    if primary[area].get('approximate'):
                        self.assertEqual(site['precision'], 'site')
                elif site.get('aerialPoint'):
                    self.assertEqual(site['point'], visitors.photo_point(entry['imagery'], item['feature']))
                    self.assertEqual(site['kind'], 'Parking')
                    self.assertNotIn('outline', site)
                else:
                    self.assertEqual(site['osm'], item['feature'])
            self.assertEqual(data['sources'], evidence['sources'])
            self.assertEqual(data['sourceLabels'], evidence['sourceLabels'])

    def test_photo_measurements_require_a_georeferenced_crop_and_are_separate_from_corrections(self):
        folder = visitors.AUDIT / 'aerial-review'
        review = visitors.read(folder / 'review.json')
        results = visitors.rows(folder / 'coverage.csv')
        sample = [r for r in results if r['afterRoofM']]
        self.assertEqual(len(sample), 12)
        self.assertEqual([r['area'] for r in sample if float(r['movedM'])], ['antelope-butte', 'hidden-valley-ski-resort'])
        primary = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        for row in sample:
            item = review[row['area']]
            now = primary[row['area']]['coordinates']
            old = item.get('previousLodge', {}).get('coordinates', now)
            roof = visitors.photo_point(item['imagery'], item['roofPixel'])
            self.assertEqual(float(row['afterRoofM']), round(visitors.distance(roof, now), 2))
            self.assertEqual(float(row['beforeRoofM']), round(visitors.distance(roof, old), 2))
            self.assertLessEqual(float(row['afterRoofM']), float(row['beforeRoofM']))
        image = review['pebble-creek-ski-area']['imagery']
        self.assertGreater(visitors.photo_point(image, [450, 200])[1], visitors.photo_point(image, [450, 600])[1])
        for where, point in [(image, [0, 900]), (image, [-1, 0]), (review['cupid-valley']['imagery'], [100, 100])]:
            with self.assertRaises(ValueError):
                visitors.photo_point(where, point)

    def test_aerial_crop_must_have_two_valid_axes_and_a_calendar_date(self):
        image = visitors.read(visitors.AUDIT / 'aerial-review/review.json')['pebble-creek-ski-area']['imagery']
        west, south, east, north = visitors.photo_bounds(image)
        # A narrow, tall rectangle can have the same diagonal as the square.
        bounds = [west, south, west + (east - west) * 0.2, south + (north - south) * 1.4]
        self.assertAlmostEqual(visitors.distance(bounds[:2], bounds[2:]), 636, delta=5)
        prefix, rest = image['url'].split('bbox/')
        url = prefix + 'bbox/' + ','.join(map(str, bounds)) + '/900x900.jpg' + rest.split('900x900.jpg')[1]
        for bad in [dict(image, url=url), dict(image, captured='2026-02-30'), dict(image, captured='20260711')]:
            with self.assertRaises(ValueError):
                visitors.photo_bounds(bad)

    def test_local_report_checks_links_and_escapes_labels_and_attributes(self):
        for invalid in ['http://example.org/', 'file:///tmp/notes', 'https://', 'https://user:pw@example.org/', 'https://a b/']:
            with self.assertRaises(ValueError):
                aerial_report.link(invalid, 'Link')
        anchor = aerial_report.link('https://example.org/?x="&y=2', 'Food <menu>')
        self.assertEqual(anchor, '<a href="https://example.org/?x=&quot;&amp;y=2">Food &lt;menu&gt;</a>')
        with patch.object(aerial_report, 'rows', return_value=[{'area': '../bad'}]):
            with self.assertRaisesRegex(ValueError, 'Invalid report area'):
                list(aerial_report.render(Path('.')))

    def test_approximate_reuses_stay_approximate_and_out_of_the_offset_sample(self):
        primary = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        for r in visitors.rows(visitors.AUDIT / 'village-review/coverage.csv'):
            if not int(r['approximateReuses']):
                continue
            self.assertEqual(r['preReuseOffsetM'], '')
            area = r['area']
            self.assertTrue(primary[area]['approximate'])
            sites = visitors.read(visitors.PLACES / (area + '.json'))['places']
            site = next(p for p in sites if p['osm'] == visitors.osm(primary[area]['source']))
            self.assertEqual(site['precision'], 'site')
            self.assertIn('Approximate', site['note'])
            self.assertEqual(site['point'], primary[area]['coordinates'])
