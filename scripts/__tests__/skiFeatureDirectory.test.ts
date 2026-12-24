// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { relative, sep } from 'node:path';
import { expect, it } from 'vitest';
import { skiFeatureDirectory } from '../ski-feature-directory';
import { skiResortAccess } from '../../src/features/ski-status/resortAccessData';
import { skiAreas } from '../../src/features/ski-status/catalog';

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
});
