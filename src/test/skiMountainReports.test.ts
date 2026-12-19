import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it, vi } from 'vitest';
import type { ResortReport } from '../features/ski-status/conditions';
import { skierColor } from '../features/ski-status/mountainMotion';
import { mountainNetworkSchema } from '../features/ski-status/mountainNetwork';
import { mountainMotion, mountainOperations } from '../features/ski-status/mountainStatus';
import { mountainCamera } from '../features/ski-status/mountainView';
import { overviewSource, resortTerrainLabel, syncMountainStatus } from '../features/ski-status/resortTerrain';
import { areaTerrainGroups, mountainColors, resortDetailMinZoom, terrainColors } from '../features/ski-status/resortTerrainData';
import type { Map as MapLibreMap } from '../maps/maplibre';
import { mountainStatus, networks, view } from './helpers/skiMountains';

vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn() }));

const at = '2026-12-17T18:00:00Z';
const now = Date.parse(at);
type Item = NonNullable<ResortReport['terrain']>['items'][number];

function report(areaId: string, items: Omit<Item, 'id' | 'updatedAt'>[]): ResortReport {
    return {
        areaId, status: 'limited', reportedAt: at, retrievedAt: at,
        source: { name: 'Operator', url: 'https://example.test/mountain', exportable: false },
        terrain: { items: items.map((item, index) => ({ ...item, id: String(index), updatedAt: at })) },
    };
}

