import { z } from 'zod';
import snowData from '../../../projects/ski-status/data/snow-history.json';
import { skiAreas } from './catalog';
import { httpsUrl, skiId } from './schemas';

const label = z.string().trim().min(1);
const month = z.string().regex(/^(?:[1-9]|1[0-2])$/);
const centimetres = z.number().nonnegative();
const monthlyValues = z.record(month, centimetres).refine(values => Object.keys(values).length > 0, 'Add a monthly measurement');
const snowSource = {
    label, source: httpsUrl, period: label.optional(), location: label.optional(),
};
const snowfall = z.strictObject({
    ...snowSource, annualCm: centimetres.optional(),
    annualSource: z.union([httpsUrl, z.strictObject(snowSource)]).optional(),
    monthlyCm: monthlyValues.optional(),
}).refine(record => record.annualCm !== undefined || record.monthlyCm, 'Add a snowfall measurement')
    .refine(record => !record.annualSource || record.annualCm !== undefined, 'Annual source requires annual snowfall');
const depth = z.strictObject({
    ...snowSource, kind: z.enum(['base', 'survey', 'station', 'monthly-peak']), monthlyCm: monthlyValues,
    monthlySources: z.record(month, httpsUrl).optional(),
}).refine(record => Object.keys(record.monthlySources ?? {}).every(month => Object.hasOwn(record.monthlyCm, month)),
    'Monthly depth source requires a measurement');
const snowProfiles = z.record(skiId, z.strictObject({ snowfall: snowfall.optional(), depth: depth.optional() })
    .refine(record => record.snowfall || record.depth, 'Add a snow record'));

export type SnowProfile = z.infer<typeof snowProfiles>[string];

export function readSnowHistory(input: unknown, areas: readonly { id: string }[]): ReadonlyMap<string, SnowProfile> {
    const areaIds = new Set(areas.map(area => area.id));
    const history = new Map(Object.entries(snowProfiles.parse(input)));
    for (const id of history.keys()) {
        if (!areaIds.has(id)) throw new Error(`Snow history has no ski area ${id}`);
    }
    return history;
}

export const skiSnowHistory = readSnowHistory(snowData, skiAreas);
