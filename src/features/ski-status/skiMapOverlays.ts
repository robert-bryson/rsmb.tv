import type {
    ExpressionSpecification, HillshadeLayerSpecification, Map as MapLibreMap,
    RasterDEMSourceSpecification, RasterLayerSpecification, RasterSourceSpecification, RasterTileSource,
} from '../../maps/maplibre';
import { mountainZoomTransition, resortDetailMinZoom, resortStationMinZoom, resortTerrainMinZoom } from './resortTerrainData';
import { naipDetail, naipImagery } from './usgsImagery';

export const reliefSource = 'ski-terrain-dem';
export const imagerySource = 'ski-resort-imagery';
export const naipDetailSource = 'ski-naip-detail';
export const surfaceSource = 'ski-surface-dem';
export const elevationLayer = 'ski-mountain-elevation';
export const reliefLayer = 'ski-terrain-relief';
export const reliefMinZoom = 4;
const reliefExaggeration: ExpressionSpecification = [
    'interpolate', ['linear'], ['zoom'], reliefMinZoom, 0, 5, 0.08, 6, 0.15, 8, 0.22, 10, 0.29, 13, 0.4,
];

export const snowDepthSource = 'ski-snow-depth-tiles';
export const snowDepthLayer = 'ski-snow-depth';
export const snowDepthMinZoom = 4;
export const snowDepthMaxZoom = resortStationMinZoom + 1;
export type SkiMapOverlaySource = typeof reliefSource | typeof snowDepthSource;
export const snowDepthTileEndpoint = 'https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/export';
export const snowDepthAnalysis = 'https://www.nohrsc.noaa.gov/nsa/';

// Match the NOAA Snow Depth image layer's legend in inches.
export const snowDepthBands = [
    [0.39, 2, '#abc1bf'], [2, 3.9, '#66c1c4'], [3.9, 9.8, '#63a9cb'], [9.8, 20, '#5079c8'],
    [20, 39, '#3c3fc2'], [39, 59, '#5720c3'], [59, 98, '#7d01bb'], [98, 197, '#b404b1'],
    [197, 295, '#a91377'], [295, 394, '#992b50'], [394, 787, '#8b4545'],
] as const;

const reliefTiles: RasterDEMSourceSpecification = {
    type: 'raster-dem', tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
    encoding: 'terrarium', tileSize: 512, minzoom: reliefMinZoom, maxzoom: 12,
    attribution: '<a href="https://mapterhorn.com/attribution/">© Mapterhorn terrain</a>',
};
const relief: HillshadeLayerSpecification = {
    id: reliefLayer, type: 'hillshade', source: reliefSource, minzoom: reliefMinZoom,
    paint: { 'hillshade-exaggeration': 0, 'hillshade-shadow-color': '#09090b', 'hillshade-highlight-color': '#cbd5e1' },
};

function elevationTint([low, high]: [number, number]): ExpressionSpecification {
    // Keep the palette stable while panning and soften the contrast on small hills.
    const mid = (low + high) / 2;
    const span = Math.max(high - low, 220);
    return ['interpolate', ['linear'], ['elevation'],
        mid - 0.54 * span, '#122b3a', mid - 0.38 * span, '#173547', mid - 0.2 * span, '#254656',
        mid + 0.06 * span, '#395666', mid + 0.29 * span, '#536f82', mid + 0.46 * span, '#adc5cf',
        mid + 0.61 * span, '#d9e7e8'];
}

// Fade the shade with the zoom gesture, even when the camera does not stop
// between the footprint and the first detailed tiles.
function reliefStrength(value: number, detailZoom: number, closeOpacity?: number): ExpressionSpecification {
    // The same smoothstep as the camera, evaluated on the renderer's zoom.
    const closeStops = closeOpacity === undefined ? [] : [14, value, 14.5, closeOpacity];
    return ['interpolate', ['cubic-bezier', 1 / 3, 0, 2 / 3, 1], ['zoom'], detailZoom - mountainZoomTransition, 0, detailZoom, value, ...closeStops];
}

function matchesStrength(opacity: unknown, detailZoom: number) {
    return Array.isArray(opacity) && opacity.at(-2) === detailZoom;
}

