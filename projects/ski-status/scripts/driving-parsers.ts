import { z } from 'zod';
import { cameraListImage, drivingLine, drivingPoint, drivingTimeZone, isCotripImageUrl, isDriveBcImageUrl, isTripCheckImageUrl,
    normalizeCameraRoad, normalizeDrivingDirection, normalizeDrivingRoad, publicCameraImage,
    type DrivingBulletin, type DrivingCamera, type DrivingPoint, type DrivingProvider } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { bigWhiteSites } from '../../../shared/skiBigWhiteCameras.ts';
import { skapingId, skapingImage } from '../../../shared/skiSkapingCameras.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { conditionsXmlRoot } from './conditions-xml.ts';

const source = drivingProviderSources;

// Publish only the frame numbers, never arbitrary gallery URLs or image bytes.
export function bigWhiteFrames(html: string) {
    const frames: Record<string, string> = {};
    for (const panel of html.matchAll(/<article\b[^>]*\babout="\/mountain-conditions\/webcams\/([\w-]+)"[^>]*>([\s\S]*?)<\/article>/gi)) {
        const stem = bigWhiteSites.get(panel[1]);
        const file = /href="https?:\/\/(?:www|m)\.bigwhite\.com\/sites\/default\/files\/([a-z0-9]+)_(\d{1,10})\.jpg"/.exec(panel[2]);
        if (stem && file?.[1] === stem) frames[stem] = file[2];
    }
    return frames;
}
// Reconstruct the entire URL before publishing a frame. A dated picture
// from a different lens, gallery or host must never pass this check.
function skapingCapture(id: string, image: string, size: 'mini' | 'large') {
    const match = /\/(\d{4}\/\d{2}\/\d{2})\/(?:mini|large)\/(\d{2}-\d{2})\.jpg$/.exec(image);
    if (!match) return;
    const frame = match[1] + '/' + match[2];
    if (skapingImage(id, frame, size) === image) return frame;
}

export function skapingFrames(gallery: string, html: string) {
    const galleryId = skapingId(gallery);
    if (!galleryId) return;
    // Mont Édouard has a single photo, so there is no Explore menu.
    if (galleryId === 'edouard-base') {
        const photo = /<meta property="og:image"\s+content="([^"]+)"/.exec(html)?.[1];
        const frame = photo && skapingCapture(galleryId, photo, 'large');
        if (frame) return { [galleryId]: frame };
        return;
    }
    const prefix = gallery.slice(0, gallery.lastIndexOf('/') + 1);
    const data = /"explore":\{"data":(\[[^\]]*\]),"enable":true/.exec(html)?.[1];
    if (!data) return;
    const frames: Record<string, string> = {};
    const sites = z.array(z.object({ povs: z.record(z.string(), z.unknown()) })).parse(JSON.parse(data));
    const active = z.object({ is_online: z.literal(true), player_url: z.string(), last_media: z.string() });
    for (const site of sites) for (const view of Object.values(site.povs)) {
        const lens = active.safeParse(view);
        if (!lens.success) continue;
        if (!lens.data.player_url.startsWith(prefix)) continue;
        const id = skapingId(lens.data.player_url.replace(/\/$/, ''));
        const frame = id && skapingCapture(id, lens.data.last_media, 'mini');
        if (id && frame) frames[id] = frame;
    }
    if (Object.keys(frames).length) return frames;
}

const highwayPattern = /\b(?:I|US|SR|Interstate|State Route)[ -]*\d+[A-Z]?\b/i;
const idValue = z.union([z.number().int().nonnegative(), z.string().trim().min(1).max(130)]);
type Region = [west: number, south: number, east: number, north: number];
const windows: Partial<Record<DrivingProvider, Region[]>> = {
    wsdot: [[-121.95, 47.27, -121.13, 47.55], [-121.68, 47.57, -120.65, 47.96]],
    drivebc: [[-123.39, 49.36, -122.80, 50.20]],
    udot: [[-111.85, 40.52, -111.53, 40.69]],
    caltrans: [[-120.64, 39.07, -120.01, 39.48]],
};
const roads: Partial<Record<DrivingProvider, string[]>> = {
    wsdot: ['I 90', 'US 2', 'SR 906'], drivebc: ['SR 99'], udot: ['SR 190', 'SR 210'],
    caltrans: ['I 80', 'SR 89'],
};
function inside(region: Region, [lon, lat]: DrivingPoint) {
    const [west, south, east, north] = region;
    return lon >= west && lon <= east && lat >= south && lat <= north;
}

function inRegion(provider: DrivingProvider, road: string, point: DrivingPoint) {
    return roads[provider]?.includes(normalizeDrivingRoad(road))
        && windows[provider]?.some(region => inside(region, point));
}

