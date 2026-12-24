import manifest from '../../../projects/ski-status/data/resort-terrain.json';
import type { CircleLayerSpecification, ExpressionSpecification, FillLayerSpecification, FilterSpecification, LineLayerSpecification, Map as MapLibreMap } from '../../maps/maplibre';
import { pmtilesSourceUrl } from '../../maps/pmtiles';
import { distanceSquared, nearestOnSegment, type TooltipPoint } from '../../maps/screenGeometry';
import { skiAreaMapPoint, type SkiArea } from './catalog';
import { terrainStatusLabels } from './conditions';
import type { FeatureStatus, MountainStatus } from './mountainStatus';
import type { MountainLine, MountainView } from './mountainView';
import { areaTerrainGroups, mountainColors, resortDetailMinZoom, resortPreviewMinZoom, resortStationMinZoom, resortTerrainMinZoom, runPalette, skiTerrainArchiveUrl, terrainAreaIds, terrainColors,
    type TerrainConvention } from './resortTerrainData';

export const resortTerrainSource = 'ski-resort-terrain';
export const overviewSource = 'ski-mountain-overview';
const liftRail = 'ski-lift-rail';
const runAreaMinZoom = 12;
export const resortFootprintLayer = 'ski-resort-footprints';
const liftLayer = 'ski-resort-lifts';
const runLayer = 'ski-resort-runs';
const runFillLayer = 'ski-resort-run-areas';
const stationLayer = 'ski-resort-lift-stations';

function runColorFor(colors: typeof terrainColors): ExpressionSpecification {
    const local = (grade: 'easy' | 'intermediate'): ExpressionSpecification => ['match', ['get', 'convention'],
        'europe', runPalette('europe', colors)[grade], 'japan', runPalette('japan', colors)[grade], runPalette('default', colors)[grade]];
    return ['match', ['get', 'use'],
        'nordic', colors.nordic, 'skitour', colors.touring, 'snow_park', colors.park, 'connection', colors.connector,
        ['match', ['get', 'difficulty'], 'novice', colors.novice, 'easy', local('easy'), 'intermediate', local('intermediate'),
            ['advanced', 'expert', 'extreme'], colors.advanced, 'freeride', colors.freeride, colors.unknown],
    ];
}
const runColor = runColorFor(terrainColors);
function runOutline(color: ExpressionSpecification, focused = true): ExpressionSpecification {
    return ['case', ['in', color, ['literal', [mountainColors.advanced, terrainColors.advanced]]],
        focused ? '#f0f7f9' : '#d4d4d8', focused ? '#132333' : '#18181b'];
}
const runCasing = runOutline(runColor, false);
const detailOpacity: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], resortDetailMinZoom, 0.18, resortDetailMinZoom + 1.25, 1];
const stationOpacity: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], resortStationMinZoom, 0.24, resortStationMinZoom + 1, 1];

const layers = [
    {
        id: resortFootprintLayer, type: 'fill', source: resortTerrainSource, 'source-layer': 'footprints', minzoom: resortTerrainMinZoom,
        paint: {
            'fill-color': '#38bdf8',
            'fill-opacity': ['interpolate', ['linear'], ['zoom'], resortTerrainMinZoom, 0.04, 10, 0.2, 11, 0.12, runAreaMinZoom, 0],
        },
    },
    {
        id: 'ski-resort-footprint-outline', type: 'line', source: resortTerrainSource, 'source-layer': 'footprints', minzoom: resortTerrainMinZoom,
        paint: {
            'line-color': '#7dd3fc', 'line-opacity': ['interpolate', ['linear'], ['zoom'], resortTerrainMinZoom, 0.15, 10, 0.72],
            'line-width': 1.5, 'line-dasharray': [2, 2],
        },
    },
    {
        id: runFillLayer, type: 'fill', source: resortTerrainSource, 'source-layer': 'runs', minzoom: runAreaMinZoom,
        // The runs source also contains open trails. Filling those would join their endpoints.
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': runColor, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], runAreaMinZoom, 0.05, 13, 0.25] },
    },
    {
        id: 'ski-resort-run-outline', type: 'line', source: resortTerrainSource, 'source-layer': 'runs', minzoom: resortDetailMinZoom,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': runCasing, 'line-opacity': detailOpacity, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 5] },
    },
    {
        id: runLayer, type: 'line', source: resortTerrainSource, 'source-layer': 'runs', minzoom: resortDetailMinZoom,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': runColor, 'line-opacity': detailOpacity, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.25, 15, 3] },
    },
    {
        id: liftLayer, type: 'line', source: resortTerrainSource, 'source-layer': 'lifts', minzoom: resortDetailMinZoom,
        paint: {
            'line-color': terrainColors.lift, 'line-opacity': detailOpacity,
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.75, 15, 3.5], 'line-dasharray': [2.5, 1.4],
        },
    },
    {
        id: stationLayer, type: 'circle', source: resortTerrainSource, 'source-layer': 'stations', minzoom: resortStationMinZoom,
        paint: {
            'circle-color': terrainColors.lift, 'circle-opacity': stationOpacity, 'circle-stroke-opacity': stationOpacity,
            'circle-stroke-color': '#18181b', 'circle-stroke-width': 1,
            'circle-radius': ['interpolate', ['linear'], ['zoom'], resortStationMinZoom, 2, resortStationMinZoom + 1, 3.5],
        },
    },
] satisfies (FillLayerSpecification | LineLayerSpecification | CircleLayerSpecification)[];

