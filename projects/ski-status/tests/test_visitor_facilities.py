from collections import Counter, defaultdict
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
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
with patch.dict(sys.modules, {'visitor_facilities': visitors, 'visitor_checks': checks}):
    aerial_report = module('visitor_aerial_report')
    expansion = module('visitor_expansion')
    with patch.dict(sys.modules, {'visitor_expansion': expansion}):
        followup = module('visitor_followup')
        with patch.dict(sys.modules, {'visitor_followup': followup}):
            precision = module('visitor_precision')
            with patch.dict(sys.modules, {'visitor_precision': precision}):
                site_review = module('visitor_site_review')
                catalog_review = module('visitor_catalog_review')
                with patch.dict(sys.modules, {'visitor_catalog_review': catalog_review}):
                    large_areas = module('visitor_large_areas')
                    with patch.dict(sys.modules, {'visitor_large_areas': large_areas}):
                        single_bases = module('visitor_single_bases')
                    winter_review = module('visitor_winter_review')
                    with patch.dict(sys.modules, {'visitor_winter_review': winter_review}):
                        entrance_review = module('visitor_entrance_review')
                        with patch.dict(sys.modules, {'visitor_entrance_review': entrance_review}):
                            arrival_review = module('visitor_arrival_review')


def way(*points, role='outer'):
    return dict(type='way', role=role, geometry=[dict(lon=x, lat=y) for x, y in points])


def before_base_review(places, prefixes=('large-base-', 'large-pair-')):
    """Keep the historical pins and exclude later tenants even on the original buildings."""
    for site in places:
        if site['sheet'].startswith(prefixes):
            continue
        sheets = site.get('tenantSheets', {})
        yield site | {field: [name for name in site.get(field, [])
                              if not sheets.get(name, '').startswith(prefixes)]
                      for field in large_areas.TENANTS.values()}