// Inventories cover additional approaches. Never use these bounds to associate
// a closure, a chain control or a pass report with a ski trip.
const cameraCorridors: Partial<Record<DrivingProvider, [Region, string[]][]>> = {
    sd511: [
        [[-104.1, 43.35, -102, 44.8], ['I 90', 'US 85', 'US 16', 'US 16A', 'US 16B', 'US 18', 'SR 79']],
    ],
    drivenc: [
        [[-84.36, 35.1, -81.2, 36.55], ['SR 105', 'US 321', 'US 421', 'I 40', 'I 26', 'US 74']],
    ],
    manitoba511: [
        [[-101.75, 49.8, -98, 51.1], ['SR 1', 'SR 5', 'SR 10', 'SR 16', 'SR 83']],
    ],
    ontario511: [
        [[-81.15, 43.92, -79, 45.65], ['SR 10', 'SR 11', 'SR 12', 'SR 26', 'SR 60', 'SR 118', 'SR 400']],
        [[-94.8, 46.2, -79, 50.5], ['SR 11', 'SR 17', 'SR 61', 'SR 101', 'SR 129', 'SR 527']],
        [[-77.5, 45.05, -76, 45.9], ['SR 17', 'SR 41', 'SR 417']],
    ],
    '511wi': [
        [[-91.49, 43.26, -89, 45.48], ['I 39', 'I 90', 'I 94', 'US 12', 'US 51', 'US 53', 'SR 29', 'SR 113']],
        [[-88.72, 42.85, -87.94, 44.15], ['I 41', 'I 43', 'I 94', 'US 45', 'SR 60']],
        [[-92.92, 44.8, -91.49, 45.49], ['I 94', 'US 53', 'US 63', 'SR 35']],
    ],
    '511pa': [
        [[-79.92, 39.85, -77.97, 40.7], ['I 76', 'I 99', 'US 22', 'US 30', 'US 219', 'US 220', 'SR 31']],
        [[-76.1, 40.55, -74.95, 41.9], ['I 80', 'I 81', 'I 84', 'I 380', 'I 476', 'US 209', 'SR 33', 'SR 309']],
        [[-77.97, 39.78, -76.68, 40.4], ['I 76', 'I 81', 'US 15', 'US 30']],
    ],
    '511ny': [
        [[-74.6, 41.66, -73.47, 44.93], ['I 87', 'I 90', 'US 9', 'SR 9N', 'SR 23', 'SR 28', 'SR 73', 'SR 86', 'SR 17']],
        [[-76.55, 42.15, -75.58, 44.09], ['I 81', 'I 90', 'US 11', 'SR 13', 'SR 17']],
        [[-79.54, 42, -77.13, 42.96], ['I 86', 'I 90', 'I 390', 'US 219', 'SR 16', 'SR 240', 'SR 400']],
    ],
    '511mn': [
        [[-93, 46.2, -89.45, 48.05], ['I 35', 'US 2', 'US 53', 'US 169', 'SR 61']],
        [[-94.44, 44.1, -92.16, 45.07], ['I 35', 'I 35E', 'I 35W', 'I 94', 'US 52', 'US 61', 'US 169', 'SR 13', 'SR 60', 'SR 77']],
        [[-96.15, 45.19, -93.6, 47.02], ['I 94', 'US 10', 'US 59', 'SR 15']],
    ],
    itd: [
        [[-117.05, 46.1, -114.25, 49], ['I 90', 'US 2', 'US 12', 'US 95', 'SR 11', 'SR 41', 'SR 57', 'SR 200']],
        [[-117.04, 43.55, -115.37, 46.41], ['US 95', 'SR 21', 'SR 55']],
        [[-115.6, 43, -113.4, 45.75], ['US 20', 'US 93', 'SR 21', 'SR 75']],
        [[-112.91, 42, -111, 44.75], ['I 15', 'US 20', 'US 26', 'US 89', 'US 91', 'SR 31', 'SR 33']],
    ],
    alberta511: [
        [[-120, 49, -113.6, 54], ['SR 1', 'SR 1A', 'SR 3', 'SR 6', 'SR 11', 'SR 16', 'SR 22', 'SR 40', 'SR 93', 'MT NORQUAY ROAD']],
    ],
    newengland511: [
        [[-73.45, 42.72, -71.5, 45.05], ['I 89', 'I 91', 'I 93', 'US 2', 'US 4', 'US 5', 'US 7', 'US 302', 'SR 9', 'SR 11',
            'SR 14', 'SR 17', 'SR 58', 'SR 100', 'SR 103', 'SR 105', 'SR 108', 'SR 114', 'SR 125', 'SR 242']],
        [[-72.45, 43.23, -69.5, 45.55], ['I 89', 'I 91', 'I 93', 'US 2', 'US 3', 'US 4', 'US 302',
            'SR 4', 'SR 16', 'SR 26', 'SR 27', 'SR 106', 'SR 112', 'SR 115', 'SR 120']],
    ],
    az511: [
        [[-112.65, 34.15, -109.15, 35.75], ['I 17', 'I 40', 'US 60', 'US 89', 'US 180', 'SR 87', 'SR 89A', 'SR 260', 'SR 377']],
    ],
    nvroads: [[[-120.01, 38.82, -119.62, 39.5], ['SR 28', 'SR 207', 'SR 431', 'US 50']]],
    udot: [
        [[-111.88, 40.36, -111.29, 40.84], ['SR 92', 'SR 190', 'SR 210', 'SR 224', 'SR 248', 'I 80', 'US 40', 'US 189']],
        [[-111.98, 41.13, -111.64, 41.4], ['SR 39', 'SR 158', 'SR 167']],
        [[-112.03, 41.48, -111.35, 42], ['US 89']],
        [[-113, 37.5, -112.45, 38.45], ['SR 14', 'SR 143']],
    ],
    cotrip: [
        [[-108.9, 37, -105.15, 40.99], ['I 70', 'US 6', 'US 24', 'US 34', 'US 40', 'US 50', 'US 160', 'US 285', 'US 550',
            'SR 9', 'SR 14', 'SR 17', 'SR 62', 'SR 65', 'SR 72', 'SR 82', 'SR 91', 'SR 119', 'SR 133', 'SR 135', 'SR 145', 'SR 149']],
    ],
    tripcheck: [
        [[-122.35, 45.05, -121.35, 45.77], ['US 26', 'SR 35', 'I 84']],
        [[-122.56, 43.38, -121.05, 45.06], ['US 20', 'US 26', 'US 97', 'SR 22', 'SR 58', 'SR 126', 'SR 372']],
        [[-122.90, 41.99, -121.55, 43.4], ['I 5', 'SR 62', 'SR 66', 'SR 138', 'SR 140', 'US 97']],
        [[-118.85, 44.55, -117.05, 45.96], ['I 84', 'SR 82', 'SR 204', 'US 30']],
    ],
    wsdot: [
        [[-122.02, 47.04, -120.22, 48.03], ['I 90', 'US 2', 'US 97', 'SR 906']],
        [[-122.29, 46.46, -120.61, 47.26], ['US 12', 'SR 410']],
        [[-122.5, 48.72, -121.63, 49], ['SR 542']],
        [[-120.52, 48.12, -117.45, 48.85], ['SR 20']],
        [[-118.04, 47.61, -117.04, 48.6], ['US 2', 'US 395', 'SR 206']],
    ],
    drivebc: [
        [[-123.36, 49.29, -122.58, 50.54], ['SR 1', 'SR 99']],
        [[-122.47, 49.08, -121.26, 49.59], ['SR 1', 'SR 7', 'SR 11']],
        [[-121.59, 48.98, -114.01, 51.75], ['SR 1', 'SR 3', 'SR 3A', 'SR 3B', 'SR 5', 'SR 5A', 'SR 6',
            'SR 23', 'SR 31', 'SR 33', 'SR 43', 'SR 93', 'SR 95', 'SR 95A', 'SR 97', 'SR 97A', 'SR 97C', 'TOBY CREEK ROAD']],
        [[-127.34, 49.43, -124.74, 50.64], ['SR 19', 'SR 19A']],
        [[-129.37, 51.75, -122.11, 55.66], ['SR 16', 'SR 27', 'SR 97']],
    ],
    caltrans: [
        [[-122.7, 40.55, -121.75, 42], ['I 5', 'US 97', 'SR 89']],
        [[-121.15, 38.61, -119.86, 39.55], ['I 80', 'US 50', 'SR 28', 'SR 89', 'SR 267']],
        [[-119.8, 36.8, -119, 37.6], ['SR 41', 'SR 168']],
        [[-120.85, 37.7, -119.55, 37.94], ['SR 120']],
        [[-120.72, 37.94, -119.95, 38.73], ['SR 4', 'SR 88', 'SR 108']],
        [[-119.62, 37.3, -118.38, 38.59], ['SR 203', 'US 395']],
        [[-117.73, 34.16, -116.75, 34.49], ['I 15', 'SR 2', 'SR 18', 'SR 38', 'SR 138', 'SR 330']],
    ],
};

