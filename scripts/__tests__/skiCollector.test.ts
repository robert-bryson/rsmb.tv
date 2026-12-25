// @vitest-environment node
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectorState, hubSummary, pollSchedule, releaseDeferredSlots, rememberMorning, scheduledSlot, selectWork, tickMs } from '../../projects/ski-status/scripts/collection-schedule';
import { memoryStore } from './skiCollectorFixtures';
import { collectTick } from '../../projects/ski-status/scripts/collection-run';
import { localJournal, s3ConditionsStore, s3Journal } from '../../projects/ski-status/scripts/collector-store';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { pilotAreas } from '../../projects/ski-status/scripts/conditions-sources';
import { loadConditionsFeed } from '../../src/features/ski-status/conditions-feed';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { withConditionsStore } from '../../projects/ski-status/scripts/conditions-store';
import { fetchStationBatch, snotelAreas } from '../../projects/ski-status/scripts/snotel-source';
import { RequestPolicy, requestState, quotaWait, revalidate } from '../../projects/ski-status/scripts/request-policy';
import { trialSummary } from '../../projects/ski-status/scripts/monitor-trial';
import { operatorSnowAreas, parseOperatorSnowReport } from '../../projects/ski-status/scripts/operator-snow-source';
import { hostedReport } from '../../shared/skiHostedReport';
import { liftService, type ResortReport } from '../../src/features/ski-status/conditions';
import { withConditionsResponse } from '../../projects/ski-status/scripts/conditions-http';

const now = Date.parse('2026-12-15T17:00:00Z');
const reportedAt = new Date(now).toISOString();
const catalogRevision = 'f'.repeat(64);
const source = { name: 'Operator', url: 'https://example.org/conditions', exportable: false };
const report: ResortReport = { areaId: 'big-sky-resort', source, reportedAt, retrievedAt: reportedAt, status: 'limited' };
const fetchText = (url: string, accept = 'text/html') => withConditionsResponse(url, { accept }, res => res.text());

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function clock() {
    let time = now;
    const wait = async (ms: number) => { time += ms; };
    return { now: () => time, wait };
}

