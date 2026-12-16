import { z } from 'zod';
import { skiTimeZone } from '../../../shared/skiTimeZone.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import {
    conditionsFileDigest, conditionsManifestSchema, isSkiingStatus, reportedCountSchema, reportSnapshotSchema, skiDayStatus, statusLabels,
    type ConditionsManifest, type ResortReport,
} from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import { reportFreshness } from './conditions-diagnostics.ts';
import { digest } from './conditions-publication.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { drivingLocalTime } from './driving-parsers.ts';

// Freeze the December 15 review cohort across acreage and pass changes.
export const priorityResorts = {
    epic: ['whistler-blackcomb', 'park-city-mountain', 'vail-mountain', 'heavenly', 'kicking-horse',
        'northstar-california-resort', 'keystone-resort', 'breckenridge-ski-resort', 'fernie-alpine-resort', 'kirkwood-mountain-resort'],
    ikon: ['palisades-tahoe', 'big-sky-resort', 'deer-valley-resort', 'sun-peaks-resort', 'mt-bachelor',
        'lake-louise', 'red-mountain-resort', 'steamboat-ski-resort', 'mammoth-mountain', 'banff-sunshine'],
    indy: ['castle-mountain-resort', 'big-white-ski-resort', '49-north-mountain-resort', 'mt-hood-meadows', 'montana-snowbowl',
        'brundage-mountain-resort', 'lost-trail', 'loveland-ski-area', 'mount-washington-alpine-resort', 'bear-valley-mountain-resort'],
} as const;

export const coverageHours = [8, 11, 17] as const;
export const priorityIds = Object.values(priorityResorts).flat();
export const middayTarget = 15;
const minute = 60_000;
// Eight days at a five-minute cadence, plus an allowance for staggered forecast publications.
const replayLimit = 8 * (288 + 16);
const zones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));
const { areas, regionalReports } = conditionsReportSources();
const summaries = new Set([
    ...areas.filter(target => target.provider.kind === 'resort').map(area => area.areaId),
    ...regionalReports.flatMap(group => group.areas.map(area => area.areaId)),
]);
export const hostedConfigured = priorityIds.filter(id => summaries.has(id)).length;

export function warnCoverage(day: string, confirmed: number) {
    const total = priorityIds.length;
    if (confirmed < middayTarget) {
        console.warn(`::warning::On ${day} at 11 a.m. local time, ${confirmed}/${total} resorts had a current status. Target ${middayTarget}/${total}.`);
    }
    if (hostedConfigured < middayTarget) {
        console.warn(`::warning::Only ${hostedConfigured}/${total} priority resorts have a hosted source. The target is ${middayTarget}/${total}.`);
    }
}
type Read = (file: string, limit: number) => Promise<Uint8Array>;
const resortPoll = z.object({
    poll: z.enum(['accepted', 'rejected', 'cached']), status: z.enum(Object.keys(statusLabels)).optional(),
    failure: z.string().max(60).optional(), reason: z.string().max(60).optional(),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(),
    counts: z.object({ lifts: reportedCountSchema.optional(), trails: reportedCountSchema.optional() }).optional(),
});
export const coverageDiagnostics = z.object({
    publishedAt: isoTime, run: z.object({ byArea: z.record(skiId, z.object({ resort: resortPoll.optional() })) }),
});
type ResortPoll = z.infer<typeof resortPoll>;
type Run = z.infer<typeof coverageDiagnostics>;
type Sample = {
    areaId: string; pass: string; zone: string; hour: number; asOf: string; publishedAt?: string; lagMinutes?: number;
    status: ResortReport['status']; state: ReturnType<typeof reportFreshness> | 'gap' | 'failed' | 'unconfigured';
    poll?: ResortPoll['poll']; failure?: string; reason?: string; lastAcceptedAt?: string; lastVerifiedDay?: string;
    lastVerifiedCounts?: ResortPoll['counts'];
    reportedAt?: string; reportedOn?: string; lifts?: ResortReport['lifts']; trails?: ResortReport['trails'];
    snowReportedAt?: string; namedTerrain?: number;
};

export function cutoff(day: string, hour: number, zone: string) {
    const wall = `${day}T${String(hour).padStart(2, '0')}:00`;
    const time = drivingLocalTime(wall, skiTimeZone(zone, Date.parse(day)));
    if (!time) throw Error(`No unique local time for ${wall} in ${zone}`);
    return Date.parse(time);
}

export function latestCompletedDay(now: number) {
    const zone = 'America/Los_Angeles';
    const day = localSkiDate(now, zone);
    return now >= cutoff(day, 17, zone) ? day : new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
}

async function verified(read: Read, file: string, limit: number) {
    const bytes = await read(file, limit);
    if (!bytes || bytes.length > limit) throw Error(`Missing or oversized ${file}`);
    if (file !== 'manifest.json' && digest(Buffer.from(bytes)) !== conditionsFileDigest(file)) throw Error(`Invalid checksum for ${file}`);
    return decodeConditionsJson(bytes);
}

async function publications(read: Read, earliest: number, historyStart: number) {
    const manifests: ConditionsManifest[] = [];
    let file: string | undefined = 'manifest.json';
    while (file) {
        if (manifests.length >= replayLimit) throw Error('Coverage date exceeds the eight-day replay limit');
        const manifest: ConditionsManifest = conditionsManifestSchema.parse(await verified(read, file, maxConditionsManifestBytes));
        const previous = manifests.at(-1);
        if (previous && Date.parse(previous.updatedAt) <= Date.parse(manifest.updatedAt)) throw Error('Non-decreasing manifest history');
        manifests.push(manifest);
        // Polls before the first window can explain a retained or withdrawn status.
        // Older diagnostics must never make an otherwise valid bounded replay fail.
        if (Date.parse(manifest.updatedAt) <= historyStart ||
            (manifests.length === replayLimit && Date.parse(manifest.updatedAt) <= earliest)) break;
        file = manifest.previousManifest;
    }
    return manifests;
}

