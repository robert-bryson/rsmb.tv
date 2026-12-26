import { z } from 'zod';
import { decisionTime } from '../../../shared/skiReportOrigin.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import {
    currentTerrainItem, isCurrentForecast, liftService, reportAgeLabel, skiDayStatus,
    type BaseForecast, type ResortReport, type ResortStatus,
} from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';

type PollResult = { poll: 'accepted'; failure?: never } | { poll: 'rejected'; failure: string };
export type Poll = PollResult['poll'];
type PagePoll = PollResult | { poll: 'cached'; failure?: never };
export type TerrainPolls = { terrain: PagePoll } & (
    { summary?: PollResult; snow?: never } | { snow: PagePoll; summary?: never }
);

export function pollResult(result: PromiseSettledResult<unknown>): PollResult {
    return result.status === 'fulfilled' ? { poll: 'accepted' } : { poll: 'rejected', failure: failureCode(result.reason) };
}

type Channel = 'resort' | 'operator' | 'regional' | 'station' | 'snow' | 'terrain' | 'forecast' | 'summit';
type Freshness = 'current' | 'stale' | 'undated' | 'missing' | 'inconclusive';
export const nordicEvidence = z.object({
    period: z.enum(['morning', 'afternoon']).optional(),
    openKm: z.number().nonnegative().optional(), openPercent: z.number().min(0).max(100).optional(),
    trackedKm: z.number().nonnegative(), skateKm: z.number().nonnegative(), groomedLast24h: z.boolean().optional(),
});
export type NordicEvidence = z.infer<typeof nordicEvidence>;
type Diagnostic = {
    nordic?: NordicEvidence;
    provider: string;
    poll: Poll | 'cached';
    failure?: string;
    retained: boolean;
    freshness: Freshness;
    retrievedAt?: string;
    reportedAt?: string;
    reportedOn?: string;
    status?: ResortStatus;
    sameClockConflict?: boolean;
    counts?: Pick<ResortReport, 'lifts' | 'trails'>;
    lastConfirmed?: Pick<ResortReport, 'status' | 'reportedAt' | 'reportedOn' | 'retrievedAt' | 'lifts' | 'trails'>;
    reason?: string;
    lifts?: ReturnType<typeof liftService>;
    validUntil?: string;
    location?: string;
};

export type AreaDiagnostics = Partial<Record<Channel, Diagnostic>>;
export const deferredRequest = 'Provider request deferred';
export const suspendedRequest = 'Provider access suspended';
const zones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));

type ResponseProblem = 'access denied page' | 'missing terrain data' | 'missing snow data' | 'weather URL mismatch'
    | 'missing regional table' | 'wrong region' | 'duplicate resort' | 'missing resort' | 'inconsistent regional status'
    | 'ambiguous snow data' | 'ambiguous terrain data' | 'terrain schema' | 'snow schema' | 'wrong resort' | 'empty terrain';

export class ProviderResponseError extends Error {
    readonly problem: ResponseProblem;
    constructor(problem: ResponseProblem, body?: string) {
        super(body === undefined ? problem : `${problem} (${new TextEncoder().encode(body).byteLength} bytes)`);
        this.problem = problem;
    }
}

// Error messages can contain full request URLs, upstream HTML or arbitrary JSON.
export function failureCode(error: unknown) {
    if (error instanceof ProviderResponseError) return error.message;
    if (error instanceof z.ZodError) {
        // Only report field names and array indices. Messages can contain upstream values.
        const path = error.issues[0]?.path;
        if (!path?.length || !path.every(key => typeof key === 'number' ||
            (typeof key === 'string' && /^[a-z][a-z0-9_]*$/i.test(key)))) return 'invalid response';
        return `invalid field ${path.join('.')}`.slice(0, 60);
    }
    const message = error instanceof Error ? error.message : '';
    if (message === suspendedRequest || message === deferredRequest) return message;
    const status = /\bHTTP ([45]\d\d)\b/.exec(message);
    if (status) return `HTTP ${status[1]}`;
    if (/timeout|abort/i.test(`${error instanceof Error ? error.name : ''} ${message}`)) return 'timeout';
    if (/fetch failed|network|ECONN|body was interrupted/i.test(message)) return 'network';
    if (/response is empty/i.test(message)) return 'empty response';
    if (/size limit/i.test(message)) return 'too large';
    if (/future|report time|report date|clock|offset/i.test(message)) return 'invalid time';
    if (error instanceof SyntaxError) return 'malformed response';
    return 'invalid response';
}

