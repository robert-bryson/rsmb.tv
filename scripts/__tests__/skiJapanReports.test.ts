// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectJapanReports, japanAreas } from '../../projects/ski-status/scripts/japan-reports';
import { collectorState } from '../../projects/ski-status/scripts/collection-schedule';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { memoryStore } from './skiCollectorFixtures';
import { liftService, skiDayStatus } from '../../src/features/ski-status/conditions';

const now = '2026-12-16T04:45:00.000Z';
const target = japanAreas.find(area => area.areaId === 'hakuba-goryu')!;
const day = { basis: 'fact', date: '2026-12-16', has_rows: true, overall: 'partial',
    open_units: 4, open_lifts: 4, total_units: 16, total_lifts: 12 };
const row = { resort: 'jp-hakuba-goryu', fetched_at: '2026-12-16T01:00:00Z', est_lifts: 0,
    day_status: day, day_status_next: { ...day, date: '2026-12-17', overall: 'open' } };

function mock(resorts: unknown[]) {
    const fetch = vi.fn(async () => Response.json({ v: 1, generated_at: new Date().toISOString(), resorts }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
}

describe('Japan operating reports', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('publishes only the Japanese resort due on a partial tick', async () => {
        const { store } = memoryStore();
        const fetch = mock([row]);
        const { regionalReports } = conditionsReportSources('hosted', undefined, {});
        const result = await publishConditions(store, {
            areas: [], forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false, regionalReports,
            selection: { state: collectorState.parse({}), due: (_, id) => id === target.areaId, forecast: () => false },
            fetchReport: vi.fn(), fetchForecasts: vi.fn(), warn: vi.fn(),
        });
        expect(result.reports).toMatchObject([{ areaId: target.areaId, status: 'limited' }]);
        expect(result.run.reports.SNOLIO).toMatchObject({ attempted: 1, accepted: 1, rejected: 0 });
        expect(fetch).toHaveBeenCalledOnce();
    });

    it('does not download the shared table for an empty request', async () => {
        const fetch = mock([]);
        const [source] = conditionsReportSources('release', undefined, {}).regionalReports;
        expect(await source.collect([])).toEqual([]);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('checks distinct mountains in one request and keeps the ski day separate from lift service and area counts', async () => {
        const other = japanAreas.find(area => area.areaId === 'hakuba-47')!;
        const fetch = mock([row, { ...row, resort: 'jp-hakuba47', day_status: { ...day, overall: 'closed', open_lifts: 0, open_units: 0 } }]);
        const [first, second] = await collectJapanReports([target, other]);
        expect(fetch).toHaveBeenCalledTimes(1);
        if (first.status === 'rejected') throw first.reason;
        expect(first.value).toMatchObject({ areaId: 'hakuba-goryu', status: 'limited', reportedOn: day.date,
            retrievedAt: now, validThrough: '2026-12-16T13:00:00.000Z', lifts: { open: 4, total: 12 },
            source: { name: 'SNOLIO', url: 'https://snolio.ski/en/resorts/jp-hakuba-goryu/', exportable: false } });
        expect(first.value.reportedAt).toBeUndefined();
        expect(first.value.trails).toBeUndefined();
        expect(skiDayStatus(first.value, Date.parse(now))).toBe('limited');
        expect(skiDayStatus(first.value, Date.parse('2026-12-16T13:01:00Z'))).toBe('unknown');
        expect(liftService(first.value, Date.parse(now))).toBeUndefined();
        expect(second).toMatchObject({ status: 'fulfilled', value: { areaId: other.areaId, status: 'temporarily-closed' } });
    });

    it('orders checks across snapshot reloads, including an unchanged decision with the same midnight expiry', async () => {
        const { store } = memoryStore();
        const at = (time: string) => '2026-12-16T' + time + ':00Z';
        const closed = { ...day, overall: 'closed', open_lifts: 0, open_units: 0 };
        const run = async (arrival: string, checked: string, decision: typeof day) => {
            vi.setSystemTime(new Date(at(arrival)));
            mock([{ ...row, fetched_at: at(checked), day_status: decision }]);
            const result = await publishConditions(store, {
                areas: [], forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false,
                fetchReport: vi.fn(), fetchForecasts: vi.fn(), warn: vi.fn(),
                regionalReports: [{ provider: 'SNOLIO', areas: [target], collect: () => collectJapanReports([target]) }],
            });
            return result;
        };
        await run('07:20', '05:00', closed);
        const latest = await run('07:30', '06:00', closed);
        expect(latest.reports[0]).toMatchObject({ feedUpdatedAt: at('06:00'), status: 'temporarily-closed' });
        expect(latest.reports[0].reportedAt).toBeUndefined();
        expect((await run('07:40', '05:30', day)).reports).toEqual(latest.reports);
        expect((await run('07:50', '07:00', day)).reports[0]).toMatchObject({ feedUpdatedAt: at('07:00'), status: 'limited' });
        const corrected = await run('08:00', '07:00', { ...day, open_lifts: 3 });
        expect(corrected.run.byArea[target.areaId].resort?.sameClockConflict).toBe(true);
    });

    it('expires at midnight in Japan even if the upstream check is recent', async () => {
        mock([{ ...row, fetched_at: now }]);
        const [result] = await collectJapanReports([target]);
        expect(result).toMatchObject({ status: 'fulfilled', value: { validThrough: '2026-12-16T14:59:59.999Z' } });
    });

    it.each([
        { day_status: undefined }, { day_status: { ...day, basis: 'inferred' } }, { day_status: { ...day, has_rows: false } },
        { day_status: { ...day, date: '2026-12-15' }, fetched_at: '2026-12-15T14:30:00Z' },
        { day_status: { ...day, overall: 'closed' } }, { day_status: { ...day, open_units: 0 } },
        { day_status: { ...day, open_lifts: 0 } }, { stale: true }, { derived: 'seed' },
        { closure: {} }, { postponed: {} }, { failed: true }, { est_lifts: 2 }, { fetched_at: '2026-12-15T14:30:00Z' },
        { fetched_at: '2026-12-15T15:05:00Z' },
    ])('does not use forecasts, estimates, expired or inconsistent results %j', async change => {
        mock([{ ...row, ...change }]);
        const [result] = await collectJapanReports([target]);
        expect(result).toMatchObject({ status: 'fulfilled', value: { status: 'unknown' } });
    });

    it('keeps after-hours closures unknown and suppresses conflicting lift totals', async () => {
        mock([{ ...row, after_hours: true, day_status: { ...day, overall: 'closed', open_lifts: 0, open_units: 0 } }]);
        expect((await collectJapanReports([target]))[0]).toMatchObject({ value: { status: 'unknown' } });
        mock([{ ...row, counted_lifts: 15 }]);
        const [result] = await collectJapanReports([target]);
        if (result.status === 'rejected') throw result.reason;
        expect(result.value.status).toBe('limited');
        expect(result.value.lifts).toBeUndefined();
    });

    it('accepts next-day decisions without presenting them as current reports or lift counts', async () => {
        const tomorrow = { ...day, date: '2026-12-17', overall: 'closed', open_lifts: 0, open_units: 0 };
        for (const decision of [tomorrow, { ...tomorrow, basis: 'inferred', has_rows: false, total_lifts: undefined }]) {
            mock([{ ...row, day_status: decision, day_status_next: undefined }]);
            const [result] = await collectJapanReports([target]);
            expect(result).toMatchObject({ status: 'fulfilled', value: { status: 'unknown', nextDayOnly: true } });
            if (result.status === 'fulfilled') expect(result.value.lifts).toBeUndefined();
        }
        mock([{ ...row, day_status: tomorrow, day_status_next: day }]);
        expect((await collectJapanReports([target]))[0]).toMatchObject({ value: { status: 'limited', reportedOn: day.date } });
    });

    it('keeps a verified ski day through a tomorrow-only publication without renewing its lifetime', async () => {
        const { store } = memoryStore();
        const run = () => publishConditions(store, {
            areas: [], forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false,
            fetchReport: vi.fn(), fetchForecasts: vi.fn(), warn: vi.fn(),
            regionalReports: [{ provider: 'SNOLIO', areas: [target], collect: () => collectJapanReports([target]) }],
        });
        mock([row]);
        const first = await run();
        vi.setSystemTime(Date.parse('2026-12-16T10:30:00Z'));
        mock([{ ...row, fetched_at: '2026-12-16T10:00:00Z', day_status: row.day_status_next, day_status_next: undefined }]);
        const update = await run();
        expect(update.reports).toEqual(first.reports);
        expect(update.run.byArea[target.areaId].resort).toMatchObject({ poll: 'accepted', retained: true, reason: 'next-day bulletin' });
        expect(skiDayStatus(update.reports[0], Date.parse('2026-12-16T13:01:00Z'))).toBe('unknown');
    });

    it('omits missing totals without inventing a lift inventory', async () => {
        mock([{ ...row, day_status: { ...day, total_lifts: undefined } }]);
        const [result] = await collectJapanReports([target]);
        expect(result).toMatchObject({ status: 'fulfilled', value: { status: 'limited' } });
        if (result.status === 'fulfilled') expect(result.value.lifts).toBeUndefined();
    });

    it('rejects missing, duplicate, future and impossible records', async () => {
        for (const rows of [[], [row, row], [{ ...row, fetched_at: '2026-12-16T05:30:00Z' }],
            [{ ...row, day_status: { ...day, date: '2026-12-18' } }], [{ ...row, day_status: { ...day, total_units: 1 } }],
            [{ ...row, counted_open_lifts: 4, counted_lifts: 1 }],
            [{ ...row, day_status: { ...day, total_lifts: 1 } }], [{ ...row, day_status_next: day }]]) {
            mock(rows);
            expect((await collectJapanReports([target]))[0].status).toBe('rejected');
        }
    });
});
