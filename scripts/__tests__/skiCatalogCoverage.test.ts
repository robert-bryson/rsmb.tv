// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../../src/features/ski-status/catalog';
import { coverageSample } from '../../projects/ski-status/scripts/collection-run';
import { localJournal } from '../../projects/ski-status/scripts/collector-store';
import type { ConditionsRun } from '../../projects/ski-status/scripts/conditions-publication';
import {
    auditAreaIds, catalogWindow, coverageAreas, coverageHours, cutoff, priorityIds,
} from '../../projects/ski-status/scripts/coverage-registry';
import { monitorTrial } from '../../projects/ski-status/scripts/monitor-trial';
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
            const { rows, summary, pilot, sharedSites } = sourceInventory();
            expect(rows.map(row => row.areaId)).toEqual(skiAreas.map(area => area.id));
            expect(summary.catalog).toEqual({ total: 598, personal: 434, hosted: 102, partnerCandidates: 331, withoutSource: 164 });
            expect(summary.benchmark).toMatchObject({ total: 30, personal: 30, hosted: 10, partnerCandidates: 20 });
            expect(pilot).toEqual(expect.arrayContaining(['vail-mountain', 'mammoth-mountain', 'castle-mountain-resort']));
            expect(pilot).not.toContain('mt-bachelor');
            expect(sharedSites['www.aspensnowmass.com']).toHaveLength(4);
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
            expect(result).toMatchObject({ catalogGaps: 0, gaps: 0, requests: 0, hostedConfigured: 10 });
            expect(result.catalog.flatMap(window => window.rows)).toHaveLength(1794);
            for (const window of result.catalog) {
                expect(window).toMatchObject({ configured: 102, current: 0, closed: 0, skiing: 0, gaps: 0 });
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