export function inCameraRegion(provider: DrivingProvider, road: string, point: DrivingPoint) {
    const normalized = normalizeCameraRoad(road);
    return inRegion(provider, road, point)
        || cameraCorridors[provider]?.some(([bounds, routes]) => routes.includes(normalized) && inside(bounds, point));
}

function pointOnLineInRegion(provider: DrivingProvider, road: string, points: DrivingPoint[]) {
    if (!roads[provider]?.includes(normalizeDrivingRoad(road))) return;
    for (const region of windows[provider] ?? []) {
        const vertex = points.find(point => inside(region, point));
        if (vertex) return vertex;
        for (let index = 1; index < points.length; index++) {
            const [lon, lat] = points[index - 1];
            const dx = points[index][0] - lon;
            const dy = points[index][1] - lat;
            const [west, south, east, north] = region;
            // Intersect the reported edge with the window borders when both vertices are outside.
            const crossings = [dx && (west - lon) / dx, dx && (east - lon) / dx,
                dy && (south - lat) / dy, dy && (north - lat) / dy];
            for (const fraction of crossings) {
                const candidate: DrivingPoint = [lon + fraction * dx, lat + fraction * dy];
                if (fraction > 0 && fraction < 1 && inside(region, candidate)) return candidate;
            }
        }
    }
}

function point(input: unknown) {
    const result = drivingPoint.safeParse(input);
    return result.success ? result.data : undefined;
}

function clean(value: string) {
    return value.replace(/<(?:br\s*\/?|\/div|\/p|\/li)>/gi, '\n').replace(/<[^>]*>/g, '')
        .replace(/&(?:amp|nbsp|quot|apos|deg|lt|gt|#39);/gi, entity => ({
            '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&apos;': "'", '&deg;': '°', '&lt;': '<', '&gt;': '>', '&#39;': "'",
        })[entity.toLowerCase()] ?? entity)
        .split('\n').map(line => line.trim()).filter(Boolean).join('\n').slice(0, 6_000);
}

function timestamp(value: unknown) {
    if (!isoTime.safeParse(value).success) return;
    const date = new Date(value as string);
    if (Number.isFinite(+date)) return date.toISOString();
}

export function drivingLocalTime(value: string, zone: string) {
    const explicit = timestamp(value);
    if (explicit) return explicit;
    const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)
        ? value.padEnd(19, ':00') : undefined;
    if (!local) return;
    const utc = Date.parse(`${local}Z`);
    if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 19) !== local) return;
    const formatter = (timeZone: string) => new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const regional = formatter(zone);
    const current = drivingTimeZone(zone, utc + 86_400_000);
    const fixed = current === zone ? regional : formatter(current);
    const shown = (instant: number) => (drivingTimeZone(zone, instant) === zone ? regional : fixed).format(instant).replace(' ', 'T');
    // Test offsets on both sides of the date so skipped and repeated local times have no inferred timestamp.
    const day = 86_400_000;
    const offsets = new Set([utc - day, utc + day].map(instant => Date.parse(`${shown(instant)}Z`) - instant));
    const candidates = [...offsets].map(offset => utc - offset).filter(instant => shown(instant) === local);
    if (candidates.length === 1) return new Date(candidates[0]).toISOString();
}

