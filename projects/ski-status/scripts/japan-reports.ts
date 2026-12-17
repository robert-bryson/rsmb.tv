import { z } from 'zod';
import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { japanProvider } from '../../../shared/skiReportOrigin.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate, tomorrowSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import mapping from '../data/conditions/japan-reports.json' with { type: 'json' };
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

export { japanProvider };
const zone = 'Asia/Tokyo';
const country = new Set(skiAreas.filter(area => area.country === 'JP' && area.location.timeZone === zone).map(area => area.id));
const resorts = new Set<string>();
export const japanAreas = Object.entries(z.record(skiId, skiId).parse(mapping)).map(([areaId, id]) => {
    if (!country.has(areaId) || isLinkOnlyReport({ areaId }) || !id.startsWith('jp-') || resorts.has(id)) {
        throw Error(`Invalid Japanese ski report mapping for ${areaId}`);
    }
    resorts.add(id);
    return { areaId, id };
});
type Target = typeof japanAreas[number];

const table = z.object({ v: z.literal(1), generated_at: isoTime, resorts: z.array(z.unknown()) });
const count = z.int().nonnegative();
const daily = z.object({
    date: z.iso.date(), basis: z.string(), has_rows: z.boolean(), overall: z.string(),
    open_units: count, open_lifts: count, total_units: count.nullish(), total_lifts: count.nullish(),
}).refine(day => (day.total_lifts == null || day.open_lifts <= day.total_lifts) && (day.total_units == null || day.open_units <= day.total_units));
const entry = z.object({
    fetched_at: isoTime, est_lifts: count, day_status: daily.nullish(), day_status_next: daily.nullish(), stale: z.boolean().optional(),
    after_hours: z.boolean().nullish(), counted_open_lifts: count.nullish(), counted_lifts: count.nullish(),
    derived: z.unknown().optional(), closure: z.unknown().optional(), postponed: z.unknown().optional(), failed: z.unknown().optional(),
}).refine(row => row.counted_open_lifts == null || row.counted_lifts == null || row.counted_open_lifts <= row.counted_lifts,
    { path: ['counted_open_lifts'], message: 'Open lifts exceed counted lifts' });

async function fetchTable() {
    return withConditionsResponse('https://live.snolio.ski/v1/status/all.json', { accept: 'application/json' }, async response => {
        const data = table.parse(decodeConditionsJson(await readConditionsBytes(response, 1024 * 1024, japanProvider)));
        const retrievedAt = new Date().toISOString();
        if (Date.parse(data.generated_at) > Date.parse(retrievedAt)) throw Error('Future Japan report time');
        const rows = new Map<string, unknown>();
        for (const row of data.resorts) {
            if (!row || typeof row !== 'object' || !('resort' in row) || typeof row.resort !== 'string') continue;
            rows.set(row.resort, rows.has(row.resort) ? null : row);
        }
        return { rows, retrievedAt, generatedAt: data.generated_at };
    });
}

function reportFor({ areaId, id }: Target, { rows, retrievedAt, generatedAt }: Awaited<ReturnType<typeof fetchTable>>): ResortReport & { nextDayOnly?: boolean } {
    const value = rows.get(id);
    if (!value) throw new ProviderResponseError(value === null ? 'duplicate resort' : 'missing resort');
    const row = entry.parse(value);
    const checked = Date.parse(row.fetched_at);
    const today = localSkiDate(Date.parse(retrievedAt), zone);
    if (checked > Date.parse(generatedAt)) throw Error('Future Japan report time');
    // SNOLIO can roll its primary decision to tomorrow before midnight in Japan.
    // The decision date and the time of the source check mean different things.
    const tomorrow = tomorrowSkiDate(Date.parse(retrievedAt), zone);
    const decisions = [row.day_status, row.day_status_next].filter(day => day != null);
    if (decisions.some(day => day.date > tomorrow)) throw Error('Future Japan report date');
    const matches = decisions.filter(day => day.date === today);
    if (matches.length > 1) throw new ProviderResponseError('inconsistent regional status');
    const day = matches[0];
    const report: ResortReport = { areaId, status: 'unknown', retrievedAt, feedUpdatedAt: row.fetched_at,
        source: { name: japanProvider, url: `https://snolio.ski/en/resorts/${id}/`, exportable: false } };
    // The source check bounds the lifetime of a dated bulletin. It is never a lift observation.
    if (day?.basis === 'fact' && day.has_rows && !row.derived && !row.stale && !row.failed && !row.est_lifts &&
        day.date === localSkiDate(checked, zone)) {
        const midnight = drivingLocalTime(`${today}T23:59:59`, zone);
        if (!midnight) throw Error('Invalid Japan report date');
        const deadline = Math.min(Date.parse(midnight) + 999, checked + 12 * 3_600_000);
        if (Date.parse(retrievedAt) <= deadline) {
            if (day.overall === 'closed' && !row.after_hours && !row.counted_open_lifts && !day.open_lifts && !day.open_units) report.status = 'temporarily-closed';
            if (['open', 'partial'].includes(day.overall) && day.open_units && day.open_lifts && !row.closure && !row.postponed) {
                report.status = day.overall === 'open' && day.open_lifts === day.total_lifts && day.open_units === day.total_units
                    ? 'open' : 'limited';
            }
            report.reportedOn = day.date;
            report.validThrough = new Date(deadline).toISOString();
            // A unit can be a sector, a course or a group of runs.
            const consistent = (row.counted_open_lifts == null || row.counted_open_lifts === day.open_lifts) &&
                (row.counted_lifts == null || row.counted_lifts === day.total_lifts);
            if (report.status !== 'unknown' && consistent && day.total_lifts != null) report.lifts = { open: day.open_lifts, total: day.total_lifts };
        }
    }
    const parsed = reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [report] }).reports[0];
    const nextDayOnly = !day && decisions.some(item => item.date === tomorrow) &&
        !row.derived && !row.stale && !row.failed && !row.closure && !row.postponed;
    return nextDayOnly ? { ...parsed, nextDayOnly: true } : parsed;
}

export async function collectJapanReports(areas: readonly Target[]) {
    if (!areas.length) return [];
    const data = fetchTable();
    return Promise.allSettled(areas.map(async area => reportFor(area, await data)));
}
