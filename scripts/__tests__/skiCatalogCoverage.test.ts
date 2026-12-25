// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../../src/features/ski-status/catalog';
import { coverageSample } from '../../projects/ski-status/scripts/collection-run';
import { localJournal } from '../../projects/ski-status/scripts/collector-store';
import { digest, publishConditions, type ConditionsRun } from '../../projects/ski-status/scripts/conditions-publication';
import { conditionsCatalogRevision, conditionsForecastPoints } from '../../projects/ski-status/scripts/conditions-forecast-points';
import { collectorState } from '../../projects/ski-status/scripts/collection-schedule';
import { memoryStore } from './skiCollectorFixtures';
import {
    auditAreaIds, catalogWindow, coverageAreas, coverageHours, cutoff, priorityIds,
} from '../../projects/ski-status/scripts/coverage-registry';
import { monitorTrial, trialSummary } from '../../projects/ski-status/scripts/monitor-trial';
import { evaluateSample, evaluateSnoCountry } from '../../projects/ski-status/scripts/evaluate-snocountry';
import { sourceInventory } from '../../projects/ski-status/scripts/source-inventory';

const day = '2026-12-15';
const empty = { attempted: 0, accepted: 0, rejected: 0, current: 0, retained: 0, changed: 0 };
const requests = { requests: 0, bytes: 0, failed: 0, units: 0, limited: 0, denied: 0, deferred: 0 };
const runAt = (checkedAt: string): ConditionsRun => ({
    checkedAt, byArea: {}, forecasts: empty, summitForecasts: empty, resortReportPolls: empty, reports: {},
});

