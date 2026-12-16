import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { isSkiingStatus, matchesOperatingStatus, reportAgeLabel, statusLabels } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import { nordicEvidence } from './conditions-diagnostics.ts';
import { compareProviders, dependencyReport, providerFamily } from './provider-dependency.ts';
import { warnCoverage } from './daily-coverage.ts';
import {
    catalogTable, catalogWindow, coverageById, coverageHours, cutoff, hostedConfigured, latestCompletedDay, middayTarget,
    priorityIds, sampleAgeMs,
} from './coverage-registry.ts';

const minute = 60_000;
const dated = z.object({
    status: z.enum(Object.keys(statusLabels) as (keyof typeof statusLabels)[]),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(), validThrough: isoTime.optional(),
    freshHours: z.number().positive().max(168).optional(),
});
const point = dated.extend({
    areaId: skiId, receivedAt: isoTime.optional(), nordic: nordicEvidence.optional(), family: z.string().optional(),
    alternate: dated.extend({ family: z.string(), retrievedAt: isoTime }).optional(),
    freshness: z.enum(['current', 'stale', 'undated', 'missing', 'inconclusive', 'unconfigured']).optional(),
    provider: z.string().optional(), asOf: isoTime.optional(), liftObservedAt: isoTime.optional(), recentOpen: z.int().nonnegative().optional(),
    held: z.int().nonnegative().optional(), conflict: z.boolean().optional(), poll: z.string().optional(), failure: z.string().optional(),
});
const record = z.object({
    scope: z.enum(['hosted', 'local', 'rockies']).optional(), shared: z.boolean().optional(),
    hostedConfigured: z.int().min(0).max(priorityIds.length).optional(),
    scheduledAt: z.number().optional(), startedAt: isoTime, checkedAt: isoTime.optional(), publishedAt: isoTime.optional(), elapsedMs: z.number().nonnegative(),
    reportsReadyMs: z.number().nonnegative().optional(), changes: z.number().nonnegative().optional(), requests: z.object({
        requests: z.int(), units: z.int(), bytes: z.int(), failed: z.int(), denied: z.int(), limited: z.int(), deferred: z.int(),
    }), priority: z.array(point).optional(), catalog: z.array(point).optional(),
});
type Tick = z.infer<typeof record>;
type Point = z.infer<typeof point> & { retrievedAt: string };
type Sample = { instant: number; points: Map<string, Point> };

function percentiles(samples: number[]) {
    if (!samples.length) return null;
    samples.sort((a, b) => a - b);
    const value = (p: number) => Math.round(samples[Math.ceil(samples.length * p) - 1] * 10) / 10;
    return { samples: samples.length, median: value(.5), p95: value(.95) };
}

function atCutoff(row: Point | undefined, instant: number) {
    if (!row) return { state: 'gap' as const, status: undefined, family: undefined, backup: undefined, disagreement: undefined };
    const age = reportAgeLabel(row, instant);
    const status = age ? 'unknown' : row.status;
    const state = status !== 'unknown' ? 'current' : row.poll === 'rejected' ? 'failed'
        : row.freshness === 'unconfigured' || row.freshness === 'missing' ? row.freshness
        : age === 'stale' ? 'stale' : age ? 'undated' : 'inconclusive';
    const family = providerFamily(row.family ?? row.provider);
    return { state, status, family, ...compareProviders(row.areaId, family, status, row.conflict ? undefined : row.alternate, instant) };
}

function recentLiftTime(timestamp: string | undefined, instant: number, zone: string) {
    if (!timestamp) return false;
    const time = Date.parse(timestamp);
    return time <= instant && instant - time <= 60 * minute && localSkiDate(time, zone) === localSkiDate(instant, zone);
}

function sampleAt(samples: Sample[], instant: number) {
    const sample = samples.findLast(entry => entry.instant <= instant);
    return sample && instant - sample.instant <= sampleAgeMs ? sample : undefined;
}

function hourlySample(samples: Sample[], instant: number) {
    const hour = 60 * minute;
    return sampleAt(samples, Math.floor((instant - 23 * minute) / hour) * hour + 23 * minute);
}

function compareService(row: Point | undefined, prior: Point | undefined, instant: number, zone: string) {
    const decision = atCutoff(row, instant);
    const { status } = decision;
    const hourly = atCutoff(prior, instant).status;
    const timed = recentLiftTime(row?.asOf, instant, zone);
    return { ...decision, hourly, recentOpen: timed ? row?.recentOpen : undefined,
        missedClosure: Boolean(hourly && status && matchesOperatingStatus(status, 'closed') && !matchesOperatingStatus(hourly, 'closed')),
        missedHold: Boolean(prior && timed && row?.held && !(prior.held && recentLiftTime(prior.asOf, instant, zone))) };
}