export async function dailyCoverage(day: string, read: Read, now = Date.now(), runs: Run[] = []) {
    z.iso.date().parse(day);
    const targets = coverageHours.flatMap(hour => Object.entries(priorityResorts).flatMap(([pass, ids]) => ids.map(areaId => {
        const zone = zones.get(areaId);
        if (!zone) throw Error(`Missing priority resort or zone for ${areaId}`);
        return { areaId, pass, zone, hour, instant: cutoff(day, hour, zone) };
    })));
    if (targets.some(target => target.instant > now)) throw Error('Local reporting windows are not complete');
    const earliest = Math.min(...targets.map(target => target.instant));
    const historyStart = runs.reduce((time, run) => Math.min(time, Date.parse(run.publishedAt)), earliest);
    const manifests = await publications(read, earliest, historyStart);
    const archive = new Map<string, { generatedAt: string; rows: Map<string, ResortReport> }>();
    const byTime = new Map(runs.map(data => [data.publishedAt, data.run.byArea]));
    const samples: Sample[] = [];
    for (const { areaId, pass, zone, hour, instant } of targets) {
        const manifest = manifests.find(row => Date.parse(row.updatedAt) <= instant);
        const publishedAt = manifest?.updatedAt;
        const age = publishedAt ? (instant - Date.parse(publishedAt)) / minute : Infinity;
        const gap = !manifest?.reports || age > 180;
        let report: ResortReport | undefined;
        if (!gap && manifest?.reports) {
            const file = manifest.reports;
            let snapshot = archive.get(file);
            if (!snapshot) {
                const data = reportSnapshotSchema.parse(await verified(read, file, maxConditionsSnapshotBytes));
                snapshot = { generatedAt: data.generatedAt, rows: new Map(data.reports.map(row => [row.areaId, row])) };
                archive.set(file, snapshot);
            }
            if (Date.parse(snapshot.generatedAt) > Date.parse(manifest.updatedAt)) throw Error('Reports newer than manifest');
            report = snapshot.rows.get(areaId);
        }
        // Join only the diagnostics for this exact publication. A retained report can still be current after a failed poll.
        const diagnostics = !gap && publishedAt ? byTime.get(publishedAt) : undefined;
        const poll = diagnostics?.[areaId]?.resort;
        const configured = diagnostics ? Boolean(poll) : summaries.has(areaId);
        const status = skiDayStatus(report, instant, zone);
        const state = gap ? 'gap' : status !== 'unknown' ? 'current' : poll?.poll === 'rejected' ? 'failed'
            : !configured ? 'unconfigured' : reportFreshness(report, instant);
        const history = manifests.filter(entry => Date.parse(entry.updatedAt) <= instant)
            .map(entry => ({ time: entry.updatedAt, result: byTime.get(entry.updatedAt)?.[areaId]?.resort }));
        const lastAcceptedAt = history.find(entry => entry.result?.poll === 'accepted')?.time;
        const lastVerified = history.find(entry => entry.result?.status && entry.result.status !== 'unknown')?.result;
        const confirmation = status !== 'unknown' ? report : lastVerified;
        const lastVerifiedDay = confirmation?.reportedAt ? localSkiDate(Date.parse(confirmation.reportedAt), zone) : confirmation?.reportedOn;
        const lastVerifiedCounts = status !== 'unknown' && report
            ? { lifts: report.lifts, trails: report.trails } : lastVerified?.counts;
        samples.push({ areaId, pass, zone, hour, asOf: new Date(instant).toISOString(), publishedAt,
            lagMinutes: Number.isFinite(age) ? Math.round(age) : undefined, status, state, poll: poll?.poll, failure: poll?.failure,
            reason: poll?.reason, lastAcceptedAt, lastVerifiedDay, lastVerifiedCounts,
            reportedAt: report?.reportedAt, reportedOn: report?.reportedOn,
            lifts: report?.lifts, trails: report?.trails, snowReportedAt: report?.snowReportedAt, namedTerrain: report?.terrain?.items.length });
    }
    const windows = coverageHours.map(hour => {
        const rows = samples.filter(row => row.hour === hour);
        const current = rows.filter(row => row.status !== 'unknown');
        const skiing = current.filter(row => isSkiingStatus(row.status)).length;
        const matched = rows.filter(row => row.poll && row.poll !== 'cached');
        return { hour, total: rows.length, current: current.length, skiing, closed: current.length - skiing,
            gaps: rows.filter(row => row.state === 'gap').length, matchedPolls: matched.length,
            failedPolls: matched.length ? matched.filter(row => row.poll === 'rejected').length : null,
            byPass: Object.fromEntries(Object.keys(priorityResorts).map(pass => [pass, current.filter(row => row.pass === pass).length])) };
    });
    const changes = priorityIds.flatMap(areaId => {
        const [morning, midday, evening] = samples.filter(row => row.areaId === areaId);
        if (midday.state === 'gap') return [];
        const late = midday.status === 'unknown' && evening.status !== 'unknown';
        const withdrawn = (morning.status !== 'unknown' && midday.status === 'unknown') ||
            (midday.status !== 'unknown' && evening.state !== 'gap' && evening.status === 'unknown');
        return late || withdrawn ? [{ areaId, late, withdrawn }] : [];
    });
    return { day, target: middayTarget, hostedConfigured, windows, changes, samples };
}
