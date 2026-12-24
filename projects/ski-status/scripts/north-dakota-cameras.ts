import { z } from 'zod';
import { drivingPoint, isRoadMapImage, roadMapImageRoots, type DrivingCamera } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { cameraDirection, cameraInventory } from './driving-parsers.ts';

export const northDakotaDirectory = 'https://travelfiles.dot.nd.gov/geojson/cameras/cameras.json';

const station = z.object({
    geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({ Cameras: z.array(z.unknown()) }),
});
const lens = z.object({
    Description: z.string().trim().min(1), Direction: z.string().nullish(), LinkPath: z.string().trim(),
});

// These paths redirected to a missing page or returned NDDOT’s unavailable card on 2026-12-23.
const unavailable = new Set([
    'I94RP213TappenWest', 'I94RP213TappenCenter', 'I94RP213TappenEast', 'I94RP213TappenPavement',
    'I94RP119Hailstonecenter', 'I94RP119Hailstonepavement', 'ND22RP6BuffaloCouleeNorth', 'ND22RP6BuffaloCouleeCenter',
    'ND22RP6BuffaloCouleeSouth', 'ND22RP6BuffaloCouleePavement', 'I29RP217PembinaSouth', 'I29RP217PembinaPavement',
    'I29RP23.48MooretonOHNorth', 'I29RP23.48MooretonOHWest', 'I29RP23.48MooretonOHSouth', 'I29RP23.48MooretonOHPavement',
]);

// The map sometimes swaps the directions of two lenses at a station.
// A pavement close-up or a disagreement should never produce an arrow.
function direction(name: string, field?: string | null) {
    const caption = / -\s*(north(?:east|west)?|south(?:east|west)?|west|east|nw|ne|se|sw|pavement)\b/i.exec(name)?.[1];
    if (/pavement/i.test(name)) return 'Pavement';
    if (field === 'Pavement' || / - (?:bridge deck|interchange|surface)\b/i.test(name)) return;
    const label = cameraDirection(caption);
    const reported = cameraDirection(field);
    if (label && reported && label !== reported) return;
    return reported ?? label;
}

export function northDakotaCameras(input: unknown) {
    const cameras = new Map<string, DrivingCamera>();
    for (const raw of z.object({ features: z.array(z.unknown()).min(1) }).parse(input).features) {
        const site = station.safeParse(raw);
        if (!site.success) continue;
        const point = site.data.geometry.coordinates;
        const [x, y] = point;
        if (x < -104.1 || x > -96.5 || y < 45.9 || y > 49.01) continue;
        for (const row of site.data.properties.Cameras) {
            const parsed = lens.safeParse(row);
            if (!parsed.success) continue;
            const { Description, Direction, LinkPath: image } = parsed.data;
            if (!isRoadMapImage('nddot', image)) continue;
            const id = image.slice(roadMapImageRoots.nddot.length, -4);
            const name = Description.replace(/ - NDDOT$/i, '');
            const route = /\b(I|US|ND)[ -]?(\d+[A-Z]?)\b/i.exec(name);
            const road = route ? route[1].toUpperCase() + '-' + route[2] : name.split(' - ')[0];
            cameras.set(id, { id, name, point, road, view: direction(name, Direction),
                image: unavailable.has(id) ? undefined : image, source: drivingProviderSources.nddot });
        }
    }
    return cameraInventory(cameras);
}
