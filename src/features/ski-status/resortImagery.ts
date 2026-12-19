import { z } from 'zod';
import { readResponseBytes } from '../../../shared/readResponseBytes';
import type { RasterSourceSpecification } from '../../maps/maplibre';
import type { SkiArea } from './catalog';

export type ImageryMode = 'terrain' | 'naip' | 'mapterhorn' | 'esri' | 'sentinel-2';

export function readImageryMode(value: string | null): ImageryMode {
    return value === 'naip' || value === 'mapterhorn' || value === 'esri' || value === 'sentinel-2' ? value : 'terrain';
}

export const mapterhornImagery: RasterSourceSpecification = {
    type: 'raster', tileSize: 512, maxzoom: 13,
    tiles: ['https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp'],
    attribution: '<a href="https://mapterhorn.com/attribution/">© Mapterhorn imagery</a>',
};

const arcgisKey = import.meta.env.VITE_ARCGIS_API_KEY?.trim();
export const esriCredits = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';
export const esriImagery: RasterSourceSpecification | undefined = arcgisKey ? {
    type: 'raster', tileSize: 256, maxzoom: 19,
    tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(arcgisKey)}`],
    attribution: `<a href="https://www.esri.com/">Powered by Esri</a> · ${esriCredits}`,
} : undefined;

const planetaryComputer = 'https://planetarycomputer.microsoft.com/api';
const collection = 'sentinel-2-l2a';
const maxCloud = 20;
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
const item = z.object({
    id: z.string().max(128).regex(/^S2[A-Z]_MSIL2A_[A-Z0-9_]+$/),
    bbox: z.tuple([longitude, latitude, longitude, latitude])
        .refine(([west, south, east, north]) => west < east && south < north),
    properties: z.object({
        datetime: z.iso.datetime(),
        'eo:cloud_cover': z.number().min(0).max(maxCloud),
        's2:nodata_pixel_percentage': z.number().min(0).lt(100).optional(),
    }),
});
export interface SentinelCapture {
    id: string;
    bounds: [number, number, number, number];
    datetime: string;
    date: string;
    cloud: number;
}

// A scene covers roughly 110 km. Keep one item per local day, preferring
// overlap well inside the scene so its edge doesn't split the mountain.
export function sentinelCaptures(data: unknown, location: SkiArea['location']): SentinelCapture[] {
    const [lon, lat] = location.coordinates;
    const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: location.timeZone ?? 'UTC' });
    const scenes = new Map<string, SentinelCapture & { margin: number }>();
    for (const feature of z.object({ features: z.array(z.unknown()) }).parse(data).features) {
        const result = item.safeParse(feature);
        if (!result.success) continue;
        const { id, bbox, properties } = result.data;
        const [west, south, east, north] = bbox;
        const margin = Math.min(lon - west, east - lon, lat - south, north - lat, 0.1);
        if (margin < 0) continue;
        const datetime = properties.datetime;
        const date = dates.format(new Date(datetime));
        const cloud = properties['eo:cloud_cover'];
        const previous = scenes.get(date);
        if (!previous || margin > previous.margin || (margin === previous.margin && cloud < previous.cloud)) {
            scenes.set(date, { id, bounds: bbox, datetime, date, cloud, margin });
        }
    }
    return [...scenes.values()].sort((a, b) => Date.parse(b.datetime) - Date.parse(a.datetime));
}

export async function findSentinelCaptures(location: SkiArea['location'], signal: AbortSignal) {
    const [lon, lat] = location.coordinates;
    const end = new Date();
    const start = new Date(end);
    start.setUTCFullYear(end.getUTCFullYear() - 1);
    const query = new URLSearchParams({
        collections: collection, bbox: [lon - 0.001, lat - 0.001, lon + 0.001, lat + 0.001].join(','),
        datetime: `${start.toISOString()}/${end.toISOString()}`, limit: '500',
        query: JSON.stringify({ 'eo:cloud_cover': { lte: maxCloud } }),
        fields: 'id,bbox,properties.datetime,properties.eo:cloud_cover,properties.s2:nodata_pixel_percentage,-links',
    });
    const response = await fetch(`${planetaryComputer}/stac/v1/search?${query}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), credentials: 'omit', redirect: 'error',
    });
    const bytes = await readResponseBytes(response, 512 * 1024, 'Sentinel-2 search');
    return sentinelCaptures(JSON.parse(new TextDecoder().decode(bytes)), location);
}

export function sentinelImagery(capture: SentinelCapture): RasterSourceSpecification {
    // Stretch the original visible bands to retain detail in bright snow.
    const tile = `${planetaryComputer}/data/v1/item/tiles/WebMercatorQuad/{z}/{x}/{y}@2x.png`;
    return {
        type: 'raster', tileSize: 512, maxzoom: 13, bounds: capture.bounds,
        tiles: [`${tile}?collection=${collection}&item=${capture.id}&assets=B04&assets=B03&assets=B02&rescale=1000,10000&color_formula=Gamma%20RGB%202`],
        attribution: `<a href="https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a">Contains modified Copernicus Sentinel data ${capture.datetime.slice(0, 4)}</a>`,
    };
}
