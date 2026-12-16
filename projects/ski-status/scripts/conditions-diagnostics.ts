import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import {
    currentTerrainItem, isCurrentForecast, liftService, reportAgeLabel, skiDayStatus,
    type BaseForecast, type ResortReport, type ResortStatus,
} from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';

export type Poll = 'accepted' | 'rejected';
type Channel = 'resort' | 'station' | 'snow' | 'terrain' | 'forecast' | 'summit';
type Freshness = 'current' | 'stale' | 'undated' | 'missing' | 'inconclusive';
type Diagnostic = {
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
    lastConfirmed?: Pick<ResortReport, 'status' | 'reportedAt' | 'reportedOn' | 'retrievedAt' | 'lifts' | 'trails'>;
    reason?: string;
    lifts?: ReturnType<typeof liftService>;
    validUntil?: string;
    location?: string;
};

export type AreaDiagnostics = Partial<Record<Channel, Diagnostic>>;
const zones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));

type ResponseProblem = 'access denied page' | 'missing terrain data' | 'missing snow data' | 'weather URL mismatch'
    | 'ambiguous snow data' | 'ambiguous terrain data' | 'terrain schema' | 'snow schema' | 'wrong resort' | 'empty terrain';

export class ProviderResponseError extends Error {
    constructor(problem: ResponseProblem, body?: string) {
        super(body === undefined ? problem : `${problem} (${new TextEncoder().encode(body).byteLength} bytes)`);
    }
}

// Error messages can contain full request URLs, upstream HTML or arbitrary JSON.
export function failureCode(error: unknown) {
    if (error instanceof ProviderResponseError) return error.message;
    const message = error instanceof Error ? error.message : '';
    const status = /\bHTTP ([45]\d\d)\b/.exec(message);
    if (status) return `HTTP ${status[1]}`;
    if (/timeout|abort/i.test(`${error instanceof Error ? error.name : ''} ${message}`)) return 'timeout';
    if (/fetch failed|network|ECONN/i.test(message)) return 'network';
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

export function resortEvidence(report: ResortReport | undefined, prior: ResortReport | undefined, now: number) {
    const status = skiDayStatus(report, now);
    const freshness = reportFreshness(report, now);
    const lifts = report && liftService(report, now);
    const reason = freshness !== 'inconclusive' ? undefined : lifts?.scheduled && !lifts.open ? 'scheduled only'
        : lifts?.held && !lifts.open ? 'on hold' : report?.lifts?.open === 0 ? 'no confirmed lift service' : 'unverified operation';
    const sameClockConflict = Boolean(report?.reportedAt && prior?.reportedAt && report.source.url === prior.source.url &&
        Date.parse(report.reportedAt) === Date.parse(prior.reportedAt) &&
        (report.lifts?.open !== prior.lifts?.open || report.trails?.open !== prior.trails?.open));
    const lastConfirmed = prior && (sameClockConflict || status === 'unknown') && skiDayStatus(prior, now) !== 'unknown'
        ? { status: prior.status, reportedAt: prior.reportedAt, reportedOn: prior.reportedOn,
            retrievedAt: prior.retrievedAt, lifts: prior.lifts, trails: prior.trails } : undefined;
    return { status, freshness, reason, lifts, sameClockConflict, lastConfirmed,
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