describe('published ski networks', () => {
    it('keeps the magic carpet but drops the retired Angel Fire chair without guessing its replacement', () => {
        const mountain = view('angel-fire-resort');
        expect(mountain.liftNames).toContain('Upper Magic Carpet #2');
        expect(mountain.liftNames).not.toContain('Lift #2');
        expect(mountain.liftNames).not.toContain('Angel Express');
    });

    it('omits the old Chickadee chair and keeps the reviewed Nelson extension without lowering the elevation', () => {
        expect(view('snowbird').liftNames).not.toContain('Chickadee Lift');
        const club = view('nelson-nordic-ski-club');
        expect(club.trailNames).toContain('Euphrates Rail Trail');
        expect(club.range[0]).toBeGreaterThan(800);
    });

    it('keeps an incomplete or ambiguous 5 Torri report off the wrong lift', () => {
        const mountain = view('cortina-d-ampezzo');
        function status(...ids: number[]) {
            const data = report(mountain.id, ids.map(() => ({ name: '5 Torri', kind: 'lift', status: 'closed' })));
            data.terrain!.items.forEach((item, i) => { item.id = 'urn:odhactivitypoi:dss:lift:1_' + ids[i]; });
            return mountainStatus(mountain, data, now).lift.get('5 Torri')?.status;
        }
        expect(status(218)).toBeUndefined();
        expect(status(217, 218)).toBeUndefined();
        expect(status(217)).toBe('closed');
    });

    it('validates every generated file with the client schema', () => {
        for (const [id, network] of Object.entries(networks)) {
            const result = mountainNetworkSchema.safeParse(network);
            expect(result.success, id + ' ' + (result.error?.message ?? '')).toBe(true);
        }
    });

    it.each(['camp-fortune', 'ruka-ski-resort'])('fits the lift network at %s without distant Nordic trails', id => {
        expect(mountainCamera(view(id), 390, 341, '2d').zoom).toBeGreaterThanOrEqual(resortDetailMinZoom);
    });

    it('keeps the trail type when no lift has a reliable direction', () => {
        const indoor = view('big-snow-american-dream');
        expect(indoor.trails.map(t => t.use)).toContain('downhill');
        expect(indoor.trails.every(t => !indoor.liftNames.includes(t.name))).toBe(true);
        expect(view('bear-basin-nordic-center').trails.every(t => t.use === 'nordic')).toBe(true);
    });

    it('never assigns a single closure to both the Nordic and downhill Hidden Valley', () => {
        const mountain = view('the-summit-at-snoqualmie');
        const status = mountainStatus(mountain, report(mountain.id, [
            { kind: 'trail', name: 'Hidden Valley', area: 'Summit East', status: 'closed' },
        ]), now);
        expect(status.trail.size).toBe(0);
        expect(mountain.runs.some(run => run.name === 'Hidden Valley')).toBe(false);
    });

    it('matches a unique chair suffix, rejecting competing records and incompatible seat counts', () => {
        const mountain = view('cypress-mountain');
        const closed = (name: string) => ({ kind: 'lift', name, status: 'closed' } as const);
        const status = mountainStatus(mountain, report(mountain.id, [
            closed('Lions Express'), closed('Eagle Express'), closed('Sky Triple'), closed('Midway'), closed('Midway Lift'),
        ]), now);
        expect([...status.lift.keys()].sort()).toEqual(['Eagle Express Quad', 'Lions Express Quad']);
        const shorter = { ...mountain, liftNames: ['Sky'], lifts: [{ ...mountain.lifts[0], name: 'Sky', seats: 4 }] };
        expect(mountainStatus(shorter, report(mountain.id, [closed('Sky Triple')]), now).lift.size).toBe(0);
    });

    it('matches shortened Heavenly names and labels undated closures without borrowing a bulletin time', () => {
        const mountain = view('heavenly');
        const data = report(mountain.id, [
            { kind: 'lift', name: 'Gondola', status: 'open' },
            { kind: 'lift', name: 'The Tram', status: 'open' },
            { kind: 'lift', name: 'Mott', status: 'closed' },
        ]);
        for (const item of data.terrain!.items) delete item.updatedAt;
        const planning = mountainStatus(mountain, data, now, true);
        expect(mountainMotion(mountain, planning, true)?.lifts.map(item => item.name).sort())
            .toEqual(['Aerial Tramway', 'Heavenly Gondola']);
        expect(planning.lift.get('Mott Canyon')?.status).toBe('closed');
        const properties = { name: 'Mott Canyon', liftType: 'chair_lift', group: areaTerrainGroups(mountain.id)[0] };
        const map = {
            getZoom: () => 13, getLayer: () => true, getSource: () => true,
            queryRenderedFeatures: () => [{ layer: { id: 'ski-resort-lifts' }, properties }],
        } as unknown as MapLibreMap;
        expect(resortTerrainLabel(map, { x: 10, y: 10 }, mountain, planning))
            .toBe('Mott Canyon · 2-seat chair · Last reported closed · Operator · Time unknown');
        const ambiguous = { ...mountain, liftNames: [...mountain.liftNames, 'Mott'] };
        expect(mountainStatus(ambiguous, data, now, true).lift.has('Mott Canyon')).toBe(false);
    });

    it('matches Heavenly trail names without applying a partial closure to the whole run', () => {
        const mountain = view('heavenly');
        const data = report(mountain.id, [
            { kind: 'trail', name: 'Cloud Nine', status: 'closed' },
            { kind: 'trail', name: 'Dipper Return Lower', status: 'closed' },
            { kind: 'trail', name: 'Dipper Return Upper', status: 'open' },
            { kind: 'trail', name: 'Comstock Lower', status: 'closed' },
        ]);
        const { trail } = mountainStatus(mountain, data, now, true);
        expect(trail.get('Cloud 9')?.status).toBe('closed');
        expect(trail.get('Lower Dipper Return')?.status).toBe('closed');
        expect(trail.get('Upper Dipper Return')?.status).toBe('open');
        expect(trail.has('Comstock')).toBe(false);
    });

    it.each([
        ['heavenly', 'Gondola', 'Heavenly Gondola', 'open'],
        ['heavenly', 'Mott', 'Mott Canyon', 'scheduled'],
        ['heavenly', 'Sky', 'Sky Express', 'open'],
        ['big-sky-resort', 'Lone Moose 3', 'Lone Moose Triple', 'open'],
    ] as const)('rejects conflicting records for %s lift %s and its full name', (id, alias, name, status) => {
        const mountain = view(id);
        const data = report(id, [
            { kind: 'lift', name: alias, status: 'closed' },
            { kind: 'lift', name, status },
        ]);
        for (const planning of [false, true]) {
            const operations = mountainStatus(mountain, data, now, planning);
            expect(operations.lift.has(name)).toBe(false);
            expect(mountainMotion(mountain, operations, planning)?.lifts ?? []).toEqual([]);
        }
    });

    it('keeps exact matches for distinct numbered lifts with the same stem', () => {
        const mountain = { ...view('heavenly'), liftNames: ['Echo #1', 'Echo #2'] };
        const data = report(mountain.id, [
            { kind: 'lift', name: 'Echo #1', status: 'closed' },
            { kind: 'lift', name: 'Echo #2', status: 'open' },
        ]);
        const { lift } = mountainStatus(mountain, data, now);
        expect(lift.get('Echo #1')?.status).toBe('closed');
        expect(lift.get('Echo #2')?.status).toBe('open');
    });

    it('recognizes Big Sky seat numbers only when the mapped capacity agrees and no other lift matches', () => {
        const mountain = view('big-sky-resort');
        const data = report(mountain.id, [
            { kind: 'lift', name: 'Lone Moose 3', status: 'closed' },
            { kind: 'lift', name: 'Southern Comfort 4', status: 'open' },
            { kind: 'lift', name: 'Highlands 4', status: 'open' },
            { kind: 'lift', name: 'Stagecoach 3', status: 'closed' },
        ]);
        const status = mountainStatus(mountain, data, now);
        expect(status.lift.size).toBe(2);
        expect(status.lift.get('Lone Moose Triple')?.status).toBe('closed');
        expect(mountainMotion(mountain, status)?.lifts.map(lift => lift.name)).toEqual(['Southern Comfort']);
        const conflict = { ...mountain, liftNames: [...mountain.liftNames, 'Lone Moose 3'] };
        expect(mountainStatus(conflict, data, now).lift.has('Lone Moose Triple')).toBe(false);
    });

    it.each(['open', 'scheduled'] as const)('keeps a shared Attelas closure when Bruson reports %s', service => {
        const verbier = report('verbier', [{ kind: 'lift', name: 'Attelas', status: 'closed' }]);
        verbier.source.name = 'Verbier';
        const bruson = report('bruson', [{ kind: 'lift', name: 'Attelas', status: service }]);
        const reports = new Map([[verbier.areaId, verbier]]);
        for (const id of ['verbier', 'bruson']) {
            const mountain = view(id);
            expect(mountain.lifts.some(lift => lift.name === 'Attelas')).toBe(true);
            const status = mountainOperations(mountain, { reports, now });
            expect(status.lift.get('Attelas')).toMatchObject({ status: 'closed', source: 'Verbier' });
            expect(mountainMotion(mountain, status, true)?.lifts).toEqual([]);
        }
        reports.set(bruson.areaId, bruson);
        for (const id of ['verbier', 'bruson']) {
            const mountain = view(id);
            const status = mountainOperations(mountain, { reports, now }, true);
            expect(status.lift.get('Attelas')?.status).toBe('closed');
            expect(mountainMotion(mountain, status, true)?.lifts).toEqual([]);
        }
    });

    it('uses the winning observation for shared schedules and keeps holds stationary', () => {
        const verbier = report('verbier', [{ kind: 'lift', name: 'Attelas', status: 'scheduled' }]);
        const bruson = report('bruson', [{ kind: 'lift', name: 'Attelas', status: 'closed' }]);
        const reports = new Map([[verbier.areaId, verbier], [bruson.areaId, bruson]]);
        for (const id of ['verbier', 'bruson']) {
            const mountain = view(id);
            const paths = () => mountainMotion(mountain, mountainOperations(mountain, { reports, now }, true), true);
            const other = bruson.terrain!.items[0];
            other.status = 'closed';
            delete other.updatedAt;
            expect(paths()?.examples.lifts).toEqual(new Set(['Attelas']));
            other.status = 'on-hold';
            other.updatedAt = at;
            expect(paths()?.lifts).toEqual([]);
        }
    });

    it('does not transfer names or invent lift motion for a partially shared group', () => {
        const mountain = view('gore-mountain');
        const other = report('gore-mountain-nordic-center', [{ kind: 'lift', name: mountain.lifts[0].name, status: 'closed' }]);
        const status = mountainStatus(mountain, other, now);
        expect(status.lift.size).toBe(0);
        expect(mountainMotion(mountain, status, true)?.lifts ?? []).toEqual([]);
    });

    it.each(['temporarily-closed', 'season-closed', 'zero'] as const)(
        'applies a shared %s report from either pin and allows only verified reopenings after a zero', reason => {
            const verbier = report('verbier', []);
            delete verbier.terrain;
            if (reason === 'zero') verbier.lifts = { open: 0 };
            else verbier.status = reason;
            const bruson = report('bruson', [{ kind: 'lift', name: 'Attelas', status: 'open' }]);
            const reports = new Map([[verbier.areaId, verbier], [bruson.areaId, bruson]]);
            for (const id of reports.keys()) {
                const mountain = view(id);
                for (const planning of [false, true]) {
                    const operations = mountainOperations(mountain, { reports, now }, planning);
                    expect(operations.lift.has('Attelas')).toBe(false);
                    const motion = mountainMotion(mountain, operations, planning);
                    expect(motion?.lifts ?? []).toEqual([]);
                    if (reason !== 'zero') expect(motion).toBeUndefined();
                }
            }
            verbier.reportedAt = '2026-12-17T17:50:00Z';
            const status = mountainOperations(view('bruson'), { reports, now });
            expect(status.lift.has('Attelas')).toBe(reason === 'zero');
        });

    it('blocks examples but preserves verified local openings after a partially overlapping zero count', () => {
        const mountain = view('gore-mountain');
        const name = mountain.lifts[0].name;
        const local = report(mountain.id, [{ kind: 'lift', name, status: 'open' }]);
        const other = report('gore-mountain-nordic-center', []);
        delete other.terrain;
        other.lifts = { open: 0 };
        const reports = new Map([[local.areaId, local], [other.areaId, other]]);
        expect(mountainOperations(mountain, { reports, now }).lift.get(name)?.status).toBe('open');
        reports.delete(local.areaId);
        const status = mountainOperations(mountain, { reports, now }, true);
        expect(mountainMotion(mountain, status, true)?.lifts ?? []).toEqual([]);
    });

    it('scopes closures to the resort under the camera when a neighboring resort has the same lift name', () => {
        const mountain = view('heavenly');
        const status = mountainStatus(mountain, report(mountain.id, [{ kind: 'lift', name: 'Sky', status: 'closed' }]), now);
        const paint = new Map<string, unknown>();
        const layer = { id: 'ski-resort-lifts' };
        const properties = { name: 'Sky Express', liftType: 'chair_lift', group: areaTerrainGroups(mountain.id)[0] };
        const map = {
            getZoom: () => 13, getLayer: (id: string) => id === layer.id || id === 'ski-resort-lift-stations', getSource: () => true,
            setPaintProperty: (id: string, _key: string, value: unknown) => paint.set(id, value),
            queryRenderedFeatures: () => [{ layer, properties }],
        } as unknown as MapLibreMap;
        syncMountainStatus(map, mountain, status);
        const colors = createExpression(paint.get(layer.id), 'layers[0].paint.line-color');
        if (colors.result === 'error') throw new Error(JSON.stringify(colors.value));
        const color = () => colors.value.evaluate({ zoom: 13 }, { type: 'LineString', properties });
        const station = createExpression(paint.get('ski-resort-lift-stations'), 'layers[0].paint.circle-stroke-color');
        if (station.result === 'error') throw new Error(JSON.stringify(station.value));
        const stationColor = () => station.value.evaluate({ zoom: 13 }, { type: 'Point', properties });
        expect(color()).toBe(mountainColors.closed);
        expect(stationColor()).toBe('transparent');
        expect(resortTerrainLabel(map, { x: 10, y: 20 }, mountain, status)).toContain('Closed');
        properties.group = areaTerrainGroups('whistler-blackcomb')[0];
        expect(color()).toBe(terrainColors.lift);
        expect(stationColor()).toBe('#18181b');
        expect(resortTerrainLabel(map, { x: 10, y: 20 }, mountain, status)).toBe('Sky Express · chair lift');
        syncMountainStatus(map);
        expect(paint.get(layer.id)).toBe(terrainColors.lift);
    });

    it('draws a light outline for an operator black diamond in a preview', () => {
        const mountain = view('brighton-resort');
        const status = mountainStatus(mountain, report(mountain.id, [
            { kind: 'trail', name: 'Backdoor', difficulty: 'Black Diamond', status: 'open' },
        ]), now);
        const paint = new Map<string, unknown>();
        syncMountainStatus({
            getLayer: (id: string) => id === 'ski-resort-lifts',
            setPaintProperty: (id: string, _key: string, value: unknown) => paint.set(id, value),
        } as unknown as MapLibreMap, mountain, status);
        const casing = createExpression(paint.get('ski-resort-run-outline'), 'layers[0].paint.line-color');
        if (casing.result === 'error') throw new Error(JSON.stringify(casing.value));
        const properties = { name: 'Backdoor', use: 'downhill', difficulty: 'easy', group: areaTerrainGroups(mountain.id)[0] };
        const color = () => casing.value.evaluate({ zoom: 13 }, { type: 'LineString', properties });
        expect(color()).toBe('#d4d4d8');
        properties.name = 'Other';
        expect(color()).toBe('#18181b');
        properties.difficulty = 'advanced';
        expect(color()).toBe('#d4d4d8');
    });

    it('uses an explicit operator grade for the skier, run line and popup, with closures taking priority', () => {
        const mountain = view('brighton-resort');
        const status = mountainStatus(mountain, report(mountain.id, [
            { kind: 'trail', name: 'Backdoor', difficulty: 'Blue', status: 'open' },
            { kind: 'trail', name: 'Evergreen', difficulty: 'Blue square', status: 'closed' },
        ]), now);
        expect(mountainMotion(mountain, status)?.runs.map(skierColor)).toEqual([mountainColors.blue]);
        const paint = new Map<string, unknown>();
        const properties = { name: 'Backdoor', use: 'downhill', difficulty: 'easy', group: areaTerrainGroups(mountain.id)[0] };
        const map = {
            getZoom: () => 13, getLayer: () => true, getSource: () => true,
            setPaintProperty: (layer: string, _key: string, value: unknown) => paint.set(layer, value),
            queryRenderedFeatures: () => [{ layer: { id: 'ski-resort-runs' }, properties }],
        } as unknown as MapLibreMap;
        syncMountainStatus(map, mountain, status);
        expect(resortTerrainLabel(map, { x: 10, y: 10 }, mountain, status))
            .toBe('Backdoor · Ski run · Blue · Open · Operator · Dec 17, 2026, 11:00 AM');
        const colors = createExpression(paint.get('ski-resort-runs'), 'layers[0].paint.line-color');
        if (colors.result === 'error') throw new Error(JSON.stringify(colors.value));
        const color = (name: string) => colors.value.evaluate({ zoom: 13 }, { type: 'LineString', properties: { ...properties, name } });
        expect(color('Backdoor')).toBe(mountainColors.blue);
        expect(color('Evergreen')).toBe(mountainColors.closed);
        expect(color('Other')).toBe(mountainColors.easy);
        expect(paint.get(overviewSource)).toBe(mountainColors.lift);
    });
});