function placemarks(xml: string, allowIncomplete = false) {
    const root = conditionsXmlRoot(xml.replace(/^\uFEFF/, ''), 'WSDOT');
    if (root?.localName !== 'kml' || !root.getElementsByTagNameNS('*', 'Document').length) throw Error('Expected a WSDOT KML document');
    return Array.from(root.getElementsByTagNameNS('*', 'Placemark')).flatMap(marker => {
        const name = marker.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim();
        const rawId = marker.getAttribute('id')?.match(/^ID (\d+)$/)?.[1];
        const location = marker.getElementsByTagNameNS('*', 'Point')[0]?.getElementsByTagNameNS('*', 'coordinates')[0];
        const locationText = location?.textContent?.trim();
        const coordinates = locationText && point(locationText.split(',').slice(0, 2).map(value => value.trim() ? Number(value) : NaN));
        const description = marker.getElementsByTagNameNS('*', 'description')[0]?.textContent ?? '';
        if (rawId && name && coordinates) return [{ id: rawId, name, point: coordinates, description }];
        if (allowIncomplete) return [];
        throw Error('WSDOT report is missing a valid placemark ID, name, or point');
    });
}

export function wsdotAlerts(xml: string): DrivingBulletin[] {
    return placemarks(xml).flatMap(({ id, name, point, description }) => {
        const road = highwayPattern.exec(name)?.[0];
        if (!road || !inRegion('wsdot', road, point)) return [];
        const direction = normalizeDrivingDirection(/\b(both directions|northbound|southbound|eastbound|westbound)\b/i.exec(name)?.[0]);
        return [{ id: `alert-${id}`, road, point, direction, kind: 'condition', title: clean(name),
            description: clean(description) || undefined, source: source.wsdot, advisory: true }];
    });
}

export function wsdotPasses(xml: string): DrivingBulletin[] {
    const passes: Record<string, { slug: string; name: string; road: string }> = {
        '11': { slug: 'snoqualmie', name: 'Snoqualmie Pass', road: 'I-90' },
        '10': { slug: 'stevens', name: 'Stevens Pass', road: 'US 2' },
    };
    return placemarks(xml).flatMap(({ id, name, point, description }) => {
        const pass = passes[id];
        if (!pass || !name.startsWith(pass.name)) return [];
        const value = clean(description);
        const match = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)\b/i.exec(value);
        let observedAt: string | undefined;
        if (match && Number(match[4]) >= 1 && Number(match[4]) <= 12) {
            const [, month, day, year, hour, minute, half] = match;
            const localHour = Number(hour) % 12 + (half.toUpperCase() === 'PM' ? 12 : 0);
            observedAt = drivingLocalTime(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${String(localHour).padStart(2, '0')}:${minute}`, 'America/Los_Angeles');
        }
        return [{ id: `pass-${pass.slug}-conditions`, road: pass.road, point, direction: 'both', kind: 'condition',
            title: pass.name, description: value.split('\n').slice(match ? 2 : 1).join('\n') || undefined,
            observedAt, source: `https://wsdot.com/travel/real-time/mountainpasses/${pass.name.split(' ')[0]}` }];
    });
}

function agencyLink(value: string | undefined, host: string, fallback: string) {
    if (!value?.trim()) return fallback;
    const origin = `https://${host}`;
    try {
        const url = new URL(value, origin);
        if (url.origin === origin && !url.username && !url.password) return url.href;
    } catch { /* The agency page is still available. */ }
    return fallback;
}

export function cameraDirection(value?: string | null) {
    const direction = value?.trim().toLowerCase().replace(/[. -]/g, '');
    switch (direction) {
        case 'ne': case 'northeast': return 'northeast';
        case 'nw': case 'northwest': return 'northwest';
        case 'se': case 'southeast': return 'southeast';
        case 'sw': case 'southwest': return 'southwest';
    }
    const cardinal = normalizeDrivingDirection(direction);
    return cardinal === 'both' ? undefined : cardinal;
}

export function describedView(description?: string) {
    return cameraDirection(/\b(?:look(?:ing)?|facing|view)\s+([a-z.]+(?:[ -](?:east|west))?)/i.exec(description ?? '')?.[1]);
}

const publicFeatures = z.object({ features: z.array(z.unknown()).min(1) });
const sdStation = z.object({
    id: z.string(), geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({ name: z.string().trim().min(1), route: z.string(), cameras: z.array(z.unknown()) }),
});
const sdLens = z.object({ id: z.string(), name: z.string(), image: z.string() });

export function southDakotaCameras(input: unknown): DrivingCamera[] {
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const station = sdStation.safeParse(feature);
        if (!station.success) return [];
        const { id: site, geometry: { coordinates: point }, properties: { route: road, name, cameras } } = station.data;
        if (!inCameraRegion('sd511', road, point)) return [];
        return cameras.flatMap<DrivingCamera>(value => {
            const lens = sdLens.safeParse(value);
            if (!lens.success) return [];
            const { id: number, name: label, image } = lens.data;
            const id = site + '-' + number;
            // Offline lenses share a placeholder instead of their own latest.jpg.
            if (publicCameraImage('sd511', id) !== image) return [];
            const detail = /zoom/i.test(label) ? ' · zoom ' + number : /surface|illuminator/i.test(label) ? ' · road surface' : '';
            return [{ id, name: name + detail, point, road, image, source: source.sd511, view: describedView(label) }];
        });
    });
    if (!entries.length) throw Error('No SD511 cameras on Black Hills approaches');
    return entries;
}

const cameraFeature = z.object({
    geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({
        id: idValue, name: z.string().trim().min(1), public: z.literal(true), route: z.string(),
        cameraOwner: z.string(), views: z.array(z.unknown()),
    }),
});
const publicView = z.object({
    name: z.string(), broken: z.literal(false), type: z.enum(['STILL_IMAGE', 'WMP']),
    url: z.string().optional(), videoPreviewUrl: z.string().optional(),
});
const coloradoView = publicView.extend({ imageTimestamp: z.number().int().positive().max(8640000000000000) });

const cameraOwners = { '511ny': ['NYSDOT'], '511mn': ['Iris'], cotrip: ['Colorado DOT', 'CDOT Cellular'] };