function syncMountainRelief(map: MapLibreMap, before: string, range: [number, number] | undefined, tilted: boolean, detailZoom: number, exaggeration: number) {
    if (tilted && !map.getSource(surfaceSource)) {
        // Terrain displacement and hillshade need independent tile managers.
        map.addSource(surfaceSource, { ...reliefTiles, tileSize: 256 });
        map.setTerrain({ source: surfaceSource, exaggeration });
    } else if (tilted && (map.getTerrain()?.exaggeration ?? 1) !== exaggeration) {
        map.setTerrain({ source: surfaceSource, exaggeration });
    } else if (!tilted && map.getSource(surfaceSource)) {
        map.setTerrain(null);
        map.removeSource(surfaceSource);
    }
    const tinted = Boolean(map.getLayer(elevationLayer));
    if (tinted && !range) {
        map.removeLayer(elevationLayer);
        map.removeLayer(reliefLayer);
        map.addLayer(relief, before);
    }
    if (!range) return;
    if (tinted) {
        map.setPaintProperty(elevationLayer, 'color-relief-color', elevationTint(range));
        const opacity = map.getPaintProperty(elevationLayer, 'color-relief-opacity');
        if (opacity !== 0 && !matchesStrength(opacity, detailZoom)) {
            map.setPaintProperty(elevationLayer, 'color-relief-opacity', reliefStrength(1, detailZoom));
            map.setPaintProperty(reliefLayer, 'hillshade-exaggeration', reliefStrength(0.42, detailZoom));
        }
        return;
    }
    map.removeLayer(reliefLayer);
    map.addLayer({
        id: elevationLayer, type: 'color-relief', source: reliefSource, minzoom: reliefMinZoom,
        paint: { 'color-relief-color': elevationTint(range), 'color-relief-opacity': 0 },
    }, before);
    map.addLayer({ ...relief, paint: {
        'hillshade-method': 'multidirectional', 'hillshade-exaggeration': 0,
        'hillshade-illumination-direction': [335, 290, 25], 'hillshade-illumination-altitude': [37, 45, 45],
        'hillshade-shadow-color': 'rgba(4,22,38,0.67)', 'hillshade-highlight-color': 'rgba(234,245,255,0.37)',
        'hillshade-accent-color': '#122433',
    } }, before);
}

const snowDepthTiles: RasterSourceSpecification = {
    type: 'raster', tileSize: 256, minzoom: snowDepthMinZoom, maxzoom: 7,
    bounds: [-130.52, 24.1, -62.25, 58.24],
    tiles: [`${snowDepthTileEndpoint}?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:3&f=image`],
    attribution: `<a href="${snowDepthAnalysis}">NOAA / NWS snow depth</a>`,
};

const snowDepthOpacity: ExpressionSpecification = [
    'interpolate', ['linear'], ['zoom'], snowDepthMinZoom, 0, 5, 0.1, 6, 0.26,
    resortTerrainMinZoom - 1, 0.52, resortTerrainMinZoom, 0.52,
    resortDetailMinZoom, 0.16, resortStationMinZoom, 0.02, snowDepthMaxZoom, 0,
];

function syncOverlay(map: MapLibreMap, source: RasterSourceSpecification | RasterDEMSourceSpecification,
    layer: RasterLayerSpecification | HillshadeLayerSpecification, enabled: boolean, before: string) {
    if (!enabled) {
        if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        if (map.getSource(layer.source)) map.removeSource(layer.source);
    } else if (!map.getLayer(layer.id)) {
        map.addSource(layer.source, source);
        map.addLayer(layer, before);
    }
}

export type ImageryTileStatus = 'visible' | 'outside' | 'failed';

// A 404 makes MapLibre look for parent tiles. If all of those are missing,
// the last request can finish without an error event or another idle frame.
export function watchImagery(map: MapLibreMap, source: RasterSourceSpecification, report: (status: ImageryTileStatus) => void) {
    let timer: number;
    let deadline: number;
    function checkViewport() {
        // A stalled tile must not keep the watcher polling or hide usable tiles.
        deadline = performance.now() + 15_000;
        schedule();
    }
    function schedule() {
        window.clearTimeout(timer);
        timer = window.setTimeout(check, 250);
    }
    function check() {
        window.clearTimeout(timer);
        const tiles = map.style?.tileManagers[imagerySource];
        if (!tiles || map.isMoving()) return;
        if (source.bounds && !map.getBounds().intersects(source.bounds)) report('outside');
        else if (tiles.getRenderableIds().length) report('visible');
        else if (!tiles.loaded() && performance.now() < deadline) schedule();
        else report('failed');
    }
    checkViewport();
    map.on('moveend', checkViewport);
    map.on('idle', check);
    return () => {
        window.clearTimeout(timer);
        map.off('idle', check);
        map.off('moveend', checkViewport);
    };
}