describe('per-source collection calendar', () => {
    it.each([
        ['Report Pal', 'big-sky-resort', 78], ['Report Pal', 'sugarloaf', 78],
        ['Report Pal', 'brighton-resort', 30], ['Operator pages', 'big-white-ski-resort', 4],
        ['Operator pages', 'mount-washington-alpine-resort', 6], ['Operator pages', 'jay-peak-resort', 6],
        ['Report Pal', 'mammoth-mountain', 30], ['Open Data Hub', 'civetta', 30],
        ['Open Data Hub summary', 'alta-badia', 14], ['OnTheSnow', 'vail-mountain', 3],
        ['SNOLIO', 'hakuba-47', 9], ['Operator pages', 'loveland-ski-area', 4],
        ['Vail Resorts', 'vail-mountain', 3], ['USDA NRCS SNOTEL', 'heavenly', 24],
        ['Fernie', 'fernie-alpine-resort', 7], ['Chamonix', 'grands-montets', 6],
        ['4 Vallées', 'verbier', 6], ['Ski Vermont', 'killington', 4], ['Ski NH', 'bretton-woods', 4],
        ['Operator pages', 'garnet-hill-xc', 3], ['Operator pages', 'great-glen-trails-outdoor-center', 3],
        ['Colorado Ski Country', 'aspen-highlands', 4], ['Ski Utah', 'alta', 4], ['Operator pages', 'montana-snowbowl', 6],
        ['Mt. Bachelor', 'mt-bachelor', 4], ['Mountain News', 'vail-mountain', 3],
    ] as const)('uses the local reporting slots for %s at %s', (provider, id, count) => {
        const state = collectorState.parse({});
        const calls = [];
        for (let i = -1; i < 288; i++) {
            const work = selectWork(state, now + i * tickMs, 'reports');
            if (work.due(provider, id) && i >= 0) calls.push(i);
        }
        expect(calls).toHaveLength(count);
    });

    it('schedules a shared page once for all the resorts on it and drains a cold start over multiple ticks', () => {
        const state = collectorState.parse({});
        const visited = new Set<string>();
        const regional = conditionsReportSources('local').regionalReports[0];
        for (let i = 0; i < 10; i++) {
            const work = selectWork(state, now, 'reports');
            const decisions = new Map<string, boolean>();
            for (const { areaId } of regional.areas) {
                const { key } = scheduledSlot(regional.provider, areaId, now);
                const due = work.due(regional.provider, areaId);
                if (decisions.has(key)) expect(due).toBe(decisions.get(key));
                decisions.set(key, due);
                if (due) visited.add(key);
            }
            expect([...decisions.values()].filter(Boolean).length).toBeLessThanOrEqual(5);
        }
        expect(visited.size).toBe(38);
    });

    it('rechecks one shared page only after a successful morning check still showed yesterday’s decision', () => {
        const at = Date.parse('2026-12-16T16:05:00Z');
        const provider = 'OnTheSnow';
        const id = 'vail-mountain';
        const { key, slot } = scheduledSlot(provider, id, at);
        const previous = at - 90 * 60_000;
        const start = (time = reportedAt, failures = 0, succeeded = previous) => collectorState.parse({
            slots: { [key]: slot },
            observations: { [provider + '/' + id]: { ...report, areaId: id, reportedAt: time, retrievedAt: new Date(previous).toISOString() } },
            checks: { [provider + '/' + id + '/operations']: { attempted: previous, succeeded, failures } },
        });
        const due = (state = start(), time = at) => selectWork(state, time, 'reports').due(provider, id);
        expect(due(start('2026-12-14T13:00:00Z'))).toBe(false);
        expect(due(start('2026-12-16T13:00:00Z'))).toBe(false);
        expect(due(start(undefined, 1))).toBe(false);
        expect(due(start(undefined, 0, at - tickMs))).toBe(false);
        const covered = start();
        covered.observations['direct/' + id] = { ...report, areaId: id, reportedAt: new Date(previous).toISOString(), retrievedAt: new Date(previous).toISOString() };
        expect(due(covered)).toBe(false);
        const learned = start();
        learned.mornings[provider + '/' + id] = ['13', '14', '15'].map(day => ({ day: '2026-12-' + day, time: 600 }));
        expect(due(learned)).toBe(false);
        expect(due(learned, at + tickMs)).toBe(true);
        expect(due(learned, at + 45 * 60_000)).toBe(false);
        const state = start();
        const work = selectWork(state, at, 'reports');
        expect(work.due(provider, 'breckenridge-ski-resort')).toBe(true);
        expect(work.due(provider, id)).toBe(true);
        expect(due(state, at + tickMs)).toBe(false);
        expect(due(state, at + 45 * 60_000)).toBe(false);
        expect(due(state, at + 60 * 60_000)).toBe(true);
        for (const failure of ['HTTP 429', 'Provider request deferred']) {
            const deferred = start();
            expect(due(deferred)).toBe(true);
            const regional = { provider, poll: 'rejected', failure, retained: true, freshness: 'stale' } as const;
            releaseDeferredSlots(deferred, at, { [id]: { regional }, 'breckenridge-ski-resort': { resort: regional } });
            expect(deferred.slots[key]).toBe(slot);
            expect(due(deferred, at + 45 * 60_000)).toBe(false);
            expect(due(deferred, at + 60 * 60_000)).toBe(true);
        }
    });

    it.each([
        [[340, 360, 450, 470], 415],
        [[330, 340, 361, 450, 470, 485], 420],
    ] as const)('rounds the median of %j once before adding publication time', (minutes, expected) => {
        const id = 'jay-peak-resort';
        const key = 'Operator pages/' + id;
        const history = minutes.map((time, i) => ({ day: '2026-12-' + (10 + i), time }));
        const state = collectorState.parse({ mornings: { [key]: history } });
        const at = Date.parse('2026-12-16T12:00:00Z');
        expect(scheduledSlot('Operator pages', id, at, state).slot).toBe('2026-12-16/' + expected);
    });

    it('moves one morning check using prior local bulletins without retraining on the same day or adding requests', () => {
        const areaId = 'jay-peak-resort';
        const provider = 'Operator pages';
        const state = collectorState.parse({});
        const morning = (day: string, clock: string) => Date.parse('2026-12-' + day + 'T' + clock + ':00Z');
        const save = (day: string, clock: string, status: ResortReport['status'] = 'limited') => {
            const now = morning(day, clock);
            const stamp = new Date(now).toISOString();
            state.observations['direct/' + areaId] = { ...report, source: { ...source, name: 'Jay Peak Resort' },
                areaId, status, retrievedAt: stamp, reportedAt: stamp };
            rememberMorning(state, provider, areaId, now);
        };
        const first = (day = '15') => scheduledSlot(provider, areaId, morning(day, '12:00'), state).slot;
        save('12', '11:02');
        save('12', '14:30');
        save('13', '11:05');
        save('14', '11:00', 'unknown');
        expect(first()).toBe('2026-12-15/420');
        save('14', '14:00');
        expect(first()).toBe('2026-12-15/375');
        save('15', '10:00');
        expect(first()).toBe('2026-12-15/375');
        expect(first('24')).toBe('2026-12-24/420');
        const persisted = collectorState.parse(JSON.parse(JSON.stringify(state)));
        let calls = 0;
        for (let i = -1; i < 288; i++) {
            if (selectWork(persisted, morning('15', '05:00') + i * tickMs, 'reports').due(provider, areaId) && i >= 0) calls++;
        }
        expect(calls).toBe(6);
        expect(Object.values(persisted.mornings)[0]).toHaveLength(4);
    });

    it('divides base and summit forecast work across ticks with one budget', () => {
        const state = collectorState.parse({});
        const counts = [0, 1, 2, 3].map(index => {
            const work = selectWork(state, now + index * tickMs, 'forecasts');
            return Array.from({ length: 610 }, (_, i) => work.forecast(i < 594 ? 'forecast' : 'summit', String(i))).filter(Boolean).length;
        });
        expect(counts).toEqual([250, 250, 110, 0]);
    });

    it('retries a deferred Open Data Hub summary through the reader without repeating the inventory request', async () => {
        const state = collectorState.parse({});
        const { store } = memoryStore();
        const hub = pilotAreas[0];
        const name = 'Open Data Hub';
        vi.useFakeTimers({ now, toFake: ['Date'] });
        const fetch = vi.fn(async (url: URL) => url.pathname.endsWith('/SnowReport')
            ? Response.json({ Items: [{ RID: hub.sourceId, LastUpdate: reportedAt, openskilift: '2', totalskilift: '3',
                openskislopes: '3', totalskislopes: '4' }] })
            : Response.json({ TotalResults: 1, TotalPages: 1, Items: [{
                Id: 'urn:odhactivitypoi:dss:lift:3_1', Source: 'dss', Shortname: 'Col Alto', 'Mapping.dss.regionId': hub.dssRegionId,
                LastChange: reportedAt, IsOpen: true, LicenseInfo: { License: 'CC0', ClosedData: false }, TagIds: ['lifts'],
            }] }));
        vi.stubGlobal('fetch', fetch);
        const collect = async () => {
            const selection = selectWork(state, Date.now(), 'reports');
            const area = conditionsReportSources('hosted', selection.due).areas.find(a => a.areaId === hub.areaId)!;
            return publishConditions(store, {
                areas: [area], forecastAreas: [], refreshForecasts: false, catalogRevision, selection,
                reportProvider: a => a.provider, fetchReport: (a, prior, record) => a.fetch(prior, record),
                fetchForecasts: async () => [], warn: vi.fn(),
            });
        };
        const first = await collect();
        expect(first.reports[0].terrain?.items).toHaveLength(1);
        const accepted = { provider: name, poll: 'accepted', freshness: 'current', retained: false } as const;
        releaseDeferredSlots(state, now, { [hub.areaId]: {
            resort: { ...accepted, poll: 'rejected', failure: 'HTTP 429' }, terrain: accepted,
        } });
        vi.setSystemTime(now + tickMs);
        const next = await collect();
        expect(next.run.byArea[hub.areaId]).toMatchObject({ resort: { poll: 'accepted' }, terrain: { poll: 'cached' } });
        expect(next.reports[0].terrain).toEqual(first.reports[0].terrain);
        expect(fetch.mock.calls.map(([url]) => url.pathname.split('/').at(-1))).toEqual(['SnowReport', 'ODHActivityPoi', 'SnowReport']);
    });

    it('releases deferred feeds without repeating a successful companion page', async () => {
        const state = collectorState.parse({});
        const at = Date.parse('2026-12-15T17:10:00Z');
        const work = selectWork(state, at, 'reports');
        const hub = 'alta-badia';
        const vail = 'vail-mountain';
        work.due('Open Data Hub', hub);
        work.due(hubSummary, hub);
        work.due('Vail Resorts', vail);
        work.due(pollSchedule('Vail Resorts', 'terrain'), vail);
        work.due('Fernie', 'fernie-alpine-resort');
        work.due(pollSchedule('Fernie', 'terrain'), 'fernie-alpine-resort');
        work.due('Report Pal', report.areaId);
        const skipped = { poll: 'rejected', failure: 'Provider request deferred', freshness: 'missing', retained: false } as const;
        const ok = { poll: 'accepted', freshness: 'current', retained: false } as const;
        releaseDeferredSlots(state, at, {
            [hub]: { resort: { provider: 'Open Data Hub', ...skipped }, terrain: { provider: 'Open Data Hub', ...ok } },
            'fernie-alpine-resort': { operator: { provider: 'Fernie', ...ok }, terrain: { provider: 'Fernie', ...skipped } },
            [vail]: { snow: { provider: 'Vail Resorts', ...ok }, terrain: { provider: 'Vail Resorts', ...skipped } },
            [report.areaId]: { resort: { provider: 'Report Pal', ...skipped } },
        });
        const next = selectWork(state, at + tickMs, 'reports');
        expect(next.due('Report Pal', report.areaId)).toBe(true);
        expect(next.due('Vail Resorts', vail)).toBe(false);
        expect(next.due(pollSchedule('Vail Resorts', 'terrain'), vail)).toBe(true);
        expect(next.due('Fernie', 'fernie-alpine-resort')).toBe(false);
        expect(next.due(pollSchedule('Fernie', 'terrain'), 'fernie-alpine-resort')).toBe(true);
        expect(next.due('Open Data Hub', hub)).toBe(false);
        expect(next.due(hubSummary, hub)).toBe(true);

        const fetch = vi.fn<(url: string | URL) => Promise<Response>>().mockResolvedValue(new Response(null, { status: 404 }));
        vi.stubGlobal('fetch', fetch);
        const fernie = conditionsReportSources('hosted', next.due).areas.find(a => a.areaId === 'fernie-alpine-resort')!;
        await expect(fernie.fetch(undefined, vi.fn())).rejects.toThrow();
        expect(fetch.mock.calls.map(([url]) => new URL(url).pathname.split('/').at(-1))).toEqual(['liftReport.json']);
    });
});

