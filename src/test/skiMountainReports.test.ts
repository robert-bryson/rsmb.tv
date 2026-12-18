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

    it('keeps a shared Attelas closure when the camera moves from Verbier to Bruson', () => {
        const verbier = report('verbier', [{ kind: 'lift', name: 'Attelas', status: 'closed' }]);
        verbier.source.name = 'Verbier';
        const bruson = report('bruson', [{ kind: 'lift', name: 'Attelas', status: 'open' }]);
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
            expect(mountainOperations(view(id), { reports, now }).lift.get('Attelas')?.status).toBe('closed');
        }
    });

    it('does not transfer names or invent lift motion for a partially shared group', () => {
        const mountain = view('gore-mountain');
        const other = report('gore-mountain-nordic-center', [{ kind: 'lift', name: mountain.lifts[0].name, status: 'closed' }]);
        const status = mountainStatus(mountain, other, now);
        expect(status.lift.size).toBe(0);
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