const focusedRun = runColorFor(mountainColors);
const focusedLayers = layers.map((layer): FillLayerSpecification | LineLayerSpecification | CircleLayerSpecification => {
    if (layer.type === 'fill' && layer.id === resortFootprintLayer) return { ...layer, paint: { 'fill-opacity': 0 } };
    // Station points have no reliable lift ID. In focus mode a station can
    // mask a closed lift and intercept taps meant for its line.
    if (layer.type === 'circle') return { ...layer, layout: { visibility: 'none' } };
    if (layer.type === 'fill') return { ...layer, paint: { ...layer.paint, 'fill-color': focusedRun } };
    if (layer.id === runLayer) return { ...layer, paint: {
        'line-color': focusedRun, 'line-opacity': 0.97, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.4, 12.6, 2.4, 15, 3.5],
    } };
    if (layer.id === liftLayer) return { ...layer, paint: {
        'line-color': mountainColors.lift, 'line-opacity': 1, 'line-dasharray': [3, 1.15],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.35, 12.6, 2.25, 15, 3.5],
    } };
    if (layer.id === 'ski-resort-run-outline') return { ...layer, paint: {
        'line-color': runOutline(focusedRun),
        'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.55, 12.6, 4.4, 15, 5.5],
    } };
    return { ...layer, paint: { ...layer.paint, 'line-opacity': 0.26, 'line-width': 1, 'line-color': '#c4e8f7' } };
});
focusedLayers.splice(focusedLayers.findIndex(layer => layer.id === liftLayer), 0, {
    id: liftRail, type: 'line', source: resortTerrainSource, 'source-layer': 'lifts', minzoom: resortDetailMinZoom,
    paint: { 'line-color': '#101e2a', 'line-opacity': 0.9,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 12.6, 4.25, 15, 5.5] },
});

// The archive only contains footprints below z11. Keep the full lift system or
// a simplified trail network visible when fitting a large resort on a phone.
function syncOverview(map: MapLibreMap, before: string, view?: MountainView) {
    if (map.getSource(overviewSource)) {
        map.removeLayer(overviewSource);
        map.removeSource(overviewSource);
    }
    if (!view?.mapped) return;
    const lifts = view.lifts.length > 0;
    const lines = lifts ? view.lifts.map(({ name, path, kind }) => ({ name, path, liftType: kind })) : view.trails;
    if (!lines.length) return;
    map.addSource(overviewSource, { type: 'geojson', data: {
        type: 'FeatureCollection', features: lines.map(({ path, ...properties }, id) => ({
            type: 'Feature', id, properties,
            geometry: { type: 'LineString', coordinates: path },
        })),
    } });
    map.addLayer({
        id: overviewSource, source: overviewSource, type: 'line', maxzoom: resortDetailMinZoom,
        paint: { 'line-width': 1.6, 'line-color': lifts ? mountainColors.lift : focusedRun,
            ...(lifts && { 'line-dasharray': [3, 1.15] as number[] }) },
    }, before);
}