function agencyMapCameras(provider: keyof typeof cameraOwners, input: unknown): DrivingCamera[] {
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const site = cameraFeature.safeParse(feature);
        if (!site.success || !cameraOwners[provider].includes(site.data.properties.cameraOwner)) return [];
        const { geometry: { coordinates: point }, properties: { id, route: road, name, views } } = site.data;
        if (!inCameraRegion(provider, road, point)) return [];
        return views.flatMap<DrivingCamera>(value => {
            const result = (provider === 'cotrip' ? coloradoView : publicView).safeParse(value);
            if (!result.success) return [];
            const row = result.data;
            const image = row.type === 'STILL_IMAGE' ? row.url : row.videoPreviewUrl;
            if (!image) return [];
            const key = id + '-' + image.split('/').at(-1);
            const camera = { id: key, name, point, road, image, source: source[provider] };
            if (provider !== 'cotrip') {
                if (publicCameraImage(provider, key) !== image) return [];
                return [{ ...camera, view: describedView(row.name) ?? (row.name !== name ? clean(row.name) : undefined) }];
            }
            if (!('imageTimestamp' in row) || typeof row.imageTimestamp !== 'number' || !isCotripImageUrl(image)) return [];
            // A site name's WB/EB suffix describes a carriageway, not the lens.
            const label = clean(row.name);
            const direction = /^(?:looking )?((?:north|south)(?:east|west)?|east|west)$/i.exec(label);
            const view = direction ? cameraDirection(direction[1]) : label === name ? undefined : label;
            return [{ ...camera, view, imageUpdatedAt: new Date(row.imageTimestamp).toISOString(), credit: 'Camera courtesy of CDOT' }];
        });
    });
    if (!entries.length) throw Error('No ' + provider + ' cameras on ski approaches');
    return entries;
}

export function publicMapCameras(provider: '511ny' | '511mn', input: unknown) {
    return agencyMapCameras(provider, input);
}

export function cotripCameras(input: unknown) {
    return agencyMapCameras('cotrip', input);
}

const oregonCamera = z.object({ attributes: z.object({
    publishedImageId: z.number().int().positive(), filename: z.string(), latitude: z.number(), longitude: z.number(),
    route: z.string().trim(), title: z.string().trim().min(1),
}) });

export function tripCheckCameras(input: unknown): DrivingCamera[] {
    // TripCheck serves this map layer as JSON despite its .js extension.
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const parsed = oregonCamera.safeParse(feature);
        if (!parsed.success) return [];
        const { attributes: { publishedImageId, filename, latitude, longitude, route, title } } = parsed.data;
        const id = String(publishedImageId);
        // The two Century Drive views by Mt. Bachelor are listed under CITY.
        const century = (id === '3545' || id === '3557') && title === 'Century Drive at MP 21.11';
        const road = century ? 'OR 372' : route.toUpperCase().replace(/^(US|OR)(\d)/, '$1 $2');
        const location: DrivingPoint = [longitude, latitude];
        if (!inCameraRegion('tripcheck', road, location)) return [];
        const image = 'https://www.tripcheck.com/roadcams/cams/' + encodeURIComponent(filename);
        if (!isTripCheckImageUrl(id, image)) return [];
        // Use explicit compass suffixes. NB/SB and ramp labels describe traffic.
        const view = describedView(title) ?? cameraDirection(/ (N|NE|E|SE|S|SW|W|NW)_pid/.exec(filename)?.[1]);
        return [{ id, name: title, road, point: location, source: 'https://www.tripcheck.com/DynamicReports/Report/Cameras',
            image, view, credit: 'Camera courtesy of ODOT' }];
    });
    if (!entries.length) throw Error('No TripCheck cameras found on mountain approaches');
    return entries;
}

// Camera Direction on https://wsdot.com/travel/real-time/cameras/road/ (2026-12-18).
// KML omits these fields. Match only reviewed camera IDs, never traffic lanes.
const wsdotViews: Readonly<Partial<Record<string, string>>> = {
    // US 2, Monroe through Stevens Pass to Wenatchee
    5000: 'south', 5001: 'south', 5002: 'south', 5003: 'south', 9050: 'east', 9051: 'east', 9052: 'east',
    9145: 'east', 9437: 'west', 8062: 'west', 8063: 'west', 9303: 'west', 9032: 'west', 9758: 'west', 8072: 'west',
    // US 12, US 97 and I-90
    9464: 'east', 8100: 'east', 1138: 'north', 8068: 'north', 9013: 'east',
    1454: 'west', 1455: 'east', 9429: 'west', 9028: 'east', 1105: 'east',
    // Sherman Pass (https://wsdot.com/travel/real-time/weather/2249) and Colville
    1161: 'east', 4034: 'north', 4035: 'north',
};

export function wsdotCameras(xml: string): DrivingCamera[] {
    return placemarks(xml, true).flatMap(({ id, name, point, description }) => {
        const road = highwayPattern.exec(name)?.[0];
        if (!road || !inCameraRegion('wsdot', road, point)) return [];
        const image = /\bsrc="([^"]+)"/i.exec(description)?.[1];
        const view = describedView(name) ?? wsdotViews[id];
        return [{ id, road, point, name: clean(name), view, source: agencyLink(image, 'images.wsdot.wa.gov', source.wsdot) }];
    });
}

const bcEvent = z.object({
    id: idValue, url: z.string().optional(), headline: z.string(), description: z.string().optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']), updated: z.string().optional(), event_type: z.string().optional(),
    timezone: z.string().optional(),
    geography: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
        z.object({ type: z.literal('LineString'), coordinates: drivingLine }),
    ]),
    schedule: z.object({ intervals: z.array(z.string()).optional() }).passthrough().optional(),
    roads: z.array(z.object({ name: z.string(), direction: z.string().optional(), state: z.string().optional(),
        from: z.string().optional(), to: z.string().optional(), '+delay': z.union([z.number(), z.string()]).nullish() })).min(1),
});

