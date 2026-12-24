// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { coverageSample } from '../../projects/ski-status/scripts/collection-run';
import { dependencyReport, providerFamily } from '../../projects/ski-status/scripts/provider-dependency';
import { localJournal } from '../../projects/ski-status/scripts/collector-store';
import { priorityResorts } from '../../projects/ski-status/scripts/daily-coverage';
import { monitorTrial, trialSummary, writeTrialSummary } from '../../projects/ski-status/scripts/monitor-trial';

const day = '2026-12-15';
const areaId = 'big-sky-resort';
const stamp = (clock: string) => day + 'T' + clock + ':00.000Z';
const requests = { requests: 3, bytes: 300, failed: 0, units: 2, limited: 0, denied: 0, deferred: 0 };

function tick(clock: string, changes: Record<string, unknown> = {}) {
    const at = stamp(clock);
    return { startedAt: at, checkedAt: at, publishedAt: at, elapsedMs: 2000, reportsReadyMs: 1000, requests,
        priority: [{ areaId, status: 'open', reportedAt: at, asOf: at, held: 0, ...changes }] };
}

describe('scheduled collection audit', () => {
    it('counts a fresh hold once even when the rest of the lift inventory is stale', () => {
        const hold = (clock: string) => {
            const sample = tick(clock);
            const checkedAt = sample.checkedAt;
            const counts = { attempted: 0, accepted: 0, rejected: 0, changed: 0, retained: 0, current: 0 };
            const { priority } = coverageSample([{
                areaId, status: 'unknown', retrievedAt: checkedAt, source: { name: 'Big Sky', url: 'https://example.org', exportable: false },
                terrain: { items: [
                    { id: 'lift:one', name: 'Chair 1', kind: 'lift', status: 'closed', updatedAt: stamp('16:30') },
                    { id: 'lift:two', name: 'Chair 2', kind: 'lift', status: 'on-hold', updatedAt: stamp('18:27') },
                ] },
            }], { checkedAt, byArea: {}, reports: {}, resortReportPolls: counts, forecasts: counts, summitForecasts: counts }, 'hosted');
            return { ...sample, priority };
        };
        const result = trialSummary([tick('18:20'), hold('18:30'), hold('18:35')], day, 1);
        expect(result.incidents).toEqual([{ areaId, at: '2026-12-15T18:30:01.000Z', closure: false, hold: true }]);
        expect(result.hourlyMissedHolds).toBe(1);
    });

    it('finds one brief closure and hold between reporting windows without double counting repeated samples', () => {
        const closed = { status: 'temporarily-closed', held: 3 };
        const result = trialSummary([tick('18:50'), tick('18:35', closed), tick('18:20'),
            tick('18:30', closed), tick('19:20')], day, 1);
        expect(result.hourlyMissedClosures).toBe(1);
        expect(result.hourlyMissedHolds).toBe(1);
        expect(result.incidents).toEqual([expect.objectContaining({ areaId, closure: true, hold: true })]);
        expect(result.windows.every(row => row.confirmed === 0)).toBe(true);
    });

    it('does not declare a missed incident across a gap, on a stale lift clock or for a different day', () => {
        const closed = { status: 'temporarily-closed', held: 3 };
        expect(trialSummary([tick('18:30', closed)], day, 1).hourlyMissedClosures).toBe(0);
        const stale = trialSummary([tick('18:20'), tick('18:30', { held: 3, asOf: stamp('17:29') }),
            tick('18:35', { held: 3, asOf: stamp('19:00') })], day, 1);
        expect(stale.hourlyMissedHolds).toBe(0);
        const outside = trialSummary([tick('18:20'), tick('18:30', closed)], '2026-12-16', 1);
        expect(outside.hourlyMissedClosures).toBe(0);
        expect(outside.hourlyMissedHolds).toBe(0);
    });

    it('distinguishes partial coverage, complete lift counts, expired reports and provider share at the cutoff', () => {
        const sample = (changes: Record<string, unknown>) => trialSummary([
            tick('17:55', { provider: 'OnTheSnow', liftObservedAt: stamp('17:03'), ...changes }),
        ], day, 1).catalog.find(window => window.hour === 11)!;
        expect(sample({})).toMatchObject({ namedLifts: 1, timed: 0, current: 1, byProvider: { OnTheSnow: 1 } });
        expect(sample({ recentOpen: 0 })).toMatchObject({ namedLifts: 1, timed: 1 });
        expect(sample({ liftObservedAt: stamp('16:59') }).namedLifts).toBe(0);
        expect(sample({ liftObservedAt: stamp('18:01') }).namedLifts).toBe(0);
        expect(sample({ reportedAt: stamp('16:01'), freshHours: 1 })).toMatchObject({
            stale: 1, current: 0, byProvider: {}, namedLifts: 1,
        });
    });

    it('groups related providers, simulates outages, and rechecks each backup at the local cutoff', () => {
        expect(providerFamily('Ski NH')).toBe('SnoCountry');
        const combined = dependencyReport([{ status: 'open', provider: 'OnTheSnow', backup: 'Mountain News' },
            { status: 'limited', provider: 'Mountain News', backup: 'Report Pal' },
            { status: 'temporarily-closed', provider: 'Operator' }, { status: 'unknown', provider: 'OnTheSnow' }]);
        expect(combined.current).toBe(3);
        expect(combined.outages[0]).toEqual({ family: 'Mountain News', selected: 2, backed: 1, exposed: 1, remaining: 2, sharePercent: 66.7 });
        const evaluate = (changes: Record<string, unknown>) => trialSummary([tick('17:55', {
            provider: 'OnTheSnow', alternate: { family: 'Report Pal', status: 'limited', reportedAt: stamp('17:01'),
                retrievedAt: stamp('17:54'), freshHours: 1, ...changes },
        })], day, 1).catalog[1].dependency.outages[0];
        expect(evaluate({})).toMatchObject({ backed: 1, exposed: 0, remaining: 1 });
        for (const change of [{ reportedAt: stamp('16:58') }, { status: 'temporarily-closed' }, { family: 'Mountain News' },
            { status: 'unknown' }, { retrievedAt: stamp('18:01') }]) {
            expect(evaluate(change)).toMatchObject({ backed: 0, exposed: 1, remaining: 0 });
        }
    });

    it.each([['open', 'temporarily-closed'], ['season-closed', 'limited']])('distinguishes %s versus %s from missing evidence', (status, other) => {
        const compare = (reportedAt: string, family = 'Report Pal') => trialSummary([tick('17:55', {
            provider: 'OnTheSnow', status, alternate: { family, status: other, reportedAt, retrievedAt: stamp('17:54'), freshHours: 1 },
        })], day, 1);
        const report = compare(stamp('17:02'));
        const decision = report.windows[1].rows.find(row => row.areaId === areaId)!;
        expect(decision.disagreement).toEqual({ family: 'Report Pal', status: other });
        expect(decision.backup).toBeUndefined();
        expect(report.catalog[1].dependency.disagreements).toBe(1);
        expect(report.conflicts).toBe(0);
        expect(compare(stamp('16:59')).catalog[1].dependency.disagreements).toBe(0);
        expect(compare(stamp('17:02'), 'Mountain News').catalog[1].dependency.disagreements).toBe(0);
    });

    it('includes acquisition time in paired latency without shifting the publication past its cutoff', () => {
        const hosted = { ...tick('17:59'), scope: 'hosted', shared: true, hostedConfigured: 15, scheduledAt: Date.parse(stamp('17:57')) };
        const report = trialSummary([hosted], day, 1);
        expect(report.collectionSeconds?.median).toBe(122);
        expect(report.reportsReadySeconds?.median).toBe(121);
        expect(report.windows[1].confirmed).toBe(1);
    });

    it('keeps personal and unpublished samples out of hosted sign-off', () => {
        const hosted = { ...tick('17:55'), scope: 'hosted', shared: true, hostedConfigured: 15 };
        expect(() => trialSummary([hosted, tick('17:50')], day, 1)).toThrow(/Mixed/);
        const report = trialSummary([{ ...hosted, publishedAt: undefined }], day, 1);
        expect(report.readiness).toMatchObject({ completeDays: 0, passingDays: 0, coveragePassed: false });
        expect(report.windows[1].confirmed).toBe(0);
    });

    it('expires short-lived and future evidence at the local cutoff and excludes late publications', () => {
        const result = trialSummary([tick('17:54', { reportedAt: stamp('16:55'), freshHours: 1 }),
            { ...tick('17:59'), reportsReadyMs: 61_000 }], day, 1);
        expect(result.windows[1].rows.find(row => row.areaId === areaId)).toMatchObject({ status: 'unknown', state: 'stale' });
        expect(result.sourceAgeMinutes).toBeNull();
        const future = trialSummary([tick('17:55', { receivedAt: stamp('18:01'), asOf: stamp('18:01'), recentOpen: 1 })], day, 1);
        expect(future.windows[1]).toMatchObject({ confirmed: 0, timed: 0 });
    });

    it('warns on low coverage even with no gaps, counts closures separately and reads the next UTC partition', async () => {
        const root = await mkdtemp(join(tmpdir(), 'ski-trial-'));
        const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const journal = localJournal(root);
            const ids = Object.values(priorityResorts).flat();
            // All three local time zones in the fixed cohort use one of these UTC hours.
            for (const hour of [14, 15, 16, 17, 18, 19, 23, 24, 25]) {
                const at = new Date(Date.parse(day) + hour * 3_600_000 - 60_000).toISOString();
                const priority = ids.map((areaId, i) => ({
                    areaId, reportedAt: at, status: i === 0 ? 'limited' : i === 1 ? 'season-closed' : 'unknown',
                    poll: i === 2 ? 'rejected' : 'accepted', failure: i === 2 ? 'HTTP 503' : undefined,
                }));
                await journal.record('days/' + at.slice(0, 10) + '/' + hour + '.json.gz', {
                    startedAt: at, publishedAt: at, checkedAt: at, elapsedMs: 2000, requests, priority,
                });
            }
            const result = await monitorTrial(join(root, 'days'), day, 1);
            expect(result.gaps).toBe(0);
            // Old 30-area journal entries cannot reconstruct the other 568 areas.
            expect(result.catalogGaps).toBe(568 * 3);
            expect(result.windows[1]).toMatchObject({ confirmed: 2, skiing: 1, closed: 1, gaps: 0 });
            expect(result.windows[1].rows[2]).toMatchObject({ state: 'failed', failure: 'HTTP 503' });
            expect(result.hostedConfigured).toBe(13);
            expect(result.target).toBe(15);
            const path = join(root, 'summary.md');
            await writeTrialSummary(path, result);
            expect(warnings).toHaveBeenCalledWith(expect.stringContaining('2/30'));
            expect(warnings).toHaveBeenCalledWith(expect.stringContaining('13/30'));
            expect(await readFile(path, 'utf8')).toContain('| 11 | 2/30 | 1 | 1 |');
        } finally {
            warnings.mockRestore();
            await rm(root, { recursive: true, force: true });
        }
    });
});
