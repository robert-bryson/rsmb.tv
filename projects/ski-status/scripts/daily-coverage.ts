import { z } from 'zod';
import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { hostedRows, isPersonalProvider } from '../../../shared/skiHostedReport.ts';
import {
    conditionsFileDigest, conditionsManifestSchema, isSkiingStatus, liftService, recentLiftEvidence, reportedCountSchema, reportSnapshotSchema, skiDayStatus, statusLabels,
    type ConditionsManifest, type ResortReport,
} from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import { nordicEvidence, reportFreshness } from './conditions-diagnostics.ts';
import { partnerProvider } from './regional-reports.ts';
import { digest } from './conditions-publication.ts';
import { sourceProvenance } from './provider-dependency.ts';
import { catalogWindow, coverageAreas, coverageById, coverageHours, cutoff, hostedConfigured, middayTarget, priorityIds, priorityResorts } from './coverage-registry.ts';
export { coverageHours, cutoff, hostedConfigured, latestCompletedDay, middayTarget, priorityIds, priorityResorts } from './coverage-registry.ts';

const minute = 60_000;
const replayLimit = 8 * (288 + 16);

export function warnCoverage(day: string, confirmed: number, configured = hostedConfigured) {
    const total = priorityIds.length;
    if (confirmed < middayTarget) {
        console.warn(`::warning::On ${day} at 11 a.m. local time, ${confirmed}/${total} resorts had a current status. Target ${middayTarget}/${total}.`);
    }
    if (configured < middayTarget) {
        console.warn(`::warning::Only ${configured}/${total} priority resorts have a hosted source. The target is ${middayTarget}/${total}.`);
    }
}
type Read = (file: string, limit: number) => Promise<Uint8Array>;
const resortPoll = z.object({
    nordic: nordicEvidence.optional(),
    provider: z.string().optional(), poll: z.enum(['accepted', 'rejected', 'cached']), status: z.enum(Object.keys(statusLabels)).optional(),
    failure: z.string().max(60).optional(), reason: z.string().max(60).optional(),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(),
    counts: z.object({ lifts: reportedCountSchema.optional(), trails: reportedCountSchema.optional() }).optional(),
});
export const coverageDiagnostics = z.object({
    publishedAt: isoTime,
    run: z.object({ checkedAt: isoTime.optional(), byArea: z.record(skiId, z.object({ resort: resortPoll.optional() })) }),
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

export async function dailyCoverage(day: string, read: Read, now = Date.now(), runs: Run[] = [], scope: 'hosted' | 'personal' = 'hosted') {
    z.iso.date().parse(day);
    const instants = new Set(coverageHours.flatMap(hour => coverageAreas.map(area => cutoff(day, hour, area.zone))));
    if (Math.max(...instants) > now) throw Error('Local reporting windows are not complete');
    const earliest = Math.min(...instants);
    // An idle tick can return the last manifest. Its later poll did not produce that publication.
    const published = runs.filter(({ publishedAt, run }) => !run.checkedAt || Date.parse(run.checkedAt) <= Date.parse(publishedAt));
    const historyStart = published.reduce((time, run) => Math.min(time, Date.parse(run.publishedAt)), earliest);
    const manifests = await publications(read, earliest, historyStart);
    const archive = new Map<string, { generatedAt: string; rows: Map<string, ResortReport> }>();
    const byTime = new Map(published.map(data => [data.publishedAt, data.run.byArea]));
    function resortPollAt(time: string, areaId: string) {
        const poll = byTime.get(time)?.[areaId]?.resort;
        if (scope === 'hosted' && (isLinkOnlyReport({ areaId }) || isPersonalProvider(poll?.provider))) return;
        return poll;
    }
    const samples: Sample[] = [];
    const views = new Map<number, { manifest?: ConditionsManifest; gap: boolean; reports?: Map<string, ResortReport> }>();
    for (const instant of instants) {
        const manifest = manifests.find(row => Date.parse(row.updatedAt) <= instant);
        const publishedAt = manifest?.updatedAt;
        const age = publishedAt ? (instant - Date.parse(publishedAt)) / minute : Infinity;
        const gap = !manifest?.reports || age > 180;
        let reports: Map<string, ResortReport> | undefined;
        if (!gap && manifest?.reports) {
            const file = manifest.reports;
            let snapshot = archive.get(file);
            if (!snapshot) {
                const data = reportSnapshotSchema.parse(await verified(read, file, maxConditionsSnapshotBytes));
                const rows = scope === 'hosted' ? hostedRows(data.reports) : data.reports;
                snapshot = { generatedAt: data.generatedAt, rows: new Map(rows.map(row => [row.areaId, row])) };
                archive.set(file, snapshot);
            }
            if (Date.parse(snapshot.generatedAt) > Date.parse(manifest.updatedAt)) throw Error('Reports newer than manifest');
            reports = snapshot.rows;
        }
        views.set(instant, { manifest, gap, reports });
    }
    const catalog = coverageHours.map(hour => catalogWindow(day, hour, (areaId, instant) => {
        const { pass, zone, [scope]: providers } = coverageById.get(areaId)!;
        const { manifest, gap, reports } = views.get(instant)!;
        const publishedAt = manifest?.updatedAt;
        const report = reports?.get(areaId);
        const age = publishedAt ? (instant - Date.parse(publishedAt)) / minute : Infinity;
        // Join only the diagnostics for this exact publication. A retained report can still be current after a failed poll.
        const poll = !gap && publishedAt ? resortPollAt(publishedAt, areaId) : undefined;
        // The read-only monitor has no partner credentials. Its evidence comes from the publication.
        const configured = !!providers.length || poll?.provider === partnerProvider || report?.source.name === partnerProvider;
        const status = skiDayStatus(report, instant, zone);
        const state = gap ? 'gap' : status !== 'unknown' ? 'current' : poll?.poll === 'rejected' ? 'failed'
            : !configured ? 'unconfigured' : reportFreshness(report, instant);
        const evidence = { state, status, configured, ...sourceProvenance(areaId, poll?.provider, report?.source.name),
            nordic: poll?.nordic, provider: report?.source.name ?? poll?.provider,
            poll: poll?.poll, failure: poll?.failure, reportedAt: report?.reportedAt, reportedOn: report?.reportedOn,
            liftObservedAt: report && recentLiftEvidence(report, instant)?.latest, recentOpen: report && liftService(report, instant)?.recentOpen };
        if (!pass) return evidence;
        const history = manifests.filter(entry => Date.parse(entry.updatedAt) <= instant)
            .map(entry => ({ time: entry.updatedAt, result: resortPollAt(entry.updatedAt, areaId) }));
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
        return evidence;
    }));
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
        const rows = samples.filter(row => row.areaId === areaId);
        let late = false;
        let withdrawn = false;
        for (let i = 1; i < rows.length; i++) {
            const before = rows[i - 1];
            const after = rows[i];
            if (before.state === 'gap' || after.state === 'gap') continue;
            late ||= before.status === 'unknown' && after.status !== 'unknown';
            withdrawn ||= before.status !== 'unknown' && after.status === 'unknown';
        }
        return late || withdrawn ? [{ areaId, late, withdrawn }] : [];
    });
    const configured = scope === 'hosted'
        ? catalog.find(window => window.hour === 11)!.rows.filter(row => row.pass && row.configured).length
        : hostedConfigured;
    return { day, scope, target: middayTarget, hostedConfigured: configured, windows, changes, samples, catalog };
}
