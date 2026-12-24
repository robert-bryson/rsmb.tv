import type { TerrainHit } from './resortTerrain';
import type { PeakHit } from './skiPeakLayers';

export type MapFeature = PeakHit | TerrainHit;
export const featureKinds = { lift: 'Lift', trail: 'Run', station: 'Station', peak: 'Peak' };

// Keep short labels for the common case. A shared name can cover separate
// activities, grades or terminals, including multiple runs on one mountain.
export function featureChoices(hits: MapFeature[]) {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    const choices = hits.map(hit => {
        const label = (hit.title ?? 'Unnamed') + ' · ' + featureKinds[hit.type];
        if (seen.has(label)) duplicates.add(label);
        seen.add(label);
        return { hit, label };
    });
    for (const choice of choices) {
        if (!duplicates.has(choice.label)) continue;
        const { hit } = choice;
        const point = hit.point ?? (hit.type !== 'peak' && hit.paths[0]?.[0]);
        const detail = hit.type === 'trail' ? [hit.use, hit.difficulty].filter(Boolean).join(' · ') : undefined;
        const location = point && point[1].toFixed(4) + ', ' + point[0].toFixed(4);
        choice.label = [choice.label, detail, location].filter(Boolean).join(' · ');
    }
    return choices;
}
