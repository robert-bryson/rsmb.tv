// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { forecastLevel } from '../../shared/skiConditionsScope';
import { conditionsForecastPoints } from '../../projects/ski-status/scripts/conditions-forecast-points';
import { digest, publishConditions, type ConditionsRun } from '../../projects/ski-status/scripts/conditions-publication';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { fetchOpenDataHubReport, fetchOpenMeteoForecast, fetchOpenMeteoForecasts, openMeteoForecast, pilotAreas } from '../../projects/ski-status/scripts/conditions-sources';
import { manifestName, withConditionsStore } from '../../projects/ski-status/scripts/conditions-store';
import { verifyConditions } from '../../projects/ski-status/scripts/verify-conditions';
import { loadConditionsFeed } from '../../src/features/ski-status/conditions-feed';
import { maxConditionsManifestBytes, maxConditionsSnapshotBytes } from '../../src/features/ski-status/conditions-response';
import { skiAreas } from '../../src/features/ski-status/catalog';
import type { BaseForecast, ConditionsManifest, ResortReport } from '../../src/features/ski-status/conditions';

const retrievedAt = '2026-12-25T12:00:00Z';
const revision = 'a'.repeat(64);
const areaId = 'alta';
const source = { name: 'Operator', url: 'https://example.test/report', license: 'https://example.test/license', exportable: true };
const report: ResortReport = { areaId, source, status: 'limited', retrievedAt, reportedAt: retrievedAt, lifts: { open: 2, total: 4 } };
const forecast: BaseForecast = {
    areaId, source, retrievedAt, startsAt: retrievedAt, endsAt: '2026-12-26T12:00:00Z', location: 'Main base', snowfallCm: 6,
};

function fixtureFile(kind: string, data: object) {
    const body = JSON.stringify(data);
    return { file: `${kind}-${digest(Buffer.from(body))}.json`, body };
}

function reportFile(generatedAt: string, row = report) {
    return fixtureFile('reports', { version: 1, generatedAt, reports: [row] });
}

function manifest(fields: Omit<ConditionsManifest, 'version' | 'catalogRevision'>): ConditionsManifest {
    return { version: 1, catalogRevision: revision, ...fields };
}

describe('public ski-status verifier', () => {
    const origin = 'https://www.rsmb.tv';
    const reports = reportFile(retrievedAt);
    const forecasts = fixtureFile('forecasts', { version: 1, generatedAt: retrievedAt, forecasts: [forecast] });
    const config = { baseUrl: 'https://example.test/ski-status/', origins: [origin], now: Date.parse(retrievedAt) };
    const files = new Map([[manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file, forecasts: forecasts.file }))],
        [reports.file, reports.body], [forecasts.file, forecasts.body]]);

    afterEach(() => vi.unstubAllGlobals());

    function respond({ allowed = origin, reportBody = reports.body } = {}) {
        vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
            const name = url.pathname.split('/').at(-1)!;
            const body = name === reports.file ? reportBody : files.get(name);
            return new Response(body, { status: body ? 200 : 404, headers: { 'access-control-allow-origin': allowed } });
        }));
    }

    it('checks publication time, CORS, content-addressed snapshots, and live rows', async () => {
        respond();
        await expect(verifyConditions({ ...config, notBefore: retrievedAt })).resolves.toMatchObject({ reports: 1, forecasts: 1, currentOperating: 1 });
        await expect(verifyConditions({ ...config, notBefore: '2026-12-25T12:01:00Z' })).rejects.toThrow('Manifest has not reached');
        await expect(verifyConditions({ ...config, now: config.now + 4 * 3_600_000 })).rejects.toThrow('outside the expected time window');
    });

    it('rejects an otherwise healthy feed from a different catalog during release verification', async () => {
        respond();
        await expect(verifyConditions({ ...config, expectedCatalogRevision: 'f'.repeat(64) })).rejects.toThrow('Catalog revision mismatch');
        await expect(verifyConditions({ ...config, expectedCatalogRevision: revision })).resolves.toMatchObject({ catalogRevision: revision });
        await expect(verifyConditions(config)).resolves.toMatchObject({ catalogRevision: revision });
    });

    it('checks fresh base coverage against the configured locations', async () => {
        respond();
        await expect(verifyConditions({ ...config, expectedBaseAreas: [areaId] })).resolves.toMatchObject({
            forecasts: 1, expectedBaseForecasts: 1,
        });
        await expect(verifyConditions({ ...config, expectedBaseAreas: [areaId, 'snowbird', 'brighton-resort'] }))
            .rejects.toThrow('1 of 3 expected base forecasts');
        await expect(verifyConditions({ ...config, expectedBaseAreas: ['snowbird'] }))
            .rejects.toThrow('0 of 1 expected base forecasts');
    });

    it('cannot satisfy the original base threshold with area estimates', async () => {
        respond();
        const file = fixtureFile('forecasts', { version: 1, generatedAt: retrievedAt, forecasts: [
            forecast, { ...forecast, areaId: 'loon-mountain-resort', location: 'Mapped ski area estimate' },
        ] });
        const original = files.get(manifestName)!;
        files.set(file.file, file.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file, forecasts: file.file })));
        try {
            const expectedEstimateAreas = ['loon-mountain-resort'];
            await expect(verifyConditions({ ...config, expectedBaseAreas: [areaId, 'snowbird'], expectedEstimateAreas }))
                .rejects.toThrow('1 of 2 expected base forecasts');
            await expect(verifyConditions({ ...config, expectedBaseAreas: [areaId], expectedEstimateAreas }))
                .resolves.toMatchObject({ baseForecasts: 1, areaEstimates: 1, forecasts: 2 });
        } finally {
            files.set(manifestName, original);
            files.delete(file.file);
        }
    });

    it('uses existing forecast points first and labels mapped estimates without changing access points', () => {
        const { bases, summits } = conditionsForecastPoints();
        const mapped = bases.filter(point => forecastLevel(point) === 'Area');
        expect(bases).toHaveLength(594);
        expect(mapped).toHaveLength(181);
        expect(mapped.filter(point => point.elevationM !== undefined)).toHaveLength(143);
        expect(summits).toHaveLength(16);
        expect(bases.find(point => point.areaId === 'loon-mountain-resort')).toMatchObject({
            longitude: -71.63661, latitude: 44.049027, elevationM: 262, timeZone: 'America/New_York',
        });
        expect(bases.find(point => point.areaId === 'the-summit-at-snoqualmie')?.elevationM).toBe(796);
        expect(mapped.every(point => !skiAreas.find(area => area.id === point.areaId)?.location.base)).toBe(true);
        expect(skiAreas.filter(area => !bases.some(point => point.areaId === area.id)).map(area => area.skiing).sort())
            .toEqual(['dry-slope', 'dry-slope', 'indoor', 'indoor']);
        expect(conditionsForecastPoints(true).bases).toHaveLength(3);
    });

    it('uses the collector scope by default for the public feed', async () => {
        respond();
        const { bases } = conditionsForecastPoints();
        expect(new Set(bases.map(point => point.areaId)).size).toBe(bases.length);
        expect(bases).toContainEqual(expect.objectContaining({ areaId, timeZone: 'America/Denver' }));
        for (const baseUrl of [undefined, 'https://DATA.rsmb.tv:443/ski-status/', 'https://data.rsmb.tv/ski-status/?']) {
            await expect(verifyConditions({ ...config, baseUrl })).rejects.toThrow(`1 of ${bases.length} expected forecasts`);
        }
    });

    it.each(['file:///tmp/', 'http://data.rsmb.tv/ski-status/', 'https://user:pass@example.test/', 'https://example.test/?key=value',
        'https://example.test/#fragment', 'https://example.test/ski-status'])('rejects %s before fetching the manifest', async baseUrl => {
        respond();
        await expect(verifyConditions({ ...config, baseUrl })).rejects.toThrow('feed directory');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('rejects corrupt, private, and CORS-blocked snapshots independently of the manifest', async () => {
        respond({ reportBody: reports.body.replace('limited', 'open') });
        await expect(verifyConditions(config)).rejects.toThrow('Invalid checksum');
        respond({ allowed: 'https://wrong.test' });
        await expect(verifyConditions(config)).rejects.toThrow('CORS disallows');
        vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 403 })));
        await expect(verifyConditions(config)).rejects.toThrow('HTTP 403');
    });

    it('fails verification when a browser origin receives a different manifest', async () => {
        const preview = 'https://preview.example.test';
        vi.stubGlobal('fetch', vi.fn(async (url: URL, options: RequestInit) => {
            const file = url.pathname.split('/').at(-1)!;
            const body = file === manifestName && new Headers(options.headers).get('Origin') === preview
                ? JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file })) : files.get(file);
            return new Response(body, { status: body ? 200 : 404, headers: { 'access-control-allow-origin': '*' } });
        }));
        await expect(verifyConditions({ ...config, origins: [origin, preview] })).rejects.toThrow('Manifest differs between browser origins');
    });
});

