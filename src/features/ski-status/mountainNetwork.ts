import mountainBase from 'virtual:ski-mountain-base';
import { z } from 'zod';
import { fetchValidatedJson } from '../../data/validatedJson';
import { skiCoordinates, skiId } from './schemas';

// A camera needs a nonempty outline. The drawing code also needs two
// endpoints on each path and a finite Mercator projection for every vertex.
const point = skiCoordinates.refine(([, lat]) => Math.abs(lat) <= 85.051129);
const path = z.array(point).min(2);
const orderedRange = z.tuple([z.number(), z.number()]).refine(([low, high]) => low < high);
const lift = z.strictObject({
    name: z.string(), kind: z.string().min(1), seats: z.int().min(1).max(8).optional(),
    low: z.number(), high: z.number(), path,
}).refine(item => item.high > item.low && (item.seats === undefined || item.kind === 'chair_lift'));
const descent = z.strictObject({
    name: z.string().min(1), convention: z.string().min(1), path,
    grade: z.enum(['novice', 'easy', 'intermediate', 'advanced', 'expert', 'extreme']),
});
export const mountainNetworkSchema = z.strictObject({
    outline: z.array(point).min(1).max(4096),
    range: orderedRange.optional(),
    lifts: z.array(lift).optional(),
    runs: z.array(descent).optional(),
    trails: z.array(z.strictObject({
        name: z.string(), path, use: z.enum(['downhill', 'nordic', 'snow_park', 'connection', 'skitour']),
        difficulty: z.string().optional(), convention: z.string().optional(),
    })).optional(),
    liftNames: z.array(z.string().min(1)).optional(),
    trailNames: z.array(z.string().min(1)).optional(),
}).refine(network => Boolean(network.lifts?.length || network.trails?.length));

export type MountainNetwork = z.infer<typeof mountainNetworkSchema>;
export type MountainLift = z.infer<typeof lift>;
export type MountainRun = z.infer<typeof descent>;

export function loadMountainNetwork(id: string) {
    return fetchValidatedJson(mountainBase + skiId.parse(id) + '.json', mountainNetworkSchema.parse, { timeout: 12_000 });
}
