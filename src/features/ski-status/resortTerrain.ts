import manifest from '../../../projects/ski-status/data/resort-terrain.json';
import type { CircleLayerSpecification, ExpressionSpecification, FillLayerSpecification, FilterSpecification, LineLayerSpecification, Map as MapLibreMap } from '../../maps/maplibre';
import { pmtilesSourceUrl } from '../../maps/pmtiles';
import { distanceSquared, type TooltipPoint } from '../../maps/screenGeometry';
import { skiAreaMapPoint, type SkiArea } from './catalog';
import { terrainStatusLabels } from './conditions';
import type { FeatureStatus, MountainStatus } from './mountainStatus';
import type { MountainView } from './mountainView';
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
        type: 'FeatureCollection', features: lines.map(({ path, ...properties }) => ({
            type: 'Feature', properties,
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
            type: 'vector', url: pmtilesSourceUrl(skiTerrainArchiveUrl, reload), minzoom: manifest.minZoom, maxzoom: manifest.maxZoom,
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

export function resortTerrainLabel(map: MapLibreMap, point: TooltipPoint, mountain?: MountainView, status?: MountainStatus) {
    const overview = map.getZoom() < resortDetailMinZoom;
    if (!map.getSource(overview ? overviewSource : resortTerrainSource)) return;
    const layers = overview ? [overviewSource] : [liftLayer, runLayer, runFillLayer];
    if (!overview && !mountain) layers.unshift(stationLayer);
    const inspectable = layers.filter(id => map.getLayer(id));
    if (!inspectable.length) return;
    const [feature] = map.queryRenderedFeatures([
        [point.x - 3, point.y - 3], [point.x + 3, point.y + 3],
    ], { layers: inspectable });
    if (!feature) return;
    const { name, ref, liftType, use, difficulty, group }: Record<string, unknown> = feature.properties;
    if (mountain && !overview && (typeof group !== 'number' || !areaTerrainGroups(mountain.id).includes(group))) {
        mountain = undefined;
        status = undefined;
    }
    const title = typeof name === 'string' ? name : typeof ref === 'string' || typeof ref === 'number' ? String(ref) : undefined;
    const isLift = feature.layer.id === liftLayer || (feature.layer.id === overviewSource && typeof liftType === 'string');
    let kind = 'Ski run';
    if (feature.layer.id === stationLayer) kind = 'Lift station';
    else if (isLift) {
        kind = typeof liftType === 'string' ? liftType.replaceAll('_', ' ') : 'Lift';
        if (title && mountain && liftType === 'chair_lift') {
            const chairs = mountain.lifts.filter(lift => lift.kind === liftType && lift.name === title);
            if (chairs.length === 1 && chairs[0].seats) kind = chairs[0].seats + '-seat chair';
        }
    }
    else if (typeof use === 'string') kind = runTypes.get(use) ?? kind;
    const type = isLift || feature.layer.id === stationLayer ? 'lift' : 'trail';
    const observation = title ? status?.[type].get(title) : undefined;
    const grade = (use === 'downhill' && observation?.grade?.label) || difficulty;
    const description = typeof grade === 'string' && grade !== 'other' ? kind + ' · ' + grade : kind;
    if (!title) return description;
    const label = `${title} · ${description}`;
    if (!status) return label;
    if (!observation) return label + ' · Status unknown';
    const state = terrainStatusLabels[observation.status];
    const reported = observation.age ? `Last reported ${state.toLowerCase()}` : state;
    const time = observation.time ?? (observation.age ? 'Time unknown' : undefined);
    return [label, reported, observation.source, time].filter(Boolean).join(' · ');
}