// Use the exact names stored in the tiles, including every piece of a split
// run. Never apply another area's report to a shared tile outside focus mode.
const titleProperty: ExpressionSpecification = ['to-string', ['coalesce', ['get', 'name'], ['get', 'ref'], '']];

function reportedRuns(trail: FeatureStatus, base: ExpressionSpecification): ExpressionSpecification {
    const groups = new Map<string, string[]>();
    for (const [name, { grade }] of trail) {
        if (!grade) continue;
        const { color } = grade;
        if (!groups.has(color)) groups.set(color, []);
        groups.get(color)!.push(name);
    }
    if (!groups.size) return base;
    let result = base;
    for (const [color, names] of groups) result = ['match', titleProperty, names, color, result];
    return ['case', ['==', ['get', 'use'], 'downhill'], result, base];
}

type TerrainColor = string | ExpressionSpecification;

function closedColor(items: FeatureStatus | undefined, normal: TerrainColor, closed = mountainColors.closed) {
    if (!items?.size) return normal;
    const names = Array.from(items).filter(([, item]) => item.status === 'closed').map(([name]) => name);
    if (!names.length) return normal;
    return ['match', titleProperty, names, closed, normal] satisfies ExpressionSpecification;
}

export function syncMountainStatus(map: MapLibreMap, view?: MountainView, status?: MountainStatus) {
    if (!map.getLayer(liftLayer)) return;
    const focused = Boolean(map.getLayer(liftRail));
    // Browsing keeps neighboring resorts in the same layers. Match both
    // group and name, and restore the ordinary colors after panning away.
    function scoped(normal: TerrainColor, reported: TerrainColor): TerrainColor {
        if (focused || normal === reported) return reported;
        if (!view) return normal;
        return ['case', ['in', ['get', 'group'], ['literal', [...areaTerrainGroups(view.id)]]], reported, normal];
    }
    const lift = focused ? mountainColors.lift : terrainColors.lift;
    const base = focused ? focusedRun : runColor;
    const runs = status ? reportedRuns(status.trail, base) : base;
    const outline = focused ? runOutline(base) : runCasing;
    const liftColor = scoped(lift, closedColor(status?.lift, lift));
    const trailColor = scoped(base, closedColor(status?.trail, runs));
    const casing = scoped(outline, closedColor(status?.trail, runs === base ? outline : runOutline(runs, focused), '#35414a'));
    // A station has no reliable lift ID. Hide it inside a group with
    // closures so a gold terminal cannot cover the gray line.
    if (!focused && map.getLayer(stationLayer)) {
        const station = (color: string) => liftColor === lift ? color : scoped(color, 'transparent');
        map.setPaintProperty(stationLayer, 'circle-color', station(terrainColors.lift));
        map.setPaintProperty(stationLayer, 'circle-stroke-color', station('#18181b'));
    }
    map.setPaintProperty(liftLayer, 'line-color', liftColor);
    map.setPaintProperty(runLayer, 'line-color', trailColor);
    map.setPaintProperty('ski-resort-run-outline', 'line-color', casing);
    map.setPaintProperty(runFillLayer, 'fill-color', trailColor);
    if (view && map.getLayer(overviewSource)) {
        map.setPaintProperty(overviewSource, 'line-color', view.lifts.length ? liftColor : trailColor);
    }
}

export function visibleTerrainConventions(map: MapLibreMap): TerrainConvention[] {
    if (!map.getLayer(runLayer) || map.getZoom() < resortDetailMinZoom) return [];
    const conventions = new Set<TerrainConvention>();
    for (const feature of map.queryRenderedFeatures({ layers: [runLayer] })) {
        const convention = feature.properties.convention;
        conventions.add(convention === 'europe' || convention === 'japan' ? convention : 'default');
    }
    return [...conventions].sort();
}

