import { z } from 'zod';
import { newMexicoImage, type DrivingCamera } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';

const directory = 'https://nmroads.com/RealMapWAR/';
// The NMRoads mobile gallery discards time values up to this cutoff.
const firstCapture = 1_614_360_305_000;
const inventory = z.object({ cameraInfo: z.array(z.unknown()) });
const station = z.object({
    name: z.string().trim().min(1), title: z.string().trim().min(1).max(250),
    lat: z.number().min(33).max(37), lon: z.number().min(-107).max(-103),
    enabled: z.literal(true), demo: z.literal(false), mobile: z.literal(false),
});

// The mobile gallery returned the 511 logo at these sites on 2026-12-18.
const deferred = new Set(['US84-285@NM502', 'i-25sb@oldpecostrail', 'I-25SB@Richards', 'I-25nb@RichardsAve', 'i25nb@oldpecostrail']);

function approachRoad({ name, title, lat, lon }: z.infer<typeof station>) {
    if (name === 'BobcatPass' && title === 'Bobcat Pass') return 'NM 38';
    if (title === 'US 70 @ Apache Summit') return 'US 70';
    const road = /^(I-25|I-40|US 285|US 64|NM 68|NM 536)\b/.exec(title)?.[0];
    if (road === 'I-40') return lon > -106.58 && lon <= -105.75 ? road : undefined;
    return lat >= 35.1 ? road : undefined;
}

export async function collectNewMexicoCameras(read: (url: string) => Promise<unknown>) {
    const { cameraInfo } = inventory.parse(await read(directory + 'GetCameraInfo'));
    const sites = new Map<string, DrivingCamera>();
    for (const row of cameraInfo) {
        const site = station.safeParse(row);
        if (!site.success) continue;
        const { name: id, title, lon, lat } = site.data;
        const road = approachRoad(site.data);
        const image = newMexicoImage(id);
        if (!road || !image || deferred.has(id)) continue;
        // NB/SB identify the carriageway. The gallery omits camera bearings.
        sites.set(id, { id, name: title, point: [lon, lat], road, image, source: drivingProviderSources.nmroads });
    }
    // NMRoads publishes each photo's capture time separately from its inventory.
    const pending = [...sites.values()].slice(0, 100);
    const cameras: DrivingCamera[] = [];
    for (let i = 0; i < pending.length; i += 4) {
        const results = await Promise.allSettled(pending.slice(i, i + 4).map(async site => {
            const time = await read(directory + 'GetCachedObject?key=' + encodeURIComponent(site.id) + 'Time');
            if (typeof time === 'number' && Number.isSafeInteger(time) && time > firstCapture && time < 1e13) {
                return { ...site, imageUpdatedAt: new Date(time).toISOString() };
            }
        }));
        for (const result of results) if (result.status === 'fulfilled' && result.value) cameras.push(result.value);
    }
    if (!cameras.length) throw Error('No dated NMRoads camera views found');
    return cameras;
}