function driveBcWindow(event: z.infer<typeof bcEvent>) {
    const { schedule, timezone = 'UTC' } = event;
    if (schedule?.intervals?.length !== 1 || Object.keys(schedule).length !== 1) return;
    if (/\b(?:weekdays|weekends|daily|nightly|every day|intermittent(?:ly)?|alternating days)\b/i.test(event.description ?? '')) return;
    // The reviewed Highway 99 feed uses UTC when it omits the zone.
    if (timezone !== 'UTC' && timezone !== 'America/Vancouver') return;
    const [first, last, ...extra] = schedule.intervals[0].split('/');
    if (!first || last === undefined || extra.length) return;
    const startsAt = drivingLocalTime(first, timezone);
    const endsAt = last ? drivingLocalTime(last, timezone) : undefined;
    if (!startsAt || (last && (!endsAt || endsAt <= startsAt))) return;
    return { startsAt, endsAt };
}

export function driveBcEvents(input: unknown): DrivingBulletin[] {
    const { events, pagination } = z.object({ events: z.array(z.unknown()),
        pagination: z.object({ next_url: z.string().nullish() }).optional() }).parse(input);
    if (pagination?.next_url) throw Error('DriveBC event result is incomplete');
    return events.flatMap(row => {
        if (z.object({ status: z.literal('ARCHIVED') }).safeParse(row).success) return [];
        const event = bcEvent.parse(row);
        const title = clean(event.headline);
        if (!title) throw Error('DriveBC event is missing a headline');
        const { geography } = event;
        const line = geography.type === 'LineString' ? geography.coordinates : undefined;
        const coordinates = geography.type === 'Point' ? [geography.coordinates] : geography.coordinates;
        const window = driveBcWindow(event);
        const observation = event.event_type === 'ROAD_CONDITION' || event.event_type === 'WEATHER_CONDITION';
        return event.roads.flatMap((affected, index): DrivingBulletin[] => {
            const road = affected.name;
            const regionalPoint = pointOnLineInRegion('drivebc', road, coordinates);
            if (!regionalPoint) return [];
            const direction = normalizeDrivingDirection(affected.direction);
            const minutes = Number(affected['+delay']);
            const delay = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
            const kind = affected.state === 'ALL_LANES_CLOSED' || affected.state === 'CLOSED' ? 'closure'
                : affected.state === 'SOME_LANES_CLOSED' ? 'restriction' : delay ? 'delay' : 'condition';
            const section = [affected.from, affected.to].filter(Boolean).join(' to ');
            const description = clean([section, event.description, delay ? `Reported delay ${delay} minutes.` : undefined].filter(Boolean).join('\n'));
            return [{ id: `${event.id}-${index}`, road, direction, point: regionalPoint, line, kind, title,
                description: description || undefined, observedAt: timestamp(event.updated), ...window,
                advisory: (!direction || (!window && !(observation && kind === 'condition' && !event.schedule))) ? true : undefined,
                source: agencyLink(event.url, 'api.open511.gov.bc.ca', source.drivebc) }];
        });
    });
}

const bcCamera = z.object({
    id: z.number().int().positive(), name: z.string(), highway: z.string(), highway_display: z.string().nullish(),
    orientation: z.string().nullish(),
    location: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    links: z.object({ imageDisplay: z.string().optional() }).optional(), last_update_modified: z.string().nullish(),
    marked_stale: z.boolean().optional(), marked_delayed: z.boolean().optional(), https_cam: z.boolean().optional(),
    credit: z.string().nullish(), is_on: z.boolean(), should_appear: z.boolean(),
});

// DriveBC also uses its credit field for transmission notices. Recognize only
// these exact notices. Separate flags indicate an actual stale or delayed frame.
const remoteNotices = new Set(['solar power', 'solar power and satellite communications', 'satellite for communications']
    .map(link => `This camera is located in a remote area and relies on ${link}. As a result, transmission delays may occur. Thank you for your understanding.`));

export function driveBcCameras(input: unknown): DrivingCamera[] {
    return z.array(z.unknown()).parse(input).flatMap(row => {
        const parsed = bcCamera.safeParse(row);
        if (!parsed.success) return [];
        const camera = parsed.data;
        const location = camera.location.coordinates;
        const road = camera.highway === '0' ? camera.highway_display?.trim() : `BC ${camera.highway}`;
        if (!road || !camera.is_on || !camera.should_appear || !inCameraRegion('drivebc', road, location)) return [];
        const credit = camera.credit?.trim();
        const remote = remoteNotices.has(credit ?? '');
        const view = credit?.includes('Views may switch') ? undefined : cameraDirection(camera.orientation);
        const imageUpdatedAt = timestamp(camera.last_update_modified);
        const path = camera.links?.imageDisplay;
        const url = path && `https://www.drivebc.ca${path}`;
        const image = camera.marked_stale === false && camera.marked_delayed === false && camera.https_cam
            && (!credit || remote) && imageUpdatedAt && url && isDriveBcImageUrl(String(camera.id), url) ? url : undefined;
        const agency = 'DriveBC, Province of British Columbia';
        return [{ id: String(camera.id), name: clean(camera.name), road, point: location, view,
            source: `https://www.drivebc.ca/cameras/${camera.id}`, image, imageUpdatedAt,
            credit: remote ? agency + ' · Remote camera, updates may be delayed' : credit || agency }];
    });
}

const caltransLocation = z.object({
    route: z.string(), routeSuffix: z.string().optional(), locationName: z.string(), direction: z.string(),
    longitude: z.string(), latitude: z.string(),
});
const caltransRecord = z.object({ index: idValue, location: caltransLocation, inService: z.string() });
const chainRecord = caltransRecord.extend({
    statusData: z.object({ statusTimestamp: z.object({ statusDate: z.string(), statusTime: z.string() }),
        status: z.string(), statusDescription: z.string() }),
});
const caRows = z.object({ data: z.array(z.unknown()) });

