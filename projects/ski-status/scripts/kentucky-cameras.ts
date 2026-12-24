import { z } from 'zod';
import { isRoadMapImage, roadMapImageRoots, type DrivingCamera, type DrivingPoint } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { cameraDirection, cameraInventory } from './driving-parsers.ts';

// GoKY combines statewide TRIMARC cameras and Lexington's intersection mosaics.
export const kentuckyDirectory = 'https://services2.arcgis.com/CcI36Pduqd0OR4W9/ArcGIS/rest/services/trafficCamerasCur_Prd/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=json';
export const lexingtonDirectory = 'https://services1.arcgis.com/Mg7DLdfYcSWIaDnu/ArcGIS/rest/services/Traffic_Camera_Locations_Public_view/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=json';
const directory = z.object({ features: z.array(z.unknown()).min(1), exceededTransferLimit: z.literal(false).optional() });
const longitude = z.number().min(-89.6).max(-81.9);
const latitude = z.number().min(36.45).max(39.2);
const label = z.string().trim().min(1);
const stateCamera = z.object({ attributes: z.object({
    state: z.literal('Kentucky'), id: z.number().int().positive(), description: label, highway: label.nullish(),
    latitude, longitude, snapshot: z.string(), status: z.string(), direction: z.string().nullish(),
}) });
const cityCamera = z.object({
    geometry: z.object({ x: longitude, y: latitude }),
    attributes: z.object({ location: label, still_url: z.string() }),
});

// Checked 2026-12-23. Some locations still return a maintenance graphic with HTTP 200.
const missing = new Set([
    'CCTV_08_75_0621.jpg', 'CCTV_05_65_1359.jpg', 'CCTV_06_75_1908.jpg',
    'CCTV_05_64_0054-1.jpg', 'CCTV_06_75_1725.jpg', 'CCTV_06_71_0770.jpg',
    'CCTV_07_75_1120.jpg', 'CCTV_07_75_1272.jpg', 'CCTV_11_75_0018.jpg',
]);
const maintenance = new Set([
    '002', '003', '006', '008', '009', '010', '013', '014', '016', '018', '020', '023', '024', '029', '039', '043',
    '045', '047', '050', '059', '060', '062', '065', '066', '067', '072', '084', '085', '088', '092', '096', '100', '102',
]);

export function kentuckyCameras(highways: unknown, intersections: unknown) {
    const source = drivingProviderSources.goky;
    const cameras = new Map<string, DrivingCamera>();
    for (const row of directory.parse(highways).features) {
        const parsed = stateCamera.safeParse(row);
        if (!parsed.success) continue;
        const item = parsed.data.attributes;
        const id = 'ky-' + item.id;
        const name = item.description;
        const road = item.highway ?? /^(?:I|US|KY)[ -]?\d+/.exec(name)?.[0] ?? name.split(/ at | and | MP /)[0];
        const url = item.snapshot.replace('http://www.trimarc.org/', 'https://www.trimarc.org/');
        if (!url.startsWith(roadMapImageRoots.trimarc) || !isRoadMapImage('goky', url)) continue;
        const online = item.status === 'Online' && !missing.has(url.slice(roadMapImageRoots.trimarc.length));
        cameras.set(id, {
            id, name, road, point: [item.longitude, item.latitude], source,
            view: cameraDirection(item.direction), image: online ? url : undefined,
        });
    }
    for (const row of directory.parse(intersections).features) {
        const parsed = cityCamera.safeParse(row);
        if (!parsed.success) continue;
        const { geometry, attributes: { location: name, still_url: url } } = parsed.data;
        const lens = /streamname=lex-cam-(\d{3})\./.exec(url)?.[1];
        if (!lens || !isRoadMapImage('goky', url)) continue;
        const id = 'lex-' + lens;
        const point: DrivingPoint = [geometry.x, geometry.y];
        cameras.set(id, { id, name, point, road: name.split('/')[0], source, image: maintenance.has(lens) ? undefined : url });
    }
    return cameraInventory(cameras);
}

export async function collectKentuckyCameras(json: (url: string) => Promise<unknown>) {
    const [state, city] = await Promise.all([json(kentuckyDirectory), json(lexingtonDirectory)]);
    return kentuckyCameras(state, city);
}