// An interruption can begin and end between two of the three daily coverage checks.
// Count the first observation of each difference, rather than every repeated tick.
function missedIncidents(samples: Sample[], days: string[]) {
    const active = new Map<string, { missedClosure: boolean; missedHold: boolean }>();
    const incidents = [];
    for (const { instant, points } of samples) {
        const baseline = hourlySample(samples, instant);
        for (const areaId of priorityIds) {
            const row = points.get(areaId);
            if (!row || (!row.held && !matchesOperatingStatus(row.status, 'closed'))) {
                active.delete(areaId);
                continue;
            }
            const zone = coverageById.get(areaId)!.zone;
            if (!days.includes(localSkiDate(instant, zone))) continue;
            const prior = baseline?.points.get(areaId);
            if (!prior) continue;
            const current = compareService(row, prior, instant, zone);
            const previous = active.get(areaId);
            const closure = current.missedClosure && !previous?.missedClosure;
            const hold = current.missedHold && !previous?.missedHold;
            if (closure || hold) incidents.push({ areaId, at: new Date(instant).toISOString(), closure, hold });
            active.set(areaId, current);
        }
    }
    return incidents;
}

export function trialSummary(input: unknown[], endDay: string, days = 7) {
    return summarize(input.map(value => record.parse(value)), endDay, days);
}

