import { describe, expect, it } from 'vitest';
import { readResortAccess } from '../../shared/skiResortAccess';
import { skiAreaMapPoint, skiAreas } from '../features/ski-status/catalog';
import { skiResortAccess } from '../features/ski-status/resortAccessData';

const source = 'https://example.test/winter';
const checkedOn = '2026-11-21';
const ids = [{ id: 'resort' }, { id: 'other' }];
const entrance = { base: 'Day lodge', coordinates: [-115, 51], result: 'confirmed', source };
const oldRecord = { checkedOn, mapPin: entrance };

describe('ski-status visitor records', () => {
    it('loads the newest verified season for each area and keeps older records for other areas', () => {
        const newRecord = { checkedOn: '2027-11-21', shuttle: { source, description: 'Free shuttle from the lower lot.' } };
        const current = { season: '2027/28', resorts: { resort: newRecord } };
        const previous = { season: '2026/27', resorts: { resort: oldRecord, other: oldRecord } };
        const data = readResortAccess([current, previous], ids);
        expect(data.get('resort')).toEqual({ ...newRecord, season: '2027/28' });
        expect(data.get('other')).toEqual({ ...oldRecord, season: '2026/27' });
    });

    it('rejects unknown areas, invalid source links and coordinates, and duplicate seasons', () => {
        const season = { season: '2026/27', resorts: { resort: oldRecord } };
        expect(() => readResortAccess([season], [])).toThrow('Visitor record has no ski area resort');
        expect(() => readResortAccess([season, season], ids)).toThrow('Duplicate visitor records for season 2026/27');
        expect(() => readResortAccess([{ season: '2026', resorts: { resort: { checkedOn, mapPin: { ...entrance, source: 'http://example.test/' } } } }], ids))
            .toThrow('Use an HTTPS source URL');
        expect(() => readResortAccess([{ season: '2026/27', resorts: { resort: { checkedOn, mapPin: { ...entrance, coordinates: [300, 51] } } } }], ids))
            .toThrow();
    });

    it('reads the actual batch prices, including free parking and published price caps', () => {
        const sunshine = skiResortAccess.get('banff-sunshine');
        expect(sunshine?.parking?.[0]).toMatchObject({ name: 'Main day lot', rates: [{ amount: 0, currency: 'CAD', appliesTo: 'day-use parking' }] });
        expect(sunshine?.liftTickets).toMatchObject({ currency: 'CAD', rates: [{ amount: 49 }] });
        expect(skiResortAccess.get('burke-mountain-resort')?.liftTickets?.rates)
            .toContainEqual(expect.objectContaining({ amount: 129, kind: 'maximum' }));
    });

    it('loads single-year visitor records with their published map edition', () => {
        const corralco = skiResortAccess.get('corralco-resort-de-montana');
        expect(corralco).toMatchObject({
            season: '2026',
            parking: expect.arrayContaining([expect.objectContaining({ name: 'Base 1600 parking' })]),
            trailMaps: expect.arrayContaining([expect.objectContaining({ season: '2026' })]),
        });
    });

    it('places Sunlight at its main lodge and keeps the separate center for runs and lifts', () => {
        const sunlight = skiAreas.find(area => area.id === 'sunlight-mountain-resort')!;
        const marker = skiAreaMapPoint(sunlight);
        expect(marker).toEqual([-107.33883, 39.39985]);
        expect(marker).not.toEqual(sunlight.location.coordinates);
        expect(sunlight.location.lodge?.name).toEqual('Sunlight main lodge');
    });

    it('keeps a sourced building for every reviewed match, including those that already used the right coordinates', () => {
        const unresolved = skiAreas.filter(area => !area.location.lodge).map(area => area.id).sort();
        expect(unresolved).toEqual([
            'dutch-hill-recreation-area', 'hurricane-ridge', 'innsbruck-region', 'maloja', 'north-cascade-heli',
            'pontresina-languard', 's-chanf-buegls', 'silverton-mountain',
        ]);
        const points = skiAreas.map(area => skiAreaMapPoint(area).join(','));
        expect(new Set(points).size).toBe(skiAreas.length);
    });

    it('matches visitor coordinates by mapped feature or facility name, independent of list order', () => {
        let compared = 0;
        for (const { id, location: { lodge } } of skiAreas) {
            if (!lodge) continue;
            const facility = skiResortAccess.get(id)?.lodges?.find(record =>
                record.mapSource === lodge.source || (record.coordinates && record.name === lodge.name));
            if (!facility) continue;
            expect(facility.coordinates, id).toEqual(lodge.coordinates);
            compared++;
        }
        expect(compared).toBeGreaterThanOrEqual(40);
    });

    it.each([
        ['eagle-point', 'Skyline Lodge', 'lodge', [-112.3737121, 38.3325306]],
        ['jackson-xc', 'Jackson Ski Touring Center', 'lodge', [-71.1844663, 44.1466193]],
        ['baqueira-beret', 'Baqueira 1500 ticket office', 'skier-services', [0.9341488, 42.6991291]],
        ['wintergreen-resort', 'Skyline Pavilion', 'skier-services', [-78.9422666, 37.9148707]],
        ['june-mountain', 'June Meadows Chalet', 'lodge', [-119.084117, 37.762005]],
        ['spirit-mountain', 'Skyline Chalet', 'lodge', [-92.2166252, 46.7178928]],
        ['gore-mountain-nordic-center', 'Joe Minder Lodge', 'lodge', [-73.990907, 43.694538]],
    ] as const)('places %s at the reviewed winter facility', (id, name, kind, coordinates) => {
        const resort = skiAreas.find(area => area.id === id)!;
        expect(resort.location.lodge).toMatchObject({ name, kind });
        expect(skiAreaMapPoint(resort)).toEqual(coordinates);
    });

    it('matches each checked winter access point independently of the icon', () => {
        const areas = new Map(skiAreas.map(area => [area.id, area]));
        const entrances = [...skiResortAccess].filter(([, { mapPin }]) => mapPin);
        expect(entrances.length).toBeGreaterThan(50);
        for (const [id, { mapPin }] of entrances) {
            expect(areas.get(id)?.location.base?.coordinates, id).toEqual(mapPin?.coordinates);
        }
    });
});
