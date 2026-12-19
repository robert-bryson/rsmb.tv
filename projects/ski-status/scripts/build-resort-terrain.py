#!/usr/bin/env python3
"""Build resort tiles from OpenSkiData and reviewed OpenStreetMap ways."""

import argparse
from collections import defaultdict
from contextlib import closing, contextmanager
from datetime import datetime
import hashlib
from html import escape
import json
from math import cos, hypot, inf, isfinite, radians
import os
from pathlib import Path
import re
from shutil import copy2
import sqlite3
import subprocess
from tempfile import TemporaryDirectory
from unicodedata import normalize
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[1] / 'data'
NAS_ASSETS = Path('N:/projects/ski-status/assets' if os.name == 'nt' else '/mnt/n/projects/ski-status/assets')
SOURCE = 'https://tiles.openskimap.org/openskidata.gpkg'
MIN_ZOOM, DETAIL_MIN_ZOOM, STATION_MIN_ZOOM, MAX_ZOOM = 9, 11, 13, 14
RUN_USES = ('downhill', 'nordic', 'skitour', 'snow_park', 'connection')
LIFT_FREE_USES = {'cross-country': 'nordic', 'ski-touring': 'skitour'}
AREA_POINTS = 'ski_areas_point'
AREA_FOOTPRINTS = 'ski_areas_multipolygon'
FEATURE_LAYERS = {
    'lifts': ('lifts_linestring',),
    'runs': ('runs_linestring', 'runs_multipolygon'),
    'stations': ('spots_point',),
}


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def validate_snapshot(path, metadata):
    if path.stat().st_size != metadata['files']['geoPackage']:
        raise ValueError('GeoPackage size does not match the source metadata.')
    start = datetime.fromisoformat(metadata['run']['startedAt'].replace('Z', '+00:00'))
    end = datetime.fromisoformat(metadata['run']['finishedAt'].replace('Z', '+00:00'))
    counts = metadata['counts']
    expected_counts = {
        'ski areas': ((AREA_POINTS,), counts['skiAreas']['total']),
        'lifts': (FEATURE_LAYERS['lifts'], counts['lifts']),
        'runs': (FEATURE_LAYERS['runs'], counts['runs']),
        'spots': (FEATURE_LAYERS['stations'], counts['spots']),
    }
    with closing(sqlite3.connect(f'{path.resolve().as_uri()}?mode=ro', uri=True)) as connection:
        changes = dict(connection.execute('''
            SELECT contents.table_name, contents.last_change FROM gpkg_contents AS contents
            JOIN sqlite_schema AS schema ON schema.name = contents.table_name AND schema.type = 'table'
        '''))
        for layer in (AREA_POINTS, AREA_FOOTPRINTS, *(name for names in FEATURE_LAYERS.values() for name in names)):
            if layer not in changes:
                raise ValueError(f'GeoPackage does not contain layer {layer}.')
            changed = datetime.fromisoformat(changes[layer].replace('Z', '+00:00'))
            if not start <= changed <= end:
                raise ValueError(f'GeoPackage layer {layer} is outside the source build times.')
            # One row can span several tiles. It needs a unique identity in
            # its source layer before the tiler splits the geometry.
            if layer != AREA_POINTS and connection.execute(f'''
                SELECT 1 FROM "{layer}" GROUP BY feature_id
                HAVING feature_id IS NULL OR trim(feature_id) = '' OR count(*) > 1 LIMIT 1
            ''').fetchone():
                raise ValueError(f'GeoPackage layer {layer} has a missing or duplicate feature ID.')
        for label, (layers, expected) in expected_counts.items():
            actual = sum(connection.execute(f'SELECT COUNT(*) FROM "{layer}"').fetchone()[0] for layer in layers)
            if actual != expected:
                raise ValueError(f'GeoPackage has {actual} {label}. The source metadata lists {expected}.')


def validate_https_url(url, label):
    error = f'{label} requires an HTTPS URL without credentials.'
    if not isinstance(url, str) or re.search(r'[\s\x00-\x1f\x7f\\]', url):
        raise ValueError(error)
    try:
        parsed = urlsplit(url)
        valid_port = parsed.port != 0
    except ValueError as cause:
        raise ValueError(error) from cause
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username is not None or not valid_port:
        raise ValueError(error)


def format_attribution(credits):
    links = []
    for name, url in credits.items():
        validate_https_url(url, f'Attribution for {name}')
        links.append(f'<a href="{escape(url)}">{escape(name, quote=False)}</a>')
    return ' · '.join(links)


def values(field):
    return {value.strip() for value in re.split(r'[,;]', field or '') if value.strip()}


def source_key(url):
    parsed = urlsplit(url)
    if parsed.hostname in ('openstreetmap.org', 'www.openstreetmap.org'):
        path = parsed.path.strip('/')
        if re.fullmatch(r'(node|way|relation)/[0-9]+', path):
            return 'openstreetmap', path
    if parsed.hostname in ('skimap.org', 'www.skimap.org'):
        match = re.fullmatch(r'/SkiAreas/view/([0-9]+)/?', parsed.path)
        if match:
            return 'skimap.org', match[1]


