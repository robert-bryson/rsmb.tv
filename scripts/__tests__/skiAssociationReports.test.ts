// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { fetchOperatorSnowReport, operatorSnowAreas } from '../../projects/ski-status/scripts/operator-snow-source';
import { memoryStore } from './skiCollectorFixtures';
import { liftService } from '../../src/features/ski-status/conditions';

const now = Date.parse('2026-12-16T15:30:00Z');
const card = (slug: string, time = '2026-12-16 06:30:00', lifts = 5) =>
    `<div class="card"><div class="name"><a href="${slug}">Area</a></div><div class="info"><div class="mtn_info">
    <div class="item"><span>${lifts} / 8</span> Lifts</div><div class="item"><span>17 / 61</span> Trails</div>
    </div><div class="pull_date">${time}</div></div></div>`;
const section = (body: string) => `<section class="list-item"><h3 class="list-heading-primary">
    <a href="https://www.skinh.com/resorts/bretton-woods">Bretton Woods</a></h3>
    <div class="data">${body}<div class="timestamp">Last Updated: 12.16.2026 8:02am</div></div></section>`;

function fixture(page: string) {
    vi.useFakeTimers({ now, toFake: ['Date'] });
    const fetch = vi.fn(async () => new Response(page));
    vi.stubGlobal('fetch', fetch);
    const { areas } = conditionsReportSources('hosted');
    return { fetch, read: (id: string) => areas.find(a => a.areaId === id)!.fetch(undefined, () => {}) };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('state ski association reports', () => {
    it('reads one Vermont page for multiple areas and isolates malformed or duplicate cards', async () => {
        const { read, fetch } = fixture(card('killington') + card('mount-snow-resort', undefined, 10) + card('okemo') + card('okemo'));
        const result = await Promise.allSettled(['killington', 'mount-snow', 'okemo-mountain-resort', 'stowe'].map(read));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(result.map(r => r.status)).toEqual(['fulfilled', 'rejected', 'rejected', 'rejected']);
        expect(result[0]).toMatchObject({ value: { status: 'limited', reportedAt: '2026-12-16T11:30:00.000Z',
            lifts: { open: 5, total: 8 }, trails: { open: 17, total: 61 }, source: { name: 'Ski Vermont' } } });
    });

    it('uses only local dated New Hampshire counts and never treats a schedule as a closure', async () => {
        const row = await fixture(section('<span class="datum">8 of 103 Trails<br> 3 of 8 Lifts</span>')).read('bretton-woods');
        expect(row).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T13:02:00.000Z', lifts: { open: 3, total: 8 } });
        expect(liftService(row, now)).toBeUndefined();
        const schedule = card('killington').replace(/<div class="item">[\s\S]+?<\/div><div class="pull_date">.*?<\/div>/,
            '<p>Reopen Saturday</p></div>');
        const placeholder = await fixture(schedule).read('killington');
        expect(placeholder.status).toBe('unknown');
        expect(placeholder.reportedAt).toBeUndefined();
        expect(await fixture(section('Reopen 12/19')).read('bretton-woods')).toMatchObject({ status: 'unknown' });
        expect(await fixture(card('killington', undefined, 0)).read('killington')).toMatchObject({ status: 'unknown' });
        await expect(fixture(card('killington', '2026-12-16 14:00:00')).read('killington')).rejects.toThrow();
        await expect(fixture(section('')).read('bretton-woods')).rejects.toThrow();
        await expect(fixture(schedule.replace('Reopen Saturday', 'Service unavailable')).read('killington')).rejects.toThrow();
    });

    it('selects a current association report, preserves the fallback and cannot pass the direct resort check', async () => {
        const areaId = 'killington';
        for (const [timestamp, status, expected] of [
            ['2026-12-16 08:00:00', 'limited', 'Ski Vermont'],
            ['2026-12-15 08:00:00', 'limited', 'OnTheSnow'],
            ['2026-12-16 06:00:00', 'temporarily-closed', 'OnTheSnow'],
            ['2026-12-16 08:00:00', 'temporarily-closed', 'Ski Vermont'],
        ] as const) {
            fixture(card(areaId, timestamp));
            const { store } = memoryStore();
            const area = conditionsReportSources('local').areas.find(a => a.areaId === areaId)!;
            const regional = { areaId, status, reportedAt: '2026-12-16T11:40:00Z',
                retrievedAt: new Date(now).toISOString(), source: { name: 'OnTheSnow', url: 'https://example.org/', exportable: false } };
            const { reports, run } = await publishConditions(store, {
                areas: [area], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: row => row.fetch(undefined, () => {}), reportProvider: row => row.provider,
                regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }], collect: () => Promise.allSettled([regional]) }],
                fetchForecasts: async () => [], now: () => now, warn: () => {},
            });
            expect(reports[0].source.name).toBe(expected);
            expect(run.resortReportPolls).toEqual({ attempted: 0, accepted: 0 });
            expect(run.byArea[areaId].resort?.provider).toBe(expected);
        }
    });

    it('keeps the denied Brundage page out of clean and previously initialized collectors', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const brundage = operatorSnowAreas.find(row => row.areaId === 'brundage-mountain-resort')!;
        await expect(fetchOperatorSnowReport(brundage, 'America/Boise', 'https://example.test/report')).rejects.toThrow(/suspended/);
        expect(fetch).not.toHaveBeenCalled();
        for (const scope of ['local', 'hosted', 'release'] as const) {
            const sources = conditionsReportSources(scope);
            expect(sources.areas.some(a => a.areaId === 'brundage-mountain-resort')).toBe(false);
            if (scope === 'local') expect(sources.regionalReports.some(group =>
                group.areas.some(row => row.areaId === 'brundage-mountain-resort'))).toBe(true);
        }
    });
});