describe('catalog monitoring', () => {
    it('audits the catalog offline and keeps link, terrain and station coverage out of operating totals', () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('unexpected network request'));
        try {
            const { rows, summary, pilot, sharedSites, operators } = sourceInventory();
            expect(rows.map(row => row.areaId)).toEqual(skiAreas.map(area => area.id));
            expect(rows.find(area => area.areaId === 'garnet-hill-xc')).toMatchObject({
                hostedSuspended: 'HTTP 403', personal: ['Operator pages'], hosted: [], reportUrl: expect.stringMatching(/^https:\/\//),
            });
            expect(summary.catalog).toEqual({ total: 598, personal: 441, hosted: 132, partnerCandidates: 307, withoutSource: 157 });
            expect(summary.benchmark).toMatchObject({ total: 30, personal: 30, hosted: 13, partnerCandidates: 17 });
            expect(pilot).toEqual(expect.arrayContaining(['vail-mountain', 'mammoth-mountain', 'castle-mountain-resort']));
            expect(pilot).not.toContain('mt-bachelor');
            expect(operators).toContain('steamboat-ski-resort');
            expect(operators).not.toContain('brundage-mountain-resort');
            expect(operators).not.toContain('montana-snowbowl');
            expect(sharedSites['www.aspensnowmass.com']).toBeUndefined();
            expect(rows.find(area => area.areaId === 'aspen-highlands')?.hosted).toEqual(['Colorado Ski Country']);
            expect(rows.find(area => area.areaId === 'vail-mountain')).toMatchObject({
                personal: ['OnTheSnow'], hosted: [], partnerCandidate: '482',
            });
            expect(rows.find(area => area.areaId === 'civetta')?.hosted).toEqual([]);
            expect(rows.find(area => area.areaId === 'red-lodge-mountain')?.partnerCandidate).toBeUndefined();
            expect(rows.find(area => area.areaId === 'brundage-mountain-resort')).toMatchObject({
                suspended: 'HTTP 403', personal: ['OnTheSnow'], hosted: [],
            });
            expect(fetch).not.toHaveBeenCalled();
        } finally {
            fetch.mockRestore();
        }
    });

    it('credits the secondary observation only when an independent poll agrees with the selected service', () => {
        const areaId = 'big-sky-resort';
        const checkedAt = '2026-12-16T17:00:00Z';
        const run = runAt(checkedAt);
        const poll = { poll: 'cached' as const, retained: true, freshness: 'current' as const };
        run.byArea[areaId] = { resort: { ...poll, provider: 'Report Pal' }, regional: { ...poll, provider: 'OnTheSnow' } };
        const source = { name: 'Big Sky', url: 'https://example.org', exportable: false };
        const row = { areaId, reportedAt: checkedAt, retrievedAt: checkedAt, status: 'limited' as const, source };
        const regional = { ...row, source: { ...source, name: 'OnTheSnow' } };
        const sample = coverageSample([row], run, 'local', { ['OnTheSnow/' + areaId]: regional });
        expect(sample.dependency.catalog.outages[0]).toMatchObject({ family: 'Report Pal', selected: 1, backed: 1, remaining: 1 });
        expect(sample.priority.find(item => item.areaId === areaId)?.alternate?.family).toBe('Mountain News');
        run.byArea[areaId].regional!.sameClockConflict = true;
        expect(coverageSample([row], run, 'local', { ['OnTheSnow/' + areaId]: regional }).dependency.catalog.outages[0].exposed).toBe(1);
    });

    it.each(['direct', 'regional'])('quarantines a %s correction until a newer bulletin survives a restart', async channel => {
        const areaId = 'big-sky-resort';
        const { store } = memoryStore();
        let state = collectorState.parse({});
        const start = Date.parse(day + 'T17:30:00Z');
        const sample = async (tick: number, open?: number, changed = false) => {
            const now = start + tick * 300_000;
            const row = (side: string) => ({
                areaId, source: { name: side === 'direct' ? 'Big Sky' : 'OnTheSnow', url: 'https://example.org/' + side, exportable: false },
                status: 'limited' as const, lifts: { open: side === channel ? open ?? 1 : 1, total: 6 },
                reportedAt: new Date(changed && side === channel ? now : start).toISOString(), retrievedAt: new Date(now).toISOString(),
            });
            const { reports, run } = await publishConditions(store, {
                areas: [{ areaId }], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: async () => row('direct'), reportProvider: () => ({ kind: 'resort', name: 'Report Pal' }),
                regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }], collect: () => Promise.allSettled([row('regional')]) }],
                selection: { state, due: () => open !== undefined, forecast: () => false },
                fetchForecasts: async () => [], now: () => now, warn: vi.fn(),
            });
            return coverageSample(reports, run, 'local', state.observations).priority.find(point => point.areaId === areaId)!;
        };
        expect((await sample(0, 1)).backup).toBe('Mountain News');
        expect((await sample(1, 2)).backup).toBeUndefined();
        state = collectorState.parse(JSON.parse(JSON.stringify(state)));
        const cached = await sample(2);
        expect(cached).toMatchObject({ conflict: true, poll: 'cached' });
        expect(cached.backup).toBeUndefined();
        expect((await sample(3, 2)).backup).toBeUndefined();
        expect((await sample(4, 2, true)).backup).toBe('Mountain News');
    });

    it('scores only unique, verified SnoCountry identities with confirmed clocks and valid service', () => {
        const now = Date.parse('2026-12-16T17:00:00Z');
        const example = { id: '802002', resortName: 'Bolton Valley Resort', country: 'USA', state: 'VT', reportDateTime: '2026-12-16 06:30:00',
            resortStatus: '1', openDownHillLifts: '3', openDownHillTrails: '4', maxOpenDownHillLifts: '5' };
        const sample = (changes: Record<string, unknown> = {}) => ({ totalItems: 1, items: [{ ...example, ...changes }] });
        const zone = 'America/New_York';
        const score = (changes = {}) => evaluateSnoCountry(sample(changes), [], now, { zone });
        expect(evaluateSnoCountry(sample(), [], now).rows[0].reason).toBe('unverified time zone');
        expect(score().summary).toMatchObject({ current: 1, matched: 1, noSource: { coveredBySample: 0 }, unconfirmed: { coveredBySample: 1 } });
        expect(score({ resortStatus: '7', openDownHillLifts: '0', openDownHillTrails: '0' }).summary.current).toBe(1);
        for (const change of [{ id: '802003' }, { state: 'NH' }, { resortName: 'Another resort' }, { resortStatus: '2' },
            { resortStatus: '7' }, { openDownHillLifts: '6' }, { openDownHillTrails: '' }, { reportDateTime: '2026-12-15 17:10:00' },
            { reportDateTime: '2026-12-16 12:05:00' }]) expect(score(change).summary.current).toBe(0);
        expect(() => evaluateSnoCountry({ totalItems: 2, items: [example, example] }, [], now)).toThrow(/Duplicate/);
        expect(() => evaluateSnoCountry(sample(), [], now, { mappings: [
            { id: '802002', areaId: 'alta', resortName: 'Alta' },
        ] })).toThrow(/mapping/);
        const extra = { id: '901001', areaId: 'vail-mountain', resortName: 'Vail' };
        const report = evaluateSnoCountry(sample({ id: extra.id, resortName: 'Vail', state: 'CO' }), [], now,
            { zone: 'America/Denver', mappings: [extra] });
        expect(report.summary.missingBenchmark.coveredBySample).toBe(1);
        expect(report.summary.mountainNewsOnly.coveredBySample).toBe(1);
    });

    it('compares saved SnoCountry files at one explicit instant and rejects snapshots from the future', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-evaluation-'));
        try {
            const updatedAt = '2026-12-15T16:50:00Z';
            const reports = Buffer.from(JSON.stringify({ version: 1, generatedAt: updatedAt, reports: [] }));
            const file = 'reports-' + digest(reports) + '.json';
            const catalogRevision = await conditionsCatalogRevision(conditionsForecastPoints());
            await writeFile(join(directory, file), reports);
            await writeFile(join(directory, 'manifest.json'), JSON.stringify({ version: 1, updatedAt, catalogRevision, reports: file }));
            const sample = join(directory, 'sample.json');
            const output = join(directory, 'output.json');
            await writeFile(sample, JSON.stringify({ totalItems: 1, items: [{
                id: '802002', resortName: 'Bolton Valley Resort', state: 'VT', country: 'USA', resortStatus: '1',
                reportDateTime: '2026-12-15 06:45:00', openDownHillLifts: '3', openDownHillTrails: '4',
            }] }));
            const compare = (clock: string, at = Date.parse('2026-12-16T18:00:00Z')) =>
                evaluateSample(['--directory', directory, '--sample', sample, '--zone', 'America/New_York', '--output', output, '--as-of', clock], at);
            const cutoff = '2026-12-15T17:00:00Z';
            const first = await compare(cutoff, Date.parse(cutoff));
            expect(first.summary.current).toBe(1);
            expect(await compare(cutoff)).toEqual(first);
            expect(JSON.parse(await readFile(output, 'utf8')).checkedAt).toBe('2026-12-15T17:00:00.000Z');
            await expect(compare('2026-12-15T16:49:00Z')).rejects.toThrow(/after the cutoff/);
            await expect(compare('2026-12-17T16:49:00Z')).rejects.toThrow(/future/);
            await expect(compare('2026-12-15T17:00:00')).rejects.toThrow();
            await expect(evaluateSample([])).rejects.toThrow(/--sample/);
            await writeFile(join(directory, file), 'tampered');
            await expect(compare(cutoff)).rejects.toThrow(/checksum/);
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('retains unknown season dates and never treats a calendar as an operating report', () => {
        const result = catalogWindow(day, 11, () => ({ configured: true, state: 'missing' }));
        const lookup = new Map(result.rows.map(row => [row.areaId, row]));
        expect(result.byService).toMatchObject({
            downhill: { total: 534 }, nordic: { total: 52 }, facility: { total: 4 }, departure: { total: 5 }, access: { total: 3 },
        });
        expect(lookup.get('3-zinnen-dolomites')).toMatchObject({ inSeason: true, seasonBasis: 'schedule', state: 'missing' });
        expect(lookup.get('coronet-peak')).toMatchObject({ inSeason: false, asOf: '2026-12-14T22:00:00.000Z' });
        expect(lookup.get('marble-mountain')).toMatchObject({ inSeason: null, asOf: '2026-12-15T14:30:00.000Z' });
        expect(result.inSeason.unknownSeason).toBeGreaterThan(0);
        expect(result.inSeason.target).toBe(Math.ceil(result.inSeason.total * 0.85));
        expect(result.current).toBe(0);
        expect(result.failedPolls).toBeNull();
    });

    it('requires seven complete hosted dates at target and rejects a single missing worldwide cutoff', () => {
        const instants = new Map<number, string[]>();
        for (let d = 9; d <= 15; d++) {
            const date = '2026-12-' + String(d).padStart(2, '0');
            for (const hour of coverageHours) {
                for (const area of coverageAreas) {
                    const instant = cutoff(date, hour, area.zone);
                    if (!instants.has(instant)) instants.set(instant, []);
                    instants.get(instant)!.push(area.areaId);
                }
            }
        }
        const benchmark = new Set<string>(priorityIds.slice(0, 15));
        const ticks = Array.from(instants, ([instant, ids]) => {
            const at = new Date(instant - 60_000).toISOString();
            const points = ids.map(areaId => ({ areaId, reportedAt: at, status: benchmark.has(areaId) ? 'limited' : 'unknown' }));
            return { scope: 'hosted', hostedConfigured: 15, startedAt: at, publishedAt: at, checkedAt: at,
                elapsedMs: 0, requests, priority: [], catalog: points };
        });
        expect(trialSummary(ticks, day).readiness).toMatchObject({ completeDays: 7, passingDays: 7, coveragePassed: true });
        expect(trialSummary(ticks.slice(1), day).readiness).toMatchObject({ completeDays: 6, passingDays: 6, coveragePassed: false });
        expect(trialSummary(ticks.map(t => ({ ...t, scope: 'local', hostedConfigured: undefined })), day).readiness.coveragePassed).toBe(false);
    });

    it('stores extra areas only inside a cutoff window and retains the continuous benchmark', () => {
        const instant = Date.parse('2026-12-14T19:00:00Z');
        expect(auditAreaIds(instant - 900_001)).not.toContain('coronet-peak');
        expect(auditAreaIds(instant - 900_000)).toContain('coronet-peak');
        expect(auditAreaIds(instant)).toContain('coronet-peak');
        expect(auditAreaIds(instant + 1)).not.toContain('coronet-peak');
        const tick = coverageSample([], runAt(new Date(instant).toISOString()), 'local');
        expect(tick.priority.map(row => row.areaId)).toEqual(priorityIds);
        expect(tick.catalog.every(row => !tick.priority.some(item => item.areaId === row.areaId))).toBe(true);
    });

    it('replays all three UTC partitions and counts each area only once per local window', async () => {
        const root = await mkdtemp(join(tmpdir(), 'ski-global-'));
        try {
            const journal = localJournal(root);
            const instants = new Set(coverageHours.flatMap(hour => coverageAreas.map(area => cutoff(day, hour, area.zone))));
            for (const instant of instants) {
                const at = new Date(instant - 60_000).toISOString();
                const point = coverageSample([], runAt(at), 'hosted');
                await journal.record('days/' + at.slice(0, 10) + '/' + instant + '.json.gz', {
                    startedAt: at, checkedAt: at, publishedAt: at, requests, elapsedMs: 0, ...point,
                });
            }
            const result = await monitorTrial(join(root, 'days'), day, 1);
            expect(result).toMatchObject({ catalogGaps: 0, gaps: 0, requests: 0, hostedConfigured: 13 });
            expect(result.catalog.flatMap(window => window.rows)).toHaveLength(1794);
            for (const window of result.catalog) {
                expect(window).toMatchObject({ configured: 132, current: 0, closed: 0, skiing: 0, gaps: 0 });
                expect(new Set(window.rows.map(row => row.areaId)).size).toBe(598);
            }
            expect(result.catalog[0].rows.find(row => row.areaId === 'coronet-peak')).toMatchObject({
                asOf: '2026-12-14T19:00:00.000Z', state: 'unconfigured',
            });
            expect(result.catalog[2].rows.find(row => row.areaId === 'alyeska-resort')?.asOf).toBe('2026-12-16T02:00:00.000Z');
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });
});