// A resort's pin can be well outside the viewport when looking at upper lifts.
// Prefer actual ski lines near the center, then use pin distance to break ties.
export function nearbySkiArea(map: MapLibreMap, areas: ReadonlyMap<string, SkiArea>) {
    const zoom = map.getZoom();
    if (zoom <= resortPreviewMinZoom) return;
    const layers = zoom >= resortDetailMinZoom ? [liftLayer, runLayer] : [resortFootprintLayer];
    if (!layers.every(id => map.getLayer(id))) return;
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    if (!width || !height) return;
    for (const inset of [0.42, 0.15]) {
        const features = map.queryRenderedFeatures([
            [width * inset, height * inset], [width * (1 - inset), height * (1 - inset)],
        ], { layers });
        const groups = new Set(features.map(feature => feature.properties.group));
        let closest: SkiArea | undefined;
        let distance = Infinity;
        for (const group of groups) {
            for (const id of terrainAreaIds(group)) {
                const area = areas.get(id);
                if (!area) continue;
                const fromCenter = distanceSquared({ x: width / 2, y: height / 2 }, map.project(skiAreaMapPoint(area)));
                if (fromCenter < distance) {
                    closest = area;
                    distance = fromCenter;
                }
            }
        }
        if (closest) return closest;
    }
}

export function syncResortTerrain(map: MapLibreMap, before: string, groups: number[], reload = false,
    { view, status, focused = false }: { view?: MountainView; status?: MountainStatus; focused?: boolean } = {}) {
    if (!map.getLayer(before)) return;
    syncOverview(map, before, groups.length && focused ? view : undefined);
    const installed = Boolean(map.getSource(resortTerrainSource));
    const restyle = Boolean(map.getLayer(liftRail)) !== focused;
    if (installed && (!groups.length || reload || restyle)) {
        for (const { id } of focusedLayers) if (map.getLayer(id)) map.removeLayer(id);
        if (!groups.length || reload) map.removeSource(resortTerrainSource);
    }
    if (!groups.length) return;

    if (!installed || reload) {
        if (!focused && map.getZoom() < resortTerrainMinZoom) return;
        map.addSource(resortTerrainSource, {
            type: 'vector', url: pmtilesSourceUrl(skiTerrainArchiveUrl, reload), promoteId: 'sourceId',
            minzoom: manifest.minZoom, maxzoom: manifest.maxZoom,
            attribution: '<a href="https://www.openskidata.org/">OpenSkiData</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
        });
    }
    const groupFilter: FilterSpecification = ['in', ['get', 'group'], ['literal', groups]];
    for (const layer of focused ? focusedLayers : layers) {
        const filter: FilterSpecification = layer.filter ? ['all', groupFilter, layer.filter as ExpressionSpecification] : groupFilter;
        if (!installed || reload || restyle) map.addLayer({ ...layer, filter }, before);
        else map.setFilter(layer.id, filter);
    }
    if (view && status) syncMountainStatus(map, view, status);
}

const runTypes = new Map([
    ['nordic', 'Nordic trail'], ['skitour', 'Ski touring'], ['snow_park', 'Terrain park'], ['connection', 'Connector'],
]);

type Point = [number, number];
export interface TerrainHit {
    key: string;
    type: 'lift' | 'trail' | 'station';
    title?: string;
    liftType?: string;
    use?: string;
    difficulty?: string;
    areaId?: string;
    group?: number;
    sourceId?: string;
    featureId?: number | string;
    paths: Point[][];
    point?: Point;
    distance: number;
}

function geometryPaths(geometry: GeoJSON.Geometry): Point[][] {
    switch (geometry?.type) {
        case 'LineString': return [geometry.coordinates as Point[]];
        case 'MultiLineString':
        case 'Polygon': return geometry.coordinates as Point[][];
        case 'MultiPolygon': return geometry.coordinates.flat() as Point[][];
        default: return [];
    }
}

function mergePaths(paths: Point[][], fragments: Point[][]) {
    for (const path of fragments) {
        const duplicate = paths.some(other => path.length === other.length &&
            path.every(([x, y], i) => x === other[i][0] && y === other[i][1]));
        if (!duplicate) paths.push(path);
    }
}

