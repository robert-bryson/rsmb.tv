import { z } from 'zod';
import type { DrivingCamera } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { cameraInventory } from './driving-parsers.ts';
import { isTirolImage } from '../../../shared/skiTirolCameras.ts';

export const tirolDirectory = 'https://verkehrsinformation.tirol.gv.at/verkehrsinformation/src/webcam.php';
const station = z.object({
    id: z.string().regex(/^\d{1,6}(?:\.\d)?$/),
    name: z.string().trim().min(1), roadcode: z.string().regex(/^[ABLS]\d{1,3}$/),
    lon: z.coerce.number().min(10).max(13), lat: z.coerce.number().min(46.6).max(47.8),
    quelle: z.enum(['1', '2']), blickrichtung: z.string().trim(),
    url: z.string().url(), url2: z.string().nullish(), lage2: z.string().nullish(),
});

// Checked 2026-12-23. Two ASFINAG maintenance cards and four missing
// provincial images. Keep the stations and agency links on the map.
const unavailable = new Set(['3434', '112485', '17707-2', '17920', '17907', '17908']);

function cameraView(destination?: string) {
    if (!destination) return;
    if (destination === 'variabel') return 'Variable view';
    if (/^LKW[ -]Stellplatz$/.test(destination)) return 'Truck parking';
    if (destination === 'Talauswärts') return 'Down the valley';
    return 'Toward ' + destination.replace(/^DE$/, 'Deutschland');
}

export function tirolCameras(input: unknown) {
    const cameras = new Map<string, DrivingCamera>();
    for (const row of z.array(z.unknown()).min(1).parse(input)) {
        const result = station.safeParse(row);
        if (!result.success) continue;
        const { id, name, roadcode: road, lon, lat, quelle, blickrichtung, url, url2, lage2 } = result.data;
        // The second lens has its own caption. It can face the same place
        // as the first lens or have no published sightline.
        const second = lage2?.match(/(?:Rchtg\.|Blickrichtung)\s*([^,]+?)(?:,| - Km| [BL]\d+ km|$)/i)?.[1].trim();
        const site = name.split(', Blickrichtung')[0];
        const label = site.startsWith(road + ', ') ? site.slice(road.length + 2) : site;
        const add = (key: string, image: string, destination?: string) => {
            const duplicate = url2 && second === blickrichtung;
            const suffix = duplicate || !destination ? ' · ' + (key === id ? '1' : '2') : '';
            cameras.set(key, {
                id: key, road, name: label + suffix, point: [lon, lat], view: cameraView(destination),
                source: drivingProviderSources.tirol, credit: quelle === '2' ? 'ASFINAG via Land Tirol' : undefined,
                image: !unavailable.has(key) && isTirolImage(image) ? image : undefined,
            });
        };
        add(id, url, blickrichtung);
        if (url2 && url2 !== url) add(id + '-2', url2, second);
    }
    return cameraInventory(cameras);
}
