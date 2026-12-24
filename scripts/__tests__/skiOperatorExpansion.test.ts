// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { liftService, recentLiftEvidence, skiDayStatus } from '../../src/features/ski-status/conditions';
import { collectorState, selectWork } from '../../projects/ski-status/scripts/collection-schedule';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { coverageAreas, coverageHours, cutoff } from '../../projects/ski-status/scripts/coverage-registry';
import { auditTrial, pairedComparison, trialSummary } from '../../projects/ski-status/scripts/monitor-trial';
import { availableCandidates } from '../../projects/ski-status/scripts/operator-candidates';
import { mammothWinter, meadowsLifts } from '../../projects/ski-status/scripts/operator-inventories';
import { captureDecisions, replayDecisions } from '../../projects/ski-status/scripts/operator-replay';
import { OperatorTrial, selectCandidates } from '../../projects/ski-status/scripts/operator-trial';
import { RequestPolicy } from '../../projects/ski-status/scripts/request-policy';
import { meetsTrialTarget, trialOptions } from '../../projects/ski-status/scripts/run-trial';
import { TrialWindow } from '../../projects/ski-status/scripts/trial-window';
import { sourceInventory } from '../../projects/ski-status/scripts/source-inventory';

const day = '2026-12-16';
const checked = '2026-12-16T18:55:00.000Z';
const now = Date.parse(checked);
const mammoth = selectCandidates('mammoth-mountain')[0];
const meadows = selectCandidates('mt-hood-meadows')[0];
const castle = selectCandidates('castle-mountain-resort')[0];
const requests = { requests: 0, bytes: 0, units: 0, failed: 0, denied: 0, limited: 0, deferred: 0 };