// A single object can be returned once per tile or layer. Preserve distinct
// crossing runs and rank each complete feature by its closest piece.
export function terrainHits(map: MapLibreMap, point: TooltipPoint | undefined, mountain?: MountainView,
    { padding = 3, status }: { padding?: number; status?: MountainStatus } = {}) {
    const overview = map.getZoom() < resortDetailMinZoom;
    if (!map.getSource(overview ? overviewSource : resortTerrainSource)) return [];
    const layers = overview ? [overviewSource] : [liftLayer, runLayer, runFillLayer, stationLayer];
    const inspectable = layers.filter(id => map.getLayer(id));
    if (!inspectable.length) return [];
    const features = point ? map.queryRenderedFeatures([
        [point.x - padding, point.y - padding], [point.x + padding, point.y + padding],
    ], { layers: inspectable }) : map.queryRenderedFeatures({ layers: inspectable });
    const hits = new Map<string, TerrainHit>();
    const hideStations = status && features.some(feature => feature.layer.id === stationLayer)
        && Array.from(status.lift.values()).some(item => item.status === 'closed');
    for (const feature of features) {
        const { name, ref, liftType, use, difficulty, group }: Record<string, unknown> = feature.properties;
        const title = typeof name === 'string' && name.trim() ? name : typeof ref === 'string' || typeof ref === 'number' ? String(ref) : undefined;
        if (!point && !title) continue;
        const isLift = feature.layer.id === liftLayer || (feature.layer.id === overviewSource && typeof liftType === 'string');
        const type = feature.layer.id === stationLayer ? 'station' : isLift ? 'lift' : 'trail';
        // The center of the viewport can be on a different mountain. Resolve a
        // single owner from the tile even if its network has not loaded yet.
        const owners = typeof group === 'number' ? terrainAreaIds(group) : [];
        const local = mountain && (overview || owners.includes(mountain.id));
        const areaId = local ? mountain.id : owners.length === 1 ? owners[0] : undefined;
        if (type === 'station' && (map.getLayer(liftRail) || (local && hideStations))) continue;
        const paths = geometryPaths(feature.geometry);
        const station = feature.geometry?.type === 'Point' ? feature.geometry.coordinates as Point : undefined;
        let distance = station && point ? distanceSquared(point, map.project(station)) : Infinity;
        let nearest: Point | undefined;
        for (const path of paths) {
            if (!point || path.length < 2) continue;
            let start = map.project(path[0]);
            for (let i = 1; i < path.length; i++) {
                const end = map.project(path[i]);
                const candidate = nearestOnSegment(point, start, end);
                const d = distanceSquared(point, candidate);
                if (d < distance) {
                    distance = d;
                    nearest = path[i - 1];
                }
                start = end;
            }
        }
        const fill = feature.layer.id === runFillLayer;
        // An area fill should not preempt a visible line.
        distance = fill ? padding + 2 : Number.isFinite(distance) ? Math.sqrt(distance) : 0;
        // Older archives have no source ID. Do not combine separate uses or
        // grades which share a name. A station always has a precise position.
        const sourceId = typeof feature.properties.sourceId === 'string' ? feature.properties.sourceId : undefined;
        const identity = sourceId ?? feature.id ?? station ?? title ?? nearest;
        const key = JSON.stringify([group ?? areaId, type, identity, use, difficulty, liftType]);
        const existing = hits.get(key);
        if (existing) {
            existing.distance = Math.min(existing.distance, distance);
            mergePaths(existing.paths, paths);
            continue;
        }
        hits.set(key, { key, title, type, areaId, group: typeof group === 'number' ? group : undefined, sourceId, featureId: feature.id,
            paths, point: station, distance,
            liftType: typeof liftType === 'string' ? liftType : undefined,
            use: typeof use === 'string' ? use : undefined,
            difficulty: typeof difficulty === 'string' ? difficulty : undefined });
    }
    return [...hits.values()].sort((a, b) => a.distance - b.distance);
}

export function competingHits(hits: TerrainHit[]) {
    if (!hits.length) return [];
    return hits.filter(hit => hit.distance <= hits[0].distance + 1.5);
}

