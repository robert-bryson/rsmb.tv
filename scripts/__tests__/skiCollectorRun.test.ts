// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectTick } from '../../projects/ski-status/scripts/collection-run';
import { syncConditions } from '../../projects/ski-status/scripts/sync-conditions';
import { collectorState, selectWork, tickMs } from '../../projects/ski-status/scripts/collection-schedule';
import { withConditionsResponse } from '../../projects/ski-status/scripts/conditions-http';
import { memoryStore } from './skiCollectorFixtures';
import * as sources from '../../projects/ski-status/scripts/conditions-report-sources';
import * as points from '../../projects/ski-status/scripts/conditions-forecast-points';
import type { ConditionsRun } from '../../projects/ski-status/scripts/conditions-publication';
import { s3Journal } from '../../projects/ski-status/scripts/collector-store';
import { TrialWindow } from '../../projects/ski-status/scripts/trial-window';
import { OperatorTrial, selectCandidates } from '../../projects/ski-status/scripts/operator-trial';
import { handler } from '../../projects/ski-status/scripts/collector-lambda';

const start = Date.parse('2026-12-15T12:00:00Z');
const catalogRevision = 'a'.repeat(64);
const areaId = 'sugarloaf';
const url = 'https://example.test/report';
const station = { areaId, latitude: 45, longitude: -70, location: 'Base' };
const time = (at: number) => new Date(at).toISOString();

function fixture() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    const { files, store } = memoryStore();
    const state = collectorState.parse({});
    const journal = { load: async () => state, save: vi.fn(), record: vi.fn() };
    vi.spyOn(points, 'conditionsForecastPoints').mockReturnValue({ bases: [station], summits: [] });
    vi.spyOn(sources, 'conditionsReportSources').mockReturnValue({
        areas: [{
            areaId, provider: { kind: 'resort', name: 'Report Pal' },
            fetch: () => withConditionsResponse(url, { accept: 'application/xml' }, async response => {
                await response.text();
                return { areaId, source: { name: 'Sugarloaf', url, exportable: false },
                    status: 'limited' as const, retrievedAt: time(Date.now()), reportedAt: time(start) };
            }),
        }], regionalReports: [], stationReports: undefined,
    });
    const hourly = Array.from({ length: 30 }, (_, i) => time(start + i * 3_600_000).slice(0, 16));
    const forecast = () => Response.json({
        ...station, utc_offset_seconds: 0, elevation: 1000, hourly_units: { temperature_2m: '°C' },
        hourly: { time: hourly, temperature_2m: hourly.map(() => -2) },
    });
    const fetch = vi.fn(async (input: URL) => input.href === url ? new Response('ok') : forecast());
    vi.stubGlobal('fetch', fetch);
    const diagnostics = vi.fn<(run: ConditionsRun) => void>();
    const run = (index: number, scope: 'local' | 'hosted' = 'local') => {
        const scheduledAt = start + index * tickMs;
        vi.setSystemTime(scheduledAt);
        return collectTick(store, journal, { scope, scheduledAt, catalogRevision, warn: vi.fn(), onRun: diagnostics });
    };
    return { run, files, store, state, journal, fetch, diagnostics };
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
});