// Reduced synthetic records follow the two December 16 winter responses.
function winter(status = 'Open') {
    const lift = { Name: 'Broadway Express 1', Id: 776, MountainAreaName: 'Main Lodge', LiftType: 'High-Speed 6 Chair',
        UpdateDate: '2026-12-16T10:20:00-0800', Status: status, StatusEnglish: status.toLowerCase() };
    return { Name: 'Mammoth Mountain', OperatingStatus: 'Open', LastUpdate: checked,
        SnowReport: { LastUpdate: '2026-12-16T10:13:28-0800', TotalLifts: 1, TotalOpenLifts: Number(status === 'Open'),
            Report: '<div>Wednesday, <em>December 16, 2026 10:10AM</em> – We are open for skiing today. Lift Status: 1 lifts are open. One gondola is on hold.</div>' },
        MountainAreas: [{ Id: 470, Name: 'Main Lodge', Lifts: [lift] }] };
}
function hood() {
    const chair = { id: '8441', type: 'SKI_LIFT', name: 'Mt. Hood Express', operating: true,
        openingStatus: 'FORECAST', openingStatusCompl: 'FORECAST', lastModified: '2026-12-16T10:15:00.000-08:00' };
    return { data: [{ name: 'Lifts', id: '736', parentId: 644, timeZone: 'America/Los_Angeles',
        lifts: [chair, { ...chair, id: '8436', name: 'Daisy', openingStatus: 'CLOSED', openingStatusCompl: 'CLOSED' }] }],
        counters: [{ name: 'Lifts', open: 0, pending: 1, closed: 1 }] };
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('bounded trial runs', () => {
    it('requires both publishers and a roster to stop on a complete comparison', () => {
        const days = 86_400_000;
        expect(trialOptions([], now)).toMatchObject({ candidates: [], finish: now + 7 * days });
        const args = ['--operators', 'all', '--with-hosted', '--until-complete'];
        const paired = trialOptions(args, now);
        expect(paired).toMatchObject({ paired: true, untilComplete: true, finish: now + 9 * days });
        expect(paired.candidates).toHaveLength(8);
        expect(() => trialOptions(['--operators', 'all', '--until-complete'])).toThrow(/requires/);
        expect(() => trialOptions(['--with-hosted', '--until-complete'])).toThrow(/requires/);
        const finish = new Date(now + days).toISOString();
        expect(trialOptions([...args, finish], now).finish).toBe(now + days);
        for (const flag of [checked, day, 'invalid', new Date(now + 10 * days).toISOString()]) {
            expect(() => trialOptions([...args, flag], now)).toThrow();
        }
        expect(() => trialOptions([...args, checked, finish], now)).toThrow(/one UTC/);
    });
});

describe('separate daily decisions and timestamped inventories', () => {
    it('records the evidence gap for all 17 resorts and keeps blocked readers off the schedule', () => {
        const { benchmarkGaps, trials, rows } = sourceInventory();
        expect(benchmarkGaps).toHaveLength(17);
        expect(benchmarkGaps.every(row => row.reason)).toBe(true);
        expect(benchmarkGaps.filter(row => row.reason?.includes('terrain generation'))).toHaveLength(8);
        expect(trials.filter(row => !row.default)).toMatchObject([
            { areaId: 'mammoth-mountain', origin: 'platform' }, { areaId: 'mt-hood-meadows', fields: ['lifts'], coverage: 'lifts only' },
        ]);
        for (const id of ['red-mountain-resort', 'brundage-mountain-resort', 'vail-mountain', 'disentis', 'bear-mountain']) {
            expect(() => selectCandidates(id)).toThrow();
            expect(rows.find(row => row.areaId === id)?.candidate).toBeUndefined();
        }
    });

    it('does not infer skiing or a closure from expected lifts, a feed timestamp or an open flag', () => {
        const payload = winter('Expected');
        payload.SnowReport.Report = payload.SnowReport.Report.replace('1 lifts are open', '22 lifts are expected to spin today');
        const report = mammothWinter.parse(payload, mammoth, checked);
        expect(report).toMatchObject({ status: 'unknown', reportedAt: '2026-12-16T18:10:00.000Z' });
        expect(recentLiftEvidence(report, now)).toMatchObject({ scheduled: 1, open: 0 });
        expect(liftService(report, now + 26 * 60_000)?.recentOpen).toBeUndefined();
        expect(skiDayStatus(report, now)).toBe('unknown');
    });

    it('requires matching current service and a dated skiing decision, independent of a single hold', () => {
        const payload = winter();
        expect(mammothWinter.parse(payload, mammoth, checked)).toMatchObject({ status: 'limited', lifts: { open: 1, total: 1 } });
        for (const text of ['We are not open for skiing today.', 'We will be open for skiing tomorrow.', 'All lifts are closed.']) {
            const data = winter();
            data.SnowReport.Report = data.SnowReport.Report.replace('We are open for skiing today.', text);
            expect(mammothWinter.parse(data, mammoth, checked).status).toBe('unknown');
        }
        payload.MountainAreas[0].Lifts[0].LiftType = 'Gondola';
        expect(mammothWinter.parse(payload, mammoth, checked).status).toBe('unknown');
        payload.SnowReport.Report = payload.SnowReport.Report.replace('December 16', 'December 15');
        const stale = mammothWinter.parse(payload, mammoth, checked);
        expect(stale.reportedAt).toBeUndefined();
        expect(recentLiftEvidence(stale, now)?.open).toBe(1);
    });

    it('rejects a different publisher, an impossible total, duplicates, wrong offsets and future observations', () => {
        const data = winter();
        const parse = () => mammothWinter.parse(data, mammoth, checked);
        data.Name = 'Other';
        expect(parse).toThrow();
        data.Name = 'Mammoth Mountain';
        data.SnowReport.TotalOpenLifts = 2;
        expect(parse).toThrow(/total/);
        data.SnowReport.TotalOpenLifts = 1;
        const [chair] = data.MountainAreas[0].Lifts;
        data.MountainAreas[0].Lifts.push(chair);
        expect(parse).toThrow(/unique/i);
        data.MountainAreas[0].Lifts.pop();
        chair.UpdateDate = '2026-12-16T10:10:00-0700';
        expect(parse).toThrow(/offset/);
        chair.UpdateDate = '2026-12-16T11:10:00-0800';
        expect(parse).toThrow(/time/);
        chair.UpdateDate = '2026-11-01T01:30:00-0700';
        expect(parse).toThrow(/time/);
    });

    it('rejects conflicting corrections, duplicate lift statements and non-ski transport', () => {
        for (const correction of ['We are now closed.', 'All lifts are on wind hold.', 'No longer open.',
            'Operations are delayed.', 'Lift Status: 0 lifts are open.']) {
            const data = winter();
            data.SnowReport.Report += '<p>' + correction + '</p>';
            expect(mammothWinter.parse(data, mammoth, checked).status, correction).toBe('unknown');
        }
        for (const type of ['gondola', 'Shuttle', 'Tram', 'Unknown']) {
            const data = winter();
            data.MountainAreas[0].Lifts[0].LiftType = type;
            expect(mammothWinter.parse(data, mammoth, checked).status, type).toBe('unknown');
        }
    });

    it('isolates invalid bulletin fields and unrelated sector counters from valid named lift observations', () => {
        for (const fields of [{ LastUpdate: null }, { Report: null }, { LastUpdate: 'Invalid' }]) {
            const data = winter();
            const report = mammothWinter.parse({ ...data, SnowReport: { ...data.SnowReport, ...fields } }, mammoth, checked);
            expect(report.status).toBe('unknown');
            expect(report.reportedAt).toBeUndefined();
            expect(recentLiftEvidence(report, now)?.open).toBe(1);
        }
        const data = hood();
        const mixed = { ...data, counters: [...data.counters, { name: 'Parking Lots', open: null }] };
        expect(meadowsLifts.parse(mixed, meadows, checked).lifts).toEqual({ open: 0, total: 2 });
        expect(() => meadowsLifts.parse({ ...data, counters: [...data.counters, { name: 'Lifts' }] }, meadows, checked)).toThrow();
    });

    it('requires a current full Meadows inventory for totals and keeps scheduled lifts separate', () => {
        const payload = hood();
        const read = () => meadowsLifts.parse(payload, meadows, checked);
        const report = read();
        expect(report.status).toBe('unknown');
        expect(report.reportedAt).toBeUndefined();
        expect(liftService(report, now)).toMatchObject({ scheduled: 1, open: 0, recentOpen: 0 });
        expect(liftService(report, now + 21 * 60_000)?.recentOpen).toBeUndefined();
        payload.data[0].lifts[1].lastModified = '2026-04-12T16:01:00.000-07:00';
        expect(read().lifts).toBeUndefined();
        expect(recentLiftEvidence(read(), now)).toMatchObject({ count: 1, scheduled: 1 });
        payload.data[0].lifts[0].openingStatusCompl = 'OPEN';
        expect(recentLiftEvidence(read(), now)).toBeUndefined();
        payload.data[0].parentId = 643;
        expect(read).toThrow();
        payload.data.push(hood().data[0]);
        expect(read).toThrow(/sector/);
    });

    it('keeps the eight original members stable and limits a new endpoint to two slots across restarts', async () => {
        const original = selectCandidates('all');
        expect(original).toHaveLength(8);
        expect(selectCandidates('all,mammoth-mountain')).toHaveLength(9);
        expect(() => selectCandidates('all,mammoth-mountain,mt-hood-meadows')).toThrow(/one new/);
        expect(new OperatorTrial(original).revision).toBe(new OperatorTrial([...original].reverse()).revision);
        expect(new OperatorTrial(original).revision).not.toBe(new OperatorTrial([mammoth]).revision);
        const state = collectorState.parse({});
        vi.useFakeTimers({ toFake: ['Date'] });
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const check = async (time: string) => {
            const at = Date.parse(day + 'T' + time + ':00-08:00');
            vi.setSystemTime(at);
            const trial = new OperatorTrial([meadows]);
            await trial.finish(state, new RequestPolicy(state.http), at, {}, Date.now);
            return trial.get(meadows.areaId);
        };
        const early = hood();
        for (const lift of early.data[0].lifts) lift.lastModified = '2026-12-16T07:30:00.000-08:00';
        fetch.mockResolvedValueOnce(Response.json(early, { headers: { etag: 'one' } }))
            .mockResolvedValueOnce(new Response(null, { status: 304 }));
        expect(await check('07:35')).toMatchObject({ freshness: 'missing' });
        const first = await check('07:40');
        expect(first).toMatchObject({ poll: 'accepted', scheduled: 1, recentOpen: 0 });
        await check('09:15');
        const later = await check('10:40');
        expect(later?.receivedAt).toBe(first?.receivedAt);
        expect(later?.recentOpen).toBeUndefined();
        await check('16:30');
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[1][1].headers['if-none-match']).toBe('one');
        expect(state.http.operatorUsage).toHaveLength(2);
    });

    it('suspends a JSON endpoint that returns an access denial with HTTP 200', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const state = collectorState.parse({});
        const fetch = vi.fn(async () => new Response('<html><title>Access denied</title></html>'));
        vi.stubGlobal('fetch', fetch);
        for (const time of ['07:40', '10:40']) {
            vi.setSystemTime(new Date(day + 'T' + time + ':00-08:00'));
            const trial = new OperatorTrial([mammoth]);
            await trial.finish(state, new RequestPolicy(state.http), Date.now(), {});
            expect(trial.get(mammoth.areaId)?.poll).toBe('rejected');
            expect(Object.values(state.http.endpoints)[0].denied).toBe(true);
        }
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(state.http.operatorUsage).toHaveLength(1);
    });

    it('expires held and scheduled lifts independently between collection and the cutoff', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const state = collectorState.parse({});
        const data = hood();
        const [scheduled, held] = data.data[0].lifts;
        scheduled.lastModified = '2026-12-16T10:00:00.000-08:00';
        held.openingStatus = held.openingStatusCompl = 'ON_HOLD';
        held.lastModified = '2026-12-16T09:56:00.000-08:00';
        data.counters[0] = { name: 'Lifts', open: 0, pending: 2, closed: 0 };
        vi.stubGlobal('fetch', vi.fn(async () => Response.json(data)));
        const operators = new OperatorTrial([meadows]);
        await operators.finish(state, new RequestPolicy(state.http), now, {});
        const candidate = operators.get(meadows.areaId)!;
        expect(candidate).toMatchObject({ held: 1, scheduled: 1, recentOpen: 0 });
        const compare = async (changes = {}) => (await auditTrial([{
            startedAt: checked, checkedAt: checked, publishedAt: checked, elapsedMs: 0, requests,
            priority: [{ areaId: meadows.areaId, status: 'unknown', candidate: { ...candidate, ...changes }, inputs: {} }],
        }], day, 1)).catalog[1].operators!.rows[0];
        expect(await compare()).toMatchObject({ freshLift: true, held: 0, scheduled: 1, recentOpen: undefined });
        expect(await compare({ serviceTimes: undefined })).toMatchObject({ held: undefined, scheduled: undefined });
        expect(await compare({ liftObservedAt: '2026-12-16T17:56:00Z' })).toMatchObject({ freshLift: false, held: undefined });
    });
});

