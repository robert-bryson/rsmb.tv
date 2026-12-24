import { describe, expect, it } from 'vitest';
import terrain from '../../projects/ski-status/data/resort-terrain.json';
import { skiAreaMapPoint, skiAreas } from '../features/ski-status/catalog';
import { terrainStatusText, type ResortReport } from '../features/ski-status/conditions';
import { markerDistances, projectTrack, skierColor, trackPosition, visibleTrackSpans } from '../features/ski-status/mountainMotion';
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
        expect(view('chapleau-ski-club-nordic').mapped).toBe(false);
        expect(view('whistler-blackcomb').lifts.length).toBeGreaterThan(1);
    });

    it.each([
        ['catamount-outdoor-family-center', 'Night Trail'],
        ['crosscut-mountain-sports-center', 'Crosscut Loop'],
        ['enchanted-forest-xc', 'Little John'],
        ['garnet-hill-xc', 'Blue Jay'],
        ['high-point-xc-ski-center', 'Cedar Swamp Trail'],
        ['plain-valley-ski-trails', 'Meadow Loop'],
        ['turpin-meadow-ranch', 'Willows Loop'],
    ])('keeps %s Nordic trails separate from nearby downhill facilities', (id, name) => {
        const mountain = view(id);
        expect(mountain.mapped).toBe(true);
        expect(mountain.lifts).toHaveLength(0);
        expect(mountain.trails.map(trail => trail.name)).toContain(name);
        expect(new Set(mountain.trails.map(trail => trail.use))).toEqual(new Set(['nordic']));
    });

    it('maps only the verified part of High Point and keeps the full ski inventory separate', () => {
        const id = 'high-point-xc-ski-center';
        expect(skiAreas.find(area => area.id === id)).toMatchObject({ trailCount: 4, nordicKm: 15 });
        const { trails, trailNames } = view(id);
        expect(trailNames).toEqual(['Cedar Swamp Trail', 'Scenic View Trail']);
        expect(trails.filter(trail => trail.name === 'Cedar Swamp Trail')).toHaveLength(6);
        expect(trails.find(trail => trail.name === 'Scenic View Trail')?.path).toContainEqual([-74.66461, 41.3193]);
    });

    it('connects the lighted Catamount loop to the Hub trailhead', () => {
        const night = view('catamount-outdoor-family-center').trails.filter(trail => trail.name === 'Night Trail');
        const [lon, lat] = skiAreaMapPoint(skiAreas.find(area => area.id === 'catamount-outdoor-family-center')!);
        const vertices = night.flatMap(trail => trail.path);
        expect(vertices.some(([x, y]) => Math.abs(x - lon) < 0.0002 && Math.abs(y - lat) < 0.0002)).toBe(true);
        expect(night).toHaveLength(3);
    });

    it('limits shared Alpine networks to the access gondola and local slopes', () => {
        expect(networks['brides-les-bains'].liftNames).toEqual(['Olympe 1', 'Olympe 2', 'Olympe 3']);
        expect(networks['brides-les-bains'].trailNames).toBeUndefined();
        expect(networks['samedan-survih'].trailNames).toEqual(['Survih Ost', 'Survih West']);
        expect(view('samedan-survih').lifts).toHaveLength(2);
    });

    it('keeps touring and guided terrain lift-free and excludes non-ski features', () => {
        const touring = view('dutch-hill-recreation-area');
        expect(touring.trails).toContainEqual(expect.objectContaining({ name: 'Lift Line', use: 'skitour' }));
        expect(touring.lifts).toHaveLength(0);
        const guided = view('island-lake-cat-skiing');
        expect(new Set(guided.trails.map(trail => trail.use))).toEqual(new Set(['downhill']));
        expect(guided.lifts).toHaveLength(0);
        expect(guided.runs).toHaveLength(0);
        expect(networks['catamount-outdoor-family-center'].trailNames).not.toContain('Snowshoe trail');
        expect(networks['enchanted-forest-xc'].trailNames).not.toContain('Yeti');
        expect(view('snowstar').mapped).toBe(false);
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

    it('preserves marker spacing across a long excursion outside the viewport', () => {
        const track = projectTrack([[0, 10], [2000, 10], [2000, 30], [0, 30]], ([x, y]) => ({ x, y }), false);
        const screen = { left: 0, right: 100, top: 0, bottom: 50 };
        const spans = visibleTrackSpans(track, screen);
        expect(spans).toEqual([{ start: 0, end: 120 }, { start: 3900, end: 4020 }]);
        expect([...markerDistances(spans, 60, 1237)]).toEqual([37, 97, 3937, 3997]);
        const skiers = (ranges: typeof spans) => [...markerDistances(ranges, 125, 850, 2)];
        const entireTrack = skiers([{ start: 0, end: track.length }]);
        expect(skiers(spans)).toEqual(entireTrack.filter(d => d <= 120 || d >= 3900));
        track.vertices[1].covered = true;
        expect(visibleTrackSpans(track, screen)).toEqual([spans[1]]);
        expect(visibleTrackSpans({ ...track, length: Infinity }, screen)).toEqual([]);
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
        return mountainMotion(mountain, mountainStatus(mountain, data, time, planning), planning);
    }

    it('shows examples only in All resorts and never turns them into open reports', () => {
        expect(motion(undefined, false)).toBeUndefined();
        expect(motion()).toEqual({ examples: {
            lifts: new Set(mountain.lifts.map(lift => lift.name)), runs: new Set(mountain.runs.map(run => run.name)),
        }, lifts: mountain.lifts, runs: mountain.runs });
        const both = motion(report(lift, trail));
        expect(both?.examples).toEqual({ lifts: new Set(), runs: new Set() });
        expect(both?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        expect(both?.runs.map(item => item.name)).toEqual(["Maggie's"]);
        expect(both).toEqual(motion(report(lift, trail), false));
    });

    it('applies status to each inventory separately and respects a zero open count or resort closure', () => {
        for (const status of ['closed', 'on-hold', 'unknown'] as const) {
            const data = report({ ...lift, status });
            expect(motion(data)?.lifts).toEqual([]);
            expect(motion(data)?.runs).toEqual(mountain.runs);
            expect(motion(data)?.examples.runs.size).toBeGreaterThan(0);
            expect(motion(data, false)).toBeUndefined();
        }
        expect(motion({ ...report(lift), trails: { open: 0, total: 100 } })?.runs).toEqual([]);
        expect(motion({ ...report(trail), lifts: { open: 0, total: 20 } })?.lifts).toEqual([]);
        expect(motion({ ...report(lift), status: 'temporarily-closed' })).toBeUndefined();
        expect(motion({ ...report(), status: 'season-closed', terrain: undefined })).toBeUndefined();
    });

    it('illustrates scheduled lifts before opening only in All resorts, even with zero lifts open', () => {
        const data = report(
            { ...lift, status: 'scheduled' },
            { ...lift, id: '3', name: 'Canyon', status: 'closed' },
            { ...lift, id: '4', name: 'Tamarack', status: 'on-hold' },
            { ...trail, status: 'scheduled' },
        );
        data.lifts = { open: 0, total: 3 };
        const status = mountainStatus(mountain, data, now, true);
        expect(status.lift.get('Sky Express')?.status).toBe('scheduled');
        expect(status.lift.get('Canyon Express')?.status).toBe('closed');
        const preview = motion(data);
        expect(preview?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        expect(preview?.examples.lifts).toEqual(new Set(['Sky Express']));
        expect(preview?.runs).toEqual([]);
        expect(motion(data, false)).toBeUndefined();
        expect(motion({ ...data, status: 'temporarily-closed' })).toBeUndefined();
        expect(motion({ ...data, status: 'season-closed' })).toBeUndefined();
        data.terrain!.retrievedAt = '2026-12-17T18:00:01Z';
        expect(motion(data)).toBeUndefined();
    });

    it('uses the last reported openings for examples after the entire inventory expires', () => {
        const stale = now + 24 * 60 * 60_000;
        const data = report(lift, trail, { ...lift, name: 'Canyon Express', status: 'closed' },
            { ...trail, name: 'California Trail', status: 'closed' });
        expect(motion(data, false, stale)).toBeUndefined();
        const sample = motion(data, true, stale);
        expect(sample?.examples).toEqual({ lifts: new Set(['Sky Express']), runs: new Set(["Maggie's"]) });
        expect(sample?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        expect(sample?.runs.map(item => item.name)).toEqual(["Maggie's"]);
        expect(motion(report(lift, { ...lift, id: 'other' }), true, stale)?.lifts).toEqual([]);
    });

    it('illustrates undated openings and scheduled lifts alongside closures only in All resorts', () => {
        const row = report(
            { ...lift, updatedAt: undefined }, { ...trail, updatedAt: undefined },
            { ...lift, id: '3', name: 'Canyon', status: 'closed', updatedAt: undefined },
            { ...trail, id: '4', name: 'California Trail', status: 'closed', updatedAt: undefined },
            { ...lift, id: '5', name: 'Tamarack', status: 'scheduled', updatedAt: undefined },
            { ...lift, id: '6', name: 'Dipper', status: 'on-hold', updatedAt: undefined },
            { ...lift, id: '7', name: 'Stagecoach', status: 'unknown', updatedAt: undefined },
        );
        row.terrain!.source = { ...row.source, url: 'https://example.test/terrain' };
        const planning = mountainStatus(mountain, row, now, true);
        expect(planning.lift.get('Canyon Express')).toMatchObject({ status: 'closed', age: 'age unknown', time: undefined });
        expect(planning.trail.get('California Trail')).toMatchObject({ status: 'closed', age: 'age unknown', time: undefined });
        expect(motion(row)?.lifts.map(item => item.name)).toEqual(['Sky Express', 'Tamarack Express']);
        expect(motion(row)?.runs.map(item => item.name)).toEqual(["Maggie's"]);
        expect(motion(row)?.examples).toEqual({ lifts: new Set(['Sky Express', 'Tamarack Express']), runs: new Set(["Maggie's"]) });
        expect(motion(row, false)).toBeUndefined();
        expect(mountainStatus(mountain, row, now).lift.size).toBe(0);
        expect(motion({ ...row, status: 'temporarily-closed' })).toBeUndefined();
        expect(motion({ ...row, lifts: { open: 0, total: 20 } })?.lifts.map(item => item.name)).toEqual(['Tamarack Express']);
    });

    it('keeps a mixed inventory truthful and rejects future observations and retrievals', () => {
        const mixed = report(lift, { ...lift, id: '3', name: 'Canyon Express', updatedAt: undefined },
            { ...lift, id: '4', name: 'Tamarack Express', updatedAt: '2026-12-17T16:00:00Z' },
            { ...lift, id: '5', name: 'Pioneer', updatedAt: '2026-12-17T18:01:00Z' }, trail);
        expect(motion(mixed)?.lifts.map(item => item.name).sort()).toEqual(['Canyon Express', 'Sky Express']);
        expect(motion(mixed)?.examples.lifts).toEqual(new Set(['Canyon Express']));
        expect(motion(mixed, false)?.lifts.map(item => item.name)).toEqual(['Sky Express']);
        mixed.terrain!.retrievedAt = '2026-12-17T18:00:01Z';
        expect(motion(mixed)).toBeUndefined();
        expect(terrainStatusText(lift, mixed, now)).toBe('Open (age unknown)');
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

    it('does not infer a later reopening from a date-only zero count', () => {
        const data = report(lift, trail);
        delete data.reportedAt;
        data.reportedOn = '2026-12-17';
        data.validThrough = '2026-12-18T07:59:59Z';
        data.lifts = { open: 0, total: 2 };
        for (const planning of [true, false]) expect(motion(data, planning)?.lifts).toEqual([]);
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
        expect(motion(row)?.runs.map(run => run.name)).toEqual(Date.parse(retrievedAt) <= now ? ["Maggie's"] : []);
        expect(terrainStatusText(undated, row, now)).toBe('Open (age unknown)');
    });

    it('uses an undated trail’s own bulletin and never borrows a time for lifts or separate inventories', () => {
        const row = report({ ...lift, updatedAt: undefined }, { ...trail, updatedAt: undefined });
        const status = mountainStatus(mountain, row, now);
        expect(status.lift.size).toBe(0);
        expect(status.trail.get("Maggie's")).toEqual({ status: 'open', time: 'Dec 17, 2026, 10:00 AM',
            source: 'Operator', url: row.source.url });
        row.terrain!.source = { ...row.source, url: 'https://example.test/other' };
        expect(mountainStatus(mountain, row, now).trail.size).toBe(0);
        expect(mountainStatus(mountain, report({ ...lift, status: 'closed', updatedAt: '2026-12-17T16:59:59Z' }), now).lift.size).toBe(0);
    });

    it('retains the trail bulletin date after expiry without assigning it to a lift', () => {
        const data = report({ ...lift, updatedAt: undefined }, { ...trail, updatedAt: undefined, status: 'closed' });
        delete data.reportedAt;
        data.reportedOn = '2026-12-17';
        data.validThrough = '2026-12-18T07:59:59Z';
        const nextDay = Date.parse('2026-12-18T08:00:00Z');
        const status = mountainStatus(mountain, data, nextDay, true);
        expect(status.trail.get("Maggie's")).toMatchObject({ status: 'closed', age: 'stale', time: data.reportedOn });
        expect(status.lift.get('Sky Express')?.time).toBeUndefined();
        expect(mountainStatus(mountain, data, nextDay).trail.size).toBe(0);
    });

    it('keeps an expired bulletin opening still while another trail has a current observation', () => {
        const row = report({ ...trail, updatedAt: undefined }, { ...trail, id: '3', name: 'Ridge Run', status: 'closed' });
        row.reportedAt = '2026-12-16T18:00:00Z';
        const status = mountainStatus(mountain, row, now, true);
        expect(status.trail.get("Maggie's")?.time).toContain('Dec 16, 2026');
        expect(motion(row)?.runs).toEqual([]);
        expect(motion(row, true, now + 86_400_000)?.runs.map(run => run.name)).toEqual(["Maggie's"]);
    });

    it('rejects a future bulletin date while keeping a separate terrain report independent', () => {
        const row = report({ ...trail, updatedAt: undefined });
        delete row.reportedAt;
        row.reportedOn = '2026-12-18';
        expect(mountainStatus(mountain, row, now, true).trail.size).toBe(0);
        expect(motion(row)?.runs).toEqual([]);
        row.terrain!.source = { ...row.source, url: 'https://example.test/trails' };
        expect(motion(row)?.examples.runs).toEqual(new Set(["Maggie's"]));
    });
});
