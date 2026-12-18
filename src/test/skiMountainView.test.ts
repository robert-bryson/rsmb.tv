import { describe, expect, it } from 'vitest';
import terrain from '../../projects/ski-status/data/resort-terrain.json';
import { skiAreaMapPoint, skiAreas } from '../features/ski-status/catalog';
import { terrainStatusText, type ResortReport } from '../features/ski-status/conditions';
import { projectTrack, skierColor, trackPosition } from '../features/ski-status/mountainMotion';
import { mountainMotion } from '../features/ski-status/mountainStatus';
import { mountainCamera, mountainView, zoomPitch } from '../features/ski-status/mountainView';
import { mountainColors } from '../features/ski-status/resortTerrainData';
import { encodeSkiMapCamera } from '../features/ski-status/skiMapArea';
import { mountainStatus, networks, view } from './helpers/skiMountains';

describe('ski area mountain views', () => {
    it('flattens the last part of a zoom out and keeps the full tilt on wide mountain fits', () => {
        for (const full of [9.8, 11]) {
            expect(zoomPitch(full + 1, full)).toBe(40);
            expect(zoomPitch(full, full)).toBe(40);
            expect(zoomPitch(full - 0.75, full)).toBeCloseTo(20);
            expect(zoomPitch(full - 1.5, full)).toBe(0);
            expect(zoomPitch(full - 3, full)).toBe(0);
        }
    });

    it('provides a finite, shareable camera for every area and fits the rotated networks on desktop and phones', () => {
        expect(Object.keys(networks).sort()).toEqual(Object.keys(terrain.groupsByArea).sort());
        const failures: string[] = [];
        for (const area of skiAreas) {
            const mountain = mountainView(area, networks[area.id]);
            const { range, outline, lifts, trails } = mountain;
            if (!(range[0] < range[1]) || (mountain.mapped && area.skiing !== 'indoor' && !lifts.length && !trails.length)) failures.push(area.id);
            if (lifts.some(lift => lift.low >= lift.high || lift.path.length < 2)) failures.push(area.id);
            for (const [width, height] of [[320, 308], [390, 341], [1022, 790]]) {
                const fit = mountainCamera(mountain, width, height, '2d');
                const tilted = mountainCamera(mountain, width, height, '3d');
                if (!encodeSkiMapCamera(fit) || !encodeSkiMapCamera(tilted) || fit.pitch || tilted.pitch !== 40) failures.push(area.id);
                const scale = 512 * 2 ** fit.zoom / (2 * Math.PI);
                const angle = fit.bearing * Math.PI / 180;
                const lat = (degrees: number) => Math.log(Math.tan(Math.PI / 4 + degrees * Math.PI / 360));
                for (const [x, y] of [...outline, skiAreaMapPoint(area), ...lifts.flatMap(lift => lift.path)]) {
                    const dx = (x - fit.center[0]) * Math.PI / 180 * scale;
                    const dy = (lat(fit.center[1]) - lat(y)) * scale;
                    const sx = width / 2 + dx * Math.cos(angle) + dy * Math.sin(angle);
                    const sy = height / 2 + dy * Math.cos(angle) - dx * Math.sin(angle);
                    if (!(sx > 10 && sx < width - 10 && sy > 55 && sy < height - 10)) failures.push(area.id);
                }
            }
        }
        expect([...new Set(failures)]).toEqual([]);
    });

    it('keeps arrivals, measured lift terminals and named summits distinct', () => {
        const heavenly = view('heavenly');
        expect(heavenly.bearing).toBe(160);
        expect(heavenly.landmarks).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: 'Sky Express', kind: 'lift', elevationFt: 9962 }),
            expect.objectContaining({ name: 'Monument Peak', kind: 'peak', elevationFt: 10067 }),
            expect.objectContaining({ name: 'Village Gondola', kind: 'base', elevationFt: 6285 }),
        ]));
        expect(view('whaleback').landmarks.find(item => item.kind === 'lift')).toMatchObject({ name: 'Sky Lift', estimatedM: 543 });
        expect(view('snowshoe-mountain').bearing).toBe(0);
        expect(view('bear-basin-nordic-center').lifts).toHaveLength(0);
        expect(view('catamount-outdoor-family-center').mapped).toBe(false);
        expect(view('whistler-blackcomb').lifts.length).toBeGreaterThan(1);
    });

    it('only counts known chair seats and animates rated downhill trails', () => {
        const heavenly = view('heavenly');
        expect(heavenly.lifts).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: 'Sky Express', kind: 'chair_lift', seats: 4 }),
            expect.objectContaining({ name: 'Heavenly Gondola', kind: 'gondola' }),
        ]));
        expect(new Set(heavenly.lifts.map(lift => lift.seats))).toEqual(new Set([undefined, 2, 3, 4, 6]));
        expect(new Set(heavenly.runs.map(skierColor))).toEqual(new Set([mountainColors.easy, mountainColors.blue, mountainColors.advanced]));
        expect(view('bear-basin-nordic-center').runs).toHaveLength(0);
        for (const area of skiAreas) {
            const { lifts, runs, trailNames } = mountainView(area, networks[area.id]);
            expect(lifts.every(lift => lift.seats === undefined || (lift.kind === 'chair_lift'
                && Number.isInteger(lift.seats) && lift.seats >= 1 && lift.seats <= 8))).toBe(true);
            expect(new Set(runs.map(run => run.name)).size).toBe(runs.length);
            expect(runs.every(run => run.name && trailNames.includes(run.name) && run.path.length >= 2 && run.path.flat().every(Number.isFinite)
                && ['novice', 'easy', 'intermediate', 'advanced', 'expert', 'extreme'].includes(run.grade))).toBe(true);
        }
    });

    it('uses local run colors for moving skiers', () => {
        const run = view('heavenly').runs[0];
        expect(skierColor({ ...run, convention: 'europe', grade: 'easy' })).toBe(mountainColors.blue);
        expect(skierColor({ ...run, convention: 'japan', grade: 'easy' })).toBe(mountainColors.easy);
        for (const convention of ['europe', 'japan']) {
            expect(skierColor({ ...run, convention, grade: 'intermediate' })).toBe(mountainColors.red);
        }
    });

    it('hides segments behind a ridge without joining the visible ends of a path', () => {
        const track = projectTrack([[0, 0], [64, 0]], ([x, y]) => ({ x, y, covered: x === 32 }), true);
        expect(trackPosition(track, 24).covered).toBe(true);
        expect(trackPosition(track, 40).covered).toBe(true);
        expect(trackPosition(track, 56)).toMatchObject({ x: 56, covered: false });
    });

    it('traverses bends in source order at uniform screen speed and carves on both sides of the run', () => {
        const track = projectTrack([[0, 0], [0, 0], [40, 0], [40, 12]], ([x, y]) => ({ x, y }), false);
        expect(track.length).toBe(52);
        expect(trackPosition(track, 9.5, 2)).toMatchObject({ x: 9.5, y: 2 });
        expect(trackPosition(track, 28.5, 2)).toMatchObject({ x: 28.5, y: -2 });
        expect(trackPosition(track, 45)).toEqual({ x: 40, y: 5, angle: Math.PI / 2, covered: false });
        const projected = projectTrack([[0, 0], [64, 0]], ([x]) => ({ x, y: x === 32 ? 10 : 0 }), true);
        expect(trackPosition(projected, projected.length / 2).y).toBeCloseTo(10);
    });
});