describe('ski-status client feed', () => {
    let files: Map<string, BodyInit>;
    const signal = new AbortController().signal;
    const read = vi.fn((url: URL) => {
        const body = files.get(url.pathname.split('/').at(-1) ?? '');
        return Promise.resolve(body === undefined ? new Response(null, { status: 503 }) : new Response(body));
    });

    beforeEach(() => {
        files = new Map();
        vi.stubGlobal('fetch', read);
        read.mockClear();
    });
    afterEach(() => vi.unstubAllGlobals());

    it('removes link-only observations from an older snapshot without losing other reports or forecasts', async () => {
        const linkOnly = 'red-lodge-mountain';
        const reports = fixtureFile('reports', { version: 1, generatedAt: retrievedAt, reports: [report, { ...report, areaId: linkOnly }] });
        const forecasts = fixtureFile('forecasts', { version: 1, generatedAt: retrievedAt, forecasts: [{ ...forecast, areaId: linkOnly }] });
        files.set(reports.file, reports.body);
        files.set(forecasts.file, forecasts.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file, forecasts: forecasts.file })));
        const feed = await loadConditionsFeed({}, signal);
        expect(feed.reports?.data.reports).toEqual([report]);
        expect(feed.forecasts?.data.forecasts[0].areaId).toBe(linkOnly);
        await expect(verifyConditions({ baseUrl: 'https://example.test/', origins: [], now: Date.parse(retrievedAt),
            expectedCatalogRevision: revision })).rejects.toThrow('Link-only report');
    });

    it('verifies each file independently and retries only the failed file on an unchanged manifest', async () => {
        const reports = reportFile(retrievedAt);
        const forecasts = fixtureFile('forecasts', { version: 1, generatedAt: retrievedAt, forecasts: [forecast] });
        files.set(reports.file, reports.body.replace('"limited"', '"open"'));
        files.set(forecasts.file, forecasts.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file, forecasts: forecasts.file })));

        const first = await loadConditionsFeed({}, signal);
        expect(first.reports).toBeUndefined();
        expect(first.forecasts?.data.forecasts).toEqual([forecast]);

        files.set(reports.file, reports.body);
        read.mockClear();
        const recovered = await loadConditionsFeed(first, signal);
        expect(recovered.reports?.data.reports).toEqual([report]);
        expect(recovered.forecasts).toBe(first.forecasts);
        expect(read.mock.calls.map(([url]) => url.pathname)).toEqual([`/ski-status/${manifestName}`, `/ski-status/${reports.file}`]);
        read.mockClear();
        expect(await loadConditionsFeed(recovered, signal)).toBe(recovered);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('keeps each verified snapshot when a newer manifest names only the other one', async () => {
        const reports = reportFile(retrievedAt);
        const forecasts = fixtureFile('forecasts', { version: 1, generatedAt: retrievedAt, forecasts: [forecast] });
        files.set(reports.file, reports.body);
        files.set(forecasts.file, forecasts.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file, forecasts: forecasts.file })));
        const initial = await loadConditionsFeed({}, signal);
        expect(initial.reports).toBeDefined();
        expect(initial.forecasts).toBeDefined();
        for (const fields of [{ forecasts: forecasts.file }, { reports: reports.file }]) {
            const next = manifest({ updatedAt: '2026-12-25T13:00:00Z', ...fields });
            files.set(manifestName, JSON.stringify(next));
            const result = await loadConditionsFeed(initial, signal);
            expect(result.manifest).toEqual(next);
            expect(result.reports).toBe(initial.reports);
            expect(result.forecasts).toBe(initial.forecasts);
        }
    });

    it('keeps verified data during partial failure and accepts an explicit rollback without a reload', async () => {
        const firstFile = reportFile(retrievedAt);
        const nextTime = '2026-12-25T13:00:00Z';
        const nextFile = reportFile(nextTime, { ...report, status: 'open' });
        files.set(firstFile.file, firstFile.body);
        files.set(nextFile.file, nextFile.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: nextTime, reports: nextFile.file })));
        const initial = await loadConditionsFeed({}, signal);
        expect(initial.reports?.data.reports[0].status).toBe('open');

        for (const [updatedAt, error] of [
            [retrievedAt, 'older than the last verified publication'],
            [nextTime, 'changed its snapshots without a new publication time'],
        ]) {
            files.set(manifestName, JSON.stringify(manifest({ updatedAt, reports: firstFile.file })));
            read.mockClear();
            await expect(loadConditionsFeed(initial, signal)).rejects.toThrow(error);
            expect(read).toHaveBeenCalledTimes(1);
        }
        const futureFile = reportFile('2026-12-25T18:00:00Z');
        const updatedAt = '2026-12-25T14:00:00Z';
        files.set(futureFile.file, futureFile.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt, reports: futureFile.file })));
        const partial = await loadConditionsFeed(initial, signal);
        expect(partial.reports).toBe(initial.reports);

        files.set(manifestName, JSON.stringify(manifest({ updatedAt: '2026-12-25T15:00:00Z', reports: firstFile.file })));
        const rolledBack = await loadConditionsFeed(partial, signal);
        expect(rolledBack.reports?.data.reports).toEqual([report]);
    });

    it.each([{}, { reports: '../forecast.json' }, { reports: `reports-${'f'.repeat(64)}.json`, catalogRevision: 'local' }])(
        'rejects invalid manifest fields before requesting a snapshot (%j)', async fields => {
            files.set(manifestName, JSON.stringify({ ...manifest({ updatedAt: retrievedAt }), ...fields }));
            await expect(loadConditionsFeed({}, signal)).rejects.toThrow();
            expect(read).toHaveBeenCalledTimes(1);
        },
    );

    it('rejects an oversized manifest before reading its snapshot', async () => {
        const reports = reportFile(retrievedAt);
        const body = JSON.stringify(manifest({ updatedAt: retrievedAt, reports: reports.file }));
        files.set(manifestName, ' '.repeat(64 * 1024) + body);
        files.set(reports.file, reports.body);
        await expect(loadConditionsFeed({}, signal)).rejects.toThrow('exceeds the size limit');
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('reports an empty manifest response before reading a snapshot', async () => {
        read.mockResolvedValueOnce(new Response(null));
        await expect(loadConditionsFeed({}, signal)).rejects.toThrow('Ski conditions response is empty');
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('cancels an oversized snapshot stream and keeps the previous verified report', async () => {
        const previousFile = reportFile(retrievedAt);
        files.set(previousFile.file, previousFile.body);
        files.set(manifestName, JSON.stringify(manifest({ updatedAt: retrievedAt, reports: previousFile.file })));
        const previous = await loadConditionsFeed({}, signal);

        const file = `reports-${'f'.repeat(64)}.json`;
        const updatedAt = '2026-12-25T13:00:00Z';
        files.set(manifestName, JSON.stringify(manifest({ updatedAt, reports: file })));
        const cancel = vi.fn();
        const chunk = new Uint8Array(1024 * 1024);
        files.set(file, new ReadableStream({
            start(controller) {
                for (let index = 0; index < 10; index++) controller.enqueue(chunk);
                controller.close();
            },
            cancel,
        }));
        expect((await loadConditionsFeed(previous, signal)).reports).toBe(previous.reports);
        expect(cancel).toHaveBeenCalledOnce();
    });
});

describe('ski-status publication', () => {
    let directory: string;
    const offline = async () => { throw Error('Provider unavailable'); };

    const options = () => {
        const areas = [{ areaId }, { areaId: 'snowbird' }];
        const fetchForecast = vi.fn<(area: { areaId: string; summit?: boolean }, previous?: BaseForecast) => Promise<BaseForecast>>(
            async ({ areaId }) => ({ ...forecast, areaId }));
        return {
            areas, forecastAreas: areas, summitForecastAreas: [] as { areaId: string; summit?: boolean }[],
            catalogRevision: revision,
            refreshForecasts: true,
            onRun: vi.fn<(run: ConditionsRun) => void>(),
            stationReports: undefined as { provider: string; areaIds: string[]; fetch: (areaId: string) => Promise<ResortReport> } | undefined,
            fetchReport: vi.fn(async ({ areaId }: { areaId: string }) => ({ ...report, areaId })),
            fetchForecast,
            fetchForecasts: (requested: readonly { areaId: string; summit?: boolean }[], cached: ReadonlyMap<string, BaseForecast>) =>
                Promise.allSettled(requested.map(area => fetchForecast(area, cached.get(area.areaId)))),
            warn: vi.fn(),
            now: () => Date.parse(retrievedAt),
        };
    };

    beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'ski-conditions-test-')); });
    afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

    function publish(parameters = options()) {
        return withConditionsStore(directory, undefined, store => publishConditions(store, parameters));
    }

    async function checkReportPolls(run: unknown) {
        const workflow = parse(await readFile(new URL('../../.github/workflows/sync-ski-status.yml', import.meta.url), 'utf8'));
        const step = workflow.jobs.sync.steps.find((step: { name?: string }) => step.name === 'Check resort report polling');
        await writeFile(join(directory, 'ski-conditions-run.json'), JSON.stringify({ run }));
        return spawnSync('bash', ['-ec', step.run], { encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: directory } });
    }

    it('keeps per-area failure details apart from retained freshness and forecast cache hits', async () => {
        const input = options();
        await publish(input);
        input.refreshForecasts = false;
        input.fetchReport.mockRejectedValueOnce(Error('Upstream returned HTTP 503 https://example.test/?secret=private'));
        const result = await publish(input);
        expect(result.run.byArea[areaId]).toMatchObject({
            resort: { provider: 'Operator', poll: 'rejected', failure: 'HTTP 503', retained: true,
                status: 'limited', freshness: 'current', reportedAt: retrievedAt },
            forecast: { poll: 'cached', freshness: 'current' },
        });
        expect(result.run.byArea.snowbird.resort).toMatchObject({ poll: 'accepted', retained: true, freshness: 'current' });
        expect(JSON.stringify(result.run)).not.toContain('private');
        expect(JSON.stringify(input.warn.mock.calls)).not.toContain('private');
        input.now = () => Date.parse('2026-12-26T13:00:00Z');
        input.fetchReport.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
        const stale = await publish(input);
        expect(stale.run.byArea[areaId].resort).toMatchObject({ failure: 'timeout', status: 'unknown', freshness: 'stale' });
        expect(stale.run.byArea[areaId].forecast).toMatchObject({ poll: 'accepted', freshness: 'stale' });
    });

    it('upgrades a standalone station to a supplemental observation without granting resort coverage', async () => {
        const input = options();
        input.areas = [{ areaId }];
        const station = { ...report, source: { ...source, name: 'Station', url: 'https://example.test/station' }, status: 'unknown' as const, lifts: undefined,
            snowReportedAt: retrievedAt, snowByLocation: [{ location: 'Station', baseCm: 15 }] };
        await withConditionsStore(directory, undefined, store => publishConditions(store, {
            ...input, reportProvider: () => ({ name: 'Station', kind: 'station' }), fetchReport: async () => station,
        }));
        const result = await withConditionsStore(directory, undefined, store => publishConditions(store, {
            ...input, reportProvider: () => ({ name: 'Observations', kind: 'observations' }),
            stationReports: { provider: 'Station', areaIds: [areaId], fetch: offline },
            fetchReport: async (_, __, record) => {
                record({ snow: { poll: 'accepted' }, terrain: { poll: 'rejected', failure: 'HTTP 503' } });
                return { areaId, source, retrievedAt, status: 'unknown', baseCm: 80, snowReportedAt: '2026-12-25T11:00:00Z' };
            },
        }));
        const snapshot = JSON.parse(await readFile(join(directory, result.manifest.reports!), 'utf8'));
        expect(snapshot.reports[0]).toMatchObject({ baseCm: 80, source, snowByLocation: [{ baseCm: 15, source: station.source }] });
        expect(result.run.resortReportPolls).toEqual({ attempted: 0, accepted: 0 });
        expect(result.run.byArea[areaId]).toMatchObject({
            terrain: { poll: 'rejected', failure: 'HTTP 503', freshness: 'missing' },
            snow: { poll: 'accepted', freshness: 'current' }, station: { poll: 'rejected', retained: true },
        });
    });

    it('records the last confirmation and flags a same-clock withdrawal independently of the new count', async () => {
        await publish();
        const next = options();
        const later = '2026-12-25T12:15:00Z';
        const result = await withConditionsStore(directory, undefined, store => publishConditions(store, {
            ...next, now: () => Date.parse(later),
            fetchReport: async ({ areaId }) => ({ ...report, areaId, status: 'unknown', retrievedAt: later, lifts: { open: 0, total: 4 } }),
        }));
        expect(result.run.byArea[areaId].resort).toMatchObject({
            poll: 'accepted', status: 'unknown', freshness: 'inconclusive', sameClockConflict: true,
            lastConfirmed: { reportedAt: retrievedAt, status: 'limited', lifts: { open: 2, total: 4 } },
        });
        expect(result.coverage.recentReports).toBe(0);
    });

    it('withdraws live service when a same-time correction lists only scheduled and unknown lifts', async () => {
        const input = options();
        input.areas = [{ areaId }];
        const later = '2026-12-25T12:15:00Z';
        function inventory(time: string, first: 'scheduled' | 'open', second: 'unknown' | 'closed'): ResortReport {
            return { ...report, retrievedAt: time, status: first === 'open' ? 'limited' : 'unknown',
                lifts: { open: first === 'open' ? 1 : undefined, total: 2 }, trails: { open: 1 },
                terrain: { items: [
                    { id: 'one', name: 'One', kind: 'lift', status: first, updatedAt: retrievedAt },
                    { id: 'two', name: 'Two', kind: 'lift', status: second, updatedAt: retrievedAt },
                ] } };
        }
        input.fetchReport.mockResolvedValueOnce(inventory(retrievedAt, 'open', 'closed'));
        await publish(input);
        input.now = () => Date.parse(later);
        input.fetchReport.mockResolvedValueOnce(inventory(later, 'scheduled', 'unknown'));
        const result = await publish(input);
        expect(result.run.byArea[areaId].resort).toMatchObject({
            poll: 'accepted', status: 'unknown', sameClockConflict: true, reason: 'scheduled only',
            lifts: { open: 0, scheduled: 1, unknown: 1 }, lastConfirmed: { status: 'limited' },
        });
        const snapshot = JSON.parse(await readFile(join(directory, result.manifest.reports!), 'utf8'));
        expect(snapshot.reports[0]).toMatchObject({ status: 'unknown', retrievedAt: later,
            terrain: { items: [{ status: 'scheduled' }, { status: 'unknown' }] } });
    });

    it('keeps a current report when a later bulletin omits a count, then accepts an explicit zero', async () => {
        const input = options();
        await publish(input);
        const later = '2026-12-25T12:15:00Z';
        input.now = () => Date.parse(later);
        const partial = { ...report, status: 'unknown' as const, reportedAt: later, retrievedAt: later, lifts: undefined };
        input.fetchReport.mockResolvedValueOnce(partial);
        expect((await publish(input)).reports[0]).toMatchObject({ reportedAt: report.reportedAt, status: 'limited', lifts: report.lifts });
        input.fetchReport.mockResolvedValueOnce({ ...partial, lifts: { open: 0, total: 4 } });
        expect((await publish(input)).reports[0]).toMatchObject({ reportedAt: later, status: 'unknown', lifts: { open: 0 } });
    });

    it.each([true, false])('keeps the original opening when only a total disappears (date only %s)', async dateOnly => {
        const input = options();
        input.areas = [{ areaId }];
        const original = { ...report, trails: { open: 3, total: 5 }, ...dateOnly && {
            reportedAt: undefined, reportedOn: '2026-12-25', validThrough: '2026-12-26T06:59:59Z',
        } };
        input.fetchReport.mockResolvedValueOnce(original);
        await publish(input);
        const later = '2026-12-25T12:15:00Z';
        input.now = () => Date.parse(later);
        const update = { ...original, status: 'unknown' as const, reportedAt: dateOnly ? undefined : later, retrievedAt: later };
        input.fetchReport.mockResolvedValueOnce({ ...update, lifts: { open: 2 } });
        expect((await publish(input)).reports[0]).toEqual(original);
        input.fetchReport.mockResolvedValueOnce({ ...update, lifts: { open: 0 } });
        expect((await publish(input)).reports[0]).toMatchObject({ status: 'unknown', retrievedAt: later, lifts: { open: 0 } });
    });

    it('records contradictory incoming counts even when the last confirmed report is retained', async () => {
        const input = options();
        await publish(input);
        const later = '2026-12-25T12:15:00Z';
        input.now = () => Date.parse(later);
        input.fetchReport.mockResolvedValueOnce({ ...report, status: 'unknown', retrievedAt: later, lifts: { total: 5 } });
        const result = await publish(input);
        expect(result.run.byArea[areaId].resort).toMatchObject({
            poll: 'accepted', retained: true, sameClockConflict: true, status: 'limited',
            lastConfirmed: { status: 'limited', lifts: { open: 2, total: 4 } },
        });
    });

    it('returns missing and rejected results on a failed first collection', async () => {
        const input = options();
        input.fetchReport.mockRejectedValue(Error('Unexpected resort'));
        input.fetchForecast.mockRejectedValue(Error('upstream returned HTTP 429'));
        await expect(publish(input)).rejects.toThrow('No valid');
        expect(input.onRun.mock.calls[0][0].byArea.snowbird).toMatchObject({
            resort: { poll: 'rejected', freshness: 'missing', retained: false },
            forecast: { poll: 'rejected', failure: 'HTTP 429', freshness: 'missing' },
        });
    });

    it('retains unchanged summary and terrain observations independently across polls', async () => {
        const hub = pilotAreas[0];
        const input = options();
        const poll = async (time: string, summaryTime: string, liftTime: string, liftOpen: boolean) => {
            vi.setSystemTime(new Date(time));
            vi.stubGlobal('fetch', async (url: URL) => url.pathname.endsWith('/SnowReport')
                ? Response.json({ Items: [{
                    RID: hub.sourceId, LastUpdate: summaryTime,
                    openskilift: '2', totalskilift: '3', openskislopes: '3', totalskislopes: '4',
                }] })
                : Response.json({ TotalResults: 1, TotalPages: 1, Items: [{
                    Id: 'urn:odhactivitypoi:dss:lift:3_1', Source: 'dss', Shortname: 'Col Alto', 'Mapping.dss.regionId': hub.dssRegionId,
                    LastChange: liftTime, IsOpen: liftOpen, LicenseInfo: { License: 'CC0', ClosedData: false }, TagIds: ['lifts'],
                }] }));
            const result = await withConditionsStore(directory, undefined, store => publishConditions(store, {
                ...input, areas: [hub], now: Date.now,
                fetchReport: (area, previous, record) => fetchOpenDataHubReport(area, previous, input.warn, record),
            }));
            const snapshot = JSON.parse(await readFile(join(directory, result.manifest.reports!), 'utf8'));
            return { counts: result.run.reports, row: snapshot.reports[0], file: result.manifest.reports };
        };
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            const initial = '2026-12-25T12:00:00.000Z';
            const liftUpdate = '2026-12-25T13:00:00.000Z';
            const summaryUpdate = '2026-12-25T14:00:00.000Z';
            const first = await poll(initial, initial, initial, true);
            const lift = await poll(liftUpdate, initial, liftUpdate, false);
            expect(lift.counts.Operator).toMatchObject({ accepted: 1, changed: 0, retained: 1 });
            expect(lift.counts['Operator terrain']).toMatchObject({ accepted: 1, changed: 1, retained: 0 });
            expect(lift.row).toMatchObject({ retrievedAt: initial, terrain: { retrievedAt: liftUpdate, items: [{ status: 'closed' }] } });
            expect(lift.file).not.toBe(first.file);
            const summary = await poll(summaryUpdate, summaryUpdate, liftUpdate, false);
            expect(summary.counts.Operator).toMatchObject({ accepted: 1, changed: 1, retained: 0 });
            expect(summary.counts['Operator terrain']).toMatchObject({ accepted: 1, changed: 0, retained: 1 });
            expect(summary.row).toMatchObject({ retrievedAt: summaryUpdate, terrain: { retrievedAt: liftUpdate } });
            expect(summary.file).not.toBe(lift.file);
            const repeat = await poll('2026-12-25T15:00:00.000Z', summaryUpdate, liftUpdate, false);
            expect(repeat.file).toBe(summary.file);
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });

    it('rejects a summary outage even when terrain succeeds or an older summary survives', async () => {
        const hub = pilotAreas[0];
        const inventory = pilotAreas.find(candidate => !candidate.sourceId)!;
        const attempts = [hub, inventory, { areaId: 'snowbird' }];
        const input = options();
        const run = () => withConditionsStore(directory, undefined, store => publishConditions(store, {
            ...input, areas: attempts,
            fetchReport: async (area, previous, record) => {
                if (!('sourceId' in area)) return offline();
                return fetchOpenDataHubReport(area, previous, input.warn, record);
            },
        }));
        // The real terrain reader stamps its receipt with the wall clock. Use the publication fixture's clock.
        vi.useFakeTimers({ toFake: ['Date'], now: input.now() });
        vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
            if (url.pathname.endsWith('/SnowReport')) return new Response(null, { status: 503 });
            const region = url.searchParams.get('rawfilter')!.includes(`,'${hub.dssRegionId}'`) ? hub.dssRegionId : inventory.dssRegionId;
            return Response.json({ TotalResults: 1, TotalPages: 1, Items: [{
                Id: `urn:odhactivitypoi:dss:lift:${region}_1`, Source: 'dss', Shortname: 'Col Alto', 'Mapping.dss.regionId': region,
                LastChange: '2020-12-24T09:00:00Z', IsOpen: true, LicenseInfo: { License: 'CC0', ClosedData: false }, TagIds: ['lifts'],
            }] });
        }));
        try {
            const fresh = await run();
            expect(fresh.coverage.reportFields.terrain).toBe(2);
            expect(fresh.run.resortReportPolls).toEqual({ attempted: 2, accepted: 0 });
            expect(fresh.run.reports['Operator terrain']).toMatchObject({ attempted: 2, accepted: 2 });
            expect((await checkReportPolls(fresh.run)).status).toBe(1);
            const repeated = await run();
            expect(repeated.run.reports.Operator).toMatchObject({ rejected: 2, changed: 0, retained: 0 });
            expect(repeated.run.reports['Operator terrain']).toMatchObject({ accepted: 2, changed: 0, retained: 2 });
            await publish({ ...input, areas: [{ areaId: hub.areaId }] });
            const retained = await run();
            expect(retained.run.reports.Operator).toMatchObject({ attempted: 2, rejected: 2, accepted: 0, current: 1 });
            expect((await checkReportPolls(retained.run)).status).toBe(1);
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });

    it('fails the workflow check when only forecasts and a station succeed', async () => {
        const input = {
            ...options(),
            reportProvider: ({ areaId: id }: { areaId: string }) => id === 'snowbird'
                ? { name: 'Renamed snow station', kind: 'station' } as const
                : { name: 'Resort operator', kind: 'resort' } as const,
        };
        input.fetchReport.mockImplementation(async ({ areaId: id }) => {
            if (id === areaId) return offline();
            return { areaId: id, status: 'unknown', source, retrievedAt, reportedAt: retrievedAt, baseCm: 4 };
        });
        const published = await publish(input);
        expect(published.received).toMatchObject({ reports: 1, forecasts: 2 });
        const check = await checkReportPolls(published.run);
        expect(check.status).toBe(1);
        expect(check.stdout).toContain('Accepted 0 of 1 resort report polls.');
        expect(check.stderr).toContain('No resort report source supplied an accepted response.');
    });

    it.each([
        [undefined, 'Invalid resort report polling diagnostics.'],
        [{ attempted: 1, accepted: '1' }, 'Invalid resort report polling diagnostics.'],
        [{ attempted: 1, accepted: 2 }, 'Accepted resort report polls exceed attempts.'],
        [{ attempted: 0, accepted: 0 }, 'The collector did not attempt any resort report polls.'],
    ])('rejects unusable polling diagnostics (%j)', async (resortReportPolls, message) => {
        const check = await checkReportPolls({ resortReportPolls });
        expect(check.status).toBe(1);
        expect(check.stderr).toContain(message);
    });

    it('collects forecasts for areas without an operator feed', async () => {
        const inputs = options();
        inputs.forecastAreas = [...inputs.areas, { areaId: 'mammoth-mountain' }];
        const result = await publish(inputs);
        expect(result.coverage).toMatchObject({ areas: 3, reports: 2, forecasts: 3 });
        expect(inputs.fetchReport).toHaveBeenCalledTimes(2);
    });

    it('records successful repeat polls without changing the report and forecast digests or observation times', async () => {
        const input = options();
        const first = await publish(input);
        const later = '2026-12-25T13:00:00Z';
        input.now = () => Date.parse(later);
        input.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, retrievedAt: later, feedUpdatedAt: later }));
        input.fetchForecast.mockImplementation(async ({ areaId }) => ({ ...forecast, areaId, retrievedAt: later }));
        const next = await publish(input);
        expect(next.manifest).toMatchObject({ updatedAt: '2026-12-25T13:00:00.000Z', reports: first.manifest.reports, forecasts: first.manifest.forecasts });
        expect(next.run.reports.Operator).toEqual({ attempted: 2, accepted: 2, rejected: 0, changed: 0, retained: 2, current: 2 });
        expect(next.run.forecasts).toMatchObject({ accepted: 2, changed: 0, retained: 2, current: 2 });
        expect(input.onRun).toHaveBeenLastCalledWith(next.run);
        const check = await checkReportPolls(next.run);
        expect(check.status).toBe(0);
        expect(check.stdout).toContain('Accepted 2 of 2 resort report polls.');
        const snapshot = JSON.parse(await readFile(join(directory, next.manifest.reports!), 'utf8'));
        expect(snapshot.reports[0].retrievedAt).toBe(retrievedAt);
    });

    it('does not count a station-only snapshot as a retained operator report', async () => {
        const input = options();
        input.fetchReport.mockImplementation(offline);
        input.stationReports = { provider: 'Station', areaIds: [areaId], fetch: async areaId => ({
            areaId, status: 'unknown', retrievedAt, snowReportedAt: retrievedAt, source,
            snowByLocation: [{ location: 'Station', baseCm: 3 }],
        }) };
        const first = await publish(input);
        const again = await publish(input);
        expect(again.manifest.reports).toBe(first.manifest.reports);
        expect(again.run.reports.Operator).toMatchObject({ rejected: 2, changed: 0, retained: 0 });
        expect(again.run.reports.Station).toMatchObject({ accepted: 1, changed: 0, retained: 1 });
    });

    it('advances a station-only fallback to the latest reading without moving the clock backward', async () => {
        const input = options();
        input.areas = [{ areaId }];
        input.fetchReport.mockImplementation(offline);
        const stationAt = async (at: string, depth: number) => {
            input.stationReports = { provider: 'Station', areaIds: [areaId], fetch: async () => ({
                areaId, status: 'unknown', reportedAt: at, snowReportedAt: at, retrievedAt: at,
                source: { ...source, name: 'Station' }, snowByLocation: [{ location: 'Station', baseCm: depth }],
            }) };
            const result = await publish(input);
            const snapshot = JSON.parse(await readFile(join(directory, result.manifest.reports!), 'utf8'));
            return { result, row: snapshot.reports[0] };
        };
        await stationAt(retrievedAt, 3);
        const later = '2026-12-25T14:00:00Z';
        input.now = () => Date.parse(later);
        const { result, row } = await stationAt(later, 7);
        expect(row).toMatchObject({ reportedAt: later, snowReportedAt: later, retrievedAt: later,
            snowByLocation: [{ observedAt: later, baseCm: 7 }] });
        expect(result.coverage.reportAgesHours[areaId]).toBe(0);
        expect(result.run.byArea[areaId].resort?.freshness).toBe('missing');
        expect((await stationAt(retrievedAt, 3)).row).toEqual(row);
    });

    it('retains independent station snow and operator status when either source fails', async () => {
        const input = options();
        const stationSource = { name: 'USDA NRCS SNOTEL', url: 'https://example.test/station', exportable: false };
        const reportAt = '2026-12-25T13:00:00.000Z';
        const stationAt = '2026-12-25T12:55:00.000Z';
        input.now = () => Date.parse(reportAt);
        input.stationReports = { provider: stationSource.name, areaIds: [areaId], fetch: async (areaId) => ({ areaId, status: 'unknown', source: stationSource,
            retrievedAt: reportAt, reportedAt: stationAt, snowReportedAt: stationAt, snowByLocation: [{ location: 'Nearby snow station', baseCm: 0 }] }) };
        await publish(input);

        const newStationAt = '2026-12-25T14:00:00.000Z';
        input.now = () => Date.parse(newStationAt);
        input.fetchReport.mockImplementation(offline);
        const getStation = input.stationReports.fetch;
        input.stationReports.fetch = async id => ({ ...await getStation(id), retrievedAt: newStationAt,
            reportedAt: newStationAt, snowReportedAt: newStationAt, snowByLocation: [{ location: 'Nearby snow station', baseCm: 4 }] });
        const stationOnly = await publish(input);
        expect(stationOnly.run.reports.Operator).toMatchObject({ accepted: 0, retained: 2 });
        expect(stationOnly.run.reports['USDA NRCS SNOTEL']).toMatchObject({ accepted: 1, changed: 1, current: 0 });
        expect((await checkReportPolls(stationOnly.run)).status).toBe(1);
        const snapshot = JSON.parse(await readFile(join(directory, stationOnly.manifest.reports!), 'utf8'));
        expect(snapshot.reports[0]).toMatchObject({ retrievedAt, reportedAt: retrievedAt, source, status: 'limited',
            snowByLocation: [{ source: stationSource, observedAt: newStationAt, baseCm: 4 }] });
        expect(snapshot.reports[0].baseCm).toBeUndefined();

        input.stationReports.fetch = offline;
        input.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, status: 'open',
            reportedAt: newStationAt, retrievedAt: newStationAt }));
        const operatorOnly = await publish(input);
        expect(operatorOnly.run.reports['USDA NRCS SNOTEL']).toMatchObject({ rejected: 1, retained: 1 });
        const recovered = JSON.parse(await readFile(join(directory, operatorOnly.manifest.reports!), 'utf8'));
        expect(recovered.reports[0]).toMatchObject({ status: 'open', source, snowByLocation: snapshot.reports[0].snowByLocation });
    });

    it('preserves the last summit forecast when a refresh succeeds only at the base', async () => {
        const inputs = options();
        inputs.summitForecastAreas = [{ areaId, summit: true }];
        inputs.fetchForecast.mockImplementation(async ({ areaId, summit }) => ({ ...forecast, areaId,
            location: summit ? 'Summit' : 'Main base', snowfallCm: summit ? 20 : 4 }));
        const first = await publish(inputs);
        expect(first.received).toEqual({ forecasts: 2, summitForecasts: 1, reports: 2 });
        inputs.fetchForecast.mockImplementation(async ({ areaId, summit }) => {
            if (summit) return offline();
            return { ...forecast, areaId, snowfallCm: 8 };
        });
        const next = await publish(inputs);
        expect(next.received).toMatchObject({ forecasts: 2, summitForecasts: 0 });
        expect(next.coverage).toMatchObject({ forecasts: 2, summitForecasts: 1 });
        const snapshot = JSON.parse(await readFile(join(directory, next.manifest.forecasts!), 'utf8'));
        expect(snapshot.forecasts[0]).toMatchObject({ areaId, location: 'Main base', snowfallCm: 8 });
        expect(snapshot.summits).toMatchObject([{ areaId, location: 'Summit', snowfallCm: 20 }]);
        expect(inputs.warn).toHaveBeenCalledWith(expect.stringContaining('Summit alta'));
    });

    it('retries a failed forecast for a new catalog revision on the next report-only run', async () => {
        await publish();
        const next = options();
        next.catalogRevision = 'b'.repeat(64);
        next.refreshForecasts = false;
        next.fetchForecast.mockImplementation(async ({ areaId }) => {
            if (areaId === 'snowbird') return offline();
            return { ...forecast, areaId };
        });
        const changed = await publish(next);
        expect(changed.coverage.forecasts).toBe(1);
        const recovered = options();
        recovered.catalogRevision = next.catalogRevision;
        recovered.refreshForecasts = false;
        recovered.fetchForecast.mockImplementation(async ({ areaId }) => ({ ...forecast, areaId, location: 'Revised base' }));
        const published = await publish(recovered);
        expect(published.received.forecasts).toBe(1);
        const snapshot = JSON.parse(await readFile(join(directory, published.manifest.forecasts!), 'utf8'));
        expect(snapshot.forecasts).toMatchObject([{ areaId, location: forecast.location }, { areaId: 'snowbird', location: 'Revised base' }]);
    });

    it('retains failed resort rows and unchanged streams and archives the exact previous manifest', async () => {
        const initial = options();
        const terrain: NonNullable<ResortReport['terrain']> = {
            source, retrievedAt, items: [{ id: 'lift-1', name: 'First chair', kind: 'lift', status: 'open', updatedAt: retrievedAt }],
        };
        initial.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, terrain }));
        const first = await publish(initial);
        const previous = await readFile(join(directory, manifestName));
        const secondOptions = options();
        secondOptions.refreshForecasts = false;
        secondOptions.fetchReport.mockImplementation(async ({ areaId }) => {
            if (areaId === 'snowbird') return offline();
            return { ...report, areaId, status: 'open' };
        });
        const second = await publish(secondOptions);

        expect(first.received).toEqual({ reports: 2, forecasts: 2 });
        expect(second.received).toEqual({ reports: 1, forecasts: 0 });
        expect(secondOptions.fetchForecast).not.toHaveBeenCalled();
        expect(secondOptions.warn).toHaveBeenCalledWith(expect.stringContaining('snowbird'));
        expect(second.manifest.forecasts).toBe(first.manifest.forecasts);
        expect(second.manifest.reports).not.toBe(first.manifest.reports);
        expect(Date.parse(second.manifest.updatedAt)).toBe(Date.parse(first.manifest.updatedAt) + 1);
        const reportsFile = await readFile(join(directory, second.manifest.reports!), 'utf8');
        expect(JSON.parse(reportsFile).reports).toMatchObject([
            { areaId, status: 'open', terrain },
            { areaId: 'snowbird', status: 'limited', terrain, retrievedAt, reportedAt: retrievedAt },
        ]);
        expect(second.manifest.previousManifest).toBe(`manifest-${digest(previous)}.json`);
        expect(await readFile(join(directory, second.manifest.previousManifest!))).toEqual(previous);
        const history = join(directory, 'history', '2026-12-25');
        const entries = (await readdir(history)).sort();
        expect(entries).toHaveLength(2);
        expect(JSON.parse(await readFile(join(history, entries[1]), 'utf8'))).toMatchObject({
            catalogRevision: revision, reports: second.manifest.reports, forecasts: first.manifest.forecasts, received: second.received,
        });
    });

    it.each([
        { nextTime: '2026-12-25T14:00:00Z', recentReports: 2 },
        { nextTime: '2026-12-26T08:15:00Z', recentReports: 0 },
    ])('keeps verified operations when the $nextTime poll omits the ski day', async ({ nextTime, recentReports }) => {
        const initial = options();
        const temperature = { valueC: -11, location: 'Upper mountain', measuredAt: retrievedAt };
        initial.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, temperature }));
        const first = await publish(initial);
        expect(first.coverage.reportFields.temperature).toBe(2);

        const next = options();
        next.now = () => Date.parse(nextTime);
        next.refreshForecasts = false;
        next.fetchReport.mockImplementation(async ({ areaId }) => ({
            ...report, areaId, retrievedAt: nextTime, reportedAt: undefined, status: 'unknown',
        }));
        const second = await publish(next);
        const history = join(directory, 'history', nextTime.slice(0, 10));
        const name = (await readdir(history)).sort().at(-1)!;
        const archived = await readFile(join(history, name));
        expect(name).toBe(`${new Date(nextTime).toISOString().replaceAll(':', '-')}-${digest(archived)}.json`);
        const entry = JSON.parse(archived.toString());
        const snapshot = JSON.parse(await readFile(join(directory, entry.reports), 'utf8'));
        expect(second.coverage.recentReports).toBe(recentReports);
        expect(snapshot.reports).toEqual([areaId, 'snowbird'].map(areaId => ({ ...report, areaId, temperature })));
    });

    it('leaves the active manifest unchanged when an archive write fails', async () => {
        await publish();
        const previous = await readFile(join(directory, manifestName));
        const failingArchive = withConditionsStore(directory, undefined, store => publishConditions({
            ...store,
            write(file, body) {
                if (file.startsWith('history/')) throw Error('Archive unavailable');
                return store.write(file, body);
            },
        }, options()));
        await expect(failingArchive).rejects.toThrow('Archive unavailable');
        expect(await readFile(join(directory, manifestName))).toEqual(previous);
        expect(await readdir(join(directory, 'history', '2026-12-25'))).toHaveLength(1);
        expect((await publish()).manifest.previousManifest).toBe(`manifest-${digest(previous)}.json`);
    });

    it('removes a retired area from retained forecasts and reports when the scope changes', async () => {
        const first = await publish();
        const next = options();
        next.areas = [{ areaId }];
        next.forecastAreas = next.areas;
        next.refreshForecasts = false;
        const second = await publish(next);
        expect(second.manifest.forecasts).not.toBe(first.manifest.forecasts);
        expect(next.fetchForecast).not.toHaveBeenCalled();
        expect(second.coverage).toMatchObject({ areas: 1, reports: 1, forecasts: 1 });
        expect(JSON.parse(await readFile(join(directory, second.manifest.forecasts!), 'utf8')).forecasts).toEqual([forecast]);
        const refresh = options();
        refresh.areas = [{ areaId: 'snowbird' }];
        refresh.forecastAreas = refresh.areas;
        refresh.fetchReport.mockImplementation(offline);
        const third = await publish(refresh);
        expect(JSON.parse(await readFile(join(directory, third.manifest.reports!), 'utf8')).reports).toEqual([]);
        expect(third.coverage).toMatchObject({ areas: 1, reports: 0, forecasts: 1 });
    });

    it('counts dated unknown reports as available records with unknown operating status', async () => {
        const inputs = options();
        inputs.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, status: 'unknown' }));
        expect((await publish(inputs)).coverage).toMatchObject({ reports: 2, recentReports: 0, reportFields: { status: 0 } });
    });

    it('keeps past ski-day reports in the snapshot and excludes them from current coverage', async () => {
        const input = options();
        input.now = () => Date.parse('2026-12-26T07:00:00Z');
        expect((await publish(input)).coverage).toMatchObject({ reports: 2, recentReports: 0, reportFields: { status: 2 } });
    });

    it.each([true, false])('handles a date-only status withdrawal with observed counts = %s', async hasCounts => {
        const areaId = 'red-lodge-mountain';
        const input = options();
        input.areas = [{ areaId }];
        input.forecastAreas = [];
        const sameDay: ResortReport = { ...report, areaId, reportedAt: undefined, reportedOn: '2026-12-25',
            validThrough: '2026-12-26T06:59:59Z', lifts: { open: 3, total: 6 }, trails: { open: 12, total: 72 } };
        input.fetchReport.mockResolvedValueOnce(sameDay);
        await publish(input);

        const later = '2026-12-25T13:00:00Z';
        input.now = () => Date.parse(later);
        input.fetchReport.mockResolvedValueOnce({ ...sameDay, retrievedAt: later, status: 'unknown',
            lifts: hasCounts ? { open: 0, total: 6 } : { total: 6 },
            trails: hasCounts ? { open: 0, total: 72 } : { total: 72 },
        });
        const next = await publish(input);
        const { reports: [row] } = JSON.parse(await readFile(join(directory, next.manifest.reports!), 'utf8'));
        expect(row).toMatchObject(hasCounts
            ? { status: 'unknown', lifts: { open: 0, total: 6 }, retrievedAt: later }
            : { status: 'limited', lifts: { open: 3, total: 6 }, retrievedAt });
        expect(next.coverage.recentReports).toBe(hasCounts ? 0 : 1);
    });

    it('excludes forecasts retrieved after the collection clock from coverage', async () => {
        await publish();
        const next = options();
        next.now = () => Date.parse(retrievedAt) - 1;
        next.refreshForecasts = false;
        expect((await publish(next)).coverage.forecasts).toBe(0);
    });

    it('refreshes expired forecasts on a report-only run', async () => {
        const first = await publish();
        const inputs = options();
        const start = Date.parse(forecast.endsAt) + 1;
        inputs.now = () => start;
        inputs.refreshForecasts = false;
        inputs.fetchForecast.mockImplementation(async ({ areaId }) => ({ ...forecast, areaId,
            startsAt: new Date(start).toISOString(), retrievedAt: new Date(start).toISOString(),
            endsAt: new Date(start + 86_400_000).toISOString(),
        }));
        const refreshed = await publish(inputs);
        expect(refreshed.manifest.forecasts).not.toBe(first.manifest.forecasts);
        expect(refreshed.coverage.forecasts).toBe(2);
        expect(inputs.fetchForecast).toHaveBeenCalledTimes(2);
    });

    it('refreshes a valid but nine-hour-old forecast on a report-only run', async () => {
        await publish();
        const input = options();
        const later = '2026-12-25T21:00:00.000Z';
        input.now = () => Date.parse(later);
        input.refreshForecasts = false;
        input.fetchForecast.mockImplementation(async ({ areaId }) => ({ ...forecast, areaId, startsAt: later, retrievedAt: later }));
        const result = await publish(input);
        expect(result.run.forecasts).toMatchObject({ attempted: 2, accepted: 2, changed: 2, current: 2 });
    });

    it.each(['missing', 'expired'])('retries a %s forecast while another area still has a current forecast', async state => {
        const nextTime = '2026-12-25T14:00:00Z';
        const initial = options();
        initial.fetchForecast.mockImplementation(async ({ areaId }) => {
            if (areaId === 'alta') return forecast;
            if (state === 'missing') return offline();
            return { ...forecast, areaId, endsAt: nextTime };
        });
        await publish(initial);

        const inputs = options();
        inputs.now = () => Date.parse(nextTime);
        inputs.refreshForecasts = false;
        inputs.fetchReport.mockImplementation(offline);
        const newForecast = { ...forecast, areaId: 'snowbird', startsAt: nextTime, retrievedAt: nextTime };
        inputs.fetchForecast.mockResolvedValue(newForecast);
        const updated = await publish(inputs);

        expect(inputs.fetchForecast).toHaveBeenCalledExactlyOnceWith({ areaId: 'snowbird' },
            state === 'expired' ? { ...forecast, areaId: 'snowbird', endsAt: nextTime } : undefined);
        expect(updated.received).toEqual({ reports: 0, forecasts: 1 });
        expect(updated.coverage.forecasts).toBe(2);
        const published = JSON.parse(await readFile(join(directory, updated.manifest.forecasts!), 'utf8'));
        expect(published.forecasts).toEqual([forecast, newForecast]);
    });

    it('preserves the active manifest and history when every source fails', async () => {
        await publish();
        const previous = await readFile(join(directory, manifestName));
        const failed = options();
        failed.fetchReport.mockImplementation(offline);
        failed.fetchForecast.mockImplementation(offline);
        await expect(publish(failed)).rejects.toThrow('No valid ski conditions updates');
        expect(failed.onRun).toHaveBeenCalledWith(expect.objectContaining({
            reports: { Operator: { attempted: 2, accepted: 0, rejected: 2, changed: 0, retained: 2, current: 2 } },
        }));
        expect(await readFile(join(directory, manifestName))).toEqual(previous);
        expect(await readdir(join(directory, 'history', '2026-12-25'))).toHaveLength(1);
    });

    it('preserves the published files when a new snapshot exceeds the client limit', async () => {
        await publish();
        const oldFiles = (await readdir(directory)).sort();
        const previous = await readFile(join(directory, manifestName));
        const next = options();
        const largeSource = { ...source, name: 'A'.repeat(8 * 1024 * 1024) };
        next.fetchReport.mockImplementation(async ({ areaId }) => ({ ...report, areaId, source: largeSource }));
        await expect(publish(next)).rejects.toThrow('publication exceeds the size limit');
        expect(await readFile(join(directory, manifestName))).toEqual(previous);
        expect((await readdir(directory)).sort()).toEqual(oldFiles);
        expect(await readdir(join(directory, 'history', '2026-12-25'))).toHaveLength(1);
    });

    it('reads at most the requested bytes plus one byte from a local file', async () => {
        await writeFile(join(directory, manifestName), '123456789');
        await withConditionsStore(directory, undefined, async store => {
            expect((await store.read(manifestName, 9))?.body.toString()).toBe('123456789');
            expect((await store.read(manifestName, 4))?.body.toString()).toBe('12345');
        });
    });

    it('stops before fetching reports when the active manifest exceeds the size limit', async () => {
        const { manifest } = await publish();
        const oversized = `${' '.repeat(maxConditionsManifestBytes)}${JSON.stringify(manifest)}`;
        await writeFile(join(directory, manifestName), oversized);
        const next = options();

        await expect(publish(next)).rejects.toThrow('Ski conditions manifest exceeds the size limit');
        expect(next.fetchReport).not.toHaveBeenCalled();
        expect(next.fetchForecast).not.toHaveBeenCalled();
        expect(await readFile(join(directory, manifestName), 'utf8')).toBe(oversized);
    });

    it('reports a bad cached snapshot without copying its contents to the job log', async () => {
        const body = 'private provider response';
        const file = `reports-${digest(Buffer.from(body))}.json`;
        await writeFile(join(directory, manifestName), JSON.stringify(manifest({ updatedAt: retrievedAt, reports: file })));
        await writeFile(join(directory, file), body);
        const next = options();
        const recovered = await publish(next);
        expect(recovered.received.reports).toBe(2);
        expect(next.warn).toHaveBeenCalledWith(`${file}: malformed response`);
        expect(JSON.stringify(next.warn.mock.calls)).not.toContain('private');
    });

    it.each(['bad checksum', 'too large'])('refreshes a forecast snapshot with %s outside its normal schedule', async fault => {
        const first = await publish();
        const file = first.manifest.forecasts!;
        await writeFile(join(directory, file), fault === 'bad checksum' ? 'corrupt' : Buffer.alloc(maxConditionsSnapshotBytes + 2));
        const secondOptions = options();
        secondOptions.refreshForecasts = false;
        secondOptions.fetchReport.mockImplementation(offline);
        const recovered = await publish(secondOptions);
        expect(secondOptions.warn).toHaveBeenCalledWith(expect.stringContaining(
            fault === 'bad checksum' ? 'Invalid checksum' : 'Snapshot exceeds the size limit',
        ));
        expect(recovered.manifest.reports).toBe(first.manifest.reports);
        expect(recovered.manifest.forecasts).not.toBe(file);
        expect(recovered.received).toEqual({ reports: 0, forecasts: 2 });
    });

    it('excludes simultaneous local writers and releases the lock after failure', async () => {
        await expect(withConditionsStore(directory, undefined, async () => {
            await expect(publish()).rejects.toThrow('publication is already running');
            throw Error('Interrupted');
        })).rejects.toThrow('Interrupted');
        expect((await publish()).manifest.previousManifest).toBeUndefined();
    });

    it('publishes the manifest with a conditional S3 put and leaves the local mirror unchanged on conflict', async () => {
        const objects = new Map<string, Buffer>();
        let conflict = false;
        let failedRead = '';
        const aws = vi.fn(async (args: string[]) => {
            const value = (flag: string) => args[args.indexOf(flag) + 1];
            const key = value('--key');
            switch (args[1]) {
                case 'list-objects-v2': {
                    const prefix = value('--prefix');
                    expect(prefix).toMatch(/^ski-status\//);
                    const body = objects.get(prefix);
                    return JSON.stringify({ Contents: body ? [{ Key: prefix, Size: body.length }] : [] });
                }
                case 'get-object': {
                    const limit = key === `ski-status/${manifestName}` ? maxConditionsManifestBytes : maxConditionsSnapshotBytes;
                    expect(value('--range')).toBe(`bytes=0-${limit}`);
                    if (key === failedRead) throw Error('Read failed');
                    const body = objects.get(key);
                    if (!body) throw Error('NoSuchKey');
                    if (body.length === 0) throw Error('InvalidRange');
                    await writeFile(args.at(-1)!, body.subarray(0, limit + 1));
                    return JSON.stringify({ ETag: '"current-etag"' });
                }
                case 'put-object':
                    expect(value('--bucket')).toBe('test-bucket');
                    if (key === 'ski-status/manifest.json') {
                        if (objects.has(key)) {
                            expect(value('--if-match')).toBe('"current-etag"');
                            expect(args).not.toContain('--if-none-match');
                        } else {
                            expect(value('--if-none-match')).toBe('*');
                        }
                        if (conflict) throw Error('PreconditionFailed');
                        expect(value('--cache-control')).toBe('public, max-age=60');
                    }
                    objects.set(key, await readFile(value('--body')));
                    return '{}';
                default:
                    throw Error(`Unexpected command ${args[1]}`);
            }
        });
        const run = () => withConditionsStore(directory, 'test-bucket', store => publishConditions(store, options()), aws);
        const first = await run();
        const previous = await readFile(join(directory, manifestName));
        expect(objects.get(`ski-status/${first.manifest.reports}`)).toBeDefined();
        expect(objects.get(`ski-status/${first.manifest.forecasts}`)).toBeDefined();
        expect(objects.get('ski-status/manifest.json')).toEqual(previous);
        conflict = true;
        await expect(run()).rejects.toThrow('PreconditionFailed');
        expect(await readFile(join(directory, manifestName))).toEqual(previous);
        expect(objects.get('ski-status/manifest.json')).toEqual(previous);
        expect([...objects.keys()].filter(key => key.startsWith('ski-status/history/'))).toHaveLength(2);

        conflict = false;
        let previousForecasts = first.manifest.forecasts!;
        for (const body of [undefined, Buffer.alloc(0)]) {
            const key = `ski-status/${previousForecasts}`;
            if (body) objects.set(key, body);
            else objects.delete(key);
            const recovered = await run();
            expect(recovered.manifest.forecasts).not.toBe(previousForecasts);
            previousForecasts = recovered.manifest.forecasts!;
            expect(objects.has(`ski-status/${previousForecasts}`)).toBe(true);
        }

        const active = objects.get(`ski-status/${manifestName}`);
        failedRead = `ski-status/${previousForecasts}`;
        await expect(run()).rejects.toThrow('Read failed');
        expect(objects.get(`ski-status/${manifestName}`)).toEqual(active);
        expect(await readFile(join(directory, manifestName))).toEqual(active);
    });
});

