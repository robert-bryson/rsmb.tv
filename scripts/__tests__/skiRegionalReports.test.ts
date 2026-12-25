// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectRegionalReports, regionalAreas } from '../../projects/ski-status/scripts/regional-reports';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { withConditionsStore } from '../../projects/ski-status/scripts/conditions-store';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { collectorState } from '../../projects/ski-status/scripts/collection-schedule';
import { memoryStore } from './skiCollectorFixtures';
import { skiAreas } from '../../src/features/ski-status/catalog';
import { snowEvidence } from '../../src/features/ski-status/conditionEvidence';
import { liftService, recentLiftEvidence, skiDayStatus, terrainStatusText, type ResortReport } from '../../src/features/ski-status/conditions';

const now = '2026-12-16T04:30:00.000Z';
const alta = regionalAreas.find(area => area.areaId === 'alta')!;
const deer = regionalAreas.find(area => area.areaId === 'deer-valley-resort')!;
const report = {
    uuid: '10', slug: 'alta-ski-area', region: 'utah', country_code: 'USA',
    status: { openFlag: 1, openingDate: '2026-11-25', closingDate: '2027-04-25' },
    updatedAt: '2026-12-15T17:00:00+00:00', lifts: { open: 5, total: 8 }, runs: { open: 94, total: 118 },
    km: { open: null, total: 44 },
};
const deerReport = { ...report, uuid: '129', slug: 'deer-valley-resort' };

function page(rows: unknown[], group = 1, regionId = 764) {
    const resorts = { [group]: { pagination: { count: rows.length }, data: rows } };
    const children = ['$', '$L15', null, { type: 'region', route: 'skireport', resorts }];
    const data = '5:' + JSON.stringify(['$', '$Lf', null, { regionId, children }]) + '\n';
    const chunk = (text: string) => `<script>self.__next_f.push(${JSON.stringify([1, text])})</script>`;
    return '<script>throw Error("never run page scripts")</script>' + chunk(data.slice(0, 80)) + chunk(data.slice(80));
}