describe('reported mountain operations', () => {
    const mountain = view('heavenly');
    const at = '2026-12-17T18:00:00Z';
    const now = Date.parse(at);
    type Item = NonNullable<ResortReport['terrain']>['items'][number];
    const lift: Item = { id: '1', kind: 'lift', name: 'Sky', status: 'open', updatedAt: at };
    const trail: Item = { id: '2', kind: 'trail', name: 'Maggie’s', status: 'open', updatedAt: at };
    const report = (...items: Item[]): ResortReport => ({
        areaId: mountain.id, status: 'limited', reportedAt: at, retrievedAt: at,
        source: { name: 'Operator', url: 'https://example.test/mountain', exportable: false },
        terrain: { items },
    });

    function motion(data?: ResortReport, planning = true, time = now) {
        return mountainMotion(mountain, mountainStatus(mountain, data, time), planning);
    }

    it('shows examples only in All resorts and never turns them into open reports', () => {
        expect(motion(undefined, false)).toBeUndefined();
        expect(motion()).toEqual({ examples: { lifts: true, runs: true }, lifts: mountain.lifts, runs: mountain.runs });
        const both = motion(report(lift, trail));
        expect(both?.examples).toEqual({ lifts: false, runs: false });
        expect(both?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        expect(both?.runs.map(item => item.name)).toEqual(["Maggie's"]);
        expect(both).toEqual(motion(report(lift, trail), false));
    });

    it('applies status to each inventory separately and respects a zero open count or resort closure', () => {
        for (const status of ['closed', 'scheduled', 'on-hold', 'unknown'] as const) {
            const data = report({ ...lift, status });
            expect(motion(data)).toEqual({ examples: { lifts: false, runs: true }, lifts: [], runs: mountain.runs });
            expect(motion(data, false)).toBeUndefined();
        }
        expect(motion({ ...report(lift), trails: { open: 0, total: 100 } })?.runs).toEqual([]);
        expect(motion({ ...report(trail), lifts: { open: 0, total: 20 } })?.lifts).toEqual([]);
        expect(motion({ ...report(lift), status: 'temporarily-closed' })).toBeUndefined();
        expect(motion({ ...report(), status: 'season-closed', terrain: undefined })).toBeUndefined();
    });

    it('uses only last reported open paths for examples after the entire inventory expires', () => {
        const stale = now + 24 * 60 * 60_000;
        const data = report(lift, trail, { ...lift, name: 'Canyon Express', status: 'closed' },
            { ...trail, name: 'California Trail', status: 'closed' });
        expect(motion(data, false, stale)).toBeUndefined();
        const sample = motion(data, true, stale);
        expect(sample?.examples).toEqual({ lifts: true, runs: true });
        expect(sample?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        expect(sample?.runs.map(item => item.name)).toEqual(["Maggie's"]);
        expect(motion(report(lift, { ...lift, id: 'other' }), true, stale)?.lifts).toEqual([]);
    });

    it('does not interpret an unknown age, a future retrieval or a mixed list as expired', () => {
        const undated = report({ ...lift, updatedAt: undefined }, trail);
        expect(motion(undated)?.lifts).toEqual([]);
        const future = report(lift, trail);
        future.terrain!.retrievedAt = '2026-12-17T18:00:01Z';
        expect(motion(future)).toBeUndefined();
        expect(terrainStatusText(lift, future, now)).toBe('Open (age unknown)');
        const mixed = report({ ...lift, updatedAt: '2026-12-17T16:00:00Z' },
            { ...lift, id: '3', name: 'Canyon Express', updatedAt: undefined }, trail);
        expect(motion(mixed)?.lifts).toEqual([]);
    });

    it('honors a newer zero count in both modes and permits a later reopening', () => {
        const earlier = '2026-12-17T17:30:00Z';
        const counts = { lifts: { open: 0, total: 12 }, trails: { open: 0, total: 33 } };
        const withdrawn = { ...report({ ...lift, updatedAt: earlier }, { ...trail, updatedAt: earlier }), ...counts };
        const reopened = { ...report(lift, trail), ...counts, reportedAt: earlier };
        for (const planning of [false, true]) {
            expect(motion(withdrawn, planning)).toBeUndefined();
            expect(motion(reopened, planning)).toEqual(motion(report(lift, trail)));
        }
    });

    it('matches lift aliases and punctuation, keeping trails, lifts and sectors distinct', () => {
        const status = mountainStatus(mountain, report(lift, trail,
            { ...lift, id: '3', name: "Patsy's", status: 'closed' },
            { ...trail, id: '4', name: "Patsy's" },
            { ...lift, id: '5', name: 'Canyon Express #12', status: 'scheduled' },
            { ...lift, id: '6', name: 'Dipper Express', status: 'on-hold' },
            { ...lift, id: '7', name: 'Gunbarrel Express', status: 'unknown' }), now);
        expect([...status.lift].map(([name, item]) => [name, item.status])).toEqual(expect.arrayContaining([
            ['Sky Express', 'open'], ["Patsy's", 'closed'], ['Canyon Express', 'scheduled'], ['Dipper Express', 'on-hold'],
        ]));
        expect(status.lift.has('Gunbarrel Express')).toBe(false);
        const active = mountainMotion(mountain, status);
        expect(active?.lifts.map(x => x.name)).toEqual(['Sky Express']);
        expect(active?.runs.map(x => x.name).sort()).toEqual(["Maggie's", "Patsy's"]);
    });

    it('rejects duplicate names, ambiguous lift aliases, partial trail names and other areas', () => {
        const ambiguous = { ...mountain, liftNames: ['Sky Express', 'Sky Chair', 'Skyline', 'Echo #2'] };
        const status = mountainStatus(ambiguous, report(lift, { ...lift, id: '3', name: 'Echo #1' },
            trail, { ...trail, id: '4', area: 'West', status: 'closed' },
            { ...trail, id: '5', name: 'Upper Ridge Run' }), now);
        expect(status.lift.size + status.trail.size).toBe(0);
        expect(mountainMotion(mountain, mountainStatus(mountain, { ...report(lift), areaId: 'whistler-blackcomb' }, now))).toBeUndefined();
    });

    it('requires a current item before showing open or closed, even with operating totals', () => {
        const row = report(lift, { ...trail, status: 'closed' });
        expect(mountainStatus(mountain, row, now + 3_600_001).lift.size).toBe(0);
        expect(mountainStatus(mountain, row, now + 3_600_001).trail.get("Maggie's")?.status).toBe('closed');
        expect(mountainStatus(mountain, row, Date.parse('2026-12-18T08:00:00Z')).trail.size).toBe(0);
        expect(mountainStatus(mountain, row, now - 1).trail.size).toBe(0);
        for (const source of [undefined, { ...row, terrain: undefined, lifts: { open: 10 }, trails: { open: 50 } },
            { ...row, status: 'season-closed' as const }]) {
            expect(mountainMotion(mountain, mountainStatus(mountain, source, now))).toBeUndefined();
        }
    });

    it.each(['2026-12-16T18:00:00Z', '2026-12-17T18:00:01Z'])('keeps a separately fetched trail list from %s unverified', retrievedAt => {
        const undated = { ...trail, updatedAt: undefined };
        const row = report(undated);
        row.terrain = { ...row.terrain!, retrievedAt, source: row.source };
        expect(mountainStatus(mountain, row, now).trail.size).toBe(0);
        expect(motion(row)?.runs).toEqual([]);
        expect(terrainStatusText(undated, row, now)).toBe('Open (age unknown)');
    });

    it('uses an undated trail’s own bulletin and never borrows a time for lifts or separate inventories', () => {
        const row = report({ ...lift, updatedAt: undefined }, { ...trail, updatedAt: undefined });
        const status = mountainStatus(mountain, row, now);
        expect(status.lift.size).toBe(0);
        expect(status.trail.get("Maggie's")).toEqual({ status: 'open', time: 'Dec 17, 2026, 10:00 AM', source: 'Operator' });
        row.terrain!.source = { ...row.source, url: 'https://example.test/other' };
        expect(mountainStatus(mountain, row, now).trail.size).toBe(0);
        expect(mountainStatus(mountain, report({ ...lift, status: 'closed', updatedAt: '2026-12-17T16:59:59Z' }), now).lift.size).toBe(0);
    });
});
