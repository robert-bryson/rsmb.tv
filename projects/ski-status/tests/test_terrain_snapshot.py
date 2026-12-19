from contextlib import closing
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, Mock, patch


script = Path(__file__).resolve().parents[1] / 'scripts' / 'build-resort-terrain.py'
spec = spec_from_file_location('build_resort_terrain', script)
terrain = module_from_spec(spec)
spec.loader.exec_module(terrain)


class CameraPositionTest(unittest.TestCase):
    def test_approximate_positions_and_bearings_have_evidence(self):
        data = script.parents[1] / 'research' / 'resort-access-2026-27.json'
        for area, resort in json.loads(data.read_text())['resorts'].items():
            for camera in resort.get('webcams', {}).get('cameras', []):
                position = camera.get('position', {})
                if position.get('areaOnly') or 'bearing' in position:
                    with self.subTest(area=area, camera=camera['name']):
                        self.assertTrue(position.get('note', '').strip())


class MountainViewTest(unittest.TestCase):
    def test_orders_the_full_lift_and_keeps_bends(self):
        geometry = Mock()
        points = [(7, 45, 1500), (7.001, 45.002, 1400), (7.003, 45.006, 1200)]
        geometry.GetPoint.side_effect = points.__getitem__
        geometry.GetPointCount.return_value = len(points)
        geometry.Simplify.return_value.GetPoints.return_value = points.copy()
        lift = {'name': 'Summit Chair', 'lift_type': 'chair_lift', 'access': None, 'occupancy': 4.0}
        self.assertEqual(terrain.uphill_lift(lift, geometry), {
            'name': 'Summit Chair', 'kind': 'chair_lift', 'seats': 4, 'low': 1200, 'high': 1500,
            'path': [[7.003, 45.006], [7.001, 45.002], [7, 45]],
        })
        for occupancy in (None, 0, 3.5, 2400):
            self.assertNotIn('seats', terrain.uphill_lift({**lift, 'occupancy': occupancy}, geometry))
        self.assertNotIn('seats', terrain.uphill_lift({**lift, 'lift_type': 'gondola'}, geometry))
        for name in ('East Peak Triple Chair', 'Powder Puff Quad', 'Brook Quad Express'):
            with self.subTest(name=name):
                self.assertNotIn('seats', terrain.uphill_lift({**lift, 'name': name, 'occupancy': 2}, geometry))
        self.assertEqual(terrain.uphill_lift({**lift, 'name': 'Double Diamond', 'occupancy': 3}, geometry)['seats'], 3)

    def test_excludes_private_and_tubing_lifts_from_ski_landmarks(self):
        for name in ('Elk Highlands Chair (Private Homeowner Lift)', 'Tubing II', 'Snowtubing Lift', 'Tube Park Lift'):
            with self.subTest(name=name):
                lift = {'name': name, 'lift_type': 'magic_carpet', 'access': None}
                self.assertIsNone(terrain.uphill_lift(lift, Mock()))

    def test_orders_runs_downhill_and_stops_at_a_climb(self):
        points = [(7, 45, 1500), (7.001, 45, 1470), (7.002, 45, 1450), (7.003, 45, 1460), (7.004, 45, 1430)]
        for ordered in (points, points[::-1]):
            length, section = terrain.downhill_section(ordered)
            self.assertGreater(length, 150)
            self.assertEqual(section, points[:3])

    def test_skips_tiny_flat_and_uncertain_descents(self):
        for end in ((7.001, 45), (7.0001, 45, 1480), (7.001, 45, 1495), (7.01, 45, 1480), (7.001, 45, float('nan'))):
            self.assertIsNone(terrain.downhill_section([(7, 45, 1500), end]))

    def test_matches_split_runs_but_skips_names_shared_by_two_activities(self):
        with patch.dict(sys.modules, {'osgeo': SimpleNamespace(ogr=Mock())}):
            mountain = terrain.Mountain()
        mountain.network.ConvexHull.return_value.SimplifyPreserveTopology.return_value.GetPoints.return_value = [(7, 45)]
        mountain.network.GetEnvelope3D.return_value = (7, 8, 45, 46, 1200, 1800)
        mountain.add(Mock(), 'lift', 'Chair', {'high': 1800}, {})
        for use in ('downhill', 'connection'):
            mountain.add(Mock(), use, 'Shared', None, {})
            mountain.add(Mock(), 'downhill', 'Split', None, {})
        mountain.add_descent('Shared', (100, []), 'easy', 'north_america')
        overview = mountain.overview()
        self.assertEqual(overview['trailNames'], ['Split'])
        self.assertNotIn('runs', overview)

    def test_keeps_the_longest_descent_per_named_run_before_matching_live_reports(self):
        with patch.dict(sys.modules, {'osgeo': SimpleNamespace(ogr=Mock())}):
            mountain = terrain.Mountain()
        for name in ('Sky', 'Aspen', 'West', 'Rolling', 'Upper'):
            for length in (80, 140, 90):
                mountain.add_descent(name, (length, []), 'easy', 'north_america')
        self.assertEqual(len(mountain.runs), 5)
        self.assertTrue(all(row[0] == 140 for row in mountain.runs.values()))

    def test_skips_private_unknown_and_flat_transfers(self):
        geometry = Mock()
        geometry.GetPointCount.return_value = 2
        lift = {'name': 'Transfer', 'lift_type': 'gondola', 'access': None}
        for elevation in (1010, float('nan'), 1000):
            geometry.GetPoint.side_effect = [(7, 45, 1000), (7.03, 45, elevation)].__getitem__
            self.assertIsNone(terrain.uphill_lift(lift, geometry))
        self.assertIsNone(terrain.uphill_lift({**lift, 'access': 'private'}, geometry))


