import { z } from 'zod';
import { drivingPoint, isRoadMapImage, roadMapImageRoots, type DrivingCamera, type DrivingPoint } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { cameraDirection } from './driving-parsers.ts';
import { indianaHeading } from './indiana-camera-views.ts';
import { unavailableRoadImages } from './road-map-unavailable.ts';

export const roadMapProviders = ['mass511', 'ia511', 'ne511', 'in511', 'kandrive'] as const;
type RoadMapProvider = typeof roadMapProviders[number];
const bounds = {
    mass511: [-73.6, 41.32, -69.88, 42.93],
    ia511: [-96.75, 40.35, -90.02, 43.56],
    ne511: [-104.07, 39.97, -95.24, 43.04],
    in511: [-88.13, 37.74, -84.74, 41.85],
    kandrive: [-102.10, 36.97, -94.51, 40.07],
    vdot: [-83.7, 36.5, -75.15, 39.48],
};

function within(provider: keyof typeof bounds, [x, y]: DrivingPoint) {
    const [west, south, east, north] = bounds[provider];
    return west <= x && x <= east && south <= y && y <= north;
}

// The 511 map's camera layer includes a station and an array of individual
// views. Request just the public preview fields, never the video sources.
export function roadMapQuery(provider: RoadMapProvider) {
    const [west, south, east, north] = bounds[provider];
    return JSON.stringify({
        query: `query MapFeatures($input: MapFeaturesArgs!) {
            mapFeaturesQuery(input: $input) {
                mapFeatures {
                    bbox title uri __typename
                    ... on Camera { active views(limit: 20) { uri ... on CameraView { url title } category } }
                }
                error { message type }
            }
        }`,
        variables: { input: { west, south, east, north, zoom: 14, layerSlugs: ['normalCameras'], nonClusterableUris: [] } },
    });
}

const label = z.string().trim().min(1).max(350);
const result = z.object({
    data: z.object({ mapFeaturesQuery: z.object({ mapFeatures: z.array(z.unknown()), error: z.null().optional() }) }),
    errors: z.array(z.unknown()).max(0).optional(),
});
const station = z.object({
    __typename: z.literal('Camera'), active: z.literal(true), uri: z.string().regex(/^camera\/\d+$/),
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]), title: label,
    views: z.array(z.unknown()).max(20),
});
const lens = z.object({
    uri: z.string().regex(/^camera\/\d+\/\d+$/), title: label, category: z.enum(['IMAGE', 'VIDEO']), url: z.string().trim(),
});

// Only use a label attached to the individual lens. The direction in the
// station name describes the carriageway. A surface view has no bearing.
function viewLabel(text: string) {
    if (/^(?:surface|intersection|bridge|pavement)$/i.test(text)) return text;
    const heading = /(?:^|\s)((?:north|south)(?:east|west)?|east|west)(?: view(?: close)?| zoom)?$/i.exec(text)?.[1];
    return heading && cameraDirection(heading);
}

function kanDriveRoad(title: string) {
    if (/^435\s/.test(title)) return 'I-435';
    if (/^71(?:\s|SB)/.test(title)) return 'US-71';
    return /\b(?:K|I|US|MO)[ -]?\s*\d+\b/i.exec(title)?.[0].replace(/-\s+/, '-');
}

// KanDrive labels a handful of fixed views in both the title and image
// filename. Ignore street names, ramp names and KC Scout lane directions.
function kanDriveView(title: string, image: string) {
    if (!image.startsWith(roadMapImageRoots.kandrive)) return;
    const suffix = /(?:, (North|South|East|West)| ([NSEW]))$/i.exec(title);
    const heading = suffix?.[1] ?? suffix?.[2];
    const fileHeading = /([NSEW])\.jpe?g$/i.exec(image)?.[1];
    if (heading && fileHeading && heading[0].toUpperCase() === fileHeading.toUpperCase()) return cameraDirection(heading);
}

export function roadMapCameras(provider: RoadMapProvider, input: unknown) {
    const rows = result.parse(input).data.mapFeaturesQuery.mapFeatures;
    const entries: DrivingCamera[] = [];
    const usedImages = new Set<string>();
    const source = drivingProviderSources[provider] + 'list/cameras';
    for (const row of rows) {
        const parsed = station.safeParse(row);
        if (!parsed.success) continue;
        const { bbox: [x, y, right, top], views, title, uri } = parsed.data;
        const point: DrivingPoint = [x, y];
        if (x !== right || y !== top || !within(provider, point)) continue;
        const [route, ...parts] = title.split(': ');
        const name = parts.join(': ') || title;
        const road = provider === 'kandrive' ? kanDriveRoad(title)
            : route === 'Unknown' ? /\b(?:I|US|IA|RT)[ -]\d+\b/.exec(name)?.[0] : route;
        if (!road) continue;
        for (const value of views) {
            const item = lens.safeParse(value);
            if (!item.success || !item.data.uri.startsWith(uri + '/')) continue;
            const id = item.data.uri.slice('camera/'.length).replace('/', '-');
            // The changing query suffix is a cache key shared by all images.
            const image = item.data.url.replace(/\?\d+$/, '');
            const placeholder = provider === 'mass511' && image === roadMapImageRoots.mass511 + 'ma-unavailable.png';
            if (!placeholder && !isRoadMapImage(provider, image)) continue;
            // Nebraska lists the same lens at two adjacent exits in a few places.
            if (!placeholder) {
                if (usedImages.has(image)) continue;
                usedImages.add(image);
            }
            const suffix = item.data.title.startsWith(title + ': ') ? item.data.title.slice(title.length + 2) : '';
            const view = provider === 'in511' ? cameraDirection(indianaHeading(uri.slice('camera/'.length), image))
                : provider === 'kandrive' ? kanDriveView(title, image) : viewLabel(suffix);
            const detail = view ? (/ zoom$/i.test(suffix) ? 'Zoom' : '') : suffix;
            entries.push({
                id, name: detail && !/^unknown$/i.test(detail) ? name + ' · ' + detail : name,
                point, road, view, source, image: placeholder || unavailableRoadImages.has(image) ? undefined : image,
            });
        }
    }
    if (!entries.length) throw Error('No 511 map cameras found for ' + provider);
    return entries;
}

export const virginiaDirectory = 'https://511.vdot.virginia.gov/services/511/map/array/cameras';
const virginiaStation = z.object({
    type: z.literal('Feature'), geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({
        active: z.literal(true), problem_stream: z.literal(false), id: z.string().regex(/^(?:\d+|[a-f0-9]{24})$/),
        name: label, route: label.regex(/^(?:I|US|VA|SR|RT)[ -]\d+/), description: label, image_url: z.string(),
    }),
});

export function virginiaCameras(input: unknown) {
    const { data } = z.object({ data: z.array(z.unknown()) }).parse(input);
    const entries = data.flatMap<DrivingCamera>(value => {
        const row = virginiaStation.safeParse(value);
        if (!row.success) return [];
        const { geometry: { coordinates: point }, properties } = row.data;
        const { id, description: name, route: road, image_url: image } = properties;
        if (!within('vdot', point) || !isRoadMapImage('vdot', image)
            || image !== roadMapImageRoots.vdot + properties.name + '.flv.png') return [];
        // VDOT's direction is the lane or median where the camera is mounted.
        return [{ id, point, name, road, image, source: drivingProviderSources.vdot }];
    });
    if (!entries.length) throw Error('No Virginia highway cameras found');
    return entries;
}
