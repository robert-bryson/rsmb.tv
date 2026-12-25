// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { relative, sep } from 'node:path';
import { expect, it } from 'vitest';
import { skiFeatureDirectory } from '../ski-feature-directory';
import { skiResortAccess } from '../../src/features/ski-status/resortAccessData';
import { skiAreas } from '../../src/features/ski-status/catalog';
import { normalizeSkiSearch } from '../../src/features/ski-status/browse';
import { buildSkiIndex, searchSkiIndex } from '../../src/features/ski-status/featureSearch';

it('tracks each source of searchable ski features and excludes private media and geometry', async () => {
    const root = fileURLToPath(new URL('../../projects/ski-status/data/', import.meta.url));
    const watched = new Set<string>();
    const result = await skiFeatureDirectory(root, skiAreas, skiResortAccess, file => watched.add(relative(root, file).split(sep).join('/')));
    for (const file of ['resort-mountains.json', 'resort-peaks.json', 'resort-bases.json', 'resort-lodges.json',
        'resort-places/sun-peaks-resort.json', 'driving-corridors.json', '../research/road-approaches.json']) {
        expect(watched.has(file), file).toBe(true);
    }
    expect(result['sun-peaks-resort']).toContainEqual(['Dining', 'Café Soleil', expect.objectContaining({ host: 'Village Day Lodge' })]);
    expect(JSON.stringify(result)).not.toMatch(/https?:\/\/|"(?:path|outline|feedUrl|embedUrl)":/);
    expect(Object.values(result).flat().filter(([, name]) => !normalizeSkiSearch(name))).toEqual([]);
    const index = buildSkiIndex(skiAreas, result);
    for (const [areaId, target] of [
        ['kvitfjell', { listed: true }], ['pontedilegno-tonale', { segment: 36 }], ['zao-onsen-ski-resort', { segment: 2 }],
    ] as const) {
        const rows = result[areaId].filter(([kind, name, site]) => kind === 'Run' && name.startsWith('Unnamed ') &&
            ('segment' in target ? site?.segment === target.segment : site?.listed));
        expect(rows).toHaveLength(1);
        expect(rows[0][2]).toEqual(target);
        expect(searchSkiIndex(index, rows[0][1]).results.some(r => r.area.id === areaId && r.feature === rows[0])).toBe(true);
    }
});