interface MountainRelief {
    range?: [number, number];
    tilted?: boolean;
    detailZoom?: number;
    imagery?: RasterSourceSpecification;
    exaggeration?: number;
    photoOpacity?: number;
}

function syncPhotoLayer(map: MapLibreMap, id: string, source: RasterSourceSpecification | undefined, before: string,
    opacity: ExpressionSpecification, duration: number) {
    const current = map.getSource<RasterTileSource>(id);
    // A new date or provider may change the coverage bounds and attribution.
    if (current && current.serialize().tiles?.[0] !== source?.tiles?.[0]) {
        map.removeLayer(id);
        map.removeSource(id);
    }
    if (!source) return;
    if (!map.getLayer(id)) {
        map.addSource(id, source);
        map.addLayer({
            id, type: 'raster', source: id, minzoom: source.minzoom ?? 0,
            paint: { 'raster-opacity': opacity, 'raster-fade-duration': duration, 'raster-saturation': -0.18, 'raster-brightness-max': 0.88 },
        }, before);
    } else if (JSON.stringify(map.getPaintProperty(id, 'raster-opacity')) !== JSON.stringify(opacity)) {
        map.setPaintProperty(id, 'raster-opacity', opacity);
    }
}

export function syncSkiMapOverlays(map: MapLibreMap, before: string, terrain: boolean, snowDepth: boolean, duration: number,
    { range, tilted = false, detailZoom = resortDetailMinZoom, imagery, exaggeration = 1, photoOpacity = 1 }: MountainRelief = {}) {
    const underSnow = map.getLayer(snowDepthLayer) ? snowDepthLayer : before;
    // Leave relief underneath for transparent pixels, scene edges and failed loads.
    const aerial = imagery === naipImagery;
    // At close range two overlaid photos with opacity p have a combined
    // opacity of 1 - (1 - p)^2. Preserve the chosen mix with the relief.
    const closeOpacity = 1 - Math.sqrt(1 - photoOpacity);
    const opacity = reliefStrength(photoOpacity, detailZoom, aerial ? closeOpacity : undefined);
    syncPhotoLayer(map, imagerySource, imagery, underSnow, opacity, 0);
    syncPhotoLayer(map, naipDetailSource, aerial ? naipDetail : undefined, underSnow,
        ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, closeOpacity], duration);
    const underImagery = imagery ? imagerySource : underSnow;
    if (!terrain && map.getLayer(elevationLayer)) map.removeLayer(elevationLayer);
    syncOverlay(map, reliefTiles, relief, terrain, underImagery);
    syncMountainRelief(map, underImagery, terrain ? range : undefined, tilted, detailZoom, exaggeration);
    syncOverlay(map, snowDepthTiles, {
        id: snowDepthLayer, type: 'raster', source: snowDepthSource, minzoom: snowDepthMinZoom, maxzoom: snowDepthMaxZoom,
        paint: {
            'raster-opacity': 0,
            'raster-resampling': 'nearest',
            'raster-fade-duration': duration,
        },
    }, snowDepth, before);
    if (snowDepth && map.getPaintProperty(snowDepthLayer, 'raster-fade-duration') !== duration) {
        map.setPaintProperty(snowDepthLayer, 'raster-fade-duration', duration);
    }
}

export function revealSkiMapOverlay(map: MapLibreMap, source: SkiMapOverlaySource, duration: number, detailZoom = resortDetailMinZoom) {
    const tinted = source === reliefSource && map.getLayer(elevationLayer);
    const [layer, property, value] = source === reliefSource
        ? [reliefLayer, 'hillshade-exaggeration', reliefExaggeration] as const
        : [snowDepthLayer, 'raster-opacity', snowDepthOpacity] as const;
    if (!map.getLayer(layer) || map.getPaintProperty(layer, property) !== 0) return;
    // Reveal the initial viewport together once the visible tiles have loaded.
    // 3D caches the first painted frame on the terrain mesh. A fade can
    // leave it showing transparent tiles until the camera moves again.
    const fade = tinted && map.getTerrain() ? 0 : duration;
    if (tinted) {
        map.setPaintProperty(elevationLayer, 'color-relief-opacity-transition', { duration: fade });
        map.setPaintProperty(elevationLayer, 'color-relief-opacity', reliefStrength(1, detailZoom));
    }
    map.setPaintProperty(layer, `${property}-transition`, { duration: fade });
    map.setPaintProperty(layer, property, tinted ? reliefStrength(0.42, detailZoom) : value);
}