export function caltransChains(input: unknown): DrivingBulletin[] {
    const { data } = z.object({ data: z.array(z.object({ cc: chainRecord })) }).parse(input);
    return data.flatMap(({ cc: { index, location, statusData, inService } }): DrivingBulletin[] => {
        if (inService !== 'true') return [];
        const { status, statusDescription, statusTimestamp: { statusDate, statusTime } } = statusData;
        const coordinates = point([Number(location.longitude || NaN), Number(location.latitude || NaN)]);
        const road = `${location.route}${location.routeSuffix ?? ''}`;
        if (!coordinates || !inRegion('caltrans', road, coordinates) || !/^R-[0-3]$/.test(status)) return [];
        return [{ id: `chains-${index}`, title: `${clean(location.locationName)} (${status})`, road, point: coordinates,
            kind: 'condition', direction: normalizeDrivingDirection(location.direction), description: clean(statusDescription) || undefined,
            observedAt: drivingLocalTime(`${statusDate}T${statusTime}`, 'America/Los_Angeles'), source: source.caltrans }];
    });
}

export function caltransCameras(input: unknown, district = 3): DrivingCamera[] {
    return caRows.parse(input).data.flatMap(row => {
        const parsed = z.object({ cctv: caltransRecord.extend({
            imageData: z.object({ imageDescription: z.string().optional(),
                static: z.object({ currentImageURL: z.string().optional() }).optional() }).optional(),
        }) }).safeParse(row);
        if (!parsed.success || parsed.data.cctv.inService !== 'true') return [];
        const { index, location, imageData } = parsed.data.cctv;
        const coordinates = point([Number(location.longitude || NaN), Number(location.latitude || NaN)]);
        const road = `${location.route}${location.routeSuffix ?? ''}`;
        // The location's direction describes traffic. Only use explicit camera descriptions for the view.
        const view = describedView(imageData?.imageDescription);
        const id = district === 3 ? String(index) : `d${district}-${index}`;
        return coordinates && inCameraRegion('caltrans', road, coordinates) ? [{ id, point: coordinates, road, view,
            name: clean(location.locationName), source: agencyLink(imageData?.static?.currentImageURL, 'cwwp2.dot.ca.gov', source.caltrans) }] : [];
    });
}

function unixSeconds(value: number | null | undefined) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 32_503_680_000
        ? new Date(value * 1000).toISOString() : undefined;
}

function readMilepost(value: string | null | undefined) {
    const match = /^(?:MP\s+)?(\d+(?:\.\d+)?)$/i.exec(value?.trim() ?? '');
    return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : undefined;
}

function udotLine(encoded: string) {
    // Google encodes latitude and longitude deltas in five-bit groups.
    let cursor = 0;
    function delta() {
        let value = 0;
        for (let shift = 0; shift <= 25 && cursor < encoded.length; shift += 5) {
            const group = encoded.charCodeAt(cursor++) - 63;
            if (group < 0 || group > 63) break;
            value += (group & 31) * 2 ** shift;
            if (group < 32) return value % 2 ? -(value + 1) / 2 : value / 2;
        }
        throw Error('Invalid UDOT road geometry');
    }
    const coordinates: DrivingPoint[] = [];
    let lat = 0;
    let lon = 0;
    while (cursor < encoded.length && coordinates.length < 2_000) {
        lat += delta();
        lon += delta();
        coordinates.push([lon / 100_000, lat / 100_000]);
    }
    if (cursor < encoded.length) throw Error('UDOT road geometry exceeds the point limit');
    return drivingLine.parse(coordinates);
}

const udotEvent = z.object({
    ID: idValue, RoadwayName: z.string(), DirectionOfTravel: z.string().nullish(), Description: z.string(),
    Name: z.string().nullish(), Latitude: z.number(), Longitude: z.number(), StartDate: z.number().nullish(),
    PlannedEndDate: z.number().nullish(), LastUpdated: z.number().nullish(), Reported: z.number().nullish(),
    IsFullClosure: z.boolean(), Recurrence: z.string().nullish(), RecurrenceSchedules: z.string().nullish(),
    MPStart: z.string().nullish(), MPEnd: z.string().nullish(), EncodedPolyline: z.string().nullish(),
    NumberOfAffectedLanes: z.number().nullish(),
});
export function udotEvents(input: unknown): DrivingBulletin[] {
    return z.array(udotEvent).parse(input).flatMap((event): DrivingBulletin[] => {
        const road = event.RoadwayName;
        if (!roads.udot?.includes(normalizeDrivingRoad(road))) return [];
        const coordinates = drivingPoint.parse([event.Longitude, event.Latitude]);
        const line = event.EncodedPolyline ? udotLine(event.EncodedPolyline) : undefined;
        const location = pointOnLineInRegion('udot', road, line ?? [coordinates]);
        if (!location) return [];
        const description = clean(event.Description);
        const direction = normalizeDrivingDirection(event.DirectionOfTravel ?? undefined);
        const startsAt = unixSeconds(event.StartDate);
        const endsAt = unixSeconds(event.PlannedEndDate);
        const recurrence = Boolean(event.Recurrence?.trim() || event.RecurrenceSchedules?.trim());
        const start = readMilepost(event.MPStart);
        const end = readMilepost(event.MPEnd);
        const mileposts: [number, number] | undefined = start !== undefined && end !== undefined ? [start, end] : undefined;
        const kind = event.IsFullClosure ? 'closure' : (event.NumberOfAffectedLanes ?? 0) > 0 ? 'restriction' : 'condition';
        return [{ id: String(event.ID), road, point: location, line, direction, startsAt, endsAt, mileposts, kind,
            title: clean(event.Name ?? '') || `${road} traffic report`, description: description || undefined,
            advisory: (!direction || !startsAt || recurrence || (endsAt && endsAt <= startsAt)) ? true : undefined,
            observedAt: unixSeconds(event.LastUpdated) ?? unixSeconds(event.Reported), source: source.udot }];
    });
}

