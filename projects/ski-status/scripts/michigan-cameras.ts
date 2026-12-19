import { z } from 'zod';
import { isMichiganImageUrl, michiganRwis, type DrivingCamera } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';

const directory = 'https://mdotjboss.state.mi.us/MiDrive/camera/';
const station = z.object({
    id: z.number().int().positive(), title: z.string().trim().max(250),
    latitude: z.number().gt(43.9).max(48.4), longitude: z.number().min(-90.5).max(-82.3),
});
const information = station.extend({ link: z.string(), orientation: z.string().nullish() });
const route = /^(I|US|M)-\d+\b/;
// Mi Drive returned unavailable slates, stale frames or unusable pictures
// for these sites on 2026-12-18. Recheck before enabling their previews.
const deferred = new Set([720, 742, 746, 2250, 2253, 2684, 2757, 2788, 2789, 2790, 2791, 2795]);

function michiganCamera(site: z.infer<typeof station>, data: unknown): DrivingCamera | undefined {
    const result = information.safeParse(data);
    if (!result.success) return;
    const details = result.data;
    if (details.id !== site.id || details.latitude !== site.latitude || details.longitude !== site.longitude
        || details.title !== site.title) return;
    const road = route.exec(site.title)?.[0];
    const id = String(site.id);
    // Some links omit the scheme. Drop only the agency's RWIS cache buster.
    let image = details.link.replace(/^micamerasimages\.net\//, 'https://micamerasimages.net/');
    if (image.startsWith(michiganRwis)) image = image.replace(/\?random=\d+$/, '');
    if (!road || !isMichiganImageUrl(id, image)) return;
    // Traffic flow in the near lane does not establish the lens bearing.
    const traffic = /^Traffic closest to camera is traveling (north|south|east|west)\.$/.exec(details.orientation ?? '');
    return {
        id, name: site.title, road, point: [site.longitude, site.latitude], image,
        view: traffic ? 'Nearest traffic heads ' + traffic[1] : undefined,
        source: drivingProviderSources.midrive,
    };
}

export async function collectMichiganCameras(read: (url: string) => Promise<unknown>) {
    const inventory = z.array(z.unknown()).parse(await read(directory + 'AllForMap'));
    const sites = new Map<number, z.infer<typeof station>>();
    for (const row of inventory) {
        const parsed = station.safeParse(row);
        if (parsed.success && route.test(parsed.data.title) && !deferred.has(parsed.data.id)) sites.set(parsed.data.id, parsed.data);
    }
    // Only request details for northern highway sites, in small groups.
    const pending = [...sites.values()].slice(0, 120);
    const entries: DrivingCamera[] = [];
    for (let i = 0; i < pending.length; i += 4) {
        const group = await Promise.allSettled(pending.slice(i, i + 4).map(async site =>
            michiganCamera(site, await read(directory + 'getCameraInformation/' + site.id))));
        for (const result of group) if (result.status === 'fulfilled' && result.value) entries.push(result.value);
    }
    if (!entries.length) throw Error('No Mi Drive camera views found');
    return entries;
}
