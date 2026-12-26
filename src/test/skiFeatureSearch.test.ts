import { describe, expect, it } from 'vitest';
import source from 'virtual:ski-feature-directory';
import { skiAreas } from '../features/ski-status/catalog';
import { filterSkiAreas, normalizeSkiSearch } from '../features/ski-status/browse';
import { buildSkiIndex, readFeatureDirectory, searchSkiIndex } from '../features/ski-status/featureSearch';
import { mountainTargets } from '../features/ski-status/mountainView';
import { skiResortAccess } from '../features/ski-status/resortAccessData';
import { resortCameraPins } from '../features/ski-status/resortCameraMap';
import { resortPeaks } from '../features/ski-status/resortPeaks';
import { placeGroups, type Places } from '../features/ski-status/resortPlaces';
import { networks, view } from './helpers/skiMountains';

const files = import.meta.glob<Places>('../../projects/ski-status/data/resort-places/*.json', { eager: true, import: 'default' });
const directory = await readFeatureDirectory(source);
const index = buildSkiIndex(skiAreas, directory);

describe('ski feature search', () => {
    it('rejects invalid feature indexes and coordinates before focusing a map', async () => {
        await expect(readFeatureDirectory({ resort: [['Lift', 'First', { segment: -1 }]] })).rejects.toThrow();
        await expect(readFeatureDirectory({ resort: [['Peak', 'First', { point: [10, 100] }]] })).rejects.toThrow();
    });

    it.each(['British Columbia', 'nubs nob', 'freeride', 'cross-country', '3 zinnen dolomites'])(
        'offers the same areas as the filter for %s', query => {
            const areas = filterSkiAreas(skiAreas, { query }).map(area => area.id);
            const suggestions = searchSkiIndex(index, query).results.filter(hit => !hit.feature);
            expect(areas.length).toBeGreaterThan(0);
            expect(suggestions.map(hit => hit.area.id).sort()).toEqual(areas.sort());
        },
    );

    it('covers the full catalog and every named path without shipping line geometry', () => {
        expect(Object.keys(directory).sort()).toEqual(skiAreas.map(a => a.id).sort());
        expect(JSON.stringify(directory)).not.toMatch(/"(path|outline|feedUrl|source|sources)":/);
        for (const entry of index) {
            const { area } = entry;
            expect(searchSkiIndex([entry], area.name).results[0].area).toBe(area);
            const network = networks[area.id];
            if (!network) continue;
            const targets = mountainTargets(view(area.id), true, true).flatMap(group => group.items);
            for (const target of targets) {
                if ('landmark' in target && target.name !== area.name) {
                    expect(directory[area.id].some(row => row[1].includes(target.name))).toBe(true);
                }
            }
            for (const kind of ['Lift', 'Run']) {
                const type = kind === 'Lift' ? 'lift' : 'trail';
                const mapped = targets.filter(item => 'paths' in item && item.type === type).map(item => item.name);
                const labels = (type === 'lift' ? network.liftNames : network.trailNames) ?? [];
                const all = new Set([...mapped, ...labels.filter(normalizeSkiSearch)]);
                const features = directory[area.id].filter(row => row[0] === kind);
                const rows = features.filter(row => row[2]?.segment === undefined);
                const lines = kind === 'Lift' ? network.lifts ?? [] : [...network.runs ?? [], ...network.trails ?? []];
                expect(features.flatMap(row => row[2]?.segment ?? [])).toEqual(lines.flatMap((l, i) => normalizeSkiSearch(l.name) ? [] : [i]));
                expect(rows.filter(row => !row[2]?.listed).map(row => row[1]).sort()).toEqual(mapped.sort());
                const unnamed = new Set(labels.filter(label => !normalizeSkiSearch(label) && !lines.some(l => l.name === label)));
                expect(rows).toHaveLength(all.size + unnamed.size);
                expect(rows.filter(row => all.has(row[1])).map(row => row[1]).sort()).toEqual([...all].sort());
            }
        }
    });

    it('resolves every visitor destination, tenant and building back to the right pin', () => {
        for (const [file, { places }] of Object.entries(files)) {
            const area = file.split('/').at(-1)!.slice(0, -5);
            const rows = directory[area].filter(row => row[2]?.place !== undefined);
            const actual = rows.map(([kind, name, target]) => [kind, name, target?.place, target?.building]);
            const expected = placeGroups(places).flatMap(group =>
                group.items.map(({ place, name }) => [group.kind, name, places.indexOf(place), undefined]));
            places.forEach((place, i) => place.buildings?.forEach((b, j) => expected.push([place.kind, b.label, i, j])));
            expect(actual.sort()).toEqual(expected.sort());
        }
    });

    it('distinguishes mapped cameras from camera listings and retains every summit, lodge, lot and base', () => {
        for (const area of skiAreas) {
            const info = skiResortAccess.get(area.id);
            const rows = directory[area.id];
            const cameras = rows.filter(row => row[0] === 'Camera');
            const pins = info?.webcams ? resortCameraPins(info.webcams, area, view(area.id)) : [];
            expect(cameras.map(row => row[1])).toEqual(info?.webcams?.cameras.map(cam => cam.name) ?? []);
            expect(cameras.filter(row => !row[2]?.listed).map(row => row[2]?.camera).sort()).toEqual(pins.map(p => p.index).sort());
            const names = new Set(rows.map(row => row[1]));
            const items = [area.location.base, area.location.lodge, ...info?.lodges ?? [], ...info?.parking ?? []];
            for (const item of items) if (item) expect(names.has(item.name)).toBe(true);
        }
        for (const peak of resortPeaks) for (const link of peak.trailMaps) {
            expect(directory[link.areaId].some(([kind, name]) => kind === 'Peak' && name === peak.name)).toBe(true);
        }
    });

    it('supports accents, resort aliases, category and host searches and preserves all matches', () => {
        const find = (query: string) => searchSkiIndex(index, query).results;
        expect(find('sun peaks cafe soleil')[0].feature).toMatchObject(['Dining', 'Café Soleil', { host: 'Village Day Lodge' }]);
        expect(find('soleil day lodge').some(hit => hit.feature?.[1] === 'Café Soleil')).toBe(true);
        expect(find('p2 cimone bertoldi')[0].area.id).toBe('alpe-cimbra');
        expect(find('ridge run heavenly').some(hit => hit.feature?.[1] === 'Ridge Run')).toBe(true);
        expect(find('heavenly sky express lift').some(hit => hit.feature?.[0] === 'Lift')).toBe(true);
        expect(find('upper powder bowl heavenly').some(hit => hit.feature?.[2]?.listed)).toBe(true);
        expect(find('parking').length).toBeGreaterThan(200);
        expect(find('3 peaks dolomites').some(hit => !hit.feature && hit.area.id === '3-zinnen-dolomites')).toBe(true);
        expect(find('  ')).toHaveLength(0);
    });
});