describe('upstream limits and validation', () => {
    it('shares a single queue across related HTML domains and respects the start interval', async () => {
        const time = clock();
        const starts: number[] = [];
        vi.stubGlobal('fetch', async (_url: URL, init: RequestInit) => {
            expect(new Headers(init.headers).get('user-agent')).toContain('rsmb.tv');
            starts.push(time.now());
            return new Response('ok');
        });
        const policy = new RequestPolicy(requestState.parse({}), Infinity, time);
        await policy.run(() => Promise.all(['com', 'co.uk'].map(site => fetchText(`https://www.onthesnow.${site}/region`))));
        expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(5000);
        expect(policy.stats).toMatchObject({ requests: 2, bytes: 4 });
    });

    it('counts coordinates including errors and manual calls, with true rolling boundaries', async () => {
        const time = clock();
        const state = requestState.parse({ usage: [{ at: now - 4000, units: 245 }] });
        const policy = new RequestPolicy(state, Infinity, time);
        const url = 'https://api.open-meteo.com/v1/forecast?latitude=1,2,3,4,5,6';
        vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
        await expect(policy.run(() => fetchText(url, 'application/json'))).rejects.toThrow('503');
        expect(state.usage.at(-1)).toEqual({ at: now + 56000, units: 6 });
        expect(quotaWait(state.usage, 250, now + 56000)).toBe(60000);
        expect(quotaWait(state.usage, 250, now + 116000)).toBe(0);
        expect(quotaWait(Array.from({ length: 20 }, () => ({ at: now - 70_000, units: 250 })), 1, now)).toBe(3_530_000);
    });

    it.each([429, 503])('persists Retry-After on HTTP %i for the whole provider across ticks', async status => {
        const time = clock();
        const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status, headers: { 'retry-after': '7200' } }))
            .mockResolvedValueOnce(new Response('recovered'));
        vi.stubGlobal('fetch', fetch);
        const state = requestState.parse({});
        const run = (path: string) => new RequestPolicy(state, Infinity, time).run(() => fetchText('https://operator.test/' + path));
        await expect(run('a')).rejects.toThrow(String(status));
        await time.wait(3_600_000);
        await expect(run('b')).rejects.toThrow('deferred');
        await time.wait(3_600_000);
        expect(await run('b')).toBe('recovered');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('suspends denied sources across restarts and never starts late requests', async () => {
        const time = clock();
        const state = requestState.parse({});
        const fetch = vi.fn(async () => new Response(null, { status: 403 }));
        vi.stubGlobal('fetch', fetch);
        const read = () => fetchText(source.url);
        await expect(new RequestPolicy(state, Infinity, time).run(read)).rejects.toThrow('403');
        await time.wait(10 * 86_400_000);
        await expect(new RequestPolicy(requestState.parse(state), Infinity, time).run(read)).rejects.toThrow('suspended');
        await expect(new RequestPolicy(state, time.now() + 500, time).run(() => fetchText('https://other.test/'))).rejects.toThrow('deferred');
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('suspends both Vail pages if a successful HTTP response contains an access denial', async () => {
        const time = clock();
        const target = conditionsReportSources('local').areas.find(area => area.areaId === 'vail-mountain')!;
        const fetch = vi.fn(async () => new Response('<title>Access Denied</title><p>private request ID</p>'));
        vi.stubGlobal('fetch', fetch);
        const state = requestState.parse({});
        const first = new RequestPolicy(state, Infinity, time);
        await expect(first.run(() => target.fetch(undefined, vi.fn()))).rejects.toThrow();
        expect(first.stats).toMatchObject({ failed: 2, denied: 2 });
        await time.wait(86_400_000);
        const next = new RequestPolicy(requestState.parse(state), Infinity, time);
        await expect(next.run(() => target.fetch(undefined, vi.fn()))).rejects.toThrow();
        expect(next.stats).toMatchObject({ requests: 0, deferred: 2 });
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(JSON.stringify(state)).not.toContain('private request ID');
    });

    it.each(['https://api.open-meteo.com/v1/forecast?latitude=', 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?beginDate='])(
        'keeps access suspended when a batch query changes at %s', async base => {
            const time = clock();
            const state = requestState.parse({});
            const fetch = vi.fn(async () => new Response(null, { status: 403 }));
            vi.stubGlobal('fetch', fetch);
            await expect(new RequestPolicy(state, Infinity, time).run(() => fetchText(base + '1', 'application/json'))).rejects.toThrow('403');
            await time.wait(86_400_000);
            const policy = new RequestPolicy(requestState.parse(state), Infinity, time);
            await expect(policy.run(() => fetchText(base + '2', 'application/json'))).rejects.toThrow('suspended');
            expect(fetch).toHaveBeenCalledTimes(1);
        });

    it('only validates successfully parsed, cacheable bodies and keeps the observation clock on 304', async () => {
        const time = clock();
        const state = requestState.parse({});
        const fetch = vi.fn().mockResolvedValueOnce(new Response('bad', { headers: { etag: '"bad"' } }))
            .mockResolvedValueOnce(new Response('good', { headers: { etag: '"ok"' } }))
            .mockResolvedValueOnce(new Response(null, { status: 304 }))
            .mockResolvedValueOnce(new Response('updated', { headers: { 'cache-control': 'private, no-store', etag: '"secret"' } }));
        vi.stubGlobal('fetch', fetch);
        const run = (prior?: ResortReport) => new RequestPolicy(state, Infinity, time).run(() => revalidate(prior, async () => {
            const body = await fetchText(source.url);
            if (body === 'bad') throw Error('Bad format');
            return { ...report, retrievedAt: new Date(time.now()).toISOString() };
        }));
        await expect(run()).rejects.toThrow('Bad format');
        const stored = await run(report);
        expect(fetch.mock.calls[1][1].headers['if-none-match']).toBeUndefined();
        expect(await run(stored)).toBe(stored);
        expect(fetch.mock.calls[2][1].headers['if-none-match']).toBe('"ok"');
        await run(stored);
        expect(Object.values(state.endpoints)[0].etag).toBeUndefined();
    });
});

describe('independent sources', () => {
    const station = (stationTriplet: string, value: number) => ({ stationTriplet, data: [{
        stationElement: { elementCode: 'SNWD', durationName: 'HOURLY', ordinal: 1, storedUnitCode: 'in', derivedData: false },
        values: [{ date: '2024-02-10 11:00', value }],
    }] });

    it('shares a hosted station request and isolates a missing supplemental reading until the next tick', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now });
        const fetch = vi.fn().mockResolvedValueOnce(Response.json([station('518:CA:SNTL', 2)]))
            .mockResolvedValueOnce(Response.json([station('590:MT:SNTL', 3)]));
        vi.stubGlobal('fetch', fetch);
        const { areas, stationReports } = conditionsReportSources('hosted', undefined, {});
        const standalone = areas.find(area => area.areaId === 'heavenly')!;
        expect(standalone.provider.kind).toBe('station');
        expect(() => stationReports!.fetch('heavenly')).toThrow('Missing SNOTEL station');
        expect(fetch).not.toHaveBeenCalled();
        const results = await Promise.allSettled([standalone.fetch(undefined, vi.fn()), stationReports!.fetch('big-sky-resort')]);
        expect(results).toMatchObject([
            { status: 'fulfilled', value: { areaId: 'heavenly', status: 'unknown', snowByLocation: [{ baseCm: 5.08 }] } },
            { status: 'rejected', reason: expect.objectContaining({ message: expect.stringContaining('big-sky-resort') }) },
        ]);
        expect(fetch).toHaveBeenCalledOnce();
        const next = conditionsReportSources('hosted', undefined, {});
        await expect(next.stationReports!.fetch('big-sky-resort')).resolves.toMatchObject({ snowByLocation: [{ baseCm: 7.62 }] });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('matches station triplets, rejects duplicates and omissions, and accepts other rows', async () => {
        const sample = (index: number) => station(snotelAreas[index].station, index);
        const fetch = vi.fn(async () => Response.json([sample(3), sample(1), sample(0), sample(1)]));
        vi.stubGlobal('fetch', fetch);
        const rows = await fetchStationBatch(snotelAreas);
        const read = (index: number) => rows.get(snotelAreas[index].areaId)!();
        expect(read(3).snowByLocation?.[0].baseCm).toBe(7.62);
        expect(read(0).snowByLocation?.[0].baseCm).toBe(0);
        expect(() => read(1)).toThrow('duplicate');
        expect(() => read(2)).toThrow('Missing');
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('uses the Loveland daily table and honours a dated withdrawal without inferring lift service or closure', async () => {
        const target = operatorSnowAreas.find(area => area.areaId === 'loveland-ski-area')!;
        const html = `<title>Loveland Snow Report | Loveland Ski Area</title>
            <table class="report-8am"><tr><td><h2>6:00 AM REPORT – December 15, 2026</h2></td></tr></table>
            <table class="report-full"><tr>${['lifts', 'trails', 'acres'].map((kind, i) =>
                `<td><span class="${kind}-total">${[5, 13, 179][i]}</span><h5>of ${['10', '94', '1,800'][i]} ${kind}</h5></td>`).join('')}</tr></table>`;
        const parse = (body: string) => parseOperatorSnowReport(body, target, 'America/Denver', source.url, reportedAt);
        const row = parse(html);
        expect(row).toMatchObject({ status: 'limited', reportedAt: '2026-12-15T13:00:00.000Z', acres: { open: 179, total: 1800 } });
        const withoutComma = html.replace('15, 2026', '15 2026');
        expect(parse(withoutComma)).toEqual(row);
        expect(() => parse(withoutComma.replace('15 2026', '15 2026 tomorrow'))).toThrow();
        expect(() => parse(withoutComma.replace('15 2026', '16 2026'))).toThrow();
        expect(liftService(row, now)).toBeUndefined();
        expect(() => parse(html.replace('>5<', '>0<'))).toThrow();
        expect(() => parse(html.replace('>5<', '>11<'))).toThrow();
        expect(() => parse(html.replace('of 94 trails', 'of 94 lifts'))).toThrow('Invalid Loveland count');
        expect(() => parse(html + html)).toThrow();
        const zero = html.replace('6:00 AM', '9:00 AM').replace(/>(5|13|179)</g, '>0<');
        const { store } = memoryStore();
        const publish = (page: string) => publishConditions(store, {
            areas: [target], forecastAreas: [], catalogRevision, refreshForecasts: false, warn: vi.fn(),
            fetchReport: async () => parse(page), fetchForecasts: vi.fn(), now: () => now,
            selection: { state: collectorState.parse({}), due: () => true, forecast: () => false },
        });
        expect((await publish(html)).coverage.recentReports).toBe(1);
        const result = await publish(zero);
        expect(result.coverage.recentReports).toBe(0);
        expect(result.run.byArea[target.areaId].resort).toMatchObject({ poll: 'accepted', status: 'unknown' });
        expect(result.reports[0]).toMatchObject({ status: 'unknown', reportedAt: '2026-12-15T16:00:00.000Z', lifts: { open: 0 } });
        expect(() => parse(zero.replace('of 10 lifts', 'of 0 lifts'))).toThrow();
    });

    it('keeps both public observations when removing a personal regional bulletin', () => {
        const terrain: ResortReport['terrain'] = {
            source: { ...source, name: 'Big Sky' }, retrievedAt: '2026-12-15T16:55:00Z',
            items: [{ id: 'lift:swift', kind: 'lift', name: 'Swift Current', status: 'open', updatedAt: '2026-12-15T16:50:00Z' }],
        };
        const snow = { location: 'Lone Mountain', baseCm: 33, source: { ...source, name: 'USDA NRCS SNOTEL', url: 'https://example.org/station' },
            observedAt: '2026-12-15T16:00:00Z', retrievedAt: reportedAt };
        const row: ResortReport = { ...report, source: { ...source, name: 'OnTheSnow' }, lifts: { open: 1, total: 1 },
            terrain, snowByLocation: [snow, { location: 'Private base', baseCm: 42 }] };
        expect(hostedReport(row)).toEqual({
            areaId: report.areaId, status: 'unknown', source: terrain.source, retrievedAt: terrain.retrievedAt,
            terrain, snowByLocation: [snow],
        });
    });

    it('keeps an independent station during hosted fallback and removes restricted nested data', () => {
        const targets = conditionsReportSources();
        expect(conditionsReportSources('release').regionalReports.map(group => group.provider)).toEqual(['SNOLIO']);
        expect(targets.areas.some(area => area.provider.name === 'Vail Resorts')).toBe(false);
        expect(targets.regionalReports.map(group => group.provider)).toEqual(['SNOLIO']);
        const station = { ...source, name: 'USDA NRCS SNOTEL' };
        const snow = { location: 'Base', source: station, retrievedAt: reportedAt, observedAt: reportedAt, baseCm: 33 };
        const row: ResortReport = { ...report, source: { ...source, name: 'OnTheSnow' }, snowByLocation: [snow] };
        expect(hostedReport(row)).toMatchObject({ status: 'unknown', source: station, snowByLocation: [snow] });
        const nested = { ...report, baseCm: 75, snowByLocation: [{ ...snow, source: { ...source, name: 'Vail Resorts' } }] };
        const filtered: ResortReport | undefined = hostedReport(nested);
        expect(filtered?.baseCm).toBeUndefined();
        expect(filtered?.snowByLocation).toBeUndefined();
        expect(hostedReport({ ...row, areaId: 'red-lodge-mountain' })).toBeUndefined();
    });
});

describe('incremental publication', () => {
    it('never replays an old private observation over a different writer or an explicit rollback', async () => {
        const { store, files } = memoryStore();
        const first = collectorState.parse({});
        const second = collectorState.parse({});
        const regionalId = 'vail-mountain';
        let time = now;
        const publish = (state: typeof first, status?: ResortReport['status']) => {
            const stamp = new Date(time).toISOString();
            const row = { ...report, status: status ?? 'unknown', reportedAt: stamp, retrievedAt: stamp };
            return publishConditions(store, {
                areas: [report], forecastAreas: [], catalogRevision, refreshForecasts: false, warn: vi.fn(),
                now: () => time, fetchReport: async () => row, fetchForecasts: vi.fn(),
                selection: { state, due: () => Boolean(status), forecast: () => false },
                regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId: regionalId }],
                    collect: async () => [{ status: 'fulfilled', value: {
                        ...row, areaId: regionalId, source: { ...source, name: 'OnTheSnow' },
                    } }] }],
            });
        };
        await publish(first, 'open');
        const backup = files.get('manifest.json')!;
        time += tickMs;
        const closure = await publish(second, 'temporarily-closed');
        time += tickMs;
        const resumed = await publish(first);
        expect(resumed.reports.map(row => row.status)).toEqual(['temporarily-closed', 'temporarily-closed']);
        expect(resumed.manifest).toEqual(closure.manifest);
        files.set('manifest.json', backup);
        expect((await publish(second)).reports.map(row => row.status)).toEqual(['open', 'open']);
        expect(files.get('manifest.json')).toEqual(backup);
    });

    it('retains a newer supplemental station through older readings, failed polls and cache hits', async () => {
        const { store } = memoryStore();
        const state = collectorState.parse({});
        const provider = 'USDA NRCS SNOTEL';
        const reading = (hour: number) => {
            const at = new Date(now - (17 - hour) * 3_600_000).toISOString();
            return { ...report, source: { ...source, name: provider, url: 'https://example.org/station' },
                status: 'unknown' as const, snowReportedAt: at, reportedAt: at, snowByLocation: [{ location: 'Station', baseCm: hour }] };
        };
        const fetch = vi.fn().mockResolvedValueOnce(reading(16)).mockResolvedValueOnce(reading(15))
            .mockRejectedValueOnce(Error('HTTP 503'));
        const publish = (due: boolean) => publishConditions(store, {
            areas: [report], forecastAreas: [], catalogRevision, refreshForecasts: false, warn: vi.fn(),
            fetchReport: async () => report, fetchForecasts: vi.fn(), now: () => now,
            stationReports: { provider, areaIds: [report.areaId], fetch },
            selection: { state, due: () => due, forecast: () => false },
        });
        const initial = await publish(true);
        for (const poll of ['accepted', 'rejected', 'cached']) {
            const result = await publish(poll !== 'cached');
            expect(result.reports[0].snowByLocation?.[0]).toMatchObject({ baseCm: 16, observedAt: reading(16).reportedAt });
            expect(result.run.byArea[report.areaId].station).toMatchObject({ poll, retained: true });
            expect(result.manifest.reports).toBe(initial.manifest.reports);
        }
    });

    it('retains non-due direct and regional rows, distinguishes failures from cache hits and skips idle writes', async () => {
        const { files, store } = memoryStore();
        const state = collectorState.parse({});
        const areas = [report, { ...report, areaId: 'sugarloaf' }];
        const regional = { ...report, source: { ...source, name: 'OnTheSnow' }, areaId: 'vail-mountain' };
        let due = [report.areaId, 'sugarloaf', regional.areaId];
        let time = now;
        const fetchReport = vi.fn(async (row: ResortReport) => ({ ...row, retrievedAt: new Date(time).toISOString() }));
        const collect = vi.fn(async () => Promise.allSettled([Promise.resolve(regional)]));
        const publish = () => publishConditions(store, {
            areas, forecastAreas: [], catalogRevision, refreshForecasts: false, fetchReport, warn: vi.fn(),
            selection: { state, due: (_, areaId) => due.includes(areaId), forecast: () => false },
            regionalReports: [{ provider: regional.source.name, areas: [regional], collect }],
            fetchForecasts: async () => [], now: () => time, privateHistory: true,
        });
        const first = await publish();
        due = ['sugarloaf'];
        time += tickMs;
        fetchReport.mockResolvedValueOnce({ ...areas[1], status: 'temporarily-closed', retrievedAt: new Date(time).toISOString() });
        const second = await publish();
        expect(second.reports).toHaveLength(3);
        expect(second.run.byArea['big-sky-resort'].resort?.poll).toBe('cached');
        expect(second.run.byArea['vail-mountain'].resort?.poll).toBe('cached');
        expect(second.manifest.reports).not.toBe(first.manifest.reports);
        expect(fetchReport).toHaveBeenCalledTimes(3);
        expect(collect).toHaveBeenCalledTimes(1);
        time += tickMs;
        fetchReport.mockRejectedValueOnce(Error('HTTP 503'));
        const outage = await publish();
        expect(outage.run.byArea.sugarloaf.resort).toMatchObject({ poll: 'rejected', retained: true, failure: 'HTTP 503' });
        expect(outage.manifest).toEqual(second.manifest);
        due = [];
        const idle = await publish();
        expect(idle.manifest).toEqual(second.manifest);
        expect([...files.keys()].some(key => key.includes('history'))).toBe(false);
        files.delete(second.manifest.reports!);
        await expect(publish()).rejects.toThrow('invalid prior snapshot');
    });

    it('holds an incomplete hosted catalog privately until a majority of forecasts arrives', async () => {
        const { files, store } = memoryStore();
        const state = collectorState.parse({});
        const forecastAreas = ['big-sky-resort', 'brighton-resort', 'sugarloaf'].map(areaId => ({ areaId }));
        let next: string | undefined;
        const publish = () => publishConditions(store, {
            areas: [report], forecastAreas, catalogRevision, refreshForecasts: false, fetchReport: async () => report,
            hosted: true, warn: vi.fn(), selection: { state, due: () => !next, forecast: (_, id) => id === next },
            now: () => now, fetchForecasts: async rows => Promise.allSettled(rows.map(async row => ({
                ...row, source, retrievedAt: reportedAt, startsAt: reportedAt, endsAt: new Date(now + 86_400_000).toISOString(),
                location: 'Base', temperatureC: -5,
            }))),
        });
        await publish();
        expect(files.has('manifest.json')).toBe(false);
        next = 'big-sky-resort';
        await publish();
        expect(state.pending?.manifest.coverage?.forecasts).toBe(1);
        expect(files.has('manifest.json')).toBe(false);
        next = 'brighton-resort';
        await publish();
        expect(state.pending).toBeUndefined();
        expect(JSON.parse(files.get('manifest.json')!.toString()).coverage.forecasts).toBe(2);
    });

    it('requires a successful direct summary before activating a new catalog with station and forecast data', async () => {
        const { store, files } = memoryStore();
        let state = collectorState.parse({});
        const fetchReport = vi.fn().mockRejectedValueOnce(Error('HTTP 503')).mockResolvedValue(report);
        const publish = (phase: 'reports' | 'forecasts') => publishConditions(store, {
            areas: [report], forecastAreas: [report], catalogRevision, refreshForecasts: false,
            hosted: true, warn: vi.fn(), now: () => now, fetchReport,
            selection: { state, due: () => phase === 'reports', forecast: () => phase === 'forecasts' },
            stationReports: { provider: 'Station', areaIds: [report.areaId], fetch: async () => ({
                ...report, source: { ...source, name: 'Station', url: 'https://example.org/station' }, status: 'unknown',
                snowReportedAt: reportedAt, snowByLocation: [{ location: 'Station', baseCm: 13 }],
            }) },
            fetchForecasts: async () => [{ status: 'fulfilled', value: {
                areaId: report.areaId, source, retrievedAt: reportedAt, startsAt: reportedAt,
                endsAt: new Date(now + 86_400_000).toISOString(), location: 'Base', temperatureC: 1,
            } }],
        });
        await publish('reports');
        state = collectorState.parse(state);
        await publish('forecasts');
        expect(files.has('manifest.json')).toBe(false);
        expect(state.pending?.manifest.coverage?.forecasts).toBe(1);
        await publish('reports');
        expect(state.pending).toBeUndefined();
        expect(files.has('manifest.json')).toBe(true);
    });

    it('downloads a checksum-verified lift overview and loads named trails on demand', async () => {
        const { files, store } = memoryStore();
        const row: ResortReport = { ...report, lifts: { open: 1, total: 1 }, terrain: { items: [
            { id: '1', name: 'Chair', status: 'open', kind: 'lift', updatedAt: reportedAt },
            { id: '2', name: 'Slope', status: 'open', kind: 'trail', updatedAt: reportedAt },
        ] } };
        const { manifest } = await publishConditions(store, {
            areas: [row], forecastAreas: [], catalogRevision, refreshForecasts: false, fetchReport: async () => row,
            warn: vi.fn(), selection: selectWork(collectorState.parse({}), now, 'reports'), now: () => now, fetchForecasts: async () => [],
        });
        const urls: string[] = [];
        vi.stubGlobal('fetch', async (url: URL) => {
            const key = url.pathname.split('/').at(-1)!;
            urls.push(key);
            const body = files.get(key);
            return body ? new Response(new Uint8Array(body)) : new Response(null, { status: 404 });
        });
        const { signal } = new AbortController();
        const list = await loadConditionsFeed({}, signal, true);
        const brief = list.reports!.data.reports[0];
        expect(brief.terrain?.items).toHaveLength(1);
        expect(liftService(brief, now)?.recentOpen).toBe(1);
        expect(urls).not.toContain(manifest.reports);
        expect(await loadConditionsFeed(list, signal, true)).toBe(list);
        expect(urls.filter(key => key.endsWith('.overview.json'))).toHaveLength(1);
        const details = await loadConditionsFeed(list, signal);
        expect(details.reports?.data.reports[0].terrain?.items).toHaveLength(2);
        expect(urls.at(-1)).toBe(manifest.reports);
        files.set(urls[2], Buffer.from('corrupt'));
        const safe = await loadConditionsFeed({}, signal, true);
        expect(safe.reports?.data.reports[0].terrain?.items).toHaveLength(2);
    });

    it('rejects duplicate and late scheduled events before contacting upstream hosts', async () => {
        const { store } = memoryStore();
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const state = collectorState.parse({ lastWindow: Math.floor(now / tickMs), scope: 'local' });
        const journal = { load: async () => state, save: vi.fn(), record: vi.fn() };
        const options = { now: () => now, scope: 'local' as const, scheduledAt: now, catalogRevision };
        expect(await collectTick(store, journal, options)).toBeUndefined();
        await expect(collectTick(store, journal, { ...options, scheduledAt: now - tickMs })).rejects.toThrow('expired');
        await expect(collectTick(store, journal, { ...options, scope: 'hosted' })).rejects.toThrow('separate');
        state.lastWindow = undefined;
        journal.save.mockRejectedValueOnce(Error('PreconditionFailed'));
        await expect(collectTick(store, journal, options)).rejects.toThrow('PreconditionFailed');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('uses S3 compare-and-swap for the window claim, state checkpoints and the manifest', async () => {
        const send = vi.fn().mockRejectedValueOnce(Object.assign(Error(), { name: 'NoSuchKey' }))
            .mockResolvedValueOnce({ Contents: [] }).mockResolvedValue({ ETag: '"revision"' });
        const client = { send } as never;
        const journal = s3Journal(client, 'private');
        const state = await journal.load();
        await journal.save(state);
        expect(send.mock.calls[2][0].input).toMatchObject({ IfNoneMatch: '*', CacheControl: 'private, no-store', Bucket: 'private' });
        await journal.save(state);
        expect(send.mock.calls[3][0].input).toMatchObject({ IfMatch: '"revision"' });
        const store = s3ConditionsStore(client, 'public', true);
        const body = Buffer.from('data');
        await expect(store.commit(body, { body })).rejects.toThrow('ETag');
        await store.commit(body, { body, etag: '"old"' });
        expect(send.mock.calls.at(-1)![0].input).toMatchObject({
            IfMatch: '"old"', Key: 'ski-status/manifest.json', CacheControl: 'public, max-age=60',
        });
    });

    it('persists a compressed journal and replays the next process without leaking diagnostics into a public feed', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-collector-'));
        try {
            const journal = localJournal(join(directory, '.collector'));
            const state = await journal.load();
            state.http.groups.example = now;
            await journal.save(state);
            expect((await localJournal(join(directory, '.collector')).load()).http.groups.example).toBe(now);
            await journal.record('days/2026-12-15/one.json.gz', { startedAt: reportedAt });
            expect(await readdir(join(directory, '.collector', 'days', '2026-12-15'))).toEqual(['one.json.gz']);
            await withConditionsStore(directory, undefined, async () => {
                await expect(withConditionsStore(directory, undefined, async () => {})).rejects.toThrow('already running');
            });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});

describe('trial audit', () => {
    it('reports gaps separately from unknown reports and compares a single stream to hourly samples', () => {
        const tick = (clock: string, status: string) => {
            const time = '2026-12-15T' + clock + ':00.000Z';
            return { startedAt: time, checkedAt: time, publishedAt: time, elapsedMs: 1000,
                requests: { requests: 4, bytes: 5, failed: 0, units: 0, limited: 0, denied: 0, deferred: 0 },
                priority: [{ areaId: 'big-sky-resort', reportedAt: time, status }] };
        };
        const result = trialSummary([tick('17:20', 'open'), tick('17:55', 'temporarily-closed')], '2026-12-15', 1);
        expect(result.windows).toHaveLength(3);
        expect(result.gaps).toBe(89);
        expect(result.hourlyMissedClosures).toBe(1);
        expect(result.sourceAgeMinutes).toEqual({ samples: 1, median: 5, p95: 5 });
        expect(trialSummary([], '2026-12-15').gaps).toBe(630);
    });
});
