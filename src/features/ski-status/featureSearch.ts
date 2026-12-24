import { normalizeSkiSearch, skiAreaSearchText } from './browse';
import type { SkiArea } from './catalog';
import { z } from 'zod';
import { featureKinds, type FeatureDirectory, type FeatureKind, type FeatureRow } from '../../../shared/skiFeatureDirectory';
import { fetchValidatedJson } from '../../data/validatedJson';
import { skiCoordinates, skiId } from './schemas';

const index = z.int().nonnegative().optional();
const location = z.strictObject({
    segment: index, place: index, building: index, camera: index, point: skiCoordinates.optional(),
    listed: z.literal(true).optional(), approximate: z.literal(true).optional(),
    sector: z.string().optional(), host: z.string().optional(),
});
const directorySchema = z.record(skiId, z.array(z.tuple([z.enum(featureKinds), z.string(), location.optional()])));

export async function readFeatureDirectory(source: string | FeatureDirectory): Promise<FeatureDirectory> {
    return typeof source === 'string'
        ? fetchValidatedJson(source, directorySchema.parse, { timeout: 12_000 })
        : directorySchema.parse(source);
}

export interface SkiMatch {
    area: SkiArea;
    feature?: FeatureRow;
}

const terms: Record<FeatureKind, string> = {
    Lift: 'lift lifts',
    Run: 'run runs trail trails piste pistes',
    Camera: 'camera cameras cam webcam webcams',
    Dining: 'dining food cafe cafes restaurant restaurants',
    Parking: 'parking car park',
    Lodging: 'lodging hotel hotels accommodation',
    Lodges: 'lodge lodges',
    Access: 'access entrance',
    Services: 'services',
    Shelters: 'shelters huts',
    Peak: 'peak peaks summit',
    Base: 'base area',
    'Mountain pass': 'mountain pass',
};

export function buildSkiIndex(areas: readonly SkiArea[], directory: FeatureDirectory) {
    return areas.map(area => ({
        area,
        name: normalizeSkiSearch(area.name),
        areaText: skiAreaSearchText(area),
        features: (directory[area.id] ?? []).map(feature => {
            const [kind, raw, location] = feature;
            const name = normalizeSkiSearch(raw);
            return { feature, name, context: normalizeSkiSearch([location?.host, location?.sector].join(' ')), type: ' ' + terms[kind] + ' ' };
        }),
    }));
}

export function searchSkiIndex(index: ReturnType<typeof buildSkiIndex>, query: string, selected?: string) {
    const phrase = normalizeSkiSearch(query);
    const results: (SkiMatch & { rank: number })[] = [];
    const featureAreas = new Set<string>();
    if (!phrase) return { results, featureAreas };
    const words = phrase.split(' ');
    for (const { area, areaText, name, features } of index) {
        const extra = words.filter(word => !areaText.includes(word));
        const boost = area.id === selected ? 1 : 0;
        if (!extra.length) {
            results.push({ area, rank: (name === phrase ? 0 : name.startsWith(phrase) ? 4 : 8) - boost });
        }
        for (const item of features) {
            // A resort name alone shouldn't also return every feature at that resort.
            const matches = (word: string) => item.name.includes(word) || item.context.includes(word) ||
                (word.length >= 3 && item.type.includes(' ' + word + ' '));
            if (extra.length ? !extra.every(matches) : !words.some(matches)) continue;
            const score = item.name === phrase ? 2 : item.name.startsWith(phrase) ? 6 :
                item.name.includes(phrase) ? 10 : extra.length && item.name.includes(extra.join(' ')) ? 12 : 16;
            results.push({ area, feature: item.feature, rank: score - boost + (item.feature[2]?.listed ? 1 : 0) });
            featureAreas.add(area.id);
        }
    }
    results.sort((a, b) => a.rank - b.rank);
    return { results, featureAreas };
}