def openskimap_object_id(url):
    parsed = urlsplit(url)
    if parsed.hostname == 'openskimap.org' and parsed.path in ('', '/'):
        match = re.fullmatch(r'obj=([a-f0-9]{40}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})', parsed.query)
        if match:
            return match[1]


def find_areas(db, areas, locations):
    from osgeo import ogr

    by_id = {}
    by_source = defaultdict(set)
    for feature in db.GetLayerByName(AREA_POINTS):
        if feature['status'] != 'operating':
            continue
        identifier = feature['feature_id']
        geometry = feature.GetGeometryRef()
        by_id[identifier] = (geometry.GetX(), geometry.GetY(), values(feature['country_codes']), values(feature['activities']))
        for source in json.loads(feature['sources']):
            by_source[source['type'], str(source['id'])].add(identifier)

    footprints = db.GetLayerByName(AREA_FOOTPRINTS)
    matched = defaultdict(set)
    for record in locations:
        area = areas[record['id']]
        kind = area.get('skiing', 'downhill')
        if kind in ('heli-skiing', 'cat-skiing'):
            continue
        activity = LIFT_FREE_USES.get(kind, 'downhill')
        countries = {area['country'], *area.get('otherCountries', ())}
        longitude, latitude = record['coordinates']

        def matches_scope(identifier):
            _, _, source_countries, activities = by_id[identifier]
            return bool(countries & source_countries) and activity in activities

        terrain_sources = record.get('terrainSources')
        if terrain_sources:
            scoped_matches = []
            for url in terrain_sources:
                object_id = openskimap_object_id(url)
                if object_id:
                    candidates = {object_id} if object_id in by_id else set()
                else:
                    candidates = by_source.get(source_key(url), ())
                scoped_matches.append({identifier for identifier in candidates if matches_scope(identifier)})
            if all(len(identifiers) == 1 for identifiers in scoped_matches):
                for identifiers in scoped_matches:
                    matched[next(iter(identifiers))].add(area['id'])
            continue

        candidates = {identifier for url in record['upstream'] for identifier in by_source.get(source_key(url), ())
                      if matches_scope(identifier)}
        if len(candidates) > 1:
            exact = {identifier for identifier in candidates
                     if abs(by_id[identifier][0] - longitude) < 1e-5 and abs(by_id[identifier][1] - latitude) < 1e-5}
            if exact:
                candidates = exact
        if len(candidates) != 1:
            point = ogr.Geometry(ogr.wkbPoint)
            point.AddPoint_2D(longitude, latitude)
            footprints.SetSpatialFilter(point)
            candidates = {f['feature_id'] for f in footprints if f['feature_id'] in by_id
                          and (not candidates or f['feature_id'] in candidates) and matches_scope(f['feature_id'])
                          and f.GetGeometryRef().Intersects(point)}
            footprints.SetSpatialFilter(None)
        if len(candidates) == 1:
            matched[next(iter(candidates))].add(area['id'])
    return matched


def distance_metres(first, second):
    longitude = (first[0] - second[0] + 180) % 360 - 180
    latitude = first[1] - second[1]
    return 111_195 * hypot(longitude * cos(radians((first[1] + second[1]) / 2)), latitude)


def lift_entry_points(first, last):
    if all(isfinite(point[2]) for point in (first, last)) and abs(first[2] - last[2]) >= 5:
        bottom = first if first[2] < last[2] else last
        return (bottom[:2],)
    return first[:2], last[:2]


def select_lift_base(origin, stations, lifts):
    candidates = []
    for coordinates, name, source in stations:
        offset = distance_metres(origin, coordinates)
        if offset > 1800:
            continue
        distances = [min(distance_metres(coordinates, end) for end in lift) for lift in lifts]
        serving_lifts = sum(distance <= 225 for distance in distances)
        at_operating_lift = min(distances, default=inf) <= 55
        if at_operating_lift and (serving_lifts >= 2 or len(lifts) == 1):
            candidates.append((-serving_lifts, offset, coordinates, name or 'Mapped lift base', source))
    if candidates:
        _, _, coordinates, name, source = min(candidates)
        return {'coordinates': coordinates, 'name': name, 'kind': 'lift-base', 'source': source}


# Angel Fire dismantled Lift 2 in March 2026. The replacement has different
# terminals. Exclude just the reviewed OpenSkiData revisions of OSM way
# 257379456 and nodes 2629336737/8 until the upstream inventory catches up.
# https://www.angelfireresort.com/new-mexico-first-six-pack-chairlift-angel-express/
RETIRED_FEATURES = {
    'aa9ecc3b56837033301c59a92e6a57b53d854a6b',
    '2316117e817b53a97d94dbc93cc1f8ba20317556',
    'b3eb0daed22a9d7f3579d23dfb616b98d9492f39',
    # Snowbird replaced the Chickadee double with a quad. OSM way 137691201
    # and nodes 1510026532/8 still describe the double in this snapshot.
    # https://www.snowbird.com/community/press-releases/whats-new-at-snowbird-2026-27/
    '1cbaf9ee521be22f489a3847e510d51f570dc3aa',
    '1cc1111e3eb5ceef20fd6431d0b5d2b66c3811ae',
    'fc546cb63af79fff8bcf0bdd276112c88733a3c3',
}