function respond(html: string) {
    const fetch = vi.fn(async () => new Response(html));
    vi.stubGlobal('fetch', fetch);
    return fetch;
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('regional ski reports', () => {
    it('matches results to the requested order, including unknown areas and repeated IDs', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(now) });
        const fetch = respond(page([report, deerReport]));
        const [source] = conditionsReportSources('local').regionalReports;
        const batch = [deer, { areaId: 'not-configured' }, alta, deer];
        expect(await source.collect(batch)).toMatchObject([
            { status: 'fulfilled', value: { areaId: deer.areaId } },
            { status: 'rejected' },
            { status: 'fulfilled', value: { areaId: alta.areaId } },
            { status: 'fulfilled', value: { areaId: deer.areaId } },
        ]);
        expect(fetch).toHaveBeenCalledOnce();
    });

    it('limits the rollout to distinct reviewed areas and preserves direct operators, stations and the local pilot', () => {
        const { areas, regionalReports, stationReports } = conditionsReportSources('local');
        const regional = regionalReports.flatMap(group => group.areas.map(item => item.areaId));
        expect(new Set(regional).size).toBe(regional.length);
        expect(regional.length).toBeGreaterThanOrEqual(400);
        expect(regional).toEqual(expect.arrayContaining(['vail-mountain', 'hakuba-47', 'castle-mountain-resort', 'steamboat-ski-resort', 'brundage-mountain-resort',
            'palisades-tahoe', 'beaver-creek-resort', 'sun-peaks-resort', 'deer-valley-resort', 'loveland-ski-area']));
        for (const id of ['aspen-mountain', 'buttermilk', 'shiga-kogen-mountain-resort', 'mt-bachelor', '49-north-mountain-resort']) {
            expect(regional).not.toContain(id);
        }
        expect(areas.some(item => item.areaId === '49-north-mountain-resort')).toBe(true);
        expect(stationReports?.areaIds).toContain('beaver-creek-resort');
        expect(conditionsReportSources('rockies').regionalReports).toEqual([]);
        expect(regional).toContain('red-lodge-mountain');
        expect(conditionsReportSources('release').regionalReports.map(group => group.provider)).toEqual(['SNOLIO']);
    });

    it('publishes regional summaries, retains a failed observation without renewing it and honours a correction', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        const directory = await mkdtemp(join(tmpdir(), 'ski-regional-'));
        const publish = () => withConditionsStore(directory, undefined, store => publishConditions(store, {
            areas: [], forecastAreas: [{ areaId: 'alta' }], catalogRevision: 'a'.repeat(64), refreshForecasts: true,
            fetchReport: vi.fn(), fetchForecasts: async () => [{ status: 'fulfilled', value: {
                areaId: 'alta', retrievedAt: now, startsAt: now, endsAt: '2026-12-17T04:30:00Z', temperatureC: 0,
                location: 'Base', source: { name: 'Weather', url: 'https://example.test/weather', exportable: false },
            } }], warn: vi.fn(),
            regionalReports: [{ provider: 'OnTheSnow', areas: [alta], collect: () => collectRegionalReports([alta]) }],
        }));
        try {
            respond(page([report]));
            const first = await publish();
            expect(first.coverage).toMatchObject({ recentReports: 1, reports: 1, areas: 1 });
            expect(first.run.byArea.alta.resort).toMatchObject({ poll: 'accepted', provider: 'OnTheSnow', status: 'limited' });
            vi.setSystemTime(new Date('2026-12-16T04:45:00Z'));
            vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
            const failed = await publish();
            expect(failed.manifest.reports).toBe(first.manifest.reports);
            expect(failed.run.byArea.alta.resort).toMatchObject({ poll: 'rejected', failure: 'HTTP 403', retained: true,
                freshness: 'current', retrievedAt: now });
            respond(page([{ ...report, status: { openFlag: 3 }, lifts: { open: 0, total: 8 }, runs: { open: 0, total: 118 } }], 3));
            const correction = await publish();
            expect(correction.run.byArea.alta.resort).toMatchObject({ sameClockConflict: true, status: 'temporarily-closed' });
            const snapshot = JSON.parse(await readFile(join(directory, correction.manifest.reports!), 'utf8'));
            expect(snapshot.reports[0].status).toBe('temporarily-closed');
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('preserves a direct withdrawal even on retry, then uses a new regional report after local midnight', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-operator-'));
        const operator: ResortReport = { areaId: 'alta', reportedAt: report.updatedAt, retrievedAt: now, status: 'unknown',
            source: { name: 'Operator', url: 'https://example.test/direct', exportable: false }, lifts: { open: 0, total: 8 } };
        let available = true;
        const publish = () => withConditionsStore(directory, undefined, store => publishConditions(store, {
            areas: [alta], forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false,
            fetchReport: async () => {
                if (!available) throw Error('HTTP 503');
                return operator;
            },
            fetchForecasts: vi.fn(), warn: vi.fn(),
            regionalReports: [{ provider: 'OnTheSnow', areas: [alta], collect: () => collectRegionalReports([alta]) }],
        }));
        try {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date(now));
            respond(page([report]));
            const first = await publish();
            expect(first.run.byArea.alta).toMatchObject({ resort: { provider: 'Operator', status: 'unknown' },
                regional: { status: 'limited' } });
            available = false;
            const retry = await publish();
            expect(retry.run.byArea.alta.resort).toMatchObject({ status: 'unknown', poll: 'rejected', retained: true });
            vi.setSystemTime(new Date('2026-12-16T17:00:00Z'));
            respond(page([{ ...report, updatedAt: '2026-12-16T16:00:00Z' }]));
            const fallback = await publish();
            expect(fallback.run.byArea.alta).toMatchObject({ operator: { poll: 'rejected', freshness: 'stale' },
                resort: { provider: 'OnTheSnow', status: 'limited' } });
            expect(fallback.run.resortReportPolls).toEqual({ attempted: 1, accepted: 0 });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('does not let a snow-only update expose a regional opening after the operator withdrew service', async () => {
        const { store } = memoryStore();
        const areaId = 'big-white-ski-resort';
        const at = (time: string) => '2026-12-16T' + time + ':00Z';
        const source = { name: 'Big White Ski Resort', url: 'https://example.org/white', exportable: false };
        const regional: ResortReport = { areaId, source: { ...source, name: 'OnTheSnow', url: 'https://example.org/regional' },
            reportedAt: at('16:30'), retrievedAt: at('16:45'), status: 'limited' };
        const run = async (time: string, open?: number) => {
            const stamp = at(time);
            const direct: ResortReport = { areaId, source, reportedAt: stamp, retrievedAt: stamp,
                status: open ? 'limited' : 'unknown', snowByLocation: [{ location: 'Alpine', baseCm: 50 }],
                ...open !== undefined && { lifts: { open }, trails: { open } } };
            const update = await publishConditions(store, {
                areas: [direct], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: async () => direct, regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }],
                    collect: () => Promise.allSettled([regional]) }], fetchForecasts: vi.fn(), warn: vi.fn(), now: () => Date.parse(stamp),
            });
            return update.reports[0];
        };
        expect((await run('17:05', 2)).status).toBe('limited');
        const correction = await run('18:05', 0);
        expect(correction).toMatchObject({ source, status: 'unknown', lifts: { open: 0 } });
        expect(await run('19:05')).toEqual(correction);
        expect((await run('20:05', 1)).status).toBe('limited');
    });

    it('keeps yesterday’s Castle Mountain snow date out of today’s regional status after a journal restart', async () => {
        const { store } = memoryStore();
        const areaId = 'castle-mountain-resort';
        const retrievedAt = '2026-12-16T17:35:00Z';
        const snow: ResortReport = { areaId, reportedAt: '2026-12-15T23:11:00Z', reportedOn: '2026-12-15',
            snowReportedOn: '2026-12-15', retrievedAt, status: 'unknown', baseCm: 50,
            source: { name: 'Castle Mountain Resort', url: 'https://example.test/snow', exportable: false },
            snowByLocation: [{ location: 'Base', baseCm: 50 }] };
        const regional = { areaId, reportedAt: '2026-12-16T16:19:42Z', retrievedAt, status: 'limited' as const,
            source: { name: 'OnTheSnow', url: 'https://example.test/status', exportable: false } };
        const state = collectorState.parse({});
        const publish = (poll: boolean) => publishConditions(store, {
            areas: [snow], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            selection: { state: poll ? state : collectorState.parse(JSON.parse(JSON.stringify(state))), due: () => poll, forecast: () => false },
            fetchReport: async () => snow, reportProvider: () => ({ name: 'Operator pages', kind: 'observations' }),
            regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }], collect: () => Promise.allSettled([regional]) }],
            fetchForecasts: vi.fn(), warn: vi.fn(), now: () => Date.parse(retrievedAt) + (poll ? 0 : 300_000),
        });
        const first = await publish(true);
        const cached = await publish(false);
        expect(cached.manifest.reports).toBe(first.manifest.reports);
        expect(cached.reports[0]).toMatchObject({ ...regional, snowReportedOn: '2026-12-15', snowReportedAt: snow.reportedAt });
        expect(cached.reports[0].reportedOn).toBeUndefined();
    });

    it('keeps a fresh lift inventory through regional fallback without borrowing its matching total', async () => {
        const { store } = memoryStore();
        const areaId = 'fernie-alpine-resort';
        const at = '2026-12-16T18:00:00Z';
        const source = { name: 'Fernie Alpine Resort', url: 'https://example.test/snow', exportable: false };
        const terrain = { source: { ...source, url: 'https://example.test/lifts' }, retrievedAt: at,
            items: [{ kind: 'lift', id: 'chair', name: 'Chair', status: 'open', updatedAt: at } as const] };
        const direct: ResortReport = { areaId, source, retrievedAt: at, reportedAt: '2026-12-15T19:00:00Z', status: 'limited', terrain };
        const regional = { areaId, reportedAt: at, retrievedAt: at, status: 'limited' as const, lifts: { open: 1, total: 1 },
            source: { name: 'OnTheSnow', url: 'https://example.test/status', exportable: false } };
        const { reports: [result] } = await publishConditions(store, {
            areas: [direct], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            fetchReport: async () => direct, regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }],
                collect: () => Promise.allSettled([regional]) }], fetchForecasts: vi.fn(), warn: vi.fn(), now: () => Date.parse(at),
        });
        expect(result).toMatchObject({ ...regional, terrain });
        expect(recentLiftEvidence(result, Date.parse(at))).toMatchObject({ count: 1, open: 1 });
        expect(liftService(result, Date.parse(at))?.recentOpen).toBeUndefined();
    });

    it('retains a snow-only bulletin without treating its time as an operating decision', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-snow-only-'));
        const source = { name: 'Snow station', url: 'https://example.test/snow', exportable: false };
        const snow: ResortReport = { areaId: 'alta', reportedAt: now, reportedOn: '2026-12-15', snowReportedOn: '2026-12-15',
            retrievedAt: now, source, baseCm: 50, snowByLocation: [{ location: 'Base', baseCm: 50 }], status: 'unknown' };
        let available = true;
        const publish = () => withConditionsStore(directory, undefined, store => publishConditions(store, {
            areas: [alta], forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false,
            fetchReport: async () => {
                if (!available) throw Error('HTTP 403');
                return snow;
            },
            fetchForecasts: vi.fn(), warn: vi.fn(),
            regionalReports: [{ provider: 'OnTheSnow', areas: [alta], collect: () => collectRegionalReports([alta]) }],
        }));
        try {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date(now));
            respond(page([report]));
            const first = await publish();
            const snapshot = JSON.parse(await readFile(join(directory, first.manifest.reports!), 'utf8'));
            expect(snapshot.reports[0]).toMatchObject({ status: 'limited', reportedAt: report.updatedAt, baseCm: 50, snowReportedAt: now,
                snowByLocation: [{ source, observedAt: now, retrievedAt: now }] });
            expect(snapshot.reports[0].reportedOn).toBeUndefined();
            available = false;
            const retry = await publish();
            expect(retry.manifest.reports).toBe(first.manifest.reports);
            expect(retry.run.byArea.alta.operator).toMatchObject({ poll: 'rejected', retained: true, reportedAt: now });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('does not date a separate terrain inventory or undated snow with the daily bulletin', () => {
        const item = { name: 'Slope', kind: 'trail', id: 'trail:1', status: 'open' } as const;
        const source = { name: 'Operator', url: 'https://example.test/terrain', exportable: false };
        const merged: ResortReport = { areaId: 'alta', source: { ...source, url: 'https://example.test/summary' },
            reportedAt: report.updatedAt, retrievedAt: now, feedUpdatedAt: now, status: 'limited',
            terrain: { source, items: [item] }, baseCm: 50 };
        expect(terrainStatusText(item, merged, Date.parse(now))).toBe('Open (age unknown)');
        expect(snowEvidence(merged, Date.parse(now), skiAreas.find(area => area.id === 'alta')!)).toBe('Observation time unknown');
    });

    it('keeps named terrain and snow independent from regional status during either outage', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-two-feeds-'));
        const areaId = 'vail-mountain';
        const target = regionalAreas.find(item => item.areaId === areaId)!;
        const source = { name: 'Vail Resorts', url: 'https://example.test/terrain', exportable: false };
        const regional = { ...report, uuid: '482', slug: 'vail', region: 'colorado' };
        async function publish(at: string, weather?: number) {
            vi.setSystemTime(new Date(at));
            return withConditionsStore(directory, undefined, store => publishConditions(store, {
                now: () => Date.parse(at), areas: [{ areaId }], forecastAreas: [], refreshForecasts: false,
                catalogRevision: 'b'.repeat(64), warn: vi.fn(), fetchForecasts: async () => [],
                reportProvider: () => ({ name: source.name, kind: 'observations' }),
                fetchReport: async (_, previous, record): Promise<ResortReport> => {
                    if (previous) expect(previous.reportedAt).toBeUndefined();
                    if (!weather) {
                        const failure = { poll: 'rejected', failure: 'HTTP 503' } as const;
                        record({ snow: failure, terrain: failure });
                        throw Error('HTTP 503');
                    }
                    record({ snow: { poll: 'accepted' }, terrain: { poll: 'accepted' } });
                    return {
                        areaId, source, retrievedAt: at, status: 'unknown', feedUpdatedAt: at, snowReportedAt: at,
                        baseCm: weather, snowLocation: 'Resort snow report',
                        snowByLocation: [{ location: 'Resort snow report', observedAt: at, retrievedAt: at, baseCm: weather,
                            source: { ...source, url: 'https://example.test/weather' } }],
                        terrain: { source, retrievedAt: at, items: [{ id: 'trail:1', kind: 'trail', name: 'Slope', status: 'open' }] },
                    };
                },
                regionalReports: [{ provider: 'OnTheSnow', areas: [target], collect: () => collectRegionalReports([target]) }],
            }));
        }
        try {
            vi.useFakeTimers({ toFake: ['Date'] });
            respond(page([regional]));
            const first = await publish(now, 70);
            const read = async (file: string) => JSON.parse(await readFile(join(directory, file), 'utf8')).reports[0];
            expect(await read(first.manifest.reports!)).toMatchObject({ source: { name: 'OnTheSnow' }, status: 'limited',
                baseCm: 70, terrain: { source }, snowByLocation: [{ observedAt: now }] });
            vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
            const later = '2026-12-16T04:45:00.000Z';
            const second = await publish(later, 75);
            expect(second.run.byArea[areaId]).toMatchObject({
                resort: { poll: 'rejected', retained: true, status: 'limited', reportedAt: report.updatedAt },
                snow: { poll: 'accepted', reportedAt: later }, terrain: { retained: true, retrievedAt: now },
            });
            respond(page([{ ...regional, updatedAt: later, lifts: { open: 2, total: 8 } }]));
            const third = await publish('2026-12-16T04:50:00.000Z');
            expect(await read(third.manifest.reports!)).toMatchObject({ status: 'limited', lifts: { open: 2 }, baseCm: 75,
                terrain: { retrievedAt: now }, snowByLocation: [{ observedAt: later }] });
            expect(third.run.byArea[areaId].snow).toMatchObject({ retained: true, poll: 'rejected', reportedAt: later });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it.each([
        [1, 8, 118, null, 'open'], [1, 8, null, 17, 'limited'], [1, 0, 45, null, 'unknown'],
        [1, 5, 0, null, 'unknown'], [1, 7, null, null, 'unknown'],
        [2, 0, 0, null, 'temporarily-closed'], [3, 0, 0, 0, 'temporarily-closed'],
        [2, null, null, null, 'temporarily-closed'], [2, 3, 0, null, 'unknown'], [3, 0, 0, 5, 'unknown'],
        [4, 4, 12, null, 'unknown'], [5, 0, 0, null, 'unknown'], [6, 0, 0, null, 'unknown'],
    ] as const)('requires consistent evidence for group %i, lifts %s, trails %s and distance %s', async (group, lifts, runs, km, status) => {
        respond(page([{ ...report, status: { openFlag: group }, lifts: { ...report.lifts, open: lifts },
            runs: { ...report.runs, open: runs }, km: { open: km } }], group));
        const [result] = await collectRegionalReports([alta]);
        expect(result).toMatchObject({ status: 'fulfilled', value: { status, lifts: { open: lifts ?? undefined },
            trails: { open: runs ?? undefined } } });
    });

    it.each([
        { region: 'colorado' }, { slug: 'wrong-area' }, { uuid: '99999' }, { country_code: 'CAN' },
        { status: { openFlag: 2 } }, { updatedAt: '2099-12-16T12:00:00Z' }, { updatedAt: '2026-12-15' },
        { lifts: { open: 8, total: 6 } }, { runs: { open: -1, total: 67 } },
    ])('isolates a bad row %j from its neighbours', async change => {
        respond(page([{ ...report, ...change }, deerReport]));
        const results = await collectRegionalReports([alta, deer]);
        expect(results.map(result => result.status)).toEqual(['rejected', 'fulfilled']);
    });

    it('accepts a positive reported share only when both trail count and distance are absent', async () => {
        for (const [open, km, openPercent, expected] of [
            [null, null, 75, 'limited'], [null, 0, 75, 'unknown'], [0, null, 75, 'unknown'],
            [null, null, 0, 'unknown'], [null, null, 110, 'unknown'],
        ] as const) {
            respond(page([{ ...report, runs: { open, total: 105, openPercent }, km: { open: km } }]));
            const [result] = await collectRegionalReports([alta]);
            expect(result).toMatchObject({ status: 'fulfilled', value: { status: expected, trails: { open: open ?? undefined } } });
        }
        respond(page([{ ...report, status: { openFlag: 2 }, lifts: { open: 0, total: 7 },
            runs: { open: 0, total: 105, openPercent: 50 } }], 2));
        expect((await collectRegionalReports([alta]))[0]).toMatchObject({ status: 'fulfilled', value: { status: 'unknown' } });
    });

    it('requires a plausible distance when run counts are missing and never converts kilometres to trails', async () => {
        const distanceOnly = { ...report, runs: { open: null, total: 0 } };
        respond(page([{ ...distanceOnly, km: { open: 17, total: 40 } }]));
        const [result] = await collectRegionalReports([alta]);
        if (result.status === 'rejected') throw result.reason;
        expect(result.value.status).toBe('limited');
        expect(result.value.trails).toBeUndefined();
        for (const km of [{ open: 41, total: 40 }, { open: 17, total: 0 }]) {
            respond(page([{ ...distanceOnly, km }]));
            expect((await collectRegionalReports([alta]))[0]).toMatchObject({ status: 'fulfilled', value: { status: 'unknown' } });
        }
    });

    it('rejects an oversized response for one region without losing another region', async () => {
        const other = regionalAreas.find(area => area.areaId === 'castle-mountain-resort')!;
        vi.stubGlobal('fetch', async (url: string) => new Response(url === other.url ? 'a'.repeat(3 * 1024 * 1024 + 1) : page([report])));
        const [failed, ok] = await collectRegionalReports([other, alta]);
        expect(failed).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: expect.stringContaining('size limit') }) });
        expect(ok.status).toBe('fulfilled');
    });

    it('rejects duplicate identities, a different region and substitute pages', async () => {
        for (const html of [page([report, report]), page([report], 1, 999), page([report]) + page([report]), '<html>No table</html>']) {
            respond(html);
            expect((await collectRegionalReports([alta]))[0].status).toBe('rejected');
        }
    });

    it('fetches a region once per collection and uses the individual report day without asserting lift service', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        const fetch = respond(page([deerReport, report]));
        const [first, second] = await collectRegionalReports([alta, deer]);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith('https://www.onthesnow.com/rocky-mountains/skireport',
            expect.objectContaining({ redirect: 'error' }));
        expect(second).toMatchObject({ status: 'fulfilled', value: { areaId: deer.areaId } });
        if (first.status !== 'fulfilled') throw first.reason;
        expect(first.value).toMatchObject({ areaId: 'alta', status: 'limited', retrievedAt: now, reportedAt: report.updatedAt,
            lifts: { open: 5, total: 8 }, trails: { open: 94, total: 118 },
            source: { name: 'OnTheSnow', url: 'https://www.onthesnow.com/utah/alta-ski-area/skireport', exportable: false } });
        expect(skiDayStatus(first.value, Date.parse(now))).toBe('limited');
        expect(skiDayStatus(first.value, Date.parse('2026-12-16T07:00:00Z'))).toBe('unknown');
        expect(liftService(first.value, Date.parse(now))).toBeUndefined();
        await collectRegionalReports([alta]);
        expect(fetch).toHaveBeenCalledTimes(2);
    });
});
