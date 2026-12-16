import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import { cutoff, latestCompletedDay, priorityResorts } from './daily-coverage.ts';

const minute = 60_000;
const zones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));
const ids = Object.values(priorityResorts).flat();
const point = z.object({
    areaId: skiId, status: z.enum(['open', 'limited', 'temporarily-closed', 'season-closed', 'unknown']),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(), validThrough: isoTime.optional(),
    provider: z.string().optional(), asOf: isoTime.optional(), recentOpen: z.int().optional(),
    held: z.int().optional(), conflict: z.boolean().optional(), poll: z.string().optional(), failure: z.string().optional(),
});
const record = z.object({
    startedAt: isoTime, checkedAt: isoTime.optional(), publishedAt: isoTime.optional(), elapsedMs: z.number().nonnegative(),
    reportsReadyMs: z.number().nonnegative().optional(), changes: z.number().nonnegative().optional(), requests: z.object({
        requests: z.int(), units: z.int(), bytes: z.int(), failed: z.int(), denied: z.int(), limited: z.int(), deferred: z.int(),
    }), priority: z.array(point).optional(),
});
type Tick = z.infer<typeof record>;
type Point = z.infer<typeof point>;

function percentiles(samples: number[]) {
    if (!samples.length) return null;
    samples.sort((a, b) => a - b);
    const value = (p: number) => Math.round(samples[Math.ceil(samples.length * p) - 1] * 10) / 10;
    return { samples: samples.length, median: value(.5), p95: value(.95) };
}

function atCutoff(observation: Point | undefined, instant: number, zone: string) {
    if (!observation) return;
    const time = observation.reportedAt && Date.parse(observation.reportedAt);
    if ((time && (time > instant || localSkiDate(time, zone) !== localSkiDate(instant, zone))) ||
        (!time && observation.reportedOn !== localSkiDate(instant, zone)) ||
        (observation.validThrough && Date.parse(observation.validThrough) < instant)) return 'unknown';
    return observation.status;
}

export function trialSummary(input: unknown[], endDay: string, days = 7) {
    z.iso.date().parse(endDay);
    z.int().min(1).max(7).parse(days);
    const dates = Array.from({ length: days }, (_, i) =>
        new Date(Date.parse(endDay) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
    const ticks = input.map(value => record.parse(value)).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    const sampled = ticks.flatMap(tick => tick.priority && tick.publishedAt && tick.checkedAt ? [{
        instant: tick.reportsReadyMs === undefined ? Math.max(Date.parse(tick.checkedAt), Date.parse(tick.publishedAt))
            : Date.parse(tick.startedAt) + tick.reportsReadyMs,
        points: new Map(tick.priority.map(row => [row.areaId, row])),
    }] : []);
    // Use one stream. Sample the latest observation before minute 23 of each hour for the old cadence.
    const ages: number[] = [];
    const windows = dates.flatMap(day => [8, 11, 17].map(hour => {
        const rows = ids.map(areaId => {
            const zone = zones.get(areaId)!;
            const instant = cutoff(day, hour, zone);
            const candidate = sampled.findLast(entry => entry.instant <= instant);
            const hourlyTime = Math.floor((instant - 23 * minute) / (60 * minute)) * 60 * minute + 23 * minute;
            const baseline = sampled.findLast(entry => entry.instant <= hourlyTime);
            const recent = candidate && instant - candidate.instant <= 15 * minute ? candidate.points.get(areaId) : undefined;
            const prior = baseline && hourlyTime - baseline.instant <= 15 * minute ? baseline.points.get(areaId) : undefined;
            const status = atCutoff(recent, instant, zone);
            const hourly = atCutoff(prior, instant, zone);
            const timed = recent?.asOf && instant - Date.parse(recent.asOf) <= 60 * minute;
            if (recent?.reportedAt && status && status !== 'unknown') ages.push((instant - Date.parse(recent.reportedAt)) / minute);
            return { areaId, status, hourly, provider: recent?.provider, conflict: recent?.conflict,
                missedClosure: Boolean(hourly && status?.endsWith('closed') && !hourly.endsWith('closed')),
                missedHold: Boolean(prior && timed && recent?.held && !prior.held),
                recentOpen: timed ? recent?.recentOpen : undefined };
        });
        const known = (status?: string) => Boolean(status && status !== 'unknown');
        return { day, hour, confirmed: rows.filter(row => known(row.status)).length,
            gaps: rows.filter(row => !row.status).length, timed: rows.filter(row => row.recentOpen !== undefined).length,
            comparable: rows.filter(row => row.hourly && row.status).length,
            hourlyConfirmed: rows.filter(row => known(row.hourly)).length, rows };
    }));
    const rows = windows.flatMap(window => window.rows);
    const totals = { requests: 0, bytes: 0, units: 0, failed: 0, limited: 0, denied: 0, deferred: 0 };
    const inWindow = ticks.filter(tick => dates.includes(localSkiDate(Date.parse(tick.startedAt), 'America/Los_Angeles')));
    let changes = 0;
    for (const tick of inWindow) {
        changes += tick.changes ?? 0;
        for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += tick.requests[key];
    }
    return { dates, ticks: inWindow.length, ...totals,
        changesPer100Requests: totals.requests ? Math.round(changes * 10000 / totals.requests) / 100 : null,
        collectionSeconds: percentiles(inWindow.map(tick => tick.elapsedMs / 1000)),
        reportsReadySeconds: percentiles(inWindow.flatMap(tick => tick.reportsReadyMs === undefined ? [] : [tick.reportsReadyMs / 1000])),
        sourceAgeMinutes: percentiles(ages), gaps: rows.filter(row => !row.status).length,
        conflicts: rows.filter(row => row.conflict).length, hourlyMissedClosures: rows.filter(row => row.missedClosure).length,
        hourlyMissedHolds: rows.filter(row => row.missedHold).length, windows };
}

export async function monitorTrial(directory: string, day: string, days = 7) {
    const records: Tick[] = [];
    // The Pacific trial day crosses a UTC date boundary. Read only the relevant date partitions.
    for (let offset = 1 - days; offset <= 1; offset++) {
        const date = new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10);
        const path = join(directory, date);
        const files = await readdir(path).catch(error => {
            if (error.code === 'ENOENT') return [];
            throw error;
        });
        for (const file of files) {
            if (!file.endsWith('.json.gz')) continue;
            const json = gunzipSync(await readFile(join(path, file)), { maxOutputLength: 16 * 1024 * 1024 });
            records.push(record.parse(JSON.parse(json.toString())));
        }
    }
    return trialSummary(records, day, days);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const { values } = parseArgs({ options: {
        directory: { type: 'string', default: '.cache/ski-status/.collector/local/days' },
        date: { type: 'string' }, days: { type: 'string', default: '7' }, output: { type: 'string' },
    } });
    const day = z.iso.date().parse(values.date ?? latestCompletedDay(Date.now()));
    const days = z.coerce.number().int().min(1).max(7).parse(values.days);
    const report = await monitorTrial(values.directory, day, days);
    if (values.output) await writeFile(values.output, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ...report, windows: report.windows.map(({ rows, ...rest }) => ({ ...rest, total: rows.length })) }, null, 2));
    if (report.gaps) process.exitCode = 1;
}