describe('private hosted recovery', () => {
    const sources = conditionsReportSources('hosted', undefined, {});
    const areaId = 'big-white-ski-resort';
    const key = 'Operator pages/' + areaId;
    const observation = { areaId, status: 'limited', source: { name: 'Big White Ski Resort', url: 'https://example.org/', exportable: false },
        reportedAt: checked, retrievedAt: checked };
    function recover(row = observation, revision = 'one', prior?: typeof observation) {
        const state = collectorState.parse({ scope: 'local', manifestHash: 'b'.repeat(64), primaryProviders: { [areaId]: 'Operator pages' },
            observations: { [key]: row }, disputedAt: { [key]: Date.parse(row.reportedAt) } });
        const target = collectorState.parse({ scope: 'hosted', observations: prior && { [key]: prior } });
        const trial = new TrialWindow();
        trial.rememberReports(state, 'one');
        const ids = trial.recoverReports(sources, target, revision, now);
        return { target, ids };
    }

    it('preserves a disagreement and respects newer hosted withdrawals', () => {
        const { target, ids } = recover();
        expect(ids).toEqual([areaId]);
        expect(target.disputedAt[key]).toBe(now);
        expect(target.observations[key]).toEqual(observation);
        const older = { ...observation, retrievedAt: '2026-12-16T17:00:00Z', reportedAt: '2026-12-16T17:00:00Z' };
        expect(recover(older, 'one', { ...observation, status: 'unknown' }).ids).toEqual([]);
        expect(recover({ ...observation, status: 'unknown' }, 'one', older).target.observations[key].status).toBe('unknown');
    });

    it('carries a same-clock withdrawal across a missed tick without restoring an earlier opening', () => {
        const prior = { ...observation, reportedAt: '2026-12-16T18:30:00Z', retrievedAt: '2026-12-16T18:35:00Z' };
        const correction = { ...prior, retrievedAt: checked, status: 'unknown', lifts: { open: 0, total: 7 } };
        const result = recover(correction, 'one', prior);
        expect(result.ids).toEqual([areaId]);
        expect(result.target.observations[key]).toEqual(correction);
        expect(result.target.disputedAt[key]).toBe(Date.parse(prior.reportedAt));
        const disputed = { ...prior, status: 'unknown' };
        expect(recover({ ...prior, retrievedAt: checked }, 'one', disputed).target.observations[key]).toEqual(disputed);
    });

    it('rejects personal-only and mismatched sources, stale clocks and other catalogs', () => {
        expect(recover(observation, 'two').ids).toEqual([]);
        expect(recover({ ...observation, reportedAt: '2026-12-15T18:50:00Z' }).ids).toEqual([]);
        expect(recover({ ...observation, areaId: 'red-lodge-mountain' }).ids).toEqual([]);
        for (const name of ['OnTheSnow', 'Vail Resorts', 'Lost Trail Ski Area']) {
            expect(recover({ ...observation, source: { ...observation.source, name } }).ids).toEqual([]);
        }
    });

    it('keeps valid cached evidence after a failed shared fetch without fabricating a successful poll', async () => {
        const state = collectorState.parse({ scope: 'local', manifestHash: 'b'.repeat(64),
            observations: { [key]: observation }, primaryProviders: { [areaId]: 'Operator pages' } });
        const target = collectorState.parse({ scope: 'hosted' });
        const trial = new TrialWindow();
        const failure = vi.fn(async () => { throw Error('Offline'); });
        const group = { ...sources, areas: [{ areaId, provider: { name: 'Operator pages', kind: 'resort' as const }, fetch: failure }] };
        const read = (hosted: boolean) => trial.inputs(group, selectWork(hosted ? target : state, now, 'reports'),
            async () => [], hosted, true, { bases: [], summits: [] }).areas[0].fetch(undefined, vi.fn());
        await expect(read(false)).rejects.toThrow('Offline');
        trial.rememberReports(state, 'same');
        expect(trial.recoverReports(group, target, 'same', now)).toEqual([areaId]);
        expect(target.observations[key]).toEqual(observation);
        await expect(read(true)).rejects.toThrow('Offline');
        expect(failure).toHaveBeenCalledOnce();
        expect(target.checks).toEqual({});
        expect(trial.recoverReports(group, target, 'same', now)).toEqual([]);
    });

    it('protects a newer restored snapshot when there is no hosted cache', () => {
        const old = { ...observation, retrievedAt: '2026-12-16T18:30:00Z', reportedAt: '2026-12-16T18:30:00Z' };
        const state = collectorState.parse({ scope: 'local', manifestHash: 'b'.repeat(64),
            observations: { [key]: old }, primaryProviders: { [areaId]: 'Operator pages' } });
        const trial = new TrialWindow();
        trial.rememberReports(state, 'same');
        const snapshot = new Map([[areaId, { ...observation, status: 'temporarily-closed' as const }]]);
        const target = collectorState.parse({ scope: 'hosted' });
        expect(trial.recoverReports(sources, target, 'same', now, snapshot)).toEqual([]);
        expect(target.observations).toEqual({});
    });
});