class TerrainAreaMatchingTest(unittest.TestCase):
    def test_matches_explicit_cross_border_sectors_with_a_shared_directory_id(self):
        def feature(identifier, relation):
            fields = {
                'feature_id': identifier, 'status': 'operating', 'country_codes': 'FR;IT',
                'activities': 'downhill', 'sources': json.dumps([
                    {'type': 'openstreetmap', 'id': f'relation/{relation}'},
                    {'type': 'skimap.org', 'id': '762'},
                ]),
            }
            point = MagicMock()
            point.__getitem__.side_effect = fields.__getitem__
            return point

        db = Mock()
        db.GetLayerByName.side_effect = {
            terrain.AREA_POINTS: [feature('italian-sector', 5752851), feature('french-sector', 5752780)],
            terrain.AREA_FOOTPRINTS: Mock(),
        }.__getitem__
        areas = {'network': {'id': 'network', 'country': 'IT', 'otherCountries': ['FR']}}
        location = {
            'id': 'network', 'coordinates': [6.924521, 45.694979],
            'upstream': ['https://www.skimap.org/SkiAreas/view/762'],
            'terrainSources': ['https://www.openstreetmap.org/relation/5752851',
                               'https://www.openstreetmap.org/relation/5752780'],
        }
        with patch.dict(sys.modules, {'osgeo': SimpleNamespace(ogr=Mock())}):
            self.assertEqual(terrain.find_areas(db, areas, [location]), {
                'italian-sector': {'network'}, 'french-sector': {'network'},
            })
            location['terrainSources'][1] = 'https://www.openstreetmap.org/relation/12'
            self.assertEqual(terrain.find_areas(db, areas, [location]), {})

    def test_matches_an_explicit_openskimap_object_only_in_its_activity_and_country(self):
        object_id = '4df3a223-96ea-5f69-bc2c-57fc1ad9c65c'
        fields = {
            'feature_id': object_id, 'status': 'operating', 'country_codes': 'CA',
            'activities': 'nordic', 'sources': '[]',
        }
        point = MagicMock()
        point.__getitem__.side_effect = fields.__getitem__
        db = Mock()
        db.GetLayerByName.side_effect = {
            terrain.AREA_POINTS: [point], terrain.AREA_FOOTPRINTS: Mock(),
        }.__getitem__
        area = {'id': 'nordic-club', 'country': 'CA', 'skiing': 'cross-country'}
        areas = {area['id']: area}
        location = {
            'id': area['id'], 'coordinates': [-116.00693, 49.6823], 'upstream': [],
            'terrainSources': [f'https://openskimap.org/?obj={object_id}'],
        }
        with patch.dict(sys.modules, {'osgeo': SimpleNamespace(ogr=Mock())}):
            self.assertEqual(terrain.find_areas(db, areas, [location]), {object_id: {'nordic-club'}})
            area['skiing'] = 'downhill'
            self.assertEqual(terrain.find_areas(db, areas, [location]), {})
            area.update(skiing='cross-country', country='US')
            self.assertEqual(terrain.find_areas(db, areas, [location]), {})
            area['country'] = 'CA'
            location['terrainSources'] = ['https://openskimap.org/?obj=missing']
            self.assertEqual(terrain.find_areas(db, areas, [location]), {})


class TerrainSnapshotTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.path = Path(directory) / 'ski area #1.gpkg'
        stamp = '2026-11-16T01:00:00.000Z'
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute('CREATE TABLE gpkg_contents (table_name TEXT, last_change TEXT)')
            for layer in ('ski_areas_point', 'ski_areas_multipolygon', 'lifts_linestring', 'runs_linestring',
                          'runs_multipolygon', 'spots_point'):
                db.execute(f"CREATE TABLE {layer} (id INTEGER PRIMARY KEY, feature_id TEXT DEFAULT 'test-id')")
                db.execute(f'INSERT INTO {layer} DEFAULT VALUES')
                db.execute('INSERT INTO gpkg_contents VALUES (?, ?)', (layer, stamp))
        self.metadata = {
            'files': {'geoPackage': self.path.stat().st_size},
            'run': {'startedAt': '2026-11-15T23:00:00Z', 'finishedAt': '2026-11-16T02:00:00Z'},
            'counts': {'skiAreas': {'total': 1}, 'lifts': 1, 'runs': 2, 'spots': 1},
        }

    def test_accepts_matching_snapshot(self):
        terrain.validate_snapshot(self.path, self.metadata)

    def test_rejects_missing_and_duplicate_feature_ids_with_matching_counts(self):
        for identifier in (None, '', '  ', 'test-id'):
            with self.subTest(identifier=identifier):
                with closing(sqlite3.connect(self.path)) as db, db:
                    db.execute('INSERT OR REPLACE INTO runs_linestring VALUES (2, ?)', (identifier,))
                self.metadata['files']['geoPackage'] = self.path.stat().st_size
                self.metadata['counts']['runs'] = 3
                with self.assertRaisesRegex(ValueError, 'runs_linestring has a missing or duplicate feature ID'):
                    terrain.validate_snapshot(self.path, self.metadata)

    def test_parses_cross_border_country_codes_and_activity_lists(self):
        self.assertEqual(terrain.values('FR; IT'), {'FR', 'IT'})
        self.assertEqual(terrain.values('downhill,nordic'), {'downhill', 'nordic'})

    def test_rejects_incomplete_download(self):
        self.metadata['files']['geoPackage'] += 1024
        with self.assertRaisesRegex(ValueError, 'GeoPackage size'):
            terrain.validate_snapshot(self.path, self.metadata)

    def test_rejects_same_size_snapshot_with_different_counts(self):
        self.metadata['counts']['runs'] = 3
        with self.assertRaisesRegex(ValueError, 'GeoPackage has 2 runs'):
            terrain.validate_snapshot(self.path, self.metadata)

    def test_rejects_metadata_from_another_build_with_equal_counts_and_size(self):
        self.metadata['run'] = {'startedAt': '2026-11-17T00:00:00Z', 'finishedAt': '2026-11-17T02:00:00Z'}
        with self.assertRaisesRegex(ValueError, 'outside the source build times'):
            terrain.validate_snapshot(self.path, self.metadata)

    def test_rejects_schema_that_lists_a_missing_layer(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute('DROP TABLE ski_areas_multipolygon')
        self.metadata['files']['geoPackage'] = self.path.stat().st_size
        with self.assertRaisesRegex(ValueError, 'does not contain layer ski_areas_multipolygon'):
            terrain.validate_snapshot(self.path, self.metadata)

    def test_encodes_archive_attribution_as_html_text_and_attributes(self):
        credits = {'Peaks & Trails <data>': 'https://example.org/?label="winter"&copy=1'}
        self.assertEqual(
            terrain.format_attribution(credits),
            '<a href="https://example.org/?label=&quot;winter&quot;&amp;copy=1">Peaks &amp; Trails &lt;data&gt;</a>',
        )

    def test_rejects_attribution_without_a_valid_https_url(self):
        for url in ('http://example.org', '//example.org', 'https:///trails',
                    'https://user@example.org', 'https://example.org:wrong', 'https://exa\tmple.org'):
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, 'HTTPS URL'):
                terrain.format_attribution({'Data source': url})

    def test_counts_unique_operating_trail_names_in_the_matching_area_and_snapshot(self):
        area_id, neighboring_id = '1' * 40, '2' * 40
        nordic_id = '4df3a223-96ea-5f69-bc2c-57fc1ad9c65c'
        with closing(sqlite3.connect(self.path)) as db, db:
            for layer in terrain.FEATURE_LAYERS['runs']:
                db.execute(f'DROP TABLE "{layer}"')
                db.execute(f'CREATE TABLE "{layer}" (name TEXT, uses TEXT, ski_area_ids TEXT, status TEXT)')
            db.executemany('INSERT INTO runs_linestring VALUES (?, ?, ?, ?)', [
                ('East Run', 'downhill', area_id, 'operating'),
                ('East Run Extension', 'downhill', neighboring_id, 'operating'),
                ('  east   run  ', 'downhill', area_id, 'operating'),
                ('Forêt Loop', 'nordic', area_id, 'operating'),
                ('Club Loop', 'nordic', nordic_id, 'operating'),
                ('Old Run', 'downhill', area_id, 'abandoned'),
            ])
            db.executemany('INSERT INTO runs_multipolygon VALUES (?, ?, ?, ?)', [
                ('East Run', 'downhill', area_id, 'operating'),
                ('Fore\u0302t Loop', 'nordic', area_id, 'operating'),
            ])

        build_time = self.metadata['run']['finishedAt']
        mapped = {'source': f'https://openskimap.org/?obj={area_id}', 'downhillKm': 2, 'nordicKm': 3}
        nordic = {'source': f'https://openskimap.org/?obj={nordic_id}', 'nordicKm': 5, 'namedNordicTrails': 2}
        locations = {'buildTime': build_time, 'locations': [{'mappedTerrain': mapped}, {'mappedTerrain': nordic}]}

        self.assertFalse(terrain.add_mapped_trail_counts(self.path, locations, '2026-11-15T02:00:00Z'))
        self.assertNotIn('namedDownhillRuns', mapped)
        self.assertEqual(nordic['namedNordicTrails'], 2)
        self.assertTrue(terrain.add_mapped_trail_counts(self.path, locations, build_time))
        self.assertEqual(mapped['namedDownhillRuns'], 1)
        self.assertEqual(mapped['namedNordicTrails'], 1)
        self.assertEqual(nordic['namedNordicTrails'], 1)
        self.assertFalse(terrain.add_mapped_trail_counts(self.path, locations, build_time))


class TerrainPublicationTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(self.enterContext(TemporaryDirectory()))

    def test_publishes_immutable_archives_outside_the_checkout(self):
        work = self.directory / 'working.pmtiles'
        work.write_bytes(b'first archive')
        first_checksum = terrain.sha256(work)
        first = terrain.publish_terrain_archive(work, self.directory, first_checksum)
        self.assertEqual(first.relative_to(self.directory).as_posix(),
                         f'runtime/terrain/{first_checksum}/resort-terrain.pmtiles')
        self.assertEqual(terrain.publish_terrain_archive(work, self.directory, first_checksum), first)

        work.write_bytes(b'next archive')
        next_checksum = terrain.sha256(work)
        second = terrain.publish_terrain_archive(work, self.directory, next_checksum)
        self.assertEqual(first.read_bytes(), b'first archive')
        self.assertEqual(second.read_bytes(), b'next archive')

        first.write_bytes(b'corrupt archive')
        with self.assertRaisesRegex(OSError, 'Existing terrain archive does not match'):
            terrain.publish_terrain_archive(work, self.directory, first_checksum)
        self.assertEqual(first.read_bytes(), b'corrupt archive')

    def test_releases_the_lock_after_an_interrupted_build(self):
        with self.assertRaisesRegex(OSError, 'build failed'), terrain.lock_output(self.directory):
            with self.assertRaisesRegex(RuntimeError, 'already running'), terrain.lock_output(self.directory):
                self.fail('A second build acquired the output lock')
            raise OSError('build failed')

        with terrain.lock_output(self.directory):
            self.assertEqual(len(list(self.directory.iterdir())), 1)
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_restores_previous_outputs_if_a_replacement_fails(self):
        staging = self.directory / 'staging'
        staging.mkdir()
        archive, locations, index = (staging / name for name in ('archive.pmtiles', 'locations.json', 'index.json'))
        outputs = (archive, locations, index)
        for output in outputs:
            output.write_text(f'New {output.name}', encoding='utf-8')
        for output in (archive, index):
            (self.directory / output.name).write_text(f'Old {output.name}', encoding='utf-8')

        replace = terrain.os.replace

        def fail_on_index(source, destination):
            if source == index:
                raise OSError('index replacement failed')
            replace(source, destination)

        with patch.object(terrain.os, 'replace', side_effect=fail_on_index):
            with self.assertRaisesRegex(OSError, 'index replacement failed'):
                terrain.publish_outputs(outputs, self.directory)

        self.assertEqual((self.directory / archive.name).read_text(encoding='utf-8'), f'Old {archive.name}')
        self.assertEqual((self.directory / index.name).read_text(encoding='utf-8'), f'Old {index.name}')
        self.assertFalse((self.directory / locations.name).exists())