function summarize(ticks: Tick[], endDay: string, days: number) {
    z.iso.date().parse(endDay);
    z.int().min(1).max(7).parse(days);
    const dates = Array.from({ length: days }, (_, i) =>
        new Date(Date.parse(endDay) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
    const scopes = new Set(ticks.map(row => row.scope ?? (row.hostedConfigured === undefined ? 'local' : 'hosted')));
    if (scopes.size > 1) throw Error('Mixed trial scopes');
    const scope = scopes.values().next().value;
    const sampled: Sample[] = [];
    for (const tick of ticks) {
        const { priority, checkedAt, publishedAt } = tick;
        if (!priority || !checkedAt || !publishedAt) continue;
        // A forecast publication can follow an already visible operating report.
        const ready = tick.reportsReadyMs === undefined ? Date.parse(publishedAt) : Date.parse(tick.startedAt) + tick.reportsReadyMs;
        sampled.push({ instant: Math.max(Date.parse(checkedAt), ready),
            points: new Map([...(tick.catalog ?? []), ...priority].map(row => [row.areaId, { ...row, retrievedAt: row.receivedAt ?? checkedAt }])) });
    }
    sampled.sort((a, b) => a.instant - b.instant);
    // Use one stream. Sample the latest observation before minute 23 of each hour for the old cadence.
    const ages: number[] = [];
    const windows = dates.flatMap(day => coverageHours.map(hour => {
        const rows = priorityIds.map(areaId => {
            const zone = coverageById.get(areaId)!.zone;
            const instant = cutoff(day, hour, zone);
            const recent = sampleAt(sampled, instant)?.points.get(areaId);
            const prior = hourlySample(sampled, instant)?.points.get(areaId);
            const comparison = compareService(recent, prior, instant, zone);
            if (recent?.reportedAt && comparison.state === 'current') ages.push((instant - Date.parse(recent.reportedAt)) / minute);
            return { areaId, ...comparison, provider: recent?.provider, conflict: recent?.conflict,
                poll: recent?.poll, failure: recent?.failure };
        });
        const known = (status?: string) => Boolean(status && status !== 'unknown');
        const confirmed = rows.filter(row => known(row.status)).length;
        const skiing = rows.filter(row => row.status && isSkiingStatus(row.status)).length;
        return { day, hour, confirmed, skiing, closed: confirmed - skiing, dependency: dependencyReport(rows),
            gaps: rows.filter(row => !row.status).length, timed: rows.filter(row => row.recentOpen !== undefined).length,
            comparable: rows.filter(row => row.hourly && row.status).length,
            hourlyConfirmed: rows.filter(row => known(row.hourly)).length, rows };
    }));
    const catalog = dates.flatMap(day => coverageHours.map(hour => {
        const samples = new Map<number, Sample | undefined>();
        return catalogWindow(day, hour, (id, instant) => {
            if (!samples.has(instant)) samples.set(instant, sampleAt(sampled, instant));
            const point = samples.get(instant)?.points.get(id);
            const result = atCutoff(point, instant);
            const zone = coverageById.get(id)!.zone;
            const timed = recentLiftTime(point?.asOf, instant, zone);
            const stamp = point?.liftObservedAt;
            const liftObservedAt = recentLiftTime(stamp, instant, zone) ? stamp : undefined;
            return { ...result, configured: !!point && point.freshness !== 'unconfigured',
                nordic: point?.nordic, poll: point?.poll, failure: point?.failure, provider: point?.provider,
                reportedAt: point?.reportedAt, reportedOn: point?.reportedOn, liftObservedAt, recentOpen: timed ? point?.recentOpen : undefined };
        });
    }));
    const rows = windows.flatMap(window => window.rows);
    const totals = { requests: 0, bytes: 0, units: 0, failed: 0, limited: 0, denied: 0, deferred: 0 };
    const inWindow = ticks.filter(tick => dates.includes(localSkiDate(Date.parse(tick.startedAt), 'America/Los_Angeles')));
    let changes = 0;
    for (const tick of inWindow) {
        changes += tick.changes ?? 0;
        for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += tick.requests[key];
    }
    const incidents = missedIncidents(sampled, dates);
    const latest = inWindow.filter(tick => tick.hostedConfigured !== undefined && tick.publishedAt)
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
    // The hosted reader starts after its paired collector finishes. Include
    // this delay in latency metrics while keeping publication instants exact.
    const waitMs = (tick: Tick) => tick.shared && tick.scheduledAt !== undefined
        ? Math.max(0, Date.parse(tick.startedAt) - tick.scheduledAt) : 0;
    const configured = latest?.hostedConfigured ?? hostedConfigured;
    const complete = dates.filter(day => windows.every(row => row.day !== day || !row.gaps) &&
        catalog.every(row => row.day !== day || !row.gaps));
    const passing = windows.filter(row => row.hour === 11 && complete.includes(row.day) && row.confirmed >= middayTarget);
    const readiness = { completeDays: complete.length, passingDays: passing.length, requiredDays: 7,
        coveragePassed: scope === 'hosted' && configured >= middayTarget && passing.length === 7 };
    return { dates, scope, readiness, shared: inWindow.some(tick => tick.shared), ticks: inWindow.length,
        ...totals, target: middayTarget, hostedConfigured: configured,
        changesPer100Requests: totals.requests ? Math.round(changes * 10000 / totals.requests) / 100 : null,
        collectionSeconds: percentiles(inWindow.map(tick => (tick.elapsedMs + waitMs(tick)) / 1000)),
        reportsReadySeconds: percentiles(inWindow.flatMap(tick => tick.reportsReadyMs === undefined ? [] : [(tick.reportsReadyMs + waitMs(tick)) / 1000])),
        sourceAgeMinutes: percentiles(ages), gaps: rows.filter(row => !row.status).length,
        conflicts: rows.filter(row => row.conflict).length, hourlyMissedClosures: incidents.filter(row => row.closure).length,
        hourlyMissedHolds: incidents.filter(row => row.hold).length, incidents, windows, catalog, catalogGaps: catalog.reduce((n, row) => n + row.gaps, 0) };
}

export async function writeTrialSummary(path: string, report: ReturnType<typeof trialSummary>) {
    await appendFile(path, [
        '## Scheduled ski coverage', '',
        `Scope ${report.scope ?? 'unknown'}. ${report.readiness.passingDays} of 7 days met the target with complete samples. Hosted coverage gate ${report.readiness.coveragePassed ? 'passed' : 'open'}.`, '',
        '| Date | Local hour | Current | Skiing | Closed | Timed lift counts | Gaps |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...report.windows.map(row =>
            `| ${row.day} | ${row.hour} | ${row.confirmed}/${row.rows.length} | ${row.skiing} | ${row.closed} | ${row.timed} | ${row.gaps} |`),
        '', ...catalogTable(report.catalog),
        `The hourly comparison missed ${report.hourlyMissedClosures} closures and ${report.hourlyMissedHolds} holds at first observation.`, '',
    ].join('\n'));
    for (const row of report.windows) if (row.hour === 11) warnCoverage(row.day, row.confirmed, report.hostedConfigured);
}

export async function monitorTrial(directory: string, day: string, days = 7) {
    const records: Tick[] = [];
    // New Zealand mornings precede UTC midnight. Alaska evenings follow the next one.
    z.iso.date().parse(day);
    z.int().min(1).max(7).parse(days);
    for (let offset = -days; offset <= 1; offset++) {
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
    return summarize(records, day, days);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const { values } = parseArgs({ options: {
        directory: { type: 'string', default: '.cache/ski-status/.collector/local/days' },
        date: { type: 'string' }, days: { type: 'string', default: '7' }, output: { type: 'string' },
    } });
    const day = z.iso.date().parse(values.date ?? latestCompletedDay(Date.now()));
    const days = z.coerce.number().int().min(1).max(7).parse(values.days);
    const report = await monitorTrial(values.directory, day, days);
    if (values.output) await writeFile(values.output, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
    if (process.env.GITHUB_STEP_SUMMARY) await writeTrialSummary(process.env.GITHUB_STEP_SUMMARY, report);
    const { windows, catalog, ...summary } = report;
    console.log(JSON.stringify({ ...summary, windows: windows.map(({ rows, ...rest }) => ({ ...rest, total: rows.length })),
        catalog: catalog.map(({ rows, ...rest }) => ({ ...rest, total: rows.length })) }, null, 2));
    if (report.gaps || report.catalogGaps) process.exitCode = 1;
}