const agencyFlag = z.enum(['true', 'false']);
const caClosure = z.object({
    index: idValue,
    location: z.object({
        travelFlowDirection: z.string(),
        begin: z.object({
            beginRoute: z.string(), beginRouteSuffix: z.string().optional(), beginMilepost: z.string(),
            beginLocationName: z.string(), beginLongitude: z.string(), beginLatitude: z.string(),
        }),
        end: z.object({
            endRoute: z.string(), endRouteSuffix: z.string().optional(), endMilepost: z.string(), endLocationName: z.string(),
            endLongitude: z.string().optional(), endLatitude: z.string().optional(),
        }),
    }),
    closure: z.object({
        facility: z.string(), typeOfClosure: z.string(), typeOfWork: z.string(), lanesClosed: z.string(),
        durationOfClosure: z.string().optional(),
        closureTimestamp: z.object({ closureStartEpoch: z.string(), closureEndEpoch: z.string(), isClosureEndIndefinite: agencyFlag }),
        code1097: z.object({ isCode1097: agencyFlag, code1097Timestamp: z.object({ code1097Epoch: z.string() }).optional() }),
        code1098: z.object({ isCode1098: agencyFlag }), code1022: z.object({ isCode1022: agencyFlag }),
    }),
});
export function caltransClosures(input: unknown, now = Date.now()): DrivingBulletin[] {
    const { data } = z.object({ data: z.array(z.object({ lcs: caClosure })) }).parse(input);
    return data.flatMap(({ lcs: { index, location: { begin, end, travelFlowDirection }, closure } }): DrivingBulletin[] => {
        const { closureTimestamp, code1097, code1098, code1022 } = closure;
        if (code1022.isCode1022 !== 'false' || code1098.isCode1098 !== 'false') return [];
        const road = `${begin.beginRoute}${begin.beginRouteSuffix ?? ''}`;
        const sameRoad = normalizeDrivingRoad(road) === normalizeDrivingRoad(end.endRoute + (end.endRouteSuffix ?? ''));
        const beginPoint = point([Number(begin.beginLongitude || NaN), Number(begin.beginLatitude || NaN)]);
        const endPoint = sameRoad && point([Number(end.endLongitude || NaN), Number(end.endLatitude || NaN)]);
        const coordinates = [beginPoint, endPoint].find(point => point && inRegion('caltrans', road, point));
        if (!coordinates) return [];
        const direction = normalizeDrivingDirection(travelFlowDirection);
        const started = code1097.isCode1097 === 'true';
        const observedAt = started ? unixSeconds(Number(code1097.code1097Timestamp?.code1097Epoch)) : undefined;
        const scheduledStart = unixSeconds(Number(closureTimestamp.closureStartEpoch));
        const indefinite = closureTimestamp.isClosureEndIndefinite === 'true';
        const endsAt = indefinite ? undefined : unixSeconds(Number(closureTimestamp.closureEndEpoch));
        if (!started && (!scheduledStart || (endsAt && Date.parse(endsAt) <= now))) return [];
        const validSchedule = indefinite || (endsAt && scheduledStart && endsAt > scheduledStart);
        const first = readMilepost(begin.beginMilepost);
        const last = readMilepost(end.endMilepost);
        const mileposts: [number, number] | undefined = sameRoad && first !== undefined && last !== undefined ? [first, last] : undefined;
        const throughLanes = sameRoad && (closure.facility === 'Mainline' || closure.facility === 'Conventional Hwy');
        const kind = throughLanes && closure.typeOfClosure === 'Full' ? 'closure' : 'restriction';
        const description = clean([begin.beginLocationName, end.endLocationName].filter(Boolean).join(' to ')
            + `\n${closure.facility} · ${closure.typeOfWork}\nLanes affected: ${closure.lanesClosed}`);
        const unclearTime = started ? observedAt && Date.parse(observedAt) > now : !validSchedule;
        return [{
            id: `lcs-${index}`, road, point: coordinates, mileposts, direction, kind,
            title: `${road} ${closure.facility.toLowerCase()} work`,
            description, observedAt, startsAt: started ? observedAt : scheduledStart, endsAt, source: source.caltrans,
            awaitingStart: started ? undefined : true,
            advisory: (!throughLanes || !direction || closure.durationOfClosure === 'Intermittent' || unclearTime) ? true : undefined,
        }];
    });
}

const udotCamera = z.object({
    Id: idValue, Roadway: z.string(), Location: z.string(), Direction: z.string().nullish(),
    Latitude: z.number(), Longitude: z.number(),
    Views: z.array(z.object({ Id: idValue, Status: z.string(), Url: z.string(), Description: z.string().nullish() })),
});
export function udotCameras(input: unknown): DrivingCamera[] {
    return z.array(z.unknown()).parse(input).flatMap(row => {
        const parsed = udotCamera.safeParse(row);
        if (!parsed.success) return [];
        const camera = parsed.data;
        const location = point([camera.Longitude, camera.Latitude]);
        if (!location || !inCameraRegion('udot', camera.Roadway, location)) return [];
        return camera.Views.filter(view => view.Status === 'Enabled').map(view => {
            const id = `${camera.Id}-${view.Id}`;
            const sourceUrl = agencyLink(view.Url, 'www.udottraffic.utah.gov', source.udot);
            const label = clean(view.Description ?? '');
            return { id, road: camera.Roadway, point: location, name: clean(camera.Location) || camera.Roadway,
                view: describedView(label) ?? (label || undefined), source: sourceUrl,
                image: sourceUrl === cameraListImage('udot', id) ? sourceUrl : undefined };
        });
    });
}