class ResortBaseTest(unittest.TestCase):
    def test_selects_one_base_across_sectors_without_counting_a_shared_lift_twice(self):
        directory = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(terrain, 'DATA', directory))
        locations = {'license': 'https://example.test/license', 'locations': [{'id': 'network', 'coordinates': [7, 45]}]}

        def feature(x, sectors, **fields):
            row = MagicMock()
            row.__getitem__.side_effect = {'ski_area_ids': sectors, 'feature_id': 'current', **fields}.__getitem__
            geometry = row.GetGeometryRef.return_value
            geometry.IsEmpty.return_value = False
            geometry.GetX.return_value, geometry.GetY.return_value = x, 45
            geometry.GetPointCount.return_value = 2
            geometry.GetPoint.side_effect = [(x, 45, 1000), (x, 45.01, 1250)].__getitem__
            return row

        def bases(order, second_lift):
            lift = dict(status='operating', access='yes', lift_type='chair_lift', name=None)
            bottom = dict(spot_type='lift_station', position='bottom')
            db = Mock()
            db.GetLayerByName.side_effect = {
                terrain.FEATURE_LAYERS['lifts'][0]: [feature(7.001, 'a;b', **lift), feature(second_lift, 'b', **lift),
                                                   feature(7.012, 'b', feature_id=next(iter(terrain.RETIRED_FEATURES)), **lift)],
                terrain.FEATURE_LAYERS['stations'][0]: [feature(7.001, 'a;b', name='Base', **bottom),
                                                       feature(7.012, 'b', name='Remote', **bottom)],
            }.__getitem__
            matched = {sector: {'network'} for sector in order}
            output = terrain.write_resort_bases(db, matched, {'network': {}}, locations, '2026-12-13T00:00:00Z', directory)
            return terrain.read_json(output)['bases']

        for order in ('ab', 'ba'):
            with self.subTest(order=order):
                self.assertEqual(bases(order, 7.012), {})
                self.assertEqual(bases(order, 7.002)['network'], {
                    'name': 'Base', 'coordinates': [7.001, 45], 'kind': 'lift-base', 'source': 'https://openskimap.org/?obj=a',
                })

    def test_counts_only_lower_lift_terminals_when_the_elevations_differ(self):
        base = (-120.005, 39, 1800)
        transfer = (-120.001, 39, 2100)
        summit = (-120.001, 39.005, 2400)
        stations = [
            (transfer[:2], 'Transfer', 'https://example.test/transfer'),
            (base[:2], 'Lodge', 'https://example.test/base'),
        ]
        lifts = [terrain.lift_entry_points(transfer, base), terrain.lift_entry_points(transfer, summit),
                 terrain.lift_entry_points(base, summit)]
        self.assertEqual(terrain.select_lift_base((-120, 39), stations, lifts)['name'], 'Lodge')
        self.assertEqual(terrain.lift_entry_points(base, transfer), (base[:2],))
        self.assertEqual(terrain.lift_entry_points(base, (*transfer[:2], base[2] + 1)), (base[:2], transfer[:2]))

    def test_drops_verified_entrances_for_deleted_catalog_areas(self):
        directory = Path(self.enterContext(TemporaryDirectory()))
        staging = directory / 'staging'
        staging.mkdir()
        entrance = {'kind': 'entrance', 'coordinates': [4, 6], 'source': 'https://example.test/base', 'name': 'Lodge'}
        original = directory / 'resort-bases.json'
        original.write_text(json.dumps({'bases': {'kept': entrance, 'removed': entrance}}), encoding='utf-8')
        locations = {'license': 'https://example.test/license', 'locations': [{'id': 'kept', 'coordinates': [4, 5]}]}
        db = type('EmptyDatabase', (), {'GetLayerByName': lambda self, _name: []})()
        with patch.object(terrain, 'DATA', directory):
            output = terrain.write_resort_bases(db, {}, {'kept': {}}, locations, '2026-11-20T12:00:00Z', staging)
        self.assertEqual(terrain.read_json(output)['bases'], {'kept': entrance})

    def test_chooses_a_lift_cluster_and_ignores_a_distant_station(self):
        closer, lodge, distant = (-120.001, 39), (-120.005, 39), (-120.04, 39)
        stations = [
            (closer, 'Upper chair', 'https://example.test/upper'),
            (lodge, 'Main lift', 'https://example.test/base'),
            (distant, 'Other area', 'https://example.test/distant'),
        ]
        lifts = [
            (closer, (-120.001, 39.005)),
            (lodge, (-120.005, 39.005)),
            ((-120.006, 39), (-120.006, 39.005)),
            (distant, (-120.04, 39.005)),
            (distant, (-120.04, 39.006)),
            (distant, (-120.04, 39.007)),
        ]
        self.assertEqual(terrain.select_lift_base((-120, 39), stations, lifts), {
            'coordinates': lodge, 'name': 'Main lift', 'kind': 'lift-base', 'source': 'https://example.test/base',
        })

    def test_requires_a_station_next_to_an_operating_lift(self):
        station = ((-120, 39), None, 'https://example.test/station')
        lift = ((-120.001, 39), (-120.001, 39.005))
        self.assertIsNone(terrain.select_lift_base((-120, 39), [station], [lift]))