export function namedTerrainHit(mountain: MountainView, line: MountainLine): TerrainHit {
    const { name: title, type, paths } = line;
    const matches = (item: { name: string; path: MountainLine['paths'][number] }) =>
        item.name === title || (!item.name.trim() && paths.includes(item.path));
    const lifts = type === 'lift' ? mountain.lifts.filter(matches) : [];
    const trails = type === 'trail' ? mountain.trails.filter(matches) : [];
    const runs = type === 'trail' ? mountain.runs.filter(matches) : [];
    const uses = new Set([...trails.map(item => item.use), ...runs.map(() => 'downhill')]);
    const grades = new Set([...trails.map(item => item.difficulty), ...runs.map(item => item.grade)]);
    return { key: JSON.stringify([mountain.id, type, title]), title, type, areaId: mountain.id, paths, distance: 0,
        liftType: lifts.length === 1 ? lifts[0].kind : undefined, use: uses.size === 1 ? [...uses][0] : undefined,
        difficulty: grades.size === 1 ? [...grades][0] : undefined };
}

// The animation network only includes the longest descent of a named run.
// Keep the selected geometry and collect its other loaded tile sections once,
// when the skier selects it. Do not query the full source on pointer movement.
export function selectedTerrainHit(map: MapLibreMap, hit: TerrainHit): TerrainHit {
    if (hit.type === 'station' || hit.group === undefined || !map.getSource(resortTerrainSource) ||
        (!hit.sourceId && hit.featureId === undefined && !hit.title)) return hit;
    const sourceLayer = hit.type === 'lift' ? 'lifts' : 'runs';
    const filter: FilterSpecification = ['all', ['==', ['get', 'group'], hit.group],
        hit.sourceId ? ['==', ['get', 'sourceId'], hit.sourceId] :
            hit.featureId !== undefined ? ['==', ['id'], hit.featureId] : ['==', titleProperty, hit.title!]];
    const paths = [...hit.paths];
    for (const feature of map.querySourceFeatures(resortTerrainSource, { sourceLayer, filter })) {
        // On legacy archives a name can describe both an alpine and a Nordic route.
        const { use, difficulty, liftType } = feature.properties;
        if (use !== hit.use || difficulty !== hit.difficulty || liftType !== hit.liftType) continue;
        mergePaths(paths, geometryPaths(feature.geometry));
    }
    return { ...hit, paths };
}

export function terrainLine(hit: TerrainHit, view?: MountainView): MountainLine | undefined {
    if (hit.type === 'station' || !hit.paths.length) return;
    const { type, title } = hit;
    const lifts = type === 'lift' && view && view.id === hit.areaId && title
        ? view.lifts.filter(lift => lift.name === title) : [];
    return { name: title ?? (type === 'lift' ? 'Lift' : 'Run'), type,
        paths: lifts.length === 1 ? [lifts[0].path] : hit.paths };
}

export function terrainReport(hit: TerrainHit, mountain?: MountainView, status?: MountainStatus) {
    const { title, type, liftType, use, difficulty } = hit;
    if (mountain && mountain.id !== hit.areaId) {
        mountain = undefined;
        status = undefined;
    }
    let kind = 'Ski run';
    if (type === 'station') kind = 'Lift station';
    else if (type === 'lift') {
        kind = liftType?.replaceAll('_', ' ') ?? 'Lift';
        if (title && mountain && liftType === 'chair_lift') {
            const chairs = mountain.lifts.filter(lift => lift.kind === liftType && lift.name === title);
            if (chairs.length === 1 && chairs[0].seats) kind = chairs[0].seats + '-seat chair';
        }
    } else if (use) kind = runTypes.get(use) ?? kind;
    const observation = title && type !== 'station' ? status?.[type].get(title) : undefined;
    const grade = (use === 'downhill' && observation?.grade?.label) || difficulty;
    const description = grade && grade !== 'other' ? kind + ' · ' + grade : kind;
    const state = observation && terrainStatusLabels[observation.status];
    const reported = observation?.age ? `Last reported ${state?.toLowerCase()}` : state;
    const time = observation?.time ?? (observation?.age ? 'Time unknown' : undefined);
    const label = [title, description, title && status ? reported ?? 'Status unknown' : undefined,
        observation?.source, time].filter(Boolean).join(' · ');
    return { description, reported, source: observation?.source, url: observation?.url, time, label };
}

export function resortTerrainLabel(map: MapLibreMap, point: TooltipPoint, mountain?: MountainView, status?: MountainStatus) {
    const hit = terrainHits(map, point, mountain, { status })[0];
    return hit && terrainReport(hit, mountain, status).label;
}