class VisitorFacilitiesTest(unittest.TestCase):
    def test_large_areas_count_shared_destinations_once_and_keep_sector_totals(self):
        folder = large_areas.FOLDER
        groups = [visitors.read(path) for path in sorted(folder.glob('batch-*.json'))]
        self.assertEqual([len(group) for group in groups], [4] * 4)
        queue = [r['area'] for group in groups for r in group]
        coverage = visitors.rows(folder / 'coverage.csv')
        self.assertEqual([r['area'] for r in coverage], queue)
        self.assertEqual([sum(int(r[k]) for r in coverage) for k in
                          ['destinationsBefore', 'destinations', 'pinsAdded', 'basesBefore', 'bases']],
                         [28, 345, 183, 17, 84])
        sectors = visitors.rows(folder / 'bases.csv')
        items = visitors.rows(folder / 'destinations.csv')
        locations = visitors.rows(folder / 'locations.csv')
        by_base = Counter((r['area'], r['sector']) for r in items if r['level'] == 'base')
        self.assertEqual(visitors.rows(folder / 'single-destination-bases.csv'),
                         [r for r in items if by_base[r['area'], r['sector']] == 1])
        self.assertEqual(len({(r['area'], r['name']) for r in items}), 345)
        self.assertEqual(len({(r['area'], r['osm']) for r in locations}), 211)
        self.assertEqual(sum(bool(r['referenceM']) for r in locations), 22)
        for record in coverage:
            area = record['area']
            data = visitors.read(visitors.PLACES / (area + '.json'))
            places = list(before_base_review(data['places']))
            expected = {(s['sector'], name, kind, s['osm'], data['sources'][sheet])
                        for s, kind, name, sheet in large_areas.destinations(places)}
            self.assertEqual(expected, {(r['sector'], r['name'], r['kind'], r['osm'], r['source'])
                                        for r in items if r['area'] == area})
            rows = [r for r in sectors if r['area'] == area]
            self.assertEqual(sum(r['level'] == 'base' for r in rows), int(record['bases']))
            self.assertEqual({s['sector'] for s in places}, {r['sector'] for r in rows})
            for row in rows:
                pins = [s for s in places if s['sector'] == row['sector']]
                totals = large_areas.metrics(pins) | large_areas.counts(pins)
                for key, value in totals.items():
                    self.assertEqual(value, int(row[key]), (area, row['sector'], key))

    def test_single_base_queue_preserves_original_pins_and_counts_every_destination_once(self):
        folder = single_bases.FOLDER
        queue = visitors.rows(large_areas.FOLDER / 'single-destination-bases.csv')
        groups = [visitors.read(path)['bases'] for path in sorted(folder.glob('batch-*.json'))]
        self.assertEqual([len(group) for group in groups], [9, 9, 9, 5])
        self.assertEqual([(r['area'], r['sector'], r['osm']) for r in queue],
                         [(b['area'], b['original']['sector'], b['original']['osm'])
                          for group in groups for b in group])
        self.assertEqual(len({r['area'] for r in queue}), 13)
        bases = visitors.rows(folder / 'bases.csv')
        self.assertEqual([(b['area'], b['sector'], b['original']) for b in bases],
                         [(r['area'], r['sector'], r['name']) for r in queue])
        self.assertEqual([sum(int(b[k]) for b in bases) for k in
                          ('destinationsBefore', 'destinations', 'pinsAdded', 'sharedAdded')], [32, 195, 60, 103])
        items = visitors.rows(folder / 'destinations.csv')
        self.assertEqual(len({(r['area'], r['name']) for r in items}), 195)
        self.assertEqual([(r['area'], r['osm']) for r in items if r['added'] == '0'],
                         [(r['area'], r['osm']) for r in queue])
        sectors = visitors.rows(folder / 'sectors.csv')
        self.assertEqual(Counter(r['level'] for r in sectors), {'base': 84, 'mountain': 37})
        for row in sectors:
            data = visitors.read(visitors.PLACES / (row['area'] + '.json'))
            pins = [s for s in before_base_review(data['places'], 'large-pair-') if s['sector'] == row['sector']]
            totals = large_areas.metrics(pins) | large_areas.counts(pins)
            for key in (*large_areas.KINDS, *large_areas.metrics(pins)):
                self.assertEqual(int(row[key]), totals.get(key, 0), (row['area'], row['sector'], key))
            if row['level'] == 'base':
                self.assertGreater(totals['destinations'], 1)
            local = [r for r in items if (r['area'], r['sector']) == (row['area'], row['sector'])]
            if local:
                self.assertEqual({(s['osm'], name, kind, data['sources'][sheet], s['precision'])
                                  for s, kind, name, sheet in large_areas.destinations(pins)},
                                 {(r['osm'], r['name'], r['kind'], r['source'], r['precision']) for r in local})

    def test_two_destination_bases_match_the_previous_census_and_published_places(self):
        folder = single_bases.PAIRS
        previous = visitors.rows(single_bases.FOLDER / 'sectors.csv')
        queue = {(r['area'], r['sector']) for r in previous if r['level'] == 'base' and r['destinations'] == '2'}
        bases = visitors.rows(folder / 'bases.csv')
        self.assertEqual({(b['area'], b['sector']) for b in bases}, queue)
        self.assertEqual((len(queue), len({b['area'] for b in bases})), (24, 14))
        self.assertEqual(Counter(b['batch'] for b in bases), {'1': 7, '2': 6, '3': 6, '4': 5})
        self.assertEqual([sum(int(b[k]) for b in bases) for k in
                          ('destinationsBefore', 'destinations', 'pinsAdded', 'sharedAdded')], [48, 179, 62, 69])
        items = visitors.rows(folder / 'destinations.csv')
        self.assertEqual(len({(r['area'], r['name']) for r in items}), 179)
        sectors = visitors.rows(folder / 'sectors.csv')
        self.assertEqual(Counter(r['level'] for r in sectors), {'base': 84, 'mountain': 37})
        for row in sectors:
            data = visitors.read(visitors.PLACES / (row['area'] + '.json'))
            pins = [s for s in data['places'] if s['sector'] == row['sector']]
            totals = large_areas.metrics(pins) | large_areas.counts(pins)
            for key in (*large_areas.KINDS, *large_areas.metrics(pins)):
                self.assertEqual(int(row[key]), totals.get(key, 0), (row['area'], row['sector'], key))
            if row['level'] == 'base':
                self.assertGreater(totals['destinations'], 2)
            if (row['area'], row['sector']) in queue:
                old = list(before_base_review(pins, 'large-pair-'))
                self.assertEqual(large_areas.metrics(old)['destinations'], 2)
                self.assertEqual({(s['osm'], name, kind, data['sources'][sheet], s['precision'])
                                  for s, kind, name, sheet in large_areas.destinations(pins)},
                                 {(r['osm'], r['name'], r['kind'], r['source'], r['precision']) for r in items
                                  if (r['area'], r['sector']) == (row['area'], row['sector'])})

    def test_pair_review_keeps_parking_points_separate_from_outlines(self):
        folder = single_bases.PAIRS
        parking = visitors.rows(folder / 'parking.csv')
        self.assertEqual(len(parking), 24)
        self.assertTrue(all(r['review'] and int(r['after']) ==
                            sum(int(r[k]) for k in ('outlines', 'entrances', 'garages')) for r in parking))
        self.assertEqual([sum(int(r[k]) for r in parking) for k in ('added', 'entrances', 'garages')], [23, 6, 1])
        sites = [r for r in visitors.rows(folder / 'locations.csv') if r['added'] == '1']
        self.assertEqual(Counter(r['precision'] for r in sites), dict(building=12, point=32, lot=16, site=2))
        self.assertTrue(all(r['observation'] and r['viewSha256'] for r in sites))
        self.assertEqual(len(visitors.rows(folder / 'comparisons.csv')), 29)
        for area in {r['area'] for r in parking}:
            for site in visitors.read(visitors.PLACES / (area + '.json'))['places']:
                if site['kind'] != 'Parking' or not site['sheet'].startswith('large-pair-'):
                    continue
                if site.get('parkingPoint'):
                    self.assertEqual(site['precision'], 'point')
                    self.assertNotIn('outline', site)
                else:
                    self.assertEqual(site['precision'], 'lot')
                    self.assertTrue(visitors.inside(site['outline'], site['point']))

    def test_base_locations_distinguish_shared_waypoints_and_approximate_sites(self):
        folder = single_bases.FOLDER
        sites = visitors.rows(folder / 'locations.csv')
        self.assertEqual(len({(r['area'], r['osm']) for r in sites}), 92)
        added = [r for r in sites if r['added'] == '1']
        self.assertEqual(Counter(r['precision'] for r in added), dict(building=26, point=23, lot=6, site=5))
        for row in added:
            self.assertTrue(row['viewSha256'] and row['observation'])
            self.assertEqual(row['imagery'], 'site' if row['precision'] == 'site' else 'aligned')
            if row['precision'] in ('building', 'lot'):
                self.assertGreaterEqual(float(row['marginM']), 0)
        points = visitors.rows(folder / 'comparisons.csv')
        self.assertEqual(len(points), 28)
        for row in points:
            xy = [float(row[k]) for k in ('pinLon', 'pinLat')]
            ref = [float(row[k]) for k in ('referenceLon', 'referenceLat')]
            self.assertEqual(float(row['offsetM']), round(visitors.distance(xy, ref), 1))
        self.assertEqual({r['referenceFor'] for r in points if float(r['referenceMarginM'] or 0) < 0},
                         {'Sport Fankhauser ski rental', 'Salvistabahn station parking', 'Café Sot Punt'})

    def test_base_review_rejects_cross_sector_additions_and_another_buildings_outline(self):
        entry = visitors.read(single_bases.FOLDER / 'batch-01.json')['bases'][1]
        host = entry['original']
        data = visitors.read(visitors.PLACES / (entry['area'] + '.json'))
        station = next(p for p in before_base_review(data['places']) if p['osm'] == host['osm'])
        for change in [dict(additions=[entry['additions'][0] | dict(sector='Elsewhere')]),
                       dict(hostFootprint=dict(outline=[[0, 0], [1, 1], [1, 0], [0, 0]]))]:
            with self.assertRaises(ValueError):
                single_bases.review_base(dict(places=[station]), entry | change, {host['sector']: 'base'})

    def test_large_area_verification_rejects_wrong_tiles_and_pins_outside_the_lot(self):
        url = 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/17/115959/51144.jpg'
        self.assertTrue(large_areas.photo_covers(url, [138.4916754, 36.7204189], 'GSI Japan'))
        self.assertFalse(large_areas.photo_covers(url, [140.39798, 38.17086], 'GSI Japan'))
        entry = visitors.read(large_areas.FOLDER / 'batch-01.json')[0]
        lot = next(row for row in entry['additions'] if row['kind'] == 'Parking')
        for change in [dict(point=[0, 0]), dict(precision='site'), dict(view='')]:
            with self.assertRaises(ValueError):
                large_areas.pin(lot | change, entry['checkedOn'], entry['area'])

    def test_catalog_review_replays_all_batches_and_only_moves_supported_positions(self):
        lodges = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        catalog = catalog_review.CatalogReview(lodges)
        self.assertEqual(len(catalog.decisions), 162)
        outputs = {}
        for area in catalog.decisions:
            path = visitors.PLACES / (area + '.json')
            outputs[path] = visitors.read(path)
            catalog.restore(area, outputs[path])
        catalog.apply(outputs)
        winter = winter_review.WinterReview(catalog)
        winter.apply(outputs)
        entrances = entrance_review.EntranceReview(winter)
        entrances.apply(outputs)
        arrivals = arrival_review.ArrivalReview(entrances)
        arrivals.apply(outputs)
        for path, data in outputs.items():
            self.assertEqual(visitors.read(path), data, path.name)
        for name, rows in catalog.reports() + winter.reports() + entrances.reports() + arrivals.reports():
            self.assertEqual(visitors.rows(visitors.AUDIT / (name + '.csv')),
                             [{k: str(v) for k, v in r.items()} for r in rows])
        self.assertEqual(Counter(r['outcome'] for r in catalog.locations),
                         dict(confirmed=209, corrected=28, deferred=28))
        self.assertEqual(Counter(r['outcome'] for r in winter.locations),
                         dict(confirmed=10, corrected=9, deferred=9))
        self.assertEqual([(r['area'], r['originalName']) for r in winter.locations],
                         [(r['area'], r['name']) for r in catalog.locations if r['outcome'] == 'deferred'])
        self.assertEqual(len({r['area'] for r in winter.locations}), 26)
        self.assertTrue(all(not r['movedM'] for r in winter.locations if r['kind'] == 'Parking'))
        current = visitors.rows(winter_review.FOLDER / 'current.csv')
        self.assertEqual(Counter(r['outcome'] for r in current), dict(confirmed=219, corrected=37, deferred=9))
        self.assertEqual(len({(r['area'], r['originalName']) for r in current}), 265)
        self.assertEqual(sum(bool(r['nextCheck']) for r in current), 9)
        self.assertCountEqual([(r['area'], r['feature']) for r in entrances.locations],
                              [(r['area'], r['feature']) for r in current if r['outcome'] == 'deferred'])
        self.assertEqual([r['area'] for r in entrances.locations[:3]],
                         ['vail-mountain', 'silverton-mountain', 'homewood-mountain-resort'])
        latest = visitors.rows(entrance_review.FOLDER / 'current.csv')
        self.assertEqual(Counter(r['outcome'] for r in latest), dict(confirmed=221, corrected=38, deferred=6))
        self.assertEqual(sum(bool(r['nextCheck']) for r in latest), 6)
        for old, new in zip(current, latest, strict=True):
            self.assertEqual((old['area'], old['feature']), (new['area'], new['feature']))
            self.assertEqual(old['outcome'] == 'deferred', bool(new['entranceGroup']))
            if not new['entranceGroup']:
                self.assertTrue(old.items() <= new.items())
        self.assertEqual([r['area'] for r in arrivals.locations],
                         [r['area'] for r in entrances.locations if r['outcome'] == 'deferred'])
        final = arrivals.current_rows()
        self.assertEqual(Counter(r['outcome'] for r in final), dict(confirmed=221, corrected=39, deferred=5))
        self.assertEqual(sum(bool(r['nextCheck']) for r in final), 5)
        self.assertEqual([r['area'] for r in final if r['entranceCheck']], ['les-menuires'])
        for old, new in zip(latest, final, strict=True):
            self.assertEqual(old['outcome'], new['entranceOutcome'])
            if not new['arrivalGroup']:
                self.assertTrue(old.items() <= {(k, str(v)) for k, v in new.items()})
        moved = [r for r in catalog.locations if r['movedM']]
        self.assertEqual(len(moved), 28)
        self.assertEqual(sum(r['shared'] for r in moved), 6)
        for r in moved:
            if r['shared']:
                self.assertEqual(lodges[r['area']]['coordinates'], [r['lon'], r['lat']])
            if r['kind'] == 'Parking':
                self.assertGreater(r['lotAfterM'], 0)

    def test_arrival_comparisons_keep_photos_and_entrances_separate(self):
        catalog = catalog_review.CatalogReview(visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'])
        entrances = entrance_review.EntranceReview(winter_review.WinterReview(catalog))
        arrivals = arrival_review.ArrivalReview(entrances)
        for _, item, _ in arrivals.decisions:
            with self.subTest(area=item['area']):
                with self.assertRaises(ValueError):
                    arrival_review.verify_arrival(dict(item, anchors=[]))
                if item['outcome'] == 'corrected':
                    with self.assertRaises(ValueError):
                        arrival_review.verify_arrival(dict(item, entranceCheck=''))
                    with self.assertRaises(ValueError):
                        arrival_review.verify_arrival(dict(item, anchors=item['anchors'][:-1]))
                else:
                    with self.assertRaises(ValueError):
                        arrival_review.verify_arrival(dict(item, point=item['anchors'][0]['point']))

    def test_entrances_require_matching_evidence_and_preserve_open_positions(self):
        catalog = catalog_review.CatalogReview(visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'])
        entrances = entrance_review.EntranceReview(winter_review.WinterReview(catalog))
        for _, item, _ in entrances.decisions:
            with self.subTest(area=item['area']):
                if item['outcome'] == 'deferred':
                    change = dict(nextCheck='')
                elif item['outcome'] == 'confirmed':
                    change = dict(readings=item['readings'][:1])
                else:
                    self.assertEqual(item['area'], 'disentis')
                    self.assertEqual(item['footprints'][0]['afterM'], 4.4)
                    change = dict(readings=[])
                with self.assertRaises(ValueError):
                    entrance_review.verify_entrance(dict(item, **change))
                with self.assertRaises(ValueError):
                    entrance_review.verify_entrance(dict(item, point=[item['origin'][0], item['origin'][1] - .001]))

    def test_frontage_confirmation_requires_two_capture_dates(self):
        catalog = catalog_review.CatalogReview(visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'])
        entrances = entrance_review.EntranceReview(winter_review.WinterReview(catalog))
        item = next(i for _, i, _ in entrances.decisions if i['scope'] == 'counter frontage' and i['outcome'] == 'confirmed')
        files = {p['file'] for p in item['readings']}
        for captured in ('2023-09-07', None, '2023-02-30'):
            refs = [dict(r, captured=captured) if r.get('file') in files else r for r in item['references']]
            with self.subTest(captured=captured), self.assertRaises(ValueError):
                entrance_review.verify_entrance(dict(item, references=refs))

    def test_winter_rejects_changed_evidence_and_unverified_moves(self):
        lodges = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        winter = winter_review.WinterReview(catalog_review.CatalogReview(lodges))
        for _, item, _ in winter.decisions:
            with self.subTest(area=item['area'], name=item['name']):
                lon, lat = item['origin']
                with self.assertRaises(ValueError):
                    winter_review.verify(dict(item, point=[lon, lat - .001]))
                if item['outcome'] == 'deferred':
                    with self.assertRaises(ValueError):
                        winter_review.verify(dict(item, nextCheck=''))
                if item.get('roofPicks'):
                    with self.assertRaises(ValueError):
                        winter_review.verify(dict(item, roofPicks=item['roofPicks'][:1]))

    def test_copying_a_footprint_does_not_confirm_a_building(self):
        catalog = catalog_review.CatalogReview(visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'])
        area, item = next((area, i) for area, group in catalog.decisions.items() for _, i, _ in group
                          if i['outcome'] == 'corrected' and i.get('footprints') and not i.get('address'))
        data = visitors.read(visitors.PLACES / (area + '.json'))
        catalog.restore(area, data)
        site, = (p for p in data['places'] if p['osm'] == item['feature'])
        catalog_review.verify_position(item, site, data['places'])
        with self.assertRaisesRegex(ValueError, 'Missing building evidence'):
            catalog_review.verify_position(dict(item, footprints=item['footprints'][:1] * 2), site, data['places'])

    def test_catalog_rejects_a_move_off_the_reviewed_roof_or_away_from_its_host(self):
        lodges = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        catalog = catalog_review.CatalogReview(lodges)
        for area in ('killington', 'park-city-mountain'):
            data = visitors.read(visitors.PLACES / (area + '.json'))
            catalog.restore(area, data)
            item, = (i for _, i, _ in catalog.decisions[area] if i['outcome'] == 'corrected')
            site, = (p for p in data['places'] if p['osm'] == item['feature'])
            x, y = item['origin']
            with self.assertRaises(ValueError):
                catalog_review.verify_position(dict(item, point=[x, y - .001]), site, data['places'])

    def test_aerial_expansion_covers_every_remaining_marker_and_preserves_original_order(self):
        prior = visitors.read(visitors.AUDIT / 'aerial-review/review.json')
        catalog = catalog_review.CatalogReview(visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'])
        lodges = catalog.primary
        ledger = expansion.Expansion(lodges, prior, visitors.CACHE)
        updated = {(r['area'], r['feature']): r for r in visitors.rows(followup.FOLDER / 'locations.csv')}
        latest = {(r['area'], r['feature']): r for r in visitors.rows(precision.FOLDER / 'locations.csv')}
        reviewed = {(r['area'], r['feature']): r for r in visitors.rows(site_review.FOLDER / 'locations.csv')}
        access = {(r['area'], r['feature']): r for r in visitors.rows(site_review.ACCESS / 'locations.csv')}
        field = {(r['area'], r['feature']): r for r in visitors.rows(site_review.FIELD / 'locations.csv')}
        self.assertEqual(len(ledger.order), 391)
        self.assertTrue(set(prior).isdisjoint(ledger.order))
        scores = visitors.rows(expansion.FOLDER / 'coverage.csv')
        groups = visitors.rows(expansion.FOLDER / 'batches.csv')
        self.assertEqual([s['area'] for s in scores], ledger.order)
        self.assertEqual([int(g['areas']) for g in groups], [10] * 39 + [1])
        for rank, score in enumerate(scores, 1):
            area = score['area']
            data = visitors.read(visitors.PLACES / (area + '.json'))
            catalog.restore(area, data)
            # These figures describe the original aerial pass, before the large-area additions.
            places = [s for s in data['places'] if not s['sheet'].startswith('large-')]
            review = ledger.review[area]
            self.assertEqual(int(score['rank']), rank)
            self.assertEqual(int(score['group']), (rank - 1) // 10 + 1)
            self.assertEqual(len(places), int(score['pins']))
            self.assertEqual(len(review), len(places) + int(score['separate']) + int(score['retired']))
            self.assertEqual(len(review), sum(int(score[k]) for k in expansion.RESULTS))
            self.assertEqual(sum(int(r['primary']) for r in review), int(area in lodges))
            expected = Counter()
            for r in review:
                if r['result'] == 'retired' or r['feature'] == 'primary':
                    continue
                if r['result'] in followup.OPEN:
                    current = updated[area, r['feature']]
                    self.assertEqual(current['before'], r['result'])
                    moved = float(current['movedM']) > 0
                    for stage in (latest, reviewed, access, field):
                        if not current['nextCheck']:
                            break
                        after = stage[area, r['feature']]
                        self.assertEqual(after['before'], current['result'])
                        moved |= float(after['movedM']) > 0
                        current = after
                    expected[current['result']] += 1
                    site, = (p for p in places if p['osm'] == current['currentFeature'])
                    if not moved and r['feature'] == current['currentFeature']:
                        expansion.check_location(r, site)
                    self.assertEqual(site['point'], [float(current['lon']), float(current['lat'])])
                    self.assertEqual(site['aerial']['url'], current['aerial'])
                    self.assertEqual(site['aerial']['observation'], current['observation'])
                    self.assertEqual(site['aerial']['result'], current['result'])
                    continue
                expected[r['result']] += 1
                if r['result'] == 'corrected':
                    self.assertEqual(ledger.corrections[area]['lodge'], lodges[area])
                    continue
                site, = (p for p in places if p['osm'] == r['feature'])
                expansion.check_location(r, site)
                source = site['aerial']
                image = ledger.photos.get(r['view'])
                if image:
                    self.assertEqual(source['url'], image['url'])
                    self.assertEqual(source['captured'], image['captured'])
                    west, south, east, north = visitors.photo_bounds(image)
                    x, y = site['point']
                    self.assertTrue(west < x < east and south < y < north)
                else:
                    self.assertEqual(source, dict(result=r['result'], **ledger.source(
                        area, r['view'], site['point'], r['zoom'])))
            self.assertEqual(Counter(p['aerial']['result'] for p in places), expected)
        for i, group in enumerate(groups):
            block = scores[i*10:i*10+10]
            for k in expansion.TOTALS:
                self.assertEqual(int(group[k]), sum(int(s[k]) for s in block))
        self.assertEqual(sum(int(g['locations']) for g in groups), 1592)
        self.assertEqual(sum(int(g['sampled']) for g in groups), 187)
        self.assertEqual(sum(int(g['measured']) for g in groups), 152)

    def test_followup_keeps_the_entire_queue_and_scores_only_measurable_roofs(self):
        prior = visitors.read(visitors.AUDIT / 'aerial-review/review.json')
        audit = followup.FollowUp(expansion.Expansion({}, prior, Path('.')))
        locations = visitors.rows(followup.FOLDER / 'locations.csv')
        batches = visitors.rows(followup.FOLDER / 'batches.csv')
        self.assertEqual([int(r['areas']) for r in batches], [10] * 6 + [3])
        self.assertEqual(list(dict.fromkeys(r['area'] for r in locations)), audit.order)
        self.assertEqual(Counter(r['before'] for r in locations), {'unclear': 82, 'conflict': 4})
        self.assertEqual(Counter(r['result'] for r in locations), {'aligned': 58, 'site': 16, 'edge': 9, 'corrected': 3})
        self.assertEqual(sum(r['feature'] == 'primary' for r in locations), 4)
        self.assertEqual(sum(bool(r['alternateDate']) for r in locations), 30)
        self.assertEqual(sum(bool(r['roofOffsetM']) for r in locations), 9)
        self.assertEqual([r['name'] for r in locations if r['nextCheck']],
                         [r['name'] for r in visitors.rows(followup.FOLDER / 'queue.csv')])
        for row, item in zip(locations, visitors.read(followup.FOLDER / 'review.json'), strict=True):
            self.assertEqual((row['area'], row['name'], row['result']), (item['area'], item['name'], item['result']))
            point = [float(row['lon']), float(row['lat'])]
            self.assertEqual(float(row['movedM']), round(visitors.distance(item['point'], point), 1))
            self.assertEqual(bool(row['nextCheck']), row['result'] in followup.LIMITED)
            self.assertEqual(bool(row['roofOffsetM']), 'roofPixel' in item)
            if 'roofPixel' in item:
                image = dict(provider=row['provider'], captured=row['captured'], url=row['aerial'])
                roof = visitors.photo_point(image, item['roofPixel'])
                self.assertEqual(float(row['roofOffsetM']), round(visitors.distance(point, roof), 1))
        for batch in batches:
            block = [dict(r, primary=int(r['primary']), roofOffsetM=float(r['roofOffsetM']) if r['roofOffsetM'] else '')
                     for r in locations if r['group'] == batch['group']]
            for key, value in followup.summary(block).items():
                self.assertEqual(batch[key], str(value))

    def test_precision_review_orders_all_locations_and_distinguishes_movement_from_resolution(self):
        prior = visitors.rows(followup.FOLDER / 'queue.csv')
        locations = visitors.rows(precision.FOLDER / 'locations.csv')
        queue = visitors.rows(precision.FOLDER / 'queue.csv')
        batches = visitors.rows(precision.FOLDER / 'batches.csv')
        progress = visitors.rows(precision.FOLDER / 'progress.csv')
        self.assertEqual([int(r['locations']) for r in progress], [1592, 1476] * 3)
        for row in progress:
            totals = sum(int(row[k]) for k in ('aligned', 'corrected', 'site', 'edge', 'unclear', 'conflict', 'retired'))
            self.assertEqual(int(row['locations']), totals)
        self.assertEqual([int(b['areas']) for b in batches], [10, 10, 2])
        self.assertEqual([int(b['locations']) for b in batches], [11, 12, 2])
        self.assertEqual([(r['area'], r['feature'], r['before']) for r in locations],
                         [(r['area'], r['currentFeature'], r['result']) for r in prior])
        self.assertEqual(Counter(r['result'] for r in locations), dict(aligned=5, corrected=4, site=16))
        self.assertEqual([r['currentName'] for r in locations if r['nextCheck']], [r['currentName'] for r in queue])
        self.assertEqual(sum(float(r['movedM']) > 0 for r in locations), 6)
        self.assertEqual(sum(float(r['movedM']) > 0 and r['result'] == 'site' for r in locations), 2)
        lodges = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        lodges.update({entry['area']: entry['previousLodge'] for entry in
                       visitors.read(site_review.ACCESS / 'review.json') if 'previousLodge' in entry})
        for r in locations:
            point = [float(r['lon']), float(r['lat'])]
            start = [float(r['oldLon']), float(r['oldLat'])]
            self.assertEqual(round(visitors.distance(start, point), 1), float(r['movedM']))
            if r['primary'] == '1':
                self.assertEqual(lodges[r['area']]['coordinates'], point)
                self.assertEqual(lodges[r['area']]['name'], r['currentName'])
            if r['afterCheckM']:
                self.assertLess(float(r['afterCheckM']), float(r['beforeCheckM']))
        for b in batches:
            totals = precision.summary([r for r in locations if r['group'] == b['group']])
            self.assertEqual({k: int(b[k]) for k in totals}, totals)

    def test_site_review_uses_each_remaining_location_once_and_keeps_feature_ids(self):
        prior = visitors.rows(precision.FOLDER / 'queue.csv')
        current = visitors.rows(site_review.FOLDER / 'locations.csv')
        queue = visitors.rows(site_review.FOLDER / 'queue.csv')
        measures = visitors.rows(site_review.FOLDER / 'measurements.csv')
        batches = visitors.rows(site_review.FOLDER / 'batches.csv')
        progress = visitors.rows(site_review.FOLDER / 'progress.csv')
        def ids(rows):
            return [(r['area'], r['currentFeature']) for r in rows]

        self.assertEqual(ids(prior), ids(current))
        self.assertEqual(len(set(ids(current))), 16)
        self.assertEqual(ids(queue), ids([r for r in current if r['result'] == 'site']))
        self.assertEqual(Counter(r['result'] for r in current), dict(aligned=4, corrected=5, site=7))
        self.assertEqual([(r['areas'], r['locations']) for r in batches], [('10', '11'), ('4', '5')])
        self.assertEqual(progress[:-2], visitors.rows(precision.FOLDER / 'progress.csv'))
        self.assertEqual([(r['locations'], r['site']) for r in progress[-2:]], [('1592', '7'), ('1476', '6')])
        self.assertEqual(len(measures), 10)
        self.assertEqual({r['location'] for r in measures if r['riseA']},
                         {r['currentName'] for r in current if r['result'] == 'corrected'})
        for r in current:
            self.assertEqual(bool(r['nextCheck']), r['result'] == 'site')
            self.assertEqual(float(r['movedM']) > 0, r['result'] == 'corrected')
        self.assertEqual([r['checkM'] for r in measures if r['checkM']], ['0.4'])
        self.assertEqual([(r['beforeWaypointM'], r['afterWaypointM']) for r in current if r['afterWaypointM']],
                         [('15.1', '4.8')])

    def test_access_review_counts_each_site_once_including_one_partial_improvement(self):
        prior = visitors.rows(site_review.FOLDER / 'queue.csv')
        folder = site_review.ACCESS
        current = visitors.rows(folder / 'locations.csv')
        def keys(rows):
            return [(r['area'], r['currentFeature']) for r in rows]

        self.assertEqual(keys(current), keys(prior))
        self.assertEqual(keys(visitors.rows(folder / 'queue.csv')), keys([r for r in current if r['nextCheck']]))
        self.assertEqual([r['locations'] for r in visitors.rows(folder / 'batches.csv')], ['4', '3'])
        self.assertEqual([r['movedM'] for r in current if float(r['movedM'])], ['4.0', '12.3', '28.0', '31.9'])
        self.assertEqual([r['differenceM'] for r in current if r['comparison']], ['1.2', '0.7'])
        self.assertEqual(Counter(r['result'] for r in current), {'site': 4, 'corrected': 3})
        progress = visitors.rows(folder / 'progress.csv')
        self.assertEqual(progress[:-2], visitors.rows(site_review.FOLDER / 'progress.csv'))
        self.assertEqual([(r['locations'], r['corrected'], r['site']) for r in progress[-2:]],
                         [('1592', '17', '4'), ('1476', '14', '4')])
        primary, = (r for r in current if r['feature'] == 'primary')
        lodge = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges'][primary['area']]
        self.assertEqual(lodge['coordinates'], [float(primary['lon']), float(primary['lat'])])
        self.assertEqual(lodge['source'], primary['aerial'])
        self.assertNotIn('approximate', lodge)

    def test_field_review_keeps_partial_moves_and_room_blocks_out_of_confirmed_counts(self):
        folder = site_review.FIELD
        decisions = visitors.read(folder / 'review.json')
        old = visitors.rows(site_review.ACCESS / 'queue.csv')
        current = visitors.rows(folder / 'locations.csv')
        self.assertEqual([(r['area'], r['currentFeature']) for r in current],
                         [(r['area'], r['currentFeature']) for r in old])
        self.assertEqual([r['group'] for r in current], ['1', '1', '2', '2'])
        self.assertEqual([float(r['movedM']) for r in current], [0, 12.5, 0, 0])
        self.assertTrue(all(r['result'] == 'site' and r['nextCheck'] for r in current))
        previous = visitors.rows(site_review.ACCESS / 'progress.csv')
        history = visitors.rows(folder / 'progress.csv')
        self.assertEqual(history[:-2], previous)
        self.assertEqual(history[-2:], [dict(r, stage='field review') for r in previous[-2:]])
        bar = decisions[1]
        point, gap = site_review.seasonal_position(bar)
        self.assertEqual(point, bar['point'])
        self.assertLess(gap, .2)
        bar['frames'][1]['pixels'][0] = [0, 0]
        with self.assertRaisesRegex(ValueError, 'blocks'):
            site_review.seasonal_position(bar)

    def test_plan_registration_and_office_reject_inconsistent_controls(self):
        plan = visitors.read(site_review.ACCESS / 'peaks-west.json')
        for unit in plan['bays']:
            point, ring, errors = site_review.bay_position(plan, unit)
            self.assertTrue(visitors.inside(ring, point))
            self.assertLess(max(errors), .1)
        plan['checks'][0][0] += 25
        with self.assertRaisesRegex(ValueError, 'parcel'):
            site_review.bay_position(plan, '8')
        office, = (r for r in visitors.read(site_review.ACCESS / 'review.json') if r['feature'] == 'primary')
        with self.assertRaisesRegex(ValueError, 'office'):
            site_review.office_position(dict(office, roofPixel=[320, 245]))
        with self.assertRaisesRegex(ValueError, 'office'):
            site_review.office_position(dict(office, point=office['origin']))

    def test_lodging_buildings_require_separate_addresses_and_two_roof_picks(self):
        from types import SimpleNamespace
        audit = SimpleNamespace(images=visitors.read(followup.FOLDER / 'imagery.json'),
                                expansion=SimpleNamespace(photos=visitors.read(expansion.FOLDER / 'imagery.json')['photos']))
        item = visitors.read(site_review.FIELD / 'review.json')[2]
        measurements = []
        blocks = list(site_review.lodging_buildings(item, audit, measurements))
        self.assertEqual([b['label'] for b in blocks], list('BCDEF'))
        self.assertEqual(len({r['addressId'] for r in measurements}), 5)
        item['buildings'][0]['pixels'][0] = item['buildings'][1]['pixels'][0]
        with self.assertRaisesRegex(ValueError, 'address disagree'):
            list(site_review.lodging_buildings(item, audit, []))

    def test_live_checks_separate_geometry_from_evidence_of_access(self):
        lots = visitors.rows(site_review.FIELD / 'parking.csv')
        self.assertEqual(Counter(r['inside'] for r in lots), {'yes': 183, '': 8})
        self.assertEqual(sum(float(r['marginM']) < 5 for r in lots if r['marginM']), 5)
        roofs = visitors.rows(site_review.FIELD / 'roofs.csv')
        self.assertEqual(sum(bool(r['roofOffsetM']) for r in roofs), 152)
        self.assertEqual(sum(r['pinInside'] == 'yes' for r in roofs), 143)
        self.assertEqual(sum(r['pickInside'] == 'no' for r in roofs), 9)
        leads = visitors.rows(site_review.FIELD / 'audit-priorities.csv')
        self.assertEqual(len({(r['area'], r['lon'], r['lat']) for r in leads}), len(leads))
        self.assertEqual(sum(r['result'] == 'edge' for r in leads), 247)

    def test_site_review_rejects_weak_roofs_and_stale_checks(self):
        square = [(x, y) for x in range(-4, 5) for y in range(-4, 5)]
        self.assertEqual(site_review.center(square, 20), (0, 0))
        ridge = [(x, y, 20-abs(x)) for x, y in square]
        self.assertEqual(site_review.profile(ridge, dict(angle=0), 0, 0)['riseB'], -1)
        with self.assertRaises(ValueError):
            site_review.profile([(x, y, x+y) for x, y in square], dict(angle=0), 0, 0)
        with self.assertRaises(ValueError):
            site_review.center(square[:10], 0)
        with self.assertRaises(ValueError):
            site_review.measure(None, 'test', dict(area='other'), 'test', [1, 1])
        item = dict(basis='footprint', result='aligned', origin=[1, 1],
                    outline=[[0, 0], [0, .1], [.1, 0], [0, 0]])
        with self.assertRaises(ValueError):
            site_review.target(item, [], {})
        item = dict(basis='lidar', result='corrected', origin=[1, 1])
        roof = dict(roofLon=1.00004, roofLat=1, selected=88, riseA=1)
        self.assertEqual(site_review.target(item, [roof], {}), [1.00004, 1])
        with self.assertRaises(ValueError):
            site_review.target(item, [roof, dict(roof, roofLon=1.00009)], {})
        with self.assertRaises(ValueError):
            site_review.target(dict(item, waypoint=[1, 1]), [roof], {})

    def test_precision_guardrails_for_images_footprints_and_parking(self):
        items = {i['name']: i for i in visitors.read(precision.FOLDER / 'review.json')}
        lot = items['North Parking Lot']
        with self.assertRaisesRegex(ValueError, 'outside lot'):
            precision.aisle_point(lot, [[0, 0], [1, 1], [0, 1], [0, 0]])
        with self.assertRaisesRegex(ValueError, 'Invalid aisle'):
            precision.aisle_point(dict(lot, fraction=[2, 1]), [])
        with self.assertRaisesRegex(ValueError, 'Missing named'):
            precision.building_point(items['Powdermill Inn'], None, {})
        with self.assertRaisesRegex(ValueError, 'outside regional'):
            precision.regional_view(items['Mountain Camp Day Lodge']['regional'], [0, 0])
        with self.assertRaisesRegex(ValueError, 'outside regional'):
            precision.regional_view(items['Ski Lodge Soltorget']['regional'], [18.678961, 68.404113])
        with self.assertRaisesRegex(ValueError, 'club map viewport'):
            precision.leader_point(b'not a geographic plan', [1, 2])

    def test_followup_rejects_an_unrelated_listing_or_a_mismatched_orthophoto(self):
        item, = (r for r in visitors.read(followup.FOLDER / 'review.json') if r['area'] == 'niseko-united'
                 and r['result'] == 'corrected')
        features = visitors.read(followup.FOLDER / 'comparison.json')['features']
        first, other = [features[uid] for uid in item['comparison']]
        self.assertEqual(followup.check_replacement(item, [first])['osm'], 'way/194743392')
        with self.assertRaises(ValueError):
            followup.check_replacement(item, [other])
        with self.assertRaises(ValueError):
            followup.check_replacement(dict(item, replacement=dict(item['replacement'], point=item['point'])), [first])
        url = next(u for u in visitors.read(followup.FOLDER / 'imagery.json')['localServices'].values()
                   if 'kapsi.fi' in u)
        with self.assertRaises(ValueError):
            followup.local_view('FI', item['point'], url)

    def test_trails_bound_a_site_without_proving_a_roof(self):
        trail = dict(name='Test', path=[[1, -2], [1, 3]])
        self.assertEqual(followup.trail_offset([0, 0], {'trails': [trail]}, 'Test'), [111195, 111195, 0])
        buildings = visitors.read(followup.FOLDER / 'review.json')
        item, = (r for r in buildings if r['name'] == 'Victor Warming House')
        self.assertEqual(item['result'], 'site')
        self.assertNotIn('roofPixel', item)
        self.assertLess(item['trails']['Victor'][1] * item['trails']['Hemlock'][1], 0)

    def test_expansion_rejects_stale_geometry_and_cross_area_images(self):
        audit = expansion.Expansion({}, visitors.read(visitors.AUDIT / 'aerial-review/review.json'), Path('.'))
        row = next(r for block in audit.review.values() for r in block if r['outlineSha256'])
        site = next(t for t in visitors.read(visitors.PLACES / (row['area'] + '.json'))['places']
                    if t['osm'] == row['feature'])
        for changed in [dict(point=[0, 0]), dict(outline=site['outline'][1:]), dict(name='different')]:
            with self.assertRaisesRegex(ValueError, 'Revisit'):
                expansion.check_location(row, dict(site, **changed))
        with self.assertRaisesRegex(ValueError, 'mismatched crop'):
            audit.source('brandywine', 'donner-ski-ranch-basecheck', [0, 0])
        with self.assertRaisesRegex(ValueError, 'Off image'):
            audit.source('brandywine', 'brandywine-0', [0, 0])
        with self.assertRaisesRegex(ValueError, 'outside local image'):
            audit.source('ski-land', 'FNSB', [0, 0])
        with self.assertRaisesRegex(ValueError, 'Excluded'):
            expansion.measure(dict(x='1', y='2', excluded='absent'), {}, [0, 0])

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
        moves = {(r['area'], r['feature']): r['replacement']['osm']
                 for r in visitors.read(followup.FOLDER / 'review.json') if 'replacement' in r}
        moves.update({(r['area'], r['feature']): r['currentFeature']
                      for r in visitors.rows(precision.FOLDER / 'locations.csv')})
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
                    key = item['host'] or item['osm']
                    host = hosts[moves.get((area, key), key)]
                    sheet = host.get('tenantSheets', {}).get(item['name'], host['sheet'])
                    original = host.get('positionCheck', {}).get('previousName', host['name'])
                    self.assertIn(item['name'], [original, *host.get('food', []), *host.get('services', [])])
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

    def test_evidence_cannot_escape_the_archive(self):
        with TemporaryDirectory() as directory:
            root = Path(directory) / 'archive'
            root.mkdir()
            (root / 'escape').symlink_to(root.parent, target_is_directory=True)
            self.assertEqual(visitors.evidence_path(root, 'images/a.jpg'), root.resolve() / 'images/a.jpg')
            for path in ('../other', '/etc/hosts', 'escape/other', root / 'absolute'):
                with self.subTest(path=path), self.assertRaisesRegex(ValueError, 'Invalid archive path'):
                    visitors.evidence_path(root, path)

    def test_local_report_checks_links_and_escapes_labels_and_attributes(self):
        for invalid in ['http://example.org/', 'file:///tmp/notes', 'https://', 'https://user:pw@example.org/',
                        'https://a b/', 'javascript:alert(1)', 'https://a\\b/', '\x00https://example.org/']:
            with self.assertRaises(ValueError):
                aerial_report.link(invalid, 'Link')
        anchor = aerial_report.link('https://example.org/?x="&y=2', 'Food <menu>')
        self.assertEqual(anchor, '<a href="https://example.org/?x=&quot;&amp;y=2">Food &lt;menu&gt;</a>')
        with patch.object(aerial_report, 'rows', return_value=[{'area': '../bad'}]):
            with self.assertRaisesRegex(ValueError, 'Invalid report area'):
                list(aerial_report.render(Path('.')))

    def test_approximate_reuses_need_new_evidence_and_stay_out_of_the_original_sample(self):
        primary = visitors.read(visitors.DATA / 'resort-lodges.json')['lodges']
        catalog = catalog_review.CatalogReview(primary)
        for r in visitors.rows(visitors.AUDIT / 'village-review/coverage.csv'):
            if not int(r['approximateReuses']):
                continue
            self.assertEqual(r['preReuseOffsetM'], '')
            area = r['area']
            sites = visitors.read(visitors.PLACES / (area + '.json'))['places']
            site = next(p for p in sites if p['osm'] == visitors.osm(catalog.primary[area]['source']))
            self.assertEqual(site['point'], primary[area]['coordinates'])
            if area == 'sundance-mountain-resort':
                review, = (i for i in visitors.read(precision.FOLDER / 'review.json') if i['area'] == area)
                self.assertTrue(review['previousLodge']['approximate'])
                self.assertNotIn('approximate', primary[area])
                self.assertEqual(site['precision'], 'building')
                self.assertEqual(site['aerial']['result'], 'aligned')
                self.assertEqual(site['aerial']['url'], review['regional'])
                self.assertNotIn('Approximate', site['note'])
            else:
                self.assertTrue(primary[area]['approximate'])
                self.assertEqual(site['precision'], 'site')
                self.assertIn('Approximate', site['note'])