class TerrainSupplementTest(unittest.TestCase):
    def selection(self, kind, **scope):
        locations = {'license': 'ODbL', 'locations': [{'id': 'club', 'coordinates': [-73, 44]}]}
        areas = {'club': {'country': 'US', 'skiing': kind}}
        source = {'license': 'ODbL', 'areas': {'club': {'map': 'https://club.test/map', **scope}}}
        return terrain.TerrainSupplements(source, areas, locations, {})

    def test_sector_cannot_claim_lifts_footprints_or_another_activity(self):
        feature = {'feature_id': 'run', 'country_codes': 'US'}
        for kind, use in [('cross-country', 'nordic'), ('cat-skiing', 'downhill')]:
            selection = self.selection(kind, runSector='shared')
            for layer in ('lifts', 'stations', 'footprints'):
                self.assertFalse(selection.owners(layer, feature, {'shared'}, set()))
            self.assertFalse(selection.owners('runs', feature, {'other'}, {use}))
            self.assertFalse(selection.owners('runs', feature, {'shared'}, {'skitour'}))
            self.assertEqual(selection.owners('runs', feature, {'shared'}, {use}), {'club'})
            selection.verify()

    def test_feature_ids_are_layer_specific_and_must_still_be_usable(self):
        selection = self.selection('downhill', lifts=['tow'])
        feature = {'feature_id': 'tow', 'country_codes': 'US', 'access': None, 'lift_type': 't-bar', 'name': 'Tow'}
        self.assertFalse(selection.owners('stations', feature, set(), set()))
        with self.assertRaisesRegex(ValueError, 'Missing operating terrain'):
            selection.verify()
        for change in [{'access': 'private'}, {'country_codes': 'CA'}, {'name': 'Tubing lift'}]:
            with self.assertRaises(ValueError):
                selection.owners('lifts', {**feature, **change}, set(), set())
        self.assertEqual(selection.owners('lifts', feature, set(), set()), {'club'})
        selection.verify()
        with self.assertRaisesRegex(ValueError, 'Duplicate terrain reference'):
            self.selection('downhill', lifts=['tow', 'tow'])

    def test_selections_require_a_reference_map_and_typed_identifiers(self):
        for url in [None, 'https://', 'https://user@club.test/', 'https://club.test:99999', 'http://club.test']:
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, 'Reference map'):
                self.selection('downhill', map=url, lifts=['tow'])
        for kind, scope in [('downhill', {'runs': 'run'}), ('downhill', {'lifts': [['tow']]}),
                            ('downhill', {'lifts': ['tow'], 'stations': None}),
                            ('cat-skiing', {'runSector': ' '}), ('cross-country', {'ways': 'trail'})]:
            with self.subTest(scope=scope), self.assertRaisesRegex(ValueError, 'club'):
                self.selection(kind, **scope)

    def test_ways_need_distinct_local_coordinates_and_an_exclusive_network(self):
        way = {'id': 17, 'name': 'Loop', 'path': [[-73, 44], [-73, 44.001]]}
        selection = self.selection('cross-country', ways=[way])
        self.assertEqual(selection.ways, [('club', 'nordic', way)])
        with self.assertRaisesRegex(ValueError, 'upstream trails'):
            selection.check_overlap({'club': object()})
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            self.selection('cross-country', ways=[way, way])
        for path in [[], [[-73, 44]] * 2, [[-73, 44], [44, -73]], [[-73, 44], [float('nan'), 44]]]:
            with self.assertRaises(ValueError):
                self.selection('ski-touring', ways=[{**way, 'path': path}])
        with self.assertRaisesRegex(ValueError, 'No compatible terrain'):
            self.selection('cross-country', ways=[way], lifts=['tow'])

    def test_extension_must_join_a_trail_and_not_repeat_existing_segments(self):
        path = [[-73, 44], [-73, 44.001], [-73, 44.002]]
        upstream = [[-73, 43.999], [-73, 44]]
        terrain.check_extension(path, [upstream])
        with self.assertRaisesRegex(ValueError, 'no upstream endpoint'):
            terrain.check_extension(path[1:], [upstream])
        with self.assertRaisesRegex(ValueError, 'overlapping'):
            terrain.check_extension(path, [upstream, [[-73, 44], [-73, 44.003]]])
        with self.assertRaisesRegex(ValueError, 'parent network'):
            self.selection('cross-country', extensions=[{'id': 17, 'name': 'Loop', 'path': path}])

    def test_ways_reject_malformed_records_and_non_numeric_coordinates(self):
        valid = {'id': 17, 'name': 'Loop', 'path': [[1, 1], [1, 1.001]]}
        invalid = [None, {}, {**valid, 'id': True}, {**valid, 'name': None}, {**valid, 'path': None}]
        for point in [[True, 1.001], ['1', 1.001], [1], [1, 1.001, 1], None]:
            invalid.append({**valid, 'path': [[1, 1], point]})
        for way in invalid:
            with self.subTest(way=way), self.assertRaisesRegex(ValueError, 'OpenStreetMap way'):
                terrain.validate_way(way, [1, 1], set())

    def test_supplement_file_requires_a_utc_snapshot_and_unique_keys(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / 'supplements.json'
            for stamp in [None, '2026-12-17', '2026-12-17T12:00:00', '2026-02-30T12:00:00Z']:
                path.write_text(json.dumps({'osmTimestamp': stamp, 'areas': {}}), encoding='utf-8')
                with self.subTest(stamp=stamp), self.assertRaises(ValueError):
                    terrain.read_supplements(path)
            path.write_text('{"areas":{"club":{},"club":{}}}', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'Duplicate terrain supplement key: club'):
                terrain.read_supplements(path)

    def test_manifest_identifies_the_checked_in_way_snapshot(self):
        source, digest = terrain.read_supplements(terrain.DATA / 'terrain-supplements.json')
        manifest = terrain.read_json(terrain.DATA / 'resort-terrain.json')
        self.assertEqual(manifest['supplementsSha256'], digest)
        self.assertEqual(manifest['osmTimestamp'], source['osmTimestamp'])
        areas = {area['id']: area for area in terrain.read_json(terrain.DATA / 'areas.json')}
        locations = terrain.read_json(terrain.DATA / 'locations.json')
        # Nelson has a measured upstream network plus a short extension.
        club = 'nelson-nordic-ski-club'
        location = next(row for row in locations['locations'] if row['id'] == club)
        sector = location['mappedTerrain']['source'].split('obj=')[-1]
        selection = terrain.TerrainSupplements(source, areas, locations, {sector: {club}})
        self.assertEqual(selection.extensions, {club})
        self.assertTrue(selection.ways)
        self.assertLessEqual(source['areas'].keys(), manifest['groupsByArea'].keys())


class TerrainRunOwnershipTest(unittest.TestCase):
    areas = {'alpine': {}, 'nordic': {'skiing': 'cross-country'}, 'touring': {'skiing': 'ski-touring'}}

    def test_draws_shared_geometry_for_each_supported_activity(self):
        self.assertEqual(
            terrain.run_owners(self.areas, self.areas, {'downhill', 'nordic', 'skitour'}),
            {'downhill': {'alpine'}, 'nordic': {'nordic'}, 'skitour': {'touring'}},
        )

    def test_excludes_unsupported_activities_from_lift_free_areas(self):
        self.assertEqual(terrain.run_owners(self.areas, self.areas, {'downhill'}), {'downhill': {'alpine'}})
        self.assertEqual(terrain.run_owners(self.areas, self.areas, {'sled'}), {})