export function reportFreshness(report: ResortReport | undefined, now: number): Freshness {
    if (!report) return 'missing';
    const age = reportAgeLabel(report, now);
    if (age) return age === 'stale' ? 'stale' : 'undated';
    return skiDayStatus(report, now) === 'unknown' ? 'inconclusive' : 'current';
}

export function resortEvidence(report: ResortReport | undefined, prior: ResortReport | undefined, incoming: ResortReport | undefined,
    now: number, key: string, disputedAt?: Record<string, number>) {
    const status = skiDayStatus(report, now);
    const freshness = reportFreshness(report, now);
    const lifts = report && liftService(report, now);
    const reason = freshness !== 'inconclusive' ? undefined : lifts?.scheduled && !lifts.open ? 'scheduled only'
        : lifts?.held && !lifts.open ? 'on hold' : report?.lifts?.open === 0 ? 'no confirmed lift service' : 'unverified operation';
    // Retention can hide a contradiction if we compare the published row with itself.
    const incomingTime = decisionTime(incoming);
    const previousTime = decisionTime(prior);
    const correction = Boolean(incoming && prior && incomingTime && previousTime && incoming.source.url === prior.source.url &&
        Date.parse(incomingTime) === Date.parse(previousTime) &&
        (incoming.status !== prior.status || (['lifts', 'trails', 'acres'] as const).some(field =>
            incoming[field]?.open !== prior[field]?.open || incoming[field]?.total !== prior[field]?.total)));
    // A cache hit, failed poll or identical replay cannot settle a disputed clock.
    const time = decisionTime(report);
    const clock = time && Date.parse(time);
    const sameClockConflict = correction || Boolean(typeof clock === 'number' && disputedAt?.[key] === clock &&
        prior?.source.url === report?.source.url);
    if (disputedAt && report) {
        if (sameClockConflict && typeof clock === 'number') disputedAt[key] = clock;
        else delete disputedAt[key];
    }
    const lastConfirmed = prior && (sameClockConflict || status === 'unknown') && skiDayStatus(prior, now) !== 'unknown'
        ? { status: prior.status, reportedAt: prior.reportedAt, reportedOn: prior.reportedOn,
            retrievedAt: prior.retrievedAt, lifts: prior.lifts, trails: prior.trails } : undefined;
    const counts = report && status !== 'unknown' ? { lifts: report.lifts, trails: report.trails } : undefined;
    return { status, freshness, reason, lifts, counts, sameClockConflict, lastConfirmed,
        reportedAt: report?.reportedAt, reportedOn: report?.reportedOn, retrievedAt: report?.retrievedAt };
}

export function terrainEvidence(report: ResortReport | undefined, now: number): Pick<Diagnostic, 'freshness' | 'retrievedAt'> {
    const items = report?.terrain?.items;
    if (!report || !items) return { freshness: 'missing' };
    const current = items.filter(item => currentTerrainItem(item, report, now));
    const freshness = current.some(item => item.status !== 'unknown') ? 'current' :
        current.length ? 'inconclusive' : items.some(item => item.updatedAt) ? 'stale' : 'undated';
    return { freshness, retrievedAt: report.terrain?.retrievedAt ?? report.retrievedAt };
}

export function snowEvidence(areaId: string, reportedAt: string | undefined, retrievedAt: string | undefined, now: number):
    Pick<Diagnostic, 'freshness' | 'reportedAt' | 'retrievedAt'> {
    const zone = zones.get(areaId);
    if (!reportedAt) return { freshness: 'missing' };
    const freshness = zone && Date.parse(reportedAt) <= now && localSkiDate(Date.parse(reportedAt), zone) === localSkiDate(now, zone)
        ? 'current' : 'stale';
    return { freshness, reportedAt, retrievedAt };
}

export function forecastEvidence(row: BaseForecast | undefined, now: number): Pick<Diagnostic, 'freshness' | 'retrievedAt' | 'validUntil' | 'location'> {
    return { freshness: !row ? 'missing' : isCurrentForecast(row, now) ? 'current' : 'stale',
        retrievedAt: row?.retrievedAt, validUntil: row?.endsAt, location: row?.location };
}