describe('ski conditions provider requests', () => {
    it('pairs each report with one primary provider and separates supplemental stations from the pilot', () => {
        const { areas, stationReports, regionalReports } = conditionsReportSources('local');
        const providers = new Map(areas.map(area => [area.areaId, area.provider]));
        expect(providers.size).toBe(areas.length);
        expect(providers.get('alta-badia')).toEqual({ name: 'Open Data Hub', kind: 'resort' });
        expect(providers.has('red-lodge-mountain')).toBe(true);
        expect(conditionsReportSources('release').areas.some(area => area.areaId === 'red-lodge-mountain')).toBe(false);
        expect(providers.get('lost-trail')).toEqual({ name: 'Operator pages', kind: 'resort' });
        expect(providers.get('big-sky-resort')).toEqual({ name: 'Report Pal', kind: 'resort' });
        expect(providers.get('heavenly')).toEqual({ name: 'Vail Resorts', kind: 'observations' });
        expect(providers.has('beaver-creek-resort')).toBe(false);
        expect(regionalReports.some(group => group.areas.some(row => row.areaId === 'beaver-creek-resort'))).toBe(true);
        expect(stationReports?.areaIds).toEqual(['park-city-mountain', 'heavenly', 'vail-mountain', 'kirkwood-mountain-resort',
            'beaver-creek-resort', 'crested-butte-mountain-resort', 'big-sky-resort']);
        const pilot = conditionsReportSources('rockies');
        expect(pilot.stationReports).toBeUndefined();
        expect(pilot.areas.map(area => [area.areaId, area.provider.name])).toEqual([
            ['lake-louise', 'Lake Louise'], ['banff-sunshine', 'SkiBig3'], ['mt-norquay', 'SkiBig3'],
        ]);
    });

    it('routes failed requests to the configured operator, inventory and station endpoints', async () => {
        const requests: URL[] = [];
        vi.stubGlobal('fetch', async (input: string | URL) => {
            requests.push(new URL(input));
            return new Response(null, { status: 404 });
        });
        const { areas, stationReports } = conditionsReportSources('local');
        const pilot = conditionsReportSources('rockies');
        const report = (id: string) => [...areas, ...pilot.areas].find(area => area.areaId === id)!;
        const record = vi.fn();
        for (const id of ['alta-badia', 'lake-louise', 'banff-sunshine', 'lost-trail', 'big-sky-resort', 'heavenly']) {
            await expect(report(id).fetch(undefined, record)).rejects.toThrow();
        }
        await expect(stationReports!.fetch('heavenly')).rejects.toThrow();
        await expect(stationReports!.fetch('big-sky-resort')).rejects.toThrow();
        expect(record).toHaveBeenCalledWith({
            summary: { poll: 'rejected', failure: 'HTTP 404' }, terrain: { poll: 'rejected', failure: 'HTTP 404' },
        });
        expect(requests.map(url => url.hostname + url.pathname)).toEqual([
            'tourism.api.opendatahub.com/v1/Weather/SnowReport', 'tourism.api.opendatahub.com/v1/ODHActivityPoi',
            'lamp10.skilouise.com/app/mtnxml.php', 'xml.skibanff.com/', 'losttrail.com/snow-report/',
            'reportpal-cdn.resorts-interactive.com/mtnxml/162',
            'www.skiheavenly.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx',
            'www.skiheavenly.com/the-mountain/mountain-conditions/terrain-and-lift-status',
            'wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data',
        ]);
        expect(requests.at(-1)?.searchParams.get('stationTriplets')?.split(',')).toEqual([
            '814:UT:SNTL', '518:CA:SNTL', '842:CO:SNTL', '1067:CA:SNTL', '1040:CO:SNTL', '380:CO:SNTL', '590:MT:SNTL',
        ]);
        expect(() => stationReports!.fetch('alta')).toThrow('Missing SNOTEL station');
    });

    const area = pilotAreas[0];
    const inventoryOnlyArea = pilotAreas.find(candidate => candidate.areaId === 'civetta')!;
    const changedAt = '2020-12-24T09:00:00Z';
    const summary = { Items: [{
        RID: area.sourceId, LastUpdate: changedAt,
        openskilift: '2', totalskilift: '3', openskislopes: '3', totalskislopes: '4',
    }] };
    const terrain = { TotalResults: 1, TotalPages: 1, Items: [{
        Id: 'urn:odhactivitypoi:dss:lift:3_296', Source: 'dss', Shortname: 'Col Alto', 'Mapping.dss.regionId': area.dssRegionId,
        LastChange: changedAt, IsOpen: true, LicenseInfo: { License: 'CC0', ClosedData: false }, TagIds: ['lifts'],
    }] };
    const firstForecastHour = Date.parse(retrievedAt);
    const weather = {
        utc_offset_seconds: 0, elevation: 1500, latitude: area.latitude, longitude: area.longitude,
        hourly_units: { temperature_2m: '°C', precipitation_probability: '%', snowfall: 'cm' },
        hourly: {
            time: Array.from({ length: 25 }, (_, index) => new Date(firstForecastHour + index * 3_600_000).toISOString().slice(0, 16)),
            temperature_2m: Array(25).fill(-4), precipitation_probability: Array(25).fill(0), snowfall: Array(25).fill(0),
        },
    };

    function setForecastTime() {
        vi.useFakeTimers({ toFake: ['Date'], now: firstForecastHour - 30 * 60_000 });
    }

    it('requests several base forecasts together while preserving individual attribution and failures', async () => {
        setForecastTime();
        const points = pilotAreas.slice(0, 3);
        const fetch = vi.fn<(url: URL) => Promise<Response>>(async () => Response.json([weather, null, {
            ...weather, latitude: points[2].latitude, longitude: points[2].longitude, elevation: 2200,
        }]));
        vi.stubGlobal('fetch', fetch);
        const [first, missing, third] = await fetchOpenMeteoForecasts(points);
        const [url] = fetch.mock.calls[0];
        expect(fetch).toHaveBeenCalledOnce();
        expect(url.searchParams.get('latitude')).toBe(points.map(point => point.latitude).join(','));
        expect(first).toMatchObject({ status: 'fulfilled', value: { areaId: points[0].areaId, source: {
            url: expect.stringContaining(`latitude=${points[0].latitude}&`),
        } } });
        expect(missing.status).toBe('rejected');
        expect(third).toMatchObject({ status: 'fulfilled', value: { areaId: points[2].areaId, elevationM: 2200 } });
    });

    it('requests the published elevation for each summit and rejects a mismatched provider response', async () => {
        setForecastTime();
        const points = [{ ...pilotAreas[0], elevationM: 2200 }, { ...pilotAreas[1], elevationM: 2300 }];
        const fetch = vi.fn<(url: URL) => Promise<Response>>(async () => Response.json([{ ...weather, elevation: 2200 }, {
            ...weather, latitude: points[1].latitude, longitude: points[1].longitude,
        }]));
        vi.stubGlobal('fetch', fetch);
        const [first, second] = await fetchOpenMeteoForecasts(points);
        expect(fetch.mock.calls[0][0].searchParams.get('elevation')).toBe('2200,2300');
        expect(first).toMatchObject({ status: 'fulfilled', value: { elevationM: 2200, source: { url: expect.stringContaining('elevation=2200') } } });
        expect(second).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: expect.stringContaining('different forecast elevation') }) });
    });

    it('keeps an explicit elevation when a batch contains model-selected elevations', async () => {
        setForecastTime();
        const points = [pilotAreas[0], { ...pilotAreas[1], elevationM: 2700 }];
        const fetch = vi.fn(async (url: URL) => {
            const [latitude, longitude] = ['latitude', 'longitude'].map(key => Number(url.searchParams.get(key)));
            const elevation = Number(url.searchParams.get('elevation') ?? weather.elevation);
            return Response.json({ ...weather, latitude, longitude, elevation });
        });
        vi.stubGlobal('fetch', fetch);

        const forecasts = await fetchOpenMeteoForecasts(points);

        expect(fetch.mock.calls.map(([url]) => url.searchParams.get('elevation'))).toEqual([null, '2700']);
        expect(forecasts).toMatchObject(points.map((point, index) => ({ status: 'fulfilled', value: {
            areaId: point.areaId, elevationM: index === 0 ? weather.elevation : 2700,
        } })));
    });

    it('rejects a response for a different forecast location and accepts a grid cell across the antimeridian', () => {
        expect(() => openMeteoForecast({ ...weather, latitude: area.latitude + 1 }, area, source.url, retrievedAt))
            .toThrow('different forecast location');
        expect(openMeteoForecast({ ...weather, longitude: -179.95 }, { ...area, longitude: 179.95 }, source.url, retrievedAt).areaId)
            .toBe(area.areaId);
    });

    it('retries one transient provider response and honors a short Retry-After value', async () => {
        setForecastTime();
        const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '0' } }))
            .mockResolvedValueOnce(Response.json(weather));
        vi.stubGlobal('fetch', fetch);
        await expect(fetchOpenMeteoForecast(area)).resolves.toMatchObject({ temperatureC: -4 });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('keeps base forecasts when the provider gives an unavailable freezing level', () => {
        const payload = {
            ...weather,
            hourly_units: { ...weather.hourly_units, freezing_level_height: 'undefined', wind_speed_10m: 'km/h' },
            hourly: { ...weather.hourly, freezing_level_height: Array(25).fill(null), wind_speed_10m: Array(25).fill(0) },
        };
        const result = openMeteoForecast(payload, { ...area, timeZone: 'Europe/Rome' }, source.url, retrievedAt);
        expect(result).toMatchObject({ snowfallCm: 0, maxWindKph: 0, days: [{ date: '2026-12-25', hours: 11, maxWindKph: 0 }] });
        expect(result.maxFreezingLevelM).toBeUndefined();
        expect(result.days?.[0].maxFreezingLevelM).toBeUndefined();
    });

    it('keeps the available forecast metrics when another series or unit is missing', () => {
        const result = openMeteoForecast({
            ...weather,
            hourly_units: { temperature_2m: '°C' },
            hourly: { ...weather.hourly, snowfall: undefined },
        }, { ...area, timeZone: 'Europe/Rome' }, source.url, retrievedAt);
        expect(result.temperatureC).toBe(-4);
        expect(result.days?.[0]).toMatchObject({ lowC: -4, highC: -4 });
        expect(result.snowfallCm).toBeUndefined();
        expect(result.precipitationPct).toBeUndefined();
        expect(result.days?.[0].snowfallCm).toBeUndefined();
    });

    it('keeps the rolling forecast and omits daily totals when hourly data cannot cover local midnight', () => {
        const forecast = openMeteoForecast(weather, { ...area, areaId: 'marble-mountain', timeZone: 'America/St_Johns' }, source.url, retrievedAt);
        expect(forecast.snowfallCm).toBe(0);
        expect(forecast.days).toBeUndefined();
    });

    it('includes snowfall and gusts through the end of each local day across a clock change', () => {
        const start = '2026-03-28T23:00:00Z';
        const hours = (value: number, boundaryValue: number) => Array.from({ length: 144 }, (_, index) =>
            index === 0 || index === 23 ? boundaryValue : value);
        const payload = {
            ...weather,
            hourly_units: { ...weather.hourly_units, wind_gusts_10m: 'km/h' },
            hourly: {
                time: Array.from({ length: 144 }, (_, index) => new Date(Date.parse(start) + index * 3_600_000).toISOString().slice(0, 16)),
                temperature_2m: hours(0, -4), precipitation_probability: hours(0, 100), snowfall: hours(1, 4),
                wind_gusts_10m: hours(0, 50),
            },
        };
        const result = openMeteoForecast(payload, { ...area, timeZone: 'Europe/Rome' }, source.url, start);
        expect(result).toMatchObject({ snowfallCm: 27, precipitationPct: 100, maxGustKph: 50 });
        expect(result.days).toHaveLength(5);
        expect(result.days?.[0]).toMatchObject({ date: '2026-03-29', hours: 23, lowC: -4, highC: 0, snowfallCm: 26, maxGustKph: 50 });
        expect(result.days?.[1]).toMatchObject({ date: '2026-03-30', hours: 24, snowfallCm: 24, maxGustKph: 0 });
    });

    function respond(snowReport: unknown, terrainReport: unknown) {
        vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
            const data = url.pathname.endsWith('/SnowReport') ? snowReport : terrainReport;
            return data === null ? new Response(null, { status: 503 }) : Response.json(data);
        }));
    }

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('keeps a useful schema path and removes provider data from partial failure warnings', async () => {
        const warn = vi.fn();
        const record = vi.fn();
        respond({ Items: [{ ...summary.Items[0], openskilift: '6' }] }, terrain);
        await fetchOpenDataHubReport(area, undefined, warn, record);
        expect(warn).toHaveBeenCalledWith('Resort report for alta-badia: invalid field reports.0.lifts');
        respond(summary, { ...terrain, Items: [{ ...terrain.Items[0], 'Mapping.dss.regionId': 'wrong',
            Id: 'private-token\n::warning::untrusted text' }] });
        await fetchOpenDataHubReport(area, undefined, warn, record);
        expect(JSON.stringify([warn.mock.calls, record.mock.calls])).not.toMatch(/private-token|::warning::/);
        expect(warn).toHaveBeenLastCalledWith('Terrain source for alta-badia: invalid response');
    });

    it('collects named terrain during a summary outage and preserves previous aggregate provenance', async () => {
        respond(null, terrain);
        const warn = vi.fn();
        const initial = await fetchOpenDataHubReport(area, undefined, warn);
        expect(initial).toMatchObject({ areaId: area.areaId, status: 'unknown', terrain: { items: [{ name: 'Col Alto', updatedAt: changedAt }] } });
        expect(initial.lifts).toBeUndefined();
        const previous = { ...report, areaId: area.areaId };
        const preserved = await fetchOpenDataHubReport(area, previous, warn);
        expect(preserved).toMatchObject(previous);
        expect(preserved.terrain?.items[0].name).toBe('Col Alto');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('Resort report for alta-badia'));
    });

    it('collects operations during a terrain outage and reports a failure when both requests fail', async () => {
        respond(summary, null);
        const warn = vi.fn();
        expect(await fetchOpenDataHubReport(area, undefined, warn)).toMatchObject({ areaId: area.areaId, status: 'limited', lifts: { open: 2, total: 3 } });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('Terrain source for alta-badia'));
        respond(null, null);
        await expect(fetchOpenDataHubReport(area)).rejects.toThrow('Open Data Hub reports failed');
    });

    it('requests only the named inventory when a region has no matching summary feed', async () => {
        const item = {
            ...terrain.Items[0], Id: 'urn:odhactivitypoi:dss:lift:12_1', Shortname: 'Alleghe/Piani di Pezzè',
            'Mapping.dss.regionId': inventoryOnlyArea.dssRegionId,
        };
        const fetch = vi.fn(async () => Response.json({ ...terrain, TotalResults: 2, Items: [
            item, { ...item, Id: 'urn:odhactivitypoi:dss:lift:12_2', Shortname: 'Alleghe–Malga Ciapela', TagIds: ['lifts', 'skibus'] },
        ] }));
        vi.stubGlobal('fetch', fetch);
        const result = await fetchOpenDataHubReport(inventoryOnlyArea);
        expect(result).toMatchObject({ areaId: inventoryOnlyArea.areaId, status: 'unknown', terrain: {
            items: [{ name: 'Alleghe/Piani di Pezzè', status: 'open', updatedAt: changedAt }],
        } });
        expect(result.terrain?.items).toHaveLength(1);
        expect(result.lifts).toBeUndefined();
        expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pathname: '/v1/ODHActivityPoi' }), expect.objectContaining({
            headers: expect.objectContaining({ referer: 'https://rsmb.tv/projects/ski-status/map' }), redirect: 'error',
        }));
    });

    it('rejects a failed inventory request for a region that has no summary feed', async () => {
        respond(null, null);
        await expect(fetchOpenDataHubReport(inventoryOnlyArea)).rejects.toThrow('returned HTTP 503');
    });

    it('rejects an oversized provider response and keeps the independent terrain records', async () => {
        respond({ ...summary, padding: ' '.repeat(4 * 1024 * 1024) }, terrain);
        const warn = vi.fn();
        const result = await fetchOpenDataHubReport(area, undefined, warn);
        expect(result).toMatchObject({ status: 'unknown', terrain: { items: [{ name: 'Col Alto' }] } });
        expect(result.lifts).toBeUndefined();
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('too large'));
    });

    it('limits requests per provider through body reads and releases a slot after a body failure', async () => {
        setForecastTime();
        const pausedBodies: { finish: () => void; fail: (error: Error) => void }[] = [];
        let pauseBodies = true;
        const fetch = vi.fn(async (url: URL) => {
            if (url.hostname === 'api.open-meteo.com') return Response.json(weather);
            const payload = url.pathname.endsWith('/SnowReport') ? summary : terrain;
            if (!pauseBodies) return Response.json(payload);
            const body = new ReadableStream<Uint8Array>({
                start(controller) {
                    pausedBodies.push({
                        finish: () => {
                            controller.enqueue(new TextEncoder().encode(JSON.stringify(payload)));
                            controller.close();
                        },
                        fail: error => controller.error(error),
                    });
                },
            });
            return new Response(body);
        });
        vi.stubGlobal('fetch', fetch);
        const timeout = vi.spyOn(AbortSignal, 'timeout');
        const warn = vi.fn();
        const reportResults = Promise.allSettled(Array.from({ length: 3 }, () => fetchOpenDataHubReport(area, undefined, warn)));
        const forecastResult = Promise.allSettled([fetchOpenMeteoForecast(area)]);
        const hubCalls = () => fetch.mock.calls.filter(([url]) => url.hostname === 'tourism.api.opendatahub.com');

        try {
            await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(5));
            expect(pausedBodies).toHaveLength(4);
            expect(hubCalls()).toHaveLength(4);
            expect(timeout).toHaveBeenCalledTimes(5);
            expect(timeout).toHaveBeenLastCalledWith(30_000);
            await expect(forecastResult).resolves.toMatchObject([{ status: 'fulfilled', value: { temperatureC: -4 } }]);

            pausedBodies.shift()!.fail(Error('Body was interrupted'));
            await vi.waitFor(() => expect(hubCalls()).toHaveLength(5));
            expect(pausedBodies).toHaveLength(4);
        } finally {
            pauseBodies = false;
            for (const body of pausedBodies) body.finish();
        }

        const [partial, ...complete] = await reportResults;
        expect(hubCalls()).toHaveLength(6);
        expect(partial).toMatchObject({ status: 'fulfilled', value: { status: 'unknown', terrain: { items: [{ name: 'Col Alto' }] } } });
        expect(complete.map(result => result.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('network'));
    });

    it.each(['HTTP 503', 'timeout'])('releases an Open-Meteo slot after %s', async failure => {
        setForecastTime();
        const deadlines: AbortController[] = [];
        vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
            const deadline = new AbortController();
            deadlines.push(deadline);
            return deadline.signal;
        });
        const pending: { signal: AbortSignal; respond: (response: Response) => void }[] = [];
        let pauseRequests = true;
        const fetch = vi.fn((_url: URL, { signal }: { signal: AbortSignal }) => {
            if (!pauseRequests) return Promise.resolve(Response.json(weather));
            return new Promise<Response>((respond, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
                pending.push({ signal, respond });
            });
        });
        vi.stubGlobal('fetch', fetch);
        const forecasts = Promise.allSettled(Array.from({ length: 5 }, () => fetchOpenMeteoForecast(area)));

        try {
            expect(pending).toHaveLength(4);
            expect(deadlines).toHaveLength(4);

            const first = pending.shift()!;
            const aborted = vi.fn();
            first.signal.addEventListener('abort', aborted, { once: true });
            if (failure === 'timeout') deadlines[0].abort(Error('Request timed out'));
            else first.respond(new Response('Service unavailable', { status: 503, headers: { 'Retry-After': '120' } }));

            await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(5));
            expect(deadlines).toHaveLength(5);
            expect(pending).toHaveLength(4);
            expect(aborted.mock.invocationCallOrder[0]).toBeLessThan(fetch.mock.invocationCallOrder[4]);
        } finally {
            pauseRequests = false;
            for (const { respond: finish } of pending) finish(Response.json(weather));
        }

        const [rejected, ...completed] = await forecasts;
        expect(rejected).toMatchObject({ status: 'rejected', reason: {
            message: expect.stringContaining(failure === 'timeout' ? 'Request timed out' : failure),
        } });
        expect(completed).toHaveLength(4);
        for (const outcome of completed) {
            if (outcome.status === 'rejected') throw outcome.reason;
            expect(outcome).toMatchObject({ status: 'fulfilled', value: { temperatureC: -4 } });
        }
    });
});