describe('collector recovery across scheduled windows', () => {
    it('recovers a current Big White report when the paired publisher starts between its request slots', async () => {
        const { run, store, journal, state, fetch } = fixture();
        const id = 'big-white-ski-resort';
        const original = sources.conditionsReportSources('local');
        const read = vi.fn(async () => ({ areaId: id, status: 'limited' as const,
            source: { name: 'Big White Ski Resort', url, exportable: false }, retrievedAt: time(start), reportedAt: time(start) }));
        vi.mocked(sources.conditionsReportSources).mockReturnValue({ ...original, areas: [...original.areas,
            { areaId: id, provider: { kind: 'resort', name: 'Operator pages' }, fetch: read }] });
        await run(0);
        const scheduledAt = start + 2 * tickMs;
        vi.setSystemTime(scheduledAt);
        const trial = new TrialWindow();
        const options = { scheduledAt, catalogRevision, trial, warn: vi.fn() };
        const personal = await collectTick(store, journal, { ...options, scope: 'local' });
        expect(personal?.run.byArea[id].resort).toMatchObject({ freshness: 'current', poll: 'cached' });
        await trial.warmForecasts(store, personal!.manifest, catalogRevision);
        const hostedState = collectorState.parse({});
        const hostedJournal = { load: async () => hostedState, save: vi.fn(), record: vi.fn() };
        const requests = fetch.mock.calls.length;
        const result = await collectTick(memoryStore().store, hostedJournal, { ...options, scope: 'hosted' });
        expect(result?.run.byArea[id].resort).toMatchObject({ freshness: 'current', poll: 'cached', reportedAt: time(start) });
        expect(result?.reports.find(row => row.areaId === id)).toEqual(state.observations['Operator pages/' + id]);
        expect(result?.run.resortReportPolls).toEqual({ attempted: 1, accepted: 1 });
        expect(fetch.mock.calls.length).toBe(requests);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('shares private poll diagnostics but keeps candidate observations out of hosted state and both publications', async () => {
        const { store, journal, fetch, state } = fixture();
        const scheduledAt = Date.parse('2026-12-15T14:00:00Z');
        vi.setSystemTime(scheduledAt);
        const id = 'snowriver-mountain-resort-jackson-creek-summit';
        const operators = new OperatorTrial(selectCandidates(id));
        const upstream = fetch.getMockImplementation()!;
        fetch.mockImplementation(async (input: URL) => input.hostname === 'www.snowriver.com' ?
            new Response('<div class="field--name-field-daily-report"><h3>Snowriver | December 15</h3>' +
                '<p>Today at Snowriver we have skiing and riding at Jackson Creek Summit.</p></div>') : upstream(input));
        const options = { scheduledAt, catalogRevision, trial: new TrialWindow(), operators, warn: vi.fn() };
        const personal = await collectTick(store, journal, { ...options, scope: 'local' });
        const hostedState = collectorState.parse({});
        const hostedJournal = { load: async () => hostedState, save: vi.fn(), record: vi.fn() };
        const hosted = await collectTick(memoryStore().store, hostedJournal, { ...options, scope: 'hosted' });
        expect(operators.get(id)?.status).toBe('limited');
        expect(state.observations['pilot/Snowriver/' + id].status).toBe('limited');
        expect(hostedState.observations['pilot/Snowriver/' + id]).toBeUndefined();
        expect(journal.record.mock.calls[0][1].operatorPolls).toMatchObject([{ areaId: id, poll: 'accepted' }]);
        expect(hostedJournal.record.mock.calls[0][1].operatorPolls).toEqual(journal.record.mock.calls[0][1].operatorPolls);
        for (const result of [personal, hosted]) expect(result?.reports.map(row => row.areaId)).toEqual([areaId]);
        expect(hosted?.stats.requests).toBe(0);
        expect(fetch.mock.calls.filter(([url]) => url.hostname === 'www.snowriver.com')).toHaveLength(1);
    });

    it('shares station and batch outcomes without importing personal summaries into hosted terrain', async () => {
        const trial = new TrialWindow();
        const retrievedAt = time(start);
        const source = { name: 'Operator', url, exportable: false };
        const report = { areaId, source, status: 'limited' as const, reportedAt: retrievedAt, retrievedAt };
        const terrain = { source, retrievedAt, items: [{ kind: 'lift' as const, id: 'chair', name: 'Chair', status: 'open' as const, updatedAt: retrievedAt }] };
        const parts = { summary: { poll: 'rejected', failure: 'timeout' }, terrain: { poll: 'accepted' } } as const;
        const collect = vi.fn(() => Promise.allSettled([Promise.resolve(report), Promise.reject(Error('Missing second area'))]));
        const stationFetch = vi.fn(async () => report);
        const direct = vi.fn(async () => ({ ...report, terrain }));
        const targets: ReturnType<typeof sources.conditionsReportSources> = {
            areas: [{ areaId, provider: { name: 'Fernie', kind: 'resort' }, fetch: (_prior, record) => {
                record(parts);
                return direct();
            } }],
            regionalReports: [{ provider: 'SNOLIO', areas: [{ areaId, id: '1' }, { areaId: 'other', id: '2' }], collect }],
            stationReports: { areaIds: [areaId], provider: 'USDA NRCS SNOTEL', fetch: stationFetch },
        };
        const inputs = (hosted: boolean) => trial.inputs(targets, selectWork(collectorState.parse({}), start, 'reports'),
            async () => [], hosted, true, { bases: [], summits: [] });
        const run = async (hosted: boolean) => {
            const reader = inputs(hosted);
            const record = vi.fn();
            const result = await reader.areas[0].fetch(undefined, record);
            expect(record).toHaveBeenCalledWith(parts);
            expect(await reader.stationReports!.fetch(areaId)).toEqual(report);
            const batch = reader.regionalReports[0];
            const rows = await batch.collect(batch.areas);
            expect(rows[0]).toMatchObject({ status: 'fulfilled', value: report });
            expect(rows[1]).toMatchObject({ status: 'rejected' });
            return result;
        };
        expect(trial.hasReports).toBe(false);
        expect((await run(false)).status).toBe('limited');
        expect(trial.hasReports).toBe(true);
        expect(inputs(true).selection.due('SNOLIO', 'uncaptured')).toBe(false);
        const hosted = await run(true);
        expect(hosted).toMatchObject({ status: 'unknown', terrain });
        expect(hosted.reportedAt).toBeUndefined();
        for (const fn of [direct, collect, stationFetch]) expect(fn).toHaveBeenCalledTimes(1);
    });

    it('runs isolated publishers with a single set of upstream requests and independent cutoffs', async () => {
        const { store, journal, fetch, files } = fixture();
        const second = memoryStore();
        const hosted = { load: async () => hostedState, save: vi.fn(), record: vi.fn() };
        const hostedState = collectorState.parse({});
        const trial = new TrialWindow();
        const options = { scheduledAt: start, catalogRevision, trial, warn: vi.fn() };
        const local = await collectTick(store, journal, { ...options, scope: 'local' });
        const requests = fetch.mock.calls.length;
        expect(requests).toBeGreaterThan(0);
        const old = new TrialWindow();
        await old.warmForecasts(store, local!.manifest, catalogRevision, start + 6 * 3_600_000);
        expect(old.hasWeather).toBe(false);
        await expect(old.warmForecasts(store, local!.manifest, 'b'.repeat(64))).rejects.toThrow(/catalog mismatch/);
        await trial.warmForecasts(store, local!.manifest, catalogRevision);
        const result = await collectTick(second.store, hosted, { ...options, scope: 'hosted' });
        expect(result).toMatchObject({ pending: false, stats: { requests: 0 }, coverage: { recentReports: 1 } });
        expect(fetch).toHaveBeenCalledTimes(requests);
        expect(hostedState.scope).toBe('hosted');
        expect(second.files.has('manifest.json')).toBe(true);
        expect(hosted.record.mock.calls[0][1]).toMatchObject({ scope: 'hosted', shared: true, hostedConfigured: expect.any(Number),
            dependency: { catalog: { current: 1, outages: [{ family: 'Report Pal', selected: 1, exposed: 1, remaining: 0 }] } } });
        files.set(local!.manifest.forecasts!, Buffer.from('bad checksum'));
        await expect(trial.warmForecasts(store, local!.manifest, catalogRevision)).rejects.toThrow(/checksum/);
        const at = start + tickMs;
        vi.setSystemTime(at);
        const cached = await collectTick(second.store, hosted, { ...options, scope: 'hosted', scheduledAt: at, trial: new TrialWindow() });
        expect(cached?.run.resortReportPolls.attempted).toBe(0);
        expect(fetch).toHaveBeenCalledTimes(requests);
    });

    it('preserves sanitized poll diagnostics on a cold outage and releases the claim', async () => {
        const { run, fetch, diagnostics, state, files, journal } = fixture();
        fetch.mockRejectedValueOnce(Error('fetch failed https://private.test/?token=secret'));
        await expect(run(0)).rejects.toThrow('No valid ski conditions');
        const audit = diagnostics.mock.calls.at(-1)?.[0];
        expect(audit?.byArea[areaId].resort).toMatchObject({ poll: 'rejected', failure: 'network' });
        expect(JSON.stringify(audit)).not.toContain('secret');
        expect(state.leaseUntil).toBeUndefined();
        expect(files.has('manifest.json')).toBe(false);
        expect(journal.record.mock.calls[0][1].publishedAt).toBeUndefined();
        expect(await run(0)).toBeUndefined();
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('retries throttled forecasts after the group cooldown and preserves successful operations', async () => {
        const { run, fetch, files, journal, state } = fixture();
        fetch.mockResolvedValueOnce(new Response('ok'))
            .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '900' } }));
        const first = await run(0);
        expect(first?.stats).toMatchObject({ limited: 1, units: 1 });
        expect(first?.run.byArea[areaId].forecast?.failure).toBe('HTTP 429');
        expect(first?.manifest.reports).toBeDefined();
        expect(first?.manifest.forecasts).toBeUndefined();
        await run(1);
        await run(2);
        const forecasts = () => fetch.mock.calls.filter(([input]) => input.hostname === 'api.open-meteo.com');
        expect(forecasts()).toHaveLength(1);
        const recovered = await run(3);
        expect(forecasts()).toHaveLength(2);
        expect(recovered?.manifest.reports).toBe(first?.manifest.reports);
        expect(recovered?.run.forecasts.accepted).toBe(1);
        expect(state.checks['Open-Meteo/sugarloaf/forecast']).toMatchObject({ failures: 0, succeeded: start + 3 * tickMs });
        expect(JSON.parse(files.get('manifest.json')!.toString()).forecasts).toBeDefined();
        expect(journal.record.mock.calls.at(-1)?.[1].priority).toHaveLength(30);
        await run(4);
        expect(forecasts()).toHaveLength(2);
    });

    it('does not spend a six-hour slot or create a poll attempt when quota prevents any request', async () => {
        const { run, state, fetch } = fixture();
        state.http.usage = Array.from({ length: 20 }, () => ({ at: start - 3_360_000, units: 250 }));
        const first = await run(0);
        expect(first?.stats).toMatchObject({ units: 0, deferred: 1 });
        expect(state.checks['Open-Meteo/sugarloaf/forecast']).toBeUndefined();
        expect((await run(1))?.received.forecasts).toBe(1);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('recovers an uncommitted forecast on the next tick if the second manifest write fails', async () => {
        const { run, store, state, diagnostics, files } = fixture();
        const commit = store.commit;
        vi.spyOn(store, 'commit').mockImplementationOnce(commit).mockRejectedValueOnce(Error('PreconditionFailed'));
        await expect(run(0)).rejects.toThrow('PreconditionFailed');
        expect(diagnostics.mock.calls.at(-1)?.[0].forecasts.accepted).toBe(1);
        expect(state.leaseUntil).toBeUndefined();
        expect(JSON.parse(files.get('manifest.json')!.toString()).reports).toBeDefined();
        const next = await run(1);
        expect(next?.manifest.forecasts).toBeDefined();
        expect(next?.run.resortReportPolls.attempted).toBe(0);
    });

    it('gates a hosted cold start and checkpoints operating observations before collecting weather', async () => {
        const { run, state, journal, files } = fixture();
        const saves: boolean[] = [];
        journal.save.mockImplementation(() => { saves.push(Boolean(state.pending)); });
        const result = await run(0, 'hosted');
        expect(saves).toEqual([false, true, false]);
        expect(result?.pending).toBe(false);
        expect(result?.received).toMatchObject({ reports: 1, forecasts: 1 });
        expect(state.checks['Report Pal/sugarloaf/operations'].succeeded).toBe(start);
        expect(JSON.parse(files.get('manifest.json')!.toString())).toMatchObject({ catalogRevision });
    });

    it('restores missing forecast work after another writer replaces the manifest, without refetching a current forecast', async () => {
        const { run, state, files, fetch } = fixture();
        const first = await run(0);
        const replace = (forecasts?: string) => files.set('manifest.json', Buffer.from(JSON.stringify({
            ...first?.manifest, updatedAt: time(start + 60_000), forecasts,
        })));
        const endpoint = Object.values(state.http.endpoints)[0];
        endpoint.etag = '"obsolete"';
        endpoint.modified = time(start);
        replace(first?.manifest.forecasts);
        await run(1);
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(endpoint.etag).toBeUndefined();
        expect(endpoint.modified).toBeUndefined();
        expect(state.http.usage).toHaveLength(1);
        replace();
        expect((await run(2))?.received.forecasts).toBe(1);
        expect(state.http.usage).toHaveLength(2);
    });

    it('rejects a public data bucket as the private journal before any S3 request', () => {
        const send = vi.fn();
        expect(() => s3Journal({ send } as never, 'rsmbtv-temperature-data')).toThrow('private');
        expect(send).not.toHaveBeenCalled();
    });

    it.each(['failed', 'pending'])('reports a %s publication accurately in CLI diagnostics and the workflow summary', async outcome => {
        const { fetch } = fixture();
        const directory = await mkdtemp(join(tmpdir(), 'ski-command-'));
        const path = join(directory, 'diagnostics.json');
        const summary = join(directory, 'summary.md');
        try {
            const args = ['--directory', directory, '--diagnostics', path];
            vi.stubEnv('GITHUB_STEP_SUMMARY', summary);
            vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            const log = vi.spyOn(console, 'log').mockImplementation(() => {});
            if (outcome === 'pending') {
                fetch.mockResolvedValueOnce(new Response('ok')).mockResolvedValueOnce(new Response(null, { status: 429 }));
                await syncConditions([...args, '--tick']);
                const output = JSON.parse(log.mock.calls.at(-1)![0]);
                const diagnostic = JSON.parse(await readFile(path, 'utf8'));
                for (const result of [output, diagnostic]) {
                    expect(result.pending).toBe(true);
                    expect(result.publishedAt).toBeUndefined();
                }
                expect(await readFile(summary, 'utf8')).toContain('Publication pending');
                await expect(readFile(join(directory, 'manifest.json'))).rejects.toMatchObject({ code: 'ENOENT' });
                return;
            }
            fetch.mockRejectedValueOnce(Error('HTTP 503 private provider message'));
            await expect(syncConditions(args)).rejects.toThrow('No valid ski conditions');
            const output = await readFile(path, 'utf8');
            const diagnostic = JSON.parse(output);
            expect(diagnostic.publishedAt).toBeUndefined();
            expect(diagnostic.run.byArea[areaId].resort).toMatchObject({ failure: 'HTTP 503', poll: 'rejected' });
            const markdown = await readFile(summary, 'utf8');
            expect(markdown).toContain('Publication failed');
            expect(markdown).toContain('| sugarloaf | resort | HTTP 503 |');
            expect(output + markdown).not.toContain('private provider message');
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});

describe('scheduled Lambda entry point', () => {
    const context = { getRemainingTimeInMillis: () => 240_000 };
    const event = { scheduledAt: time(start) };

    it('rejects overlapping private and public storage', async () => {
        vi.stubEnv('SKI_PRIVATE_BUCKET', 'shared');
        vi.stubEnv('SKI_PUBLIC_BUCKET', 'shared');
        await expect(handler(event, context)).rejects.toThrow('Invalid ski collector buckets');
    });

    it.each([
        { hosted: false, pending: false }, { hosted: false, pending: true },
        { hosted: true, pending: false }, { hosted: true, pending: true },
    ])('keeps the journal private and gates activation with public bucket $hosted and pending draft $pending', async ({ hosted, pending }) => {
        const { fetch } = fixture();
        if (pending) fetch.mockResolvedValueOnce(new Response('ok')).mockResolvedValueOnce(new Response(null, { status: 429 }));
        vi.stubEnv('SKI_PRIVATE_BUCKET', 'private');
        vi.stubEnv('SKI_PUBLIC_BUCKET', hosted ? 'public' : '');
        vi.stubGlobal('__SKI_CATALOG_REVISION__', catalogRevision);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const objects = new Map<string, Uint8Array>();
        const send = vi.fn(async (command: GetObjectCommand | ListObjectsV2Command | PutObjectCommand) => {
            if (command instanceof ListObjectsV2Command) return { Contents: [] };
            const { Bucket, Key } = command.input;
            const path = [Bucket, Key].join('/');
            if (command instanceof PutObjectCommand) {
                objects.set(path, command.input.Body as Uint8Array);
                expect(command.input.CacheControl).toMatch(Bucket === 'private' ? /^private, no-store$/ : /^public,/);
            }
            const data = objects.get(path);
            if (!data) throw Object.assign(Error('Missing'), { name: 'NoSuchKey' });
            return { ETag: '"revision"', Body: { transformToByteArray: async () => data } };
        });
        vi.spyOn(S3Client.prototype, 'send').mockImplementation(send as never);
        const scope = hosted ? 'hosted' : 'trial';
        expect(await handler(event, context)).toMatchObject({ pending, units: 1 });
        expect(await handler(event, context)).toEqual({ skipped: true });
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(objects.has('private/collector/' + scope + '/state.json.gz')).toBe(true);
        expect(sources.conditionsReportSources).toHaveBeenCalledWith('hosted', expect.any(Function), expect.any(Object), undefined);
        const record = [...objects.entries()].find(([key]) => key.startsWith('private/collector/' + scope + '/days/'))!;
        const tick = JSON.parse(gunzipSync(record[1]).toString());
        expect(tick).toMatchObject({ scope: 'hosted', hostedConfigured: expect.any(Number) });
        expect(Boolean(tick.publishedAt)).toBe(!pending);
        if (!hosted) expect([...objects.keys()].every(key => key.startsWith('private/'))).toBe(true);
        expect(objects.has(hosted ? 'public/ski-status/manifest.json' : 'private/trial/manifest.json')).toBe(!pending);
        expect([...objects.keys()].filter(key => key.endsWith('.gz')).every(key => key.startsWith('private/'))).toBe(true);
        expect(log).toHaveBeenCalledTimes(1);
        expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ Scope: scope, Heartbeat: 1, CurrentReports: 1 });
        expect(JSON.stringify(log.mock.calls)).not.toContain(areaId);
    });
});