describe('publication replay and provider failures', () => {
    const areaId = castle.areaId;
    const instant = new Date(cutoff(day, 11, castle.zone) - 300_000).toISOString();
    const at = Date.parse(instant);
    const candidate = { family: castle.family, checkedAt: instant, receivedAt: instant, reportedAt: instant,
        status: 'limited' as const, poll: 'accepted', freshness: 'current' };
    const regional = { adapter: 'OnTheSnow', publisher: 'OnTheSnow', reportedAt: instant, retrievedAt: instant, status: 'limited' as const };
    function tick() {
        return { scope: 'local', startedAt: instant, checkedAt: instant, publishedAt: instant, elapsedMs: 0, requests,
            operatorAreas: [areaId], operatorRevision: 'c'.repeat(64), catalogRevision: 'a'.repeat(64),
            priority: [{ areaId, candidate, provider: 'OnTheSnow', family: 'Mountain News', status: 'limited', reportedAt: instant,
                origin: 'regional', inputs: { regional } }] };
    }

    it('replays both publishers in isolated stores and removes delivery paths from the same family together', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const audit = await auditTrial([tick()], day, 1);
        const result = audit.catalog[1].operators!;
        expect(result).toMatchObject({ baseline: 1, net: 0, directGain: 1, gains: [], backups: [areaId], estimates: 0,
            withoutMountainNews: { remaining: 0, withCandidates: 1, recovered: [areaId] } });
        expect(result.benchmark).toMatchObject({ baseline: 1, net: 0, directGain: 1, backups: [areaId] });
        expect(result.rows[0].method).toBe('replayed');
        expect(trialSummary([tick()], day, 1).catalog[1].operators).toMatchObject({ estimates: 1, mismatches: [] });
        expect(audit.firstConfirmations).toMatchObject([{ areaId, visibleAt: instant }]);
        expect(audit.operatorReview?.versions).toMatchObject([{ roster: [areaId] }]);
        expect(fetch).not.toHaveBeenCalled();
        const partner = { ...regional, publisher: 'Mountain News', adapter: 'Mountain News' };
        expect((await replayDecisions(castle, { regional: partner }, at, true, candidate)).outages)
            .toContainEqual(expect.objectContaining({ family: 'Mountain News', before: expect.objectContaining({ status: 'unknown' }) }));
    });

    it('excludes a mismatched saved control and an unverified publisher', async () => {
        const data = tick();
        data.priority[0].status = 'temporarily-closed';
        const result = (await auditTrial([data], day, 1)).catalog[1].operators!;
        expect(result).toMatchObject({ sampled: 0, gains: [], backups: [], mismatches: [areaId] });
        const other = tick();
        other.priority[0].inputs.regional = { ...regional, publisher: 'Wrong publisher' };
        expect((await auditTrial([other], day, 1)).catalog[1].operators?.mismatches).toEqual([areaId]);
        expect(captureDecisions(areaId, undefined, {})).toEqual({});
        expect(availableCandidates.every(row => row.modes.includes('local'))).toBe(true);
    });

    it('checks publisher identity and source clocks for unknown and current controls', async () => {
        const data = tick();
        const row = data.priority[0];
        const compare = async (point: unknown) => (await auditTrial([{ ...data, priority: [point] }], day, 1)).catalog[1].operators!;
        for (const broken of [
            { ...row, status: 'unknown', inputs: {} },
            { ...row, provider: 'Mountain News' },
            { ...row, receivedAt: new Date(at + 60_000).toISOString() },
            { ...row, status: 'unknown', reportedAt: checked, inputs: { regional: { ...regional, status: 'unknown' } } },
            { ...row, origin: 'operator' },
        ]) {
            expect(await compare(broken)).toMatchObject({ sampled: 0, gains: [], mismatches: [areaId] });
        }
        // The hosted Castle snapshot can include a snow measurement without a daily source.
        const snow = { ...row, status: 'unknown', freshness: 'unconfigured', origin: 'unknown', provider: castle.name,
            family: 'Unknown', inputs: {} };
        expect(await compare(snow)).toMatchObject({ sampled: 1, gains: [areaId], mismatches: [] });
        const attached = { ...row, inputs: { regional: { ...regional, reportedAt: new Date(at - 120_000).toISOString(),
            retrievedAt: new Date(at - 60_000).toISOString() } }, reportedAt: new Date(at - 120_000).toISOString(), receivedAt: instant };
        expect(await compare(attached)).toMatchObject({ sampled: 1, mismatches: [] });
        const retained = { ...attached, receivedAt: attached.reportedAt };
        expect(await compare(retained)).toMatchObject({ sampled: 1, mismatches: [] });
        const future = { ...regional, retrievedAt: new Date(at + 1000).toISOString() };
        expect((await compare({ ...row, inputs: { regional: future } })).mismatches).toEqual([areaId]);
        await expect(replayDecisions(castle, { regional }, at, true, candidate)).rejects.toThrow(/publisher/);
    });

    it('replays non-candidate sources when an outage exposes a hidden regional report', async () => {
        const data = tick();
        const early = new Date(at - 60 * 60_000).toISOString();
        const primary = { adapter: 'Ski Utah', publisher: 'Ski Utah', status: 'unknown', reportedAt: early, retrievedAt: early };
        const other = { areaId: 'deer-valley-resort', status: 'unknown', provider: 'Ski Utah', family: 'Ski Utah',
            origin: 'association', reportedAt: early, receivedAt: early, inputs: { primary, regional },
            alternate: { ...regional, family: 'Mountain News' } };
        const deerTime = new Date(cutoff(day, 11, 'America/Denver') - 60_000).toISOString();
        const result = async (changes = {}) => {
            const priority = [...data.priority, { ...other, ...changes }];
            const audit = await auditTrial([{ ...data, priority }, {
                ...data, priority, startedAt: deerTime, publishedAt: deerTime, checkedAt: deerTime,
            }], day, 1);
            return audit.catalog[1].operators!;
        };
        const audit = await result();
        expect(audit).toMatchObject({ baseline: 1, estimates: 0, mismatches: [] });
        for (const group of [audit, audit.benchmark]) {
            expect(group.outages.find(o => o.family === 'Ski Utah')).toMatchObject({ remaining: 2, withCandidates: 2 });
            expect(group.withoutMountainNews).toMatchObject({ remaining: 0, withCandidates: 1 });
        }
        expect(await result({ inputs: undefined })).toMatchObject({ estimates: 1 });
        expect(await result({ provider: 'Other' })).toMatchObject({ mismatches: [other.areaId] });
        const disputed = await result({ conflict: true });
        expect(disputed.outages.find(o => o.family === 'Ski Utah')?.remaining).toBe(1);
    });

    it('uses the last complete pair when the latest tick has no private sample', async () => {
        const older = tick();
        const later = new Date(at + 60_000).toISOString();
        const incomplete = { ...older, startedAt: later, publishedAt: later, checkedAt: later,
            priority: [{ ...older.priority[0], status: 'unknown', candidate: undefined }] };
        const audit = await auditTrial([incomplete, older], day, 1);
        expect(audit.catalog[1].current).toBe(0);
        expect(audit.catalog[1].operators).toMatchObject({ baseline: 1, sampled: 1, backups: [areaId], gains: [] });
        const missing = { ...candidate, checkedAt: later, receivedAt: undefined, freshness: 'missing' };
        const last = { ...incomplete, priority: [{ ...incomplete.priority[0], candidate: missing }] };
        expect((await auditTrial([older, last], day, 1)).catalog[1].operators?.backups).toEqual([areaId]);
        const changed = { ...last, catalogRevision: 'f'.repeat(64) };
        expect((await auditTrial([older, changed], day, 1)).catalog[1].operators?.sampled).toBe(0);
    });

    it('keeps expired withdrawals out of the replay and outage counts', async () => {
        const old = { ...candidate, status: 'unknown' as const, withdrawal: true, freshHours: 0.01 };
        const later = at + 60_000;
        const result = await replayDecisions(castle, { regional }, later, false, old);
        expect(result.after.status).toBe('limited');
        expect(result.outages.find(row => row.family === castle.family)?.after.status).toBe('limited');
    });

    it('stores only daily inputs for the correct publisher and area', () => {
        const id = 'big-white-ski-resort';
        const row = { areaId: id, reportedAt: instant, retrievedAt: instant, status: 'limited' as const,
            source: { name: 'Big White Ski Resort', url: 'https://example.org/operations?private=omit', exportable: false },
            baseCm: 89, snowReportedAt: instant };
        const poll = { poll: 'cached' as const, retained: true, freshness: 'current' as const };
        const diagnostics = { resort: { ...poll, provider: 'Operator pages' }, regional: { ...poll, provider: 'OnTheSnow' } };
        const rows = { ['Operator pages/' + id]: row, ['OnTheSnow/' + id]: { ...row, source: { ...row.source, name: 'OnTheSnow' } } };
        const input = captureDecisions(id, diagnostics, rows);
        expect(input.primary).toMatchObject({ adapter: 'Operator pages', publisher: row.source.name, reportedAt: instant });
        expect(input.regional).toMatchObject({ adapter: 'OnTheSnow', publisher: 'OnTheSnow', reportedAt: instant });
        expect(JSON.stringify(input)).not.toMatch(/private|baseCm|snowReportedAt/);
        expect(captureDecisions(areaId, diagnostics, rows)).toEqual({});
    });

    it('retains a shared request reservation when only the second member runs after a restart', async () => {
        const [first, second] = availableCandidates.filter(area => area.family === 'Snowriver');
        const trial = new OperatorTrial([second]);
        const slot = 'Operator trial/' + first.endpoint.key;
        const state = collectorState.parse({ slots: { [slot]: '2026-12-16/640' } });
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        await trial.finish(state, new RequestPolicy(state.http), now, {}, () => now);
        expect(fetch).not.toHaveBeenCalled();
        expect(trial.polls()).toHaveLength(0);
        expect(trial.get(second.areaId)?.freshness).toBe('missing');
    });

    it('counts a real gain, a provider substitution and a withdrawal separately in the two modes', async () => {
        const local = tick();
        const trial = { ...local, scope: 'hosted', priority: [{ ...local.priority[0], status: 'unknown',
            provider: undefined, family: 'Unknown', origin: 'unknown', inputs: {}, reportedAt: undefined }] };
        const [a, b] = await Promise.all([auditTrial([local], day, 1), auditTrial([trial], day, 1)]);
        expect(a.catalog[1].operators?.benchmark).toMatchObject({ net: 0, gains: [], backups: [areaId] });
        expect(b.catalog[1].operators?.benchmark).toMatchObject({ net: 1, gains: [areaId], skiing: [areaId], backups: [] });
        expect(b.readiness.coveragePassed).toBe(false);
        expect(pairedComparison(a, b)).toMatchObject({ matching: true, complete: false, days: [] });
        const other = await auditTrial([{ ...trial, operatorRevision: 'b'.repeat(64) }], day, 1);
        expect(pairedComparison(a, other).matching).toBe(false);
        expect(() => pairedComparison(b, a)).toThrow(/separate/);
        const withdrawn = { ...local.priority[0], candidate: { ...candidate, withdrawal: true, status: 'unknown' } };
        const replay = await auditTrial([{ ...local, priority: [withdrawn] }], day, 1);
        expect(replay.catalog[1].operators?.benchmark).toMatchObject({ net: -1, losses: [areaId], closures: [] });
    });

    it('does not let a zero-lift report erase a confirmed regional closure', async () => {
        const kicking = selectCandidates('kicking-horse')[0];
        const closed = { ...regional, status: 'temporarily-closed' as const };
        const result = await replayDecisions(kicking, { regional: closed }, at, false,
            { ...candidate, status: 'unknown', withdrawal: true });
        expect(result.after).toMatchObject({ status: 'temporarily-closed', family: 'Mountain News' });
    });

    const dates = Array.from({ length: 7 }, (_, i) => '2026-12-' + (10 + i));
    function week(roster: typeof availableCandidates) {
        const windows = new Map<number, { areaId: string; status: string }[]>();
        for (const date of dates) for (const hour of coverageHours) for (const area of coverageAreas) {
            const at = cutoff(date, hour, area.zone) - 60_000;
            const rows = windows.get(at) ?? [];
            rows.push({ areaId: area.areaId, status: 'unknown' });
            windows.set(at, rows);
        }
        return [...windows].map(([at, rows]) => {
            const stamp = new Date(at).toISOString();
            const polls = roster.filter(area => rows.some(row => row.areaId === area.areaId)).map(({ areaId, family }) =>
                ({ ...candidate, areaId, family, receivedAt: stamp, checkedAt: stamp, reportedAt: stamp }));
            return { ...tick(), scheduledAt: at, startedAt: stamp, checkedAt: stamp, publishedAt: stamp, priority: [],
                operatorAreas: roster.map(area => area.areaId), operatorPolls: polls,
                catalog: rows.map(row => {
                    const measured = polls.find(poll => poll.areaId === row.areaId);
                    return measured ? { ...row, inputs: {}, candidate: measured } : row;
                }) };
        });
    }

    it('can meet both private targets on all 168 pairs without passing hosted coverage', async () => {
        const roster = selectCandidates('all');
        const operators = new OperatorTrial(roster);
        const ticks = week(roster).map(row => ({ ...row, operatorRevision: operators.revision }));
        const personal = await auditTrial(ticks, day);
        const hosted = await auditTrial(ticks.map(row => ({ ...row, scope: 'hosted', shared: true })), day);
        const comparison = pairedComparison(personal, hosted);
        expect(meetsTrialTarget(comparison, ticks[0].catalogRevision, operators.revision)).toBe(true);
        for (const report of [personal, hosted]) {
            expect(report.operatorReview).toMatchObject({ candidates: 8, daysAtTarget: 7, daysAtDirectTarget: 7,
                minimumNet: { catalog: 8, benchmark: 2 } });
            expect(report.operatorReview!.byArea.every(row => row.replayed === 21)).toBe(true);
            expect(report.readiness.coveragePassed).toBe(false);
        }
    });

    it('requires seven matching local dates and isolates a configuration change from later dates', async () => {
        const ticks = week([castle]);
        const personal = await auditTrial(ticks, day);
        const shared = ticks.map(t => ({ ...t, scope: 'hosted', shared: true }));
        const hosted = await auditTrial(shared, day);
        const comparison = pairedComparison(personal, hosted);
        expect(comparison).toMatchObject({ matching: true, complete: true, days: dates });
        expect(meetsTrialTarget(comparison, 'a'.repeat(64), 'c'.repeat(64))).toBe(true);
        expect(meetsTrialTarget(comparison, 'a'.repeat(64), 'd'.repeat(64))).toBe(false);
        expect(meetsTrialTarget(comparison, 'd'.repeat(64), 'c'.repeat(64))).toBe(false);
        expect(personal.operatorReview).toMatchObject({ minimumNet: { catalog: 1, benchmark: 1 },
            byArea: [{ sampled: 21, replayed: 21, gains: 7 }], daysAtTarget: 0, daysAtDirectTarget: 0 });
        expect(hosted.readiness.coveragePassed).toBe(false);
        expect(hosted.operatorReview?.suppliers[0]).toMatchObject({ reused: 21, requests: 0, memberFailures: 0 });
        expect(hosted.operatorReview?.byArea[0]).toMatchObject({ polls: 21, disagreements: 0, failures: 0 });
        expect(hosted.operatorReview?.byArea[0].first[0].checkedAt).toBeDefined();
        const change = ticks.find(t => t.catalog.some(r => r.areaId === areaId))!;
        const different = shared.map(t => t.scheduledAt === change.scheduledAt ? { ...t, scheduledAt: t.scheduledAt - 300_000 } : t);
        expect(pairedComparison(personal, await auditTrial(different, day)).complete).toBe(false);
        expect(pairedComparison(personal, await auditTrial(shared.map(t => ({ ...t, shared: false })), day)).complete).toBe(false);
        const unbound = ticks.map(t => t === change ? { ...t, operatorAreas: undefined } : t);
        expect(pairedComparison(await auditTrial(unbound, day), hosted).complete).toBe(false);
        change.operatorRevision = 'e'.repeat(64);
        const changed = await auditTrial(ticks, day);
        expect(changed.operatorReview).toMatchObject({ completeDays: dates.slice(1), stable: false });
        expect(pairedComparison(changed, hosted).complete).toBe(false);
    });

    it('preserves a current fallback on a failed bulletin, but respects a later explicit withdrawal', async () => {
        const unknown = { ...candidate, status: 'unknown' as const };
        expect((await replayDecisions(castle, { regional }, at, false, unknown)).after.family).toBe('Mountain News');
        expect((await replayDecisions(castle, { regional }, at, false, { ...unknown, withdrawal: true })).after.status).toBe('unknown');
        const older = { ...unknown, reportedAt: new Date(at - 300_000).toISOString(), withdrawal: true };
        expect((await replayDecisions(castle, { regional }, at, false, older)).after.status).toBe('limited');
        expect((await replayDecisions(meadows, {}, at, false, candidate)).after.status).toBe('unknown');
    });
});