def ski_lift(feature):
    # Access tags are incomplete. Exclude explicit restrictions and tubing
    # facilities from skier arrival points, uphill arrows and animation.
    if feature['access'] in ('private', 'no') or feature['lift_type'] == 'zip_line':
        return False
    return not re.search(r'\b(?:private|(?:snow)?tubing|snowtube|tube (?:park|hill|town|lift|lifts|tow))\b',
                         feature['name'] or '', re.IGNORECASE)


def write_resort_bases(db, matched, areas, locations, build_time, work):
    existing = DATA / 'resort-bases.json'
    origins = {location['id']: location['coordinates'] for location in locations['locations']}
    previous = read_json(existing)['bases'] if existing.exists() else {}
    bases = {area_id: base for area_id, base in previous.items()
             if area_id in areas and area_id in origins and base['kind'] == 'entrance'}
    eligible = origins.keys() - bases.keys()
    access_areas = {}
    for feature, owners in matched.items():
        if len(owners) != 1:
            continue
        owner, = owners
        if owner in eligible and areas[owner].get('skiing', 'downhill') in ('downhill', 'both'):
            access_areas[feature] = owner

    def owner_sources(feature):
        # A single lift or station can list several sectors of the same resort.
        # Pick a stable source link for each owner and count the feature once.
        sources = {}
        for sector in sorted(values(feature['ski_area_ids']) & access_areas.keys()):
            sources.setdefault(access_areas[sector], sector)
        return sources

    lifts = defaultdict(list)
    stations = defaultdict(list)
    for feature in db.GetLayerByName(FEATURE_LAYERS['lifts'][0]):
        if feature['status'] != 'operating' or feature['feature_id'] in RETIRED_FEATURES or not ski_lift(feature):
            continue
        geometry = feature.GetGeometryRef()
        if not geometry or geometry.GetPointCount() < 2:
            continue
        entries = lift_entry_points(geometry.GetPoint(0), geometry.GetPoint(geometry.GetPointCount() - 1))
        for area in owner_sources(feature):
            lifts[area].append(entries)
    for feature in db.GetLayerByName(FEATURE_LAYERS['stations'][0]):
        if feature['spot_type'] != 'lift_station' or feature['position'] != 'bottom' or feature['feature_id'] in RETIRED_FEATURES:
            continue
        geometry = feature.GetGeometryRef()
        if not geometry or geometry.IsEmpty():
            continue
        coordinates = (round(geometry.GetX(), 6), round(geometry.GetY(), 6))
        for area, sector in owner_sources(feature).items():
            stations[area].append((coordinates, feature['name'], f'https://openskimap.org/?obj={sector}'))
    for area, candidates in stations.items():
        result = select_lift_base(origins[area], candidates, lifts[area])
        if result:
            bases[area] = result
    output = work / 'resort-bases.json'
    output.write_text(json.dumps({'buildTime': build_time, 'license': locations['license'], 'bases': dict(sorted(bases.items()))},
                                 ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return output


def add_mapped_trail_counts(path, locations, build_time):
    if locations['buildTime'] != build_time:
        return False

    destinations = defaultdict(list)
    for record in locations['locations']:
        mapped = record.get('mappedTerrain')
        if mapped:
            object_id = openskimap_object_id(mapped['source'])
            if object_id:
                destinations[object_id].append(mapped)

    names = defaultdict(set)
    with closing(sqlite3.connect(f'{path.resolve().as_uri()}?mode=ro', uri=True)) as connection:
        for table in FEATURE_LAYERS['runs']:
            rows = connection.execute(f'''
                SELECT name, uses, ski_area_ids FROM "{table}"
                WHERE status = 'operating' AND name IS NOT NULL AND ski_area_ids IS NOT NULL
            ''')
            for name, uses, area_ids in rows:
                name = normalize('NFC', ' '.join(name.split()).casefold())
                if not name:
                    continue
                activities = values(uses) & {'downhill', 'nordic'}
                for area_id in values(area_ids) & destinations.keys():
                    for activity in activities:
                        names[area_id, activity].add(name)

    changed = False
    for area_id, records in destinations.items():
        for mapped in records:
            for activity, field in [('downhill', 'namedDownhillRuns'), ('nordic', 'namedNordicTrails')]:
                count = len(names[area_id, activity]) if mapped.get(f'{activity}Km') else 0
                if mapped.get(field, 0) != count:
                    changed = True
                    if count:
                        mapped[field] = count
                    else:
                        mapped.pop(field, None)
    return changed


def run_owners(owners, areas, uses):
    primary = next((use for use in RUN_USES if use in uses), None)
    by_use = defaultdict(set)
    for owner in sorted(owners):
        use = LIFT_FREE_USES.get(areas[owner].get('skiing'), primary)
        if use in uses:
            by_use[use].add(owner)
    return by_use


def uphill_lift(feature, geometry):
    """Order the whole line by height before tippecanoe clips it or drops Z."""
    if not ski_lift(feature):
        return
    first, last = geometry.GetPoint(0), geometry.GetPoint(geometry.GetPointCount() - 1)
    if not all(isfinite(point[2]) for point in (first, last)):
        return
    # Avoid assigning a direction to nearly flat transfers and short carpets.
    rise = abs(last[2] - first[2])
    if rise < max(5, 0.03 * distance_metres(first, last)):
        return
    points = geometry.Simplify(0.000025).GetPoints()
    if first[2] > last[2]:
        first, last = last, first
        points.reverse()
    # The lift tiles contain names but no reference numbers. A number alone
    # cannot identify a line in both the overview and the detailed map.
    lift = {'name': feature['name'] or '', 'kind': feature['lift_type'],
            'low': round(first[2]), 'high': round(last[2]),
            'path': [[round(p[0], 6), round(p[1], 6)] for p in points]}
    # Never infer occupancy from the name. Omit conflicting seat counts and
    # values that can only represent hourly throughput.
    if feature['lift_type'] == 'chair_lift' and feature['occupancy'] in range(1, 9):
        seats = int(feature['occupancy'])
        label = re.search(r'\b(double|triple|quad)(?: chair(?:lift)?| express)?$', lift['name'].strip().lower())
        if not label or seats == {'double': 2, 'triple': 3, 'quad': 4}[label[1]]:
            lift['seats'] = seats
    return lift


def downhill_section(points):
    """Find a continuous descent without following a run back uphill."""
    if len(points) < 2 or not all(len(p) >= 3 and isfinite(p[2]) for p in points):
        return
    if points[-1][2] > points[0][2]:
        points = points[::-1]
    start = low = 0
    drop = 0
    for i, point in enumerate(points):
        # Tolerate DEM noise, but stop at a climb or a switch to another descent.
        if point[2] > points[low][2] + 2 or point[2] > points[start][2]:
            start = low = i
        elif point[2] < points[low][2]:
            low = i
            if points[start][2] - point[2] > drop:
                drop = points[start][2] - point[2]
                best = start, i
    if drop < 8:
        return
    start, end = best
    section = points[start:end + 1]
    length = sum(distance_metres(a, b) for a, b in zip(section, section[1:]))
    if length >= 60 and drop >= length * 0.04:
        return length, section


def named_descents(runs):
    # Choose which runs to animate in the browser, after the report arrives.
    # Keep just the longest eligible section of each named run.
    from osgeo import ogr

    result = []
    for name, (_, points, grade, convention) in sorted(runs.items(), key=lambda item: -item[1][0]):
        line = ogr.Geometry(ogr.wkbLineString)
        for x, y, _ in points:
            line.AddPoint_2D(x, y)
        path = line.Simplify(0.000025).GetPoints()
        result.append({'name': name, 'grade': grade, 'convention': convention,
                       'path': [[round(x, 5), round(y, 5)] for x, y in path]})
    return result


class Mountain:
    def __init__(self):
        from osgeo import ogr

        self.network = ogr.Geometry(ogr.wkbGeometryCollection)
        self.lifts = []
        self.lift_names = []
        self.trail_uses = defaultdict(set)
        self.features = []
        self.runs = {}
        self.measured_range = None

    def add(self, geometry, use, name, lift, properties):
        self.network.AddGeometry(geometry)
        # A shared line can have a different use for each owner.
        self.features.append({'use': use, 'name': name,
                              **{key: properties[key] for key in ('difficulty', 'convention') if properties.get(key)}})
        if name:
            if use == 'lift':
                self.lift_names.append(name)
            else:
                self.trail_uses[name].add(use)
        if lift:
            self.lifts.append(lift)

    def add_descent(self, name, section, grade, convention):
        length, points = section
        if name not in self.runs or length > self.runs[name][0]:
            self.runs[name] = (length, points, grade, convention)

    def focused_network(self):
        # A distant Nordic loop must not shrink a lift-served mountain. Keep
        # the original network in the tiles and for areas without lifts.
        if not self.lifts or not any(row['use'] in LIFT_FREE_USES.values() for row in self.features):
            return self.network
        from osgeo import ogr

        alpine = ogr.Geometry(ogr.wkbGeometryCollection)
        for row, geometry in zip(self.features, self.network, strict=True):
            if row['use'] not in LIFT_FREE_USES.values():
                alpine.AddGeometry(geometry)
        return alpine

    def overview(self, *, detailed_trails=False):
        # A hull fits at any bearing without shipping every trail vertex.
        network = self.focused_network()
        hull = network.ConvexHull().SimplifyPreserveTopology(0.000045)
        edge = hull.GetGeometryRef(0) if hull.GetGeometryName() == 'POLYGON' else hull
        outline = edge.GetPoints()
        if len(outline) > 1 and outline[0] == outline[-1]:
            outline.pop()
        result = {'outline': [[round(p[0], 6), round(p[1], 6)] for p in outline]}
        # A two-dimensional extension has no surveyed elevation. OGR would
        # otherwise add an artificial zero to a three-dimensional network.
        low, high = self.measured_range or network.GetEnvelope3D()[4:]
        if isfinite(low) and isfinite(high) and round(low) < round(high):
            result['range'] = [round(low), round(high)]
        if self.lifts:
            result['lifts'] = sorted(self.lifts, key=lambda lift: -lift['high'])
        else:
            # Preserve the reviewed alignment on extended networks. Otherwise
            # the highlighted route can shortcut bends in the terrain tiles.
            def trail_path(line):
                points = line.GetPoints() if detailed_trails else line.Simplify(0.0004).GetPoints()
                precision = 6 if detailed_trails else 5
                return [[round(x, precision), round(y, precision)] for x, y, *_ in points]

            result['trails'] = [
                {**row, 'path': trail_path(line)}
                for row, line in zip(self.features, self.network, strict=True)
                if row['use'] != 'lift' and line.GetGeometryName() == 'LINESTRING'
            ]
        # Also match closures on flat, unrated and polygon-only features.
        if self.lift_names:
            result['liftNames'] = sorted(self.lift_names)
        # A name can identify multiple pieces of one run. If it spans
        # activities, a single report cannot tell us which trail it covers.
        names = {name for name, uses in self.trail_uses.items() if len(uses) == 1}
        if names:
            result['trailNames'] = sorted(names)
        runs = {name: run for name, run in self.runs.items() if name in names}
        if runs:
            result['runs'] = named_descents(runs)
        return result


def read_supplements(path):
    """Hash the exact bytes used to select terrain for the archive."""
    def unique_keys(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f'Duplicate terrain supplement key: {key}')
            result[key] = value
        return result

    raw = path.read_bytes()
    source = json.loads(raw, object_pairs_hook=unique_keys)
    if not isinstance(source, dict) or not isinstance(source.get('areas'), dict):
        raise ValueError('Missing terrain supplement areas.')
    stamp = source.get('osmTimestamp')
    if not isinstance(stamp, str) or not stamp.endswith('Z') or 'T' not in stamp:
        raise ValueError('The OpenStreetMap timestamp must include a UTC date and time.')
    datetime.fromisoformat(stamp[:-1] + '+00:00')
    return source, hashlib.sha256(raw).hexdigest()


def validate_reference(identifier, owner):
    if not isinstance(identifier, str) or not identifier.strip():
        raise ValueError(f'Invalid terrain reference for {owner}')


class TerrainSupplements:
    """Keep partial matches separate from whole resorts and lift-base inference."""

    def __init__(self, source, areas, locations, matched):
        if source.get('license') != locations['license']:
            raise ValueError('The terrain supplement license must match the map credits.')
        self.areas = areas
        self.features = {}
        self.sectors = {}
        self.ways = []
        self.extensions = set()
        self._pending = set()
        origins = {row['id']: row['coordinates'] for row in locations['locations']}
        whole = {owner for owners in matched.values() for owner in owners}
        way_ids = set()
        for owner, selection in source['areas'].items():
            if not isinstance(selection, dict):
                raise ValueError(f'Invalid terrain selection for {owner}')
            if owner not in areas or owner not in origins or (owner in whole and {'ways', 'extensions'}.isdisjoint(selection)):
                raise ValueError(f'Review duplicate or unknown terrain supplement: {owner}')
            kind = areas[owner].get('skiing', 'downhill')
            validate_https_url(selection.get('map'), f'Reference map for {owner}')
            keys = selection.keys() - {'map'}
            for layer in keys - {'runSector'}:
                if not isinstance(selection[layer], list):
                    raise ValueError(f'Expected a list of {layer} for {owner}')
            if keys in ({'ways'}, {'extensions'}) and kind in LIFT_FREE_USES:
                field = next(iter(keys))
                if not selection[field] or (field == 'extensions' and owner not in whole):
                    raise ValueError(f'Missing terrain or parent network for {owner}')
                if field == 'extensions':
                    self.extensions.add(owner)
                for way in selection[field]:
                    validate_way(way, origins[owner], way_ids)
                    self.ways.append((owner, LIFT_FREE_USES[kind], way))
            elif keys == {'runSector'} and kind in ('cross-country', 'cat-skiing'):
                sector = selection['runSector']
                validate_reference(sector, owner)
                use = LIFT_FREE_USES.get(kind, 'downhill')
                self._register(self.sectors, (sector, use), owner)
            elif (kind == 'downhill' and keys <= FEATURE_LAYERS.keys()
                  and (selection.get('runs') or selection.get('lifts'))):
                for layer in FEATURE_LAYERS:
                    for identifier in selection.get(layer, ()):
                        validate_reference(identifier, owner)
                        self._register(self.features, (layer, identifier), owner)
            else:
                raise ValueError(f'No compatible terrain for {owner}')

    def _register(self, index, key, owner):
        if key in index:
            raise ValueError(f'Duplicate terrain reference for {owner}: {key}')
        index[key] = owner
        self._pending.add((owner, key))

    def owners(self, layer, feature, upstream, uses):
        """Resolve scoped references for a usable, operating feature."""
        if layer == 'footprints':
            return set()
        identifier = feature['feature_id']
        matches = []
        owner = self.features.get((layer, identifier))
        if owner:
            if (layer == 'runs' and 'downhill' not in uses) or (layer == 'lifts' and not ski_lift(feature)):
                raise ValueError(f'Incompatible {layer} feature for {owner}: {identifier}')
            matches.append((owner, (layer, identifier)))
        if layer == 'runs':
            for sector in upstream:
                for use in uses:
                    owner = self.sectors.get((sector, use))
                    if owner:
                        matches.append((owner, (sector, use)))
        for owner, _ in matches:
            if self.areas[owner]['country'] not in values(feature['country_codes']):
                raise ValueError(f'Wrong country for {owner}: {identifier}')
        self._pending.difference_update(matches)
        return {owner for owner, _ in matches}

    def check_overlap(self, mountains):
        # An upstream area point can exist before it has any ski trails.
        duplicates = ({owner for owner, _, _ in self.ways} - self.extensions) & mountains.keys()
        if duplicates:
            raise ValueError(f'Review new upstream trails before adding ways: {sorted(duplicates)}')

        for owner in self.extensions:
            mountain = mountains.get(owner)
            if not mountain:
                raise ValueError(f'No upstream trail for extension: {owner}')
            lines = [line.GetPoints() for line in mountain.network if line.GetGeometryName() == 'LINESTRING']
            for area, _, way in self.ways:
                if area == owner:
                    check_extension(way['path'], lines)
                    lines.append(way['path'])
            mountain.measured_range = mountain.network.GetEnvelope3D()[4:]

    def verify(self):
        if self._pending:
            raise ValueError(f'Missing operating terrain. Review these references: {sorted(self._pending)}')


def check_extension(path, lines):
    """Require one shared endpoint and stop the rebuild if upstream fills the gap."""
    if not any(distance_metres(path[0], end) <= 3 for line in lines for end in (line[0], line[-1])):
        raise ValueError('Trail extension has no upstream endpoint')
    # Distances in a local tangent plane. Test the full upstream segments,
    # including those with sparse vertices on a straight stretch of rail bed.
    scale = cos(radians(path[0][1]))
    for x, y in path[1:]:
        for line in lines:
            for a, b in zip(line, line[1:]):
                dx, dy = (b[0] - a[0]) * scale, b[1] - a[1]
                px, py = (x - a[0]) * scale, y - a[1]
                t = max(0, min(1, (px * dx + py * dy) / (dx * dx + dy * dy or 1)))
                if 111_195 * hypot(px - t * dx, py - t * dy) < 5:
                    raise ValueError('Review overlapping trail extension')


def validate_way(way, origin, seen):
    if not isinstance(way, dict):
        raise ValueError('Expected an OpenStreetMap way.')
    identifier, name, path = way.get('id'), way.get('name'), way.get('path')
    if type(identifier) is not int or identifier <= 0 or identifier in seen:
        raise ValueError(f'Invalid or duplicate OpenStreetMap way: {identifier}')
    if (not isinstance(name, str) or not name.strip() or not isinstance(path, list)
            or len(path) < 2 or all(point == path[0] for point in path)):
        raise ValueError(f'Missing name or line for OpenStreetMap way {identifier}')
    for point in path:
        if not isinstance(point, list) or len(point) != 2 or any(type(n) not in (int, float) for n in point):
            raise ValueError(f'Invalid coordinates for OpenStreetMap way {identifier}')
        lon, lat = point
        if not (-180 <= lon <= 180 and -90 <= lat <= 90) or distance_metres(origin, (lon, lat)) > 12_000:
            raise ValueError(f'Point outside the reviewed area for OpenStreetMap way {identifier}')
    seen.add(identifier)


def write_tiles(db, matched, areas, work, attribution, supplements):
    from osgeo import ogr

    groups = {}
    counts = {}
    inputs = []
    mountains = defaultdict(Mountain)
    layer_zooms = {'footprints': MIN_ZOOM, 'runs': DETAIL_MIN_ZOOM, 'lifts': DETAIL_MIN_ZOOM, 'stations': STATION_MIN_ZOOM}
    for layer, source_names in {'footprints': (AREA_FOOTPRINTS,), **FEATURE_LAYERS}.items():
        path = work / f'{layer}.geojsonl'
        counts[layer] = 0
        with path.open('w', encoding='utf-8') as stream:
            def emit(geometry, props, owners_by_use):
                geometry.FlattenTo2D()
                geometry_json = json.loads(geometry.ExportToJson(['COORDINATE_PRECISION=6']))
                for use, use_owners in owners_by_use.items():
                    properties = {k: v for k, v in props.items() if v}
                    if use:
                        properties['use'] = use
                    properties['group'] = groups.setdefault(tuple(sorted(use_owners)), len(groups) + 1)
                    stream.write(json.dumps({'type': 'Feature', 'tippecanoe': {'minzoom': layer_zooms[layer]},
                                             'properties': properties, 'geometry': geometry_json},
                                            ensure_ascii=False, separators=(',', ':')) + '\n')
                    counts[layer] += 1

            for source_name in source_names:
                for feature in db.GetLayerByName(source_name):
                    if layer in ('lifts', 'stations') and feature['feature_id'] in RETIRED_FEATURES:
                        continue
                    if layer == 'stations':
                        if feature['spot_type'] != 'lift_station':
                            continue
                    elif feature['status'] != 'operating':
                        continue

                    upstream = {feature['feature_id']} if layer == 'footprints' else values(feature['ski_area_ids'])
                    owners = {name for identifier in upstream for name in matched.get(identifier, ())}
                    uses = values(feature['uses']) if layer == 'runs' else set()
                    geometry = feature.GetGeometryRef()
                    if geometry is None or geometry.IsEmpty():
                        continue
                    owners.update(supplements.owners(layer, feature, upstream, uses))
                    if not owners:
                        continue

                    props = {'name': feature['name'], 'sourceId': f"{source_name}:{feature['feature_id']}"}
                    owners_by_use = {None: owners}
                    if layer == 'runs':
                        owners_by_use = run_owners(owners, areas, uses)
                        props.update(difficulty=feature['difficulty'], convention=feature['difficulty_convention'],
                                     ref=feature['ref'])
                    elif layer in ('lifts', 'stations'):
                        owners_by_use = {None: {owner for owner in owners if areas[owner].get('skiing') not in LIFT_FREE_USES}}
                        if layer == 'lifts':
                            props.update(liftType=feature['lift_type'])
                    if not any(owners_by_use.values()):
                        continue

                    if layer in ('lifts', 'runs'):
                        lift = uphill_lift(feature, geometry) if layer == 'lifts' and geometry.GetPointCount() > 1 else None
                        name = str(props.get('name') or props.get('ref') or '')
                        for use, use_owners in owners_by_use.items():
                            for owner in use_owners:
                                mountains[owner].add(geometry, use or 'lift', name, lift, props)
                        if name and layer == 'runs' and 'downhill' in owners_by_use and geometry.GetGeometryName() == 'LINESTRING':
                            grade = feature['difficulty']
                            if grade in ('novice', 'easy', 'intermediate', 'advanced', 'expert', 'extreme'):
                                section = downhill_section(geometry.GetPoints())
                                if section:
                                    for owner in owners_by_use['downhill']:
                                        if areas[owner].get('skiing') == 'cat-skiing':
                                            continue
                                        mountains[owner].add_descent(name, section, grade, feature['difficulty_convention'] or 'default')
                    emit(geometry, props, owners_by_use)
            if layer == 'runs':
                supplements.check_overlap(mountains)
                for owner, use, way in supplements.ways:
                    geometry = ogr.Geometry(ogr.wkbLineString)
                    for point in way['path']:
                        geometry.AddPoint_2D(*point)
                    props = {'name': way['name'], 'sourceId': f"osm:way/{way['id']}"}
                    mountains[owner].add(geometry, use, way['name'], None, props)
                    emit(geometry, props, {use: {owner}})
        if counts[layer]:
            inputs.append(f'--named-layer={layer}:{path.name}')

    supplements.verify()
    archive = work / 'resort-terrain.pmtiles'
    subprocess.run(['tippecanoe', f'--output={archive.name}', f'--minimum-zoom={MIN_ZOOM}', f'--maximum-zoom={MAX_ZOOM}',
                    '--drop-rate=1', '--no-feature-limit', '--no-tile-size-limit', '--no-tiny-polygon-reduction',
                    '--name=Ski-status resort terrain', f'--attribution={attribution}', *inputs], cwd=work, check=True)
    by_area = defaultdict(list)
    for owners, group in groups.items():
        for owner in owners:
            by_area[owner].append(group)
    views = work / 'resort-mountains.json'
    with views.open('w', encoding='utf-8') as stream:
        stream.write('{\n')
        for index, (area_id, mountain) in enumerate(sorted(mountains.items())):
            if index:
                stream.write(',\n')
            stream.write(f'  {json.dumps(area_id)}: ')
            view = mountain.overview(detailed_trails=area_id in supplements.extensions)
            json.dump(view, stream, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
        stream.write('\n}\n')
    return archive, dict(sorted(by_area.items())), counts, views


def sha256(path):
    checksum = hashlib.sha256()
    with path.open('rb') as stream:
        for data in iter(lambda: stream.read(1024 * 1024), b''):
            checksum.update(data)
    return checksum.hexdigest()


def publish_terrain_archive(archive, assets_root, checksum):
    """Keep each verified archive at the path for its checksum."""
    target = assets_root / 'runtime' / 'terrain' / checksum / 'resort-terrain.pmtiles'
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        if sha256(target) != checksum:
            raise OSError(f'Existing terrain archive does not match its checksum: {target}')
        return target
    with TemporaryDirectory(prefix='staging-', dir=target.parent) as directory:
        staged = Path(directory) / target.name
        copy2(archive, staged)
        if sha256(staged) != checksum:
            raise OSError(f'Copied terrain archive does not match its checksum: {target}')
        os.replace(staged, target)
    return target


@contextmanager
def lock_output(directory):
    lock = directory / 'resort-terrain.pid.lock'
    try:
        descriptor = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as error:
        raise RuntimeError(f'A resort terrain build is already running: {lock}') from error
    try:
        with os.fdopen(descriptor, 'w', encoding='ascii') as stream:
            stream.write(f'{os.getpid()}\n')
        yield
    finally:
        lock.unlink()


def publish_outputs(outputs, directory):
    """Replace staged files and restore the previous outputs if a replacement fails."""
    replacements = [(output, directory / output.name, output.with_suffix(output.suffix + '.previous')) for output in outputs]
    for _, target, backup in replacements:
        if target.exists():
            copy2(target, backup)
    try:
        for output, target, _ in replacements:
            os.replace(output, target)
    except (OSError, KeyboardInterrupt):
        for output, target, backup in reversed(replacements):
            # A successful rename consumes the staged file.
            if output.exists():
                continue
            if backup.exists():
                os.replace(backup, target)
            else:
                target.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('geopackage', type=Path)
    parser.add_argument('metadata', type=Path)
    parser.add_argument('--assets-root', type=Path, default=Path(os.environ.get('SKI_ASSETS_ROOT') or NAS_ASSETS))
    args = parser.parse_args()
    if not args.assets_root.is_dir():
        parser.error(f'Asset folder is unavailable: {args.assets_root}. Mount the NAS or set --assets-root.')
    try:
        metadata = read_json(args.metadata)
        validate_snapshot(args.geopackage, metadata)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, sqlite3.DatabaseError) as error:
        parser.error(f'Invalid OpenSkiData snapshot. {error}')

    with lock_output(DATA), TemporaryDirectory(prefix='resort-terrain-', dir=DATA) as temporary:
        locations = read_json(DATA / 'locations.json')
        areas = {area['id']: area for area in read_json(DATA / 'areas.json')}
        try:
            attribution = format_attribution({**locations['attribution'], 'ODbL': locations['license']})
        except (KeyError, TypeError, ValueError) as error:
            parser.error(f'Invalid terrain attribution. {error}')

        try:
            source, supplement_checksum = read_supplements(DATA / 'terrain-supplements.json')
        except (OSError, ValueError) as error:
            parser.error(f'Invalid terrain supplements. {error}')

        from osgeo import ogr

        db = ogr.Open(str(args.geopackage))
        if db is None:
            raise SystemExit('Cannot read the OpenSkiData GeoPackage.')
        matched = find_areas(db, areas, locations['locations'])
        if not matched:
            raise SystemExit('No OpenSkiData areas match the catalog.')

        work = Path(temporary)
        try:
            supplements = TerrainSupplements(source, areas, locations, matched)
        except ValueError as error:
            parser.error(f'Invalid terrain supplements. {error}')
        archive, by_area, counts, views = write_tiles(db, matched, areas, work, attribution, supplements)
        archive_checksum = sha256(archive)
        manifest = {
            'source': SOURCE, 'buildTime': metadata['run']['finishedAt'], 'sourceSha256': sha256(args.geopackage),
            'supplementsSha256': supplement_checksum, 'osmTimestamp': source['osmTimestamp'],
            'archiveSha256': archive_checksum, 'license': locations['license'], 'minZoom': MIN_ZOOM,
            'detailMinZoom': DETAIL_MIN_ZOOM, 'stationMinZoom': STATION_MIN_ZOOM, 'maxZoom': MAX_ZOOM,
            'counts': counts, 'groupsByArea': by_area,
        }
        index = work / 'resort-terrain.json'
        index.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        outputs = [views, write_resort_bases(db, matched, areas, locations, manifest['buildTime'], work)]
        if add_mapped_trail_counts(args.geopackage, locations, manifest['buildTime']):
            location_index = work / 'locations.json'
            location_index.write_text(json.dumps(locations, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            outputs.append(location_index)
        published_archive = publish_terrain_archive(archive, args.assets_root, archive_checksum)
        publish_outputs([*outputs, index], DATA)
    print(f'{len(by_area)} catalog areas, {counts}. Archive: {published_archive}')


if __name__ == '__main__':
    main()
