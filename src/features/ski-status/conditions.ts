import { z } from 'zod';
import { forecastLevel } from '../../../shared/skiConditionsScope';
import { decisionTime, reportOrigin } from '../../../shared/skiReportOrigin';
import { hasOpenLiftAndTrail, inventoryCounts } from '../../../shared/skiInventory';
import { skiTimeZone } from '../../../shared/skiTimeZone';
import { skiAreas, skiingSuspension, type SkiArea } from './catalog';
import { localSkiDate } from './localSkiDate';
import { httpsUrl, isoTime, sha256, skiId } from './schemas';

const source = z.strictObject({ name: z.string().min(1), url: httpsUrl, license: httpsUrl.optional(), exportable: z.boolean() })
    .refine(({ exportable, license }) => !exportable || license, 'Exportable data needs a license');
const amount = z.number().nonnegative();
const count = z.int().nonnegative();
const percentage = amount.max(100);
const range = z.tuple([amount, amount]).refine(([min, max]) => min <= max);
const depth = z.union([amount, range]);
const opening = <T extends typeof amount | typeof count>(value: T) => z.strictObject({ open: value.optional(), total: value.optional() })
    .refine(({ open, total }) => open !== undefined || total !== undefined)
    .refine(({ open, total }) => open === undefined || total === undefined || open <= total);

export const reportedCountSchema = opening(count);

export const statusLabels = {
    open: 'Open', limited: 'Limited', 'temporarily-closed': 'Temporarily closed',
    'season-closed': 'Season closed', unknown: 'Unknown',
} as const;

const terrainItem = z.strictObject({
    id: z.string().min(1), name: z.string().trim().min(1), kind: z.enum(['lift', 'trail']),
    status: z.enum(['open', 'closed', 'on-hold', 'scheduled', 'unknown']),
    updatedAt: isoTime.optional(), area: z.string().trim().min(1).optional(),
    liftType: z.string().trim().min(1).optional(), difficulty: z.string().trim().min(1).optional(),
    groomed: z.boolean().optional(), snowmaking: z.boolean().optional(),
});
const terrainReport = z.strictObject({
    source: source.optional(),
    retrievedAt: isoTime.optional(),
    items: z.array(terrainItem).min(1).refine(items => new Set(items.map(({ id }) => id)).size === items.length, 'Use unique terrain IDs'),
});
const nordicAreas = new Set(skiAreas.filter(area => area.skiing === 'cross-country').map(area => area.id));
const suspendedAreas = new Set(skiAreas.filter(skiingSuspension).map(area => area.id));
const areaTimeZones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));

const snowDepthFields = {
    baseCm: depth.optional(), overnightCm: depth.optional(), snow24HoursCm: depth.optional(), snow48HoursCm: depth.optional(),
    snow72HoursCm: depth.optional(), snow7DaysCm: depth.optional(), seasonTotalCm: depth.optional(),
};
const snowDepthKeys = Object.keys(snowDepthFields) as (keyof typeof snowDepthFields)[];

export function hasSnowDepth(reading: Partial<Record<keyof typeof snowDepthFields, z.infer<typeof depth>>>) {
    return snowDepthKeys.some(field => reading[field] !== undefined);
}

const snowLocation = z.strictObject({
    location: z.string().trim().min(1), surface: z.string().trim().min(1).optional(),
    observedAt: isoTime.optional(), source: source.optional(), retrievedAt: isoTime.optional(),
    ...snowDepthFields,
}).refine(({ observedAt, source, retrievedAt, surface, ...readings }) =>
    (surface !== undefined || hasSnowDepth(readings)) &&
    (source ? Boolean(observedAt && retrievedAt && Date.parse(observedAt) <= Date.parse(retrievedAt)) : !retrievedAt));

const operatorForecastDay = z.strictObject({
    date: z.iso.date(), highC: z.number().optional(), lowC: z.number().optional(), description: z.string().trim().min(1).optional(),
}).refine(({ highC, lowC, description }) => (highC !== undefined || lowC !== undefined || description !== undefined)
    && (highC === undefined || lowC === undefined || highC >= lowC));

export const datedDecision = z.object({
    status: z.enum(Object.keys(statusLabels) as (keyof typeof statusLabels)[]),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(), validThrough: isoTime.optional(),
    freshHours: z.number().positive().max(168).optional(),
});

const operationSchema = z.strictObject({
    ...datedDecision.shape,
    areaId: skiId, source, retrievedAt: isoTime, feedUpdatedAt: isoTime.optional(),
    lifts: reportedCountSchema.optional(), trails: reportedCountSchema.optional(), acres: opening(amount).optional(),
    baseCm: depth.optional(), snowfallCm: depth.optional(), snowfallHours: z.number().positive().optional(),
    snowfallOn: z.iso.date().optional(), snowReportedOn: z.iso.date().optional(), snowReportedAt: isoTime.optional(),
    snowLocation: z.string().min(1).optional(), snowfallLocation: z.string().min(1).optional(), nightOpen: z.boolean().optional(),
    snowByLocation: z.array(snowLocation).min(1).refine(rows => new Set(rows.map(row => row.location)).size === rows.length).optional(),
    forecastDays: z.array(operatorForecastDay).min(1).refine(rows =>
        rows.every(({ date }, index) => index === 0 || date > rows[index - 1].date)).optional(),
    temperature: z.strictObject({ valueC: z.number(), measuredAt: isoTime, location: z.string().min(1) }).optional(),
    opensOn: z.iso.date().optional(), closedOn: z.iso.date().optional(), hours: z.string().min(1).optional(),
    terrain: terrainReport.optional(),
}).refine(({ reportedAt, feedUpdatedAt, snowReportedAt, snowByLocation, retrievedAt }) =>
    [reportedAt, feedUpdatedAt, snowReportedAt, ...(snowByLocation ?? []).filter(row => !row.source).map(row => row.observedAt)]
        .every(time => !time || Date.parse(time) <= Date.parse(retrievedAt)))
    .refine(({ areaId, reportedAt, reportedOn, snowReportedAt, snowReportedOn }) => {
        const timeZone = areaTimeZones.get(areaId);
        return !timeZone || [[reportedAt, reportedOn], [snowReportedAt, snowReportedOn]].every(([time, date]) =>
            !time || !date || localSkiDate(Date.parse(time), timeZone) === date);
    }, 'Use a report date that matches its timestamp in the resort time zone')
    .refine(({ areaId, validThrough, reportedAt, reportedOn, retrievedAt }) => {
        if (!validThrough) return true;
        const deadline = Date.parse(validThrough);
        if (reportedAt) return Date.parse(reportedAt) <= deadline;
        const retrieved = Date.parse(retrievedAt);
        if (!reportedOn || !(retrieved <= deadline)) return false;
        const timeZone = areaTimeZones.get(areaId);
        if (timeZone) return [retrieved, deadline].every(instant => localSkiDate(instant, timeZone) === reportedOn);
        if (reportedOn !== validThrough.slice(0, 10)) return false;
        const offset = validThrough.endsWith('Z') ? 'Z' : validThrough.slice(-6);
        return Date.parse(`${reportedOn}T00:00:00${offset}`) <= retrieved;
    }, 'Use a known report time or a matching local ski day')
    .refine(({ terrain, retrievedAt }) => !terrain?.items.some(item =>
        item.updatedAt && Date.parse(item.updatedAt) > Date.parse(terrain.retrievedAt ?? retrievedAt)))
    .refine(({ temperature, retrievedAt }) => !temperature || Date.parse(temperature.measuredAt) <= Date.parse(retrievedAt))
    .refine(({ snowfallCm, snowfallHours, snowfallOn }) =>
        (snowfallCm !== undefined) === (snowfallHours !== undefined || snowfallOn !== undefined));

const modelForecastFields = {
    snowfallCm: amount.optional(), precipitationPct: percentage.optional(), maxWindKph: amount.optional(),
    maxGustKph: amount.optional(), maxFreezingLevelM: z.number().optional(),
};
const modelForecastDay = z.strictObject({
    date: z.iso.date(), hours: z.int().min(1).max(25), highC: z.number().optional(), lowC: z.number().optional(),
    ...modelForecastFields,
}).refine(({ highC, lowC }) => highC === undefined || lowC === undefined || highC >= lowC);

const forecastSchema = z.strictObject({
    areaId: skiId, source, retrievedAt: isoTime, issuedAt: isoTime.optional(),
    startsAt: isoTime, endsAt: isoTime, location: z.string().min(1), elevationM: z.number().optional(),
    temperatureC: z.number().optional(), ...modelForecastFields,
    days: z.array(modelForecastDay).min(1).max(5).refine(days =>
        days.every(({ date }, index) => index === 0 || date > days[index - 1].date)).optional(),
    description: z.string().min(1).optional(),
}).refine(({ startsAt, endsAt, issuedAt, retrievedAt }) => Date.parse(startsAt) < Date.parse(endsAt) &&
    Date.parse(retrievedAt) < Date.parse(endsAt) &&
    (!issuedAt || Date.parse(issuedAt) <= Date.parse(retrievedAt)))
    .refine(({ temperatureC, snowfallCm, precipitationPct, description }) =>
        temperatureC !== undefined || snowfallCm !== undefined || precipitationPct !== undefined || description !== undefined);

function uniqueAreas<T extends { areaId: string }>(rows: T[]) {
    return new Set(rows.map(row => row.areaId)).size === rows.length;
}

// Apply the same catalog decision to outgoing snapshots and previously published bulletins.
// Keep snow and weather independent of the suspended ski operation.
export function catalogReport(row: ResortReport): ResortReport {
    const status = dailyStatus(row);
    if (!suspendedAreas.has(row.areaId)) return status === row.status ? row : { ...row, status };
    return { ...row, status, lifts: undefined, trails: undefined,
        acres: undefined, terrain: undefined, nightOpen: undefined, hours: undefined, opensOn: undefined };
}

export const reportSnapshotSchema = z.strictObject({
    version: z.literal(1), generatedAt: isoTime, reports: z.array(operationSchema).refine(uniqueAreas),
}).refine(({ generatedAt, reports }) => reports.every(report =>
    [report.retrievedAt, report.terrain?.retrievedAt, ...(report.snowByLocation ?? []).map(row => row.retrievedAt)]
        .every(time => !time || Date.parse(time) <= Date.parse(generatedAt))),
    'Report retrieval must precede snapshot publication');
export const forecastSnapshotSchema = z.strictObject({
    version: z.literal(1), generatedAt: isoTime, forecasts: z.array(forecastSchema).refine(uniqueAreas),
    summits: z.array(forecastSchema).refine(uniqueAreas).optional(),
}).refine(({ generatedAt, forecasts, summits }) => [forecasts, summits ?? []].every(rows =>
    rows.every(forecast => Date.parse(forecast.retrievedAt) <= Date.parse(generatedAt))),
    'Forecast retrieval must precede snapshot publication');

export const conditionsManifestSchema = z.strictObject({
    version: z.literal(1), updatedAt: isoTime, catalogRevision: sha256,
    reports: z.string().regex(/^reports-[a-f0-9]{64}\.json$/).optional(),
    forecasts: z.string().regex(/^forecasts-[a-f0-9]{64}\.json$/).optional(),
    previousManifest: z.string().regex(/^manifest-[a-f0-9]{64}\.json$/).optional(),
    coverage: z.strictObject({
        areas: count, reports: count, recentReports: count, reportAgesHours: z.record(skiId, amount),
        reportFields: z.record(z.string(), count), forecasts: count, summitForecasts: count.optional(),
    }).optional(),
}).refine(({ reports, forecasts }) => reports !== undefined || forecasts !== undefined, 'Include at least one conditions snapshot');

export type ResortReport = z.infer<typeof operationSchema>;
export type BaseForecast = z.infer<typeof forecastSchema>;
export type ReportSnapshot = z.infer<typeof reportSnapshotSchema>;
export type ForecastSnapshot = z.infer<typeof forecastSnapshotSchema>;
export type ConditionsManifest = z.infer<typeof conditionsManifestSchema>;
export type Conditions = {
    reports: ReadonlyMap<string, ResortReport>;
    forecasts: ReadonlyMap<string, BaseForecast>;
    summitForecasts?: ReadonlyMap<string, BaseForecast>;
    now: number;
};
export type ResortStatus = ResortReport['status'];
type ReportClock = Pick<ResortReport, 'areaId' | 'reportedAt' | 'reportedOn' | 'retrievedAt' | 'freshHours' | 'validThrough'>;

export function conditionsFileDigest(file: string) {
    return /-([a-f0-9]{64})\.json$/.exec(file)?.[1];
}

const hour = 3_600_000;
const freshHours = 24;

export const statusFilterLabels = { open: 'Open for skiing', closed: 'Closed', unknown: 'Status unknown' } as const;
export type StatusFilter = keyof typeof statusFilterLabels;

export function readStatusFilter(value: string | null): StatusFilter | undefined {
    return value === 'open' || value === 'closed' || value === 'unknown' ? value : undefined;
}

export function reportAgeHours(report: ReportClock | undefined, now: number) {
    if (!report?.reportedAt || Date.parse(report.retrievedAt) > now) return undefined;
    const age = (now - Date.parse(report.reportedAt)) / hour;
    return age >= 0 ? age : undefined;
}

function countsDerivedFromInventory(report: ResortReport) {
    return reportOrigin(report.areaId, report.source.name).adapter === 'Report Pal';
}

// Older snapshots could qualify for skiing on scheduled lifts alone.
export function dailyStatus(report: ResortReport): ResortStatus {
    if (suspendedAreas.has(report.areaId) && isSkiingStatus(report.status)) return 'unknown';
    if (isSkiingStatus(report.status) && !report.lifts?.open && report.terrain) {
        const lifts = report.terrain.items.filter(item => item.kind === 'lift');
        if (lifts.some(item => item.status === 'scheduled') && !lifts.some(item => item.status === 'open')) return 'unknown';
    }
    return report.status === 'open' && countsDerivedFromInventory(report) ? 'limited' : report.status;
}

export function reportStatus(report: ResortReport | undefined, now: number): ResortStatus {
    return report && isFreshReport(report, now) ? dailyStatus(report) : 'unknown';
}

function reportSkiDay(report: ReportClock, timeZone: string) {
    return report.reportedAt ? localSkiDate(Date.parse(report.reportedAt), timeZone) : report.reportedOn;
}

export function skiDayStatus(report: ResortReport | undefined, now: number, timeZone?: string): ResortStatus {
    if (!report || report.status === 'unknown' || reportAgeLabel(report, now, timeZone)) return 'unknown';
    return dailyStatus(report);
}

export function isSkiingStatus(status: ResortStatus) {
    return status === 'open' || status === 'limited';
}

export function skiDayStatusText(status: ResortStatus, report: ResortReport | undefined, now: number) {
    if (status === 'open') return 'Open today';
    if (status === 'limited') return 'Limited today';
    if (status !== 'unknown') return statusLabels[status];
    if (!report) return 'Skiing status unknown';
    const service = liftService(report, now);
    if (service?.scheduled && !service.open) return `${service.scheduled} ${service.scheduled === 1 ? 'lift' : 'lifts'} scheduled · Skiing unverified`;
    if (dailyStatus(report) === 'unknown' || reportAgeLabel(report, now) === 'age unknown') return 'Status unverified';
    return 'Stale report';
}

export function isFreshReport(report: ReportClock, now: number) {
    if (report.validThrough && now > Date.parse(report.validThrough)) return false;
    const age = reportAgeHours(report, now);
    if (age !== undefined) return age <= (report.freshHours ?? freshHours);
    return !report.reportedAt && Boolean(report.reportedOn && report.validThrough) && Date.parse(report.retrievedAt) <= now;
}

function reportOrderTime(report: ResortReport) {
    const time = decisionTime(report);
    if (time) return Date.parse(time);
    if (report.reportedOn) return Date.parse(report.validThrough ? report.retrievedAt : report.reportedOn);
    if (report.feedUpdatedAt) return Date.parse(report.feedUpdatedAt);
}

// A complete, timed inventory can withdraw earlier service even if an unknown state
// prevents the operator from giving an exact count. A missing count alone cannot.
export function withdrawsService(report: ResortReport) {
    if (report.lifts?.open === 0 || report.trails?.open === 0) return true;
    // The 49° North parser rejects missing counts. It suppresses a valid operating list
    // only when the operator's notes contradict it. Do not restore a previous open count.
    if (report.areaId === '49-north-mountain-resort' && report.status === 'unknown' && report.reportedAt &&
        report.trails?.open !== undefined && !report.lifts && reportOrigin(report.areaId, report.source.name).kind === 'operator') return true;
    return (['lift', 'trail'] as const).some(kind => {
        const counts = kind === 'lift' ? report.lifts : report.trails;
        if (!counts?.total || counts.open !== undefined) return false;
        const items = report.terrain?.items.filter(item => item.kind === kind);
        return items?.length === counts.total && items.every(item => item.updatedAt && item.status !== 'open');
    });
}

function sameSource(a: ResortReport['source'], b: ResortReport['source']) {
    return a.url === b.url && a.license === b.license && a.exportable === b.exportable;
}

// A bulletin label establishes order within a day, but cannot establish a clock time.
// The collector keeps these labels in its private journal, outside the public v1 snapshot.
type BulletinPeriod = 'morning' | 'afternoon';
type Bulletin = ResortReport & { nordic?: { period?: BulletinPeriod } };

function localPeriod(report: ResortReport, timestamp = report.reportedAt): BulletinPeriod | undefined {
    const zone = areaTimeZones.get(report.areaId);
    if (!zone || !timestamp) return;
    const time = Date.parse(timestamp);
    const clock = new Intl.DateTimeFormat('en-US', { timeZone: skiTimeZone(zone, time), hour: '2-digit', hourCycle: 'h23' });
    return Number(clock.format(time)) < 12 ? 'morning' : 'afternoon';
}

export function laterNordicBulletin(previous: Bulletin, next: Bulletin,
    first = previous.nordic?.period, second = next.nordic?.period) {
    if (first === second || previous.areaId !== next.areaId || !nordicAreas.has(next.areaId) ||
        !previous.reportedOn || previous.reportedOn !== next.reportedOn || !sameSource(previous.source, next.source)) return;
    // A public snapshot can supply a clock even after the private journal expires.
    const priorPeriod = first ?? localPeriod(previous);
    const nextPeriod = second ?? localPeriod(next);
    // Fresh hosted runners have no private label. After local noon a morning
    // report cannot prove that service resumed after an untimed withdrawal.
    if (!priorPeriod && previous.status === 'unknown' && nextPeriod === 'morning' &&
        isSkiingStatus(next.status) && localPeriod(next, next.retrievedAt) === 'afternoon') return previous;
    if (!priorPeriod || !nextPeriod || priorPeriod === nextPeriod) return;
    return priorPeriod === 'afternoon' ? previous : next;
}

function selectOperations(previous: Bulletin, next: Bulletin, now: number) {
    const sameDay = previous.reportedOn && previous.reportedOn === next.reportedOn && previous.validThrough && next.validThrough;
    // Nordic bulletins can switch between a local date and an exact time during the day.
    const nordicDay = sameDay && nordicAreas.has(next.areaId);
    const laterBulletin = nordicDay && laterNordicBulletin(previous, next);
    if (laterBulletin) return laterBulletin;
    const compareReceipts = nordicDay && (!previous.reportedAt || !next.reportedAt);
    const previousTime = compareReceipts ? Date.parse(previous.retrievedAt) : reportOrderTime(previous) ?? -Infinity;
    const nextTime = compareReceipts ? Date.parse(next.retrievedAt) : reportOrderTime(next) ?? -Infinity;
    const tied = previousTime === nextTime;
    const laterFetch = Date.parse(next.retrievedAt) > Date.parse(previous.retrievedAt);
    const newest = nextTime > previousTime || (tied && laterFetch) ? next : previous;
    const wasCurrent = skiDayStatus(previous, now) !== 'unknown';
    const isCurrent = skiDayStatus(next, now) !== 'unknown';
    if (wasCurrent !== isCurrent) {
        const sameProvider = sameSource(previous.source, next.source);
        const dateOnly = sameDay && !previous.reportedAt && !next.reportedAt;
        const hasOperatingCounts = [newest.lifts, newest.trails, newest.acres].some(counts => counts?.open !== undefined);
        // A Nordic bulletin can withdraw ski service using open distance or a percentage alone.
        const checkedOperations = (previous.reportedAt && next.reportedAt) || nordicDay || (dateOnly && hasOperatingCounts);
        // A new publication may withdraw operating authority from the same source.
        const withdrawal = withdrawsService(newest) || (nordicDay && newest.status === 'unknown');
        const confirmed = wasCurrent ? previous : next;
        const missingCount = newest.status === 'unknown' && !withdrawal &&
            (['lifts', 'trails', 'acres'] as const).some(key =>
                (confirmed[key]?.open !== undefined && newest[key]?.open === undefined) ||
                (confirmed[key]?.total !== undefined && newest[key]?.total === undefined));
        if (sameProvider && (newest.reportedAt || dateOnly) && missingCount) return confirmed;
        const correction = tied && Date.parse(previous.retrievedAt) !== Date.parse(next.retrievedAt) && withdrawal;
        const currentUpdate = sameProvider && (!tied || correction) && Date.parse(newest.retrievedAt) <= now
            && ((checkedOperations && !reportAgeLabel(newest, now))
                || (newest.feedUpdatedAt && !newest.reportedAt && !newest.reportedOn));
        return currentUpdate ? newest : isCurrent ? next : previous;
    }
    // Give the operation time priority over the time of a fetch.
    if (previousTime !== nextTime) return newest;
    return Date.parse(next.retrievedAt) >= Date.parse(previous.retrievedAt) ? next : previous;
}

function completeReportPalInventory(report: ResortReport) {
    if (!countsDerivedFromInventory(report) || !report.terrain || report.terrain.source ||
        !report.lifts?.total || !report.trails?.total) return false;
    // The compact map overview omits all trail records but still carries both totals.
    let lifts = 0;
    for (const item of report.terrain.items) {
        if (!item.updatedAt) return false;
        if (item.kind === 'lift') lifts++;
    }
    return lifts === report.lifts.total && report.terrain.items.length - lifts === report.trails.total;
}

function mergeTerrain(report: ResortReport, other: ResortReport, now: number) {
    const retained = report.terrain;
    const incoming = other.terrain;
    if (!incoming || (incoming.source && incoming.items.some(item => !item.updatedAt))) return retained;
    const incomingTime = incoming.retrievedAt ?? other.retrievedAt;
    if (Date.parse(incomingTime) > now) return retained;
    if (!retained) {
        if (!incoming.source) return;
        // A dispatch can omit an invalid list. Its older list cannot verify the new counts.
        if (incoming.source.url === report.source.url && (Date.parse(incomingTime) < Date.parse(report.retrievedAt) ||
            (report.reportedAt && other.reportedAt && Date.parse(other.reportedAt) < Date.parse(report.reportedAt)))) return;
        return { ...incoming, retrievedAt: incomingTime };
    }
    if (retained.source && incoming.source) {
        if (!sameSource(retained.source, incoming.source)) return retained;
    } else if (!sameSource(report.source, other.source) || !completeReportPalInventory(report) || !completeReportPalInventory(other)) {
        return retained;
    }

    const retainedTime = retained.retrievedAt ?? report.retrievedAt;
    const useIncoming = Date.parse(incomingTime) > Date.parse(retainedTime);
    const inventory = useIncoming ? incoming : retained;
    const alternative = useIncoming ? retained : incoming;
    const alternativeById = new Map(alternative.items.map(item => [item.id, item]));
    let changed = useIncoming;
    const items = inventory.items.map(item => {
        const otherItem = alternativeById.get(item.id);
        if (item.kind !== otherItem?.kind || !item.updatedAt || !otherItem.updatedAt
            || Date.parse(otherItem.updatedAt) <= Date.parse(item.updatedAt)) return item;
        changed = true;
        return otherItem;
    });
    return changed ? { ...inventory, items, retrievedAt: useIncoming ? incomingTime : retainedTime } : retained;
}

function withMergedTerrain(report: ResortReport, other: ResortReport, now: number): ResortReport {
    const terrain = mergeTerrain(report, other, now);
    if (terrain === report.terrain) return report;
    if (!terrain || terrain.source) return { ...report, terrain };

    // Only inline Report Pal inventories supply the counts themselves. Do not
    // invent an opening from two unconfirmed bulletins or renew its clock.
    const lifts = inventoryCounts(terrain.items, 'lift');
    const trails = inventoryCounts(terrain.items, 'trail');
    const skiing = hasOpenLiftAndTrail(terrain.items);
    const merged = { ...report, terrain, lifts, trails };
    if (isSkiingStatus(report.status) && !skiing) return { ...merged, status: 'unknown' };
    if (report.status === 'temporarily-closed' && (lifts?.open !== 0 || trails?.open !== 0)) return { ...merged, status: 'unknown' };
    if (skiing && report.status === 'unknown' && withdrawsService(report) && isSkiingStatus(skiDayStatus(other, now))) {
        return { ...merged, status: 'limited', reportedAt: other.reportedAt, reportedOn: other.reportedOn };
    }
    return merged;
}

export function isStationOnlyReport(report: ResortReport) {
    return report.snowByLocation?.some(row => row.source?.url === report.source.url) ?? false;
}

export function mergeResortReports(previous: ResortReport, next: ResortReport, now: number) {
    const previousStationOnly = isStationOnlyReport(previous);
    const nextStationOnly = isStationOnlyReport(next);
    const report = previousStationOnly && !nextStationOnly ? next
        : nextStationOnly && !previousStationOnly ? previous : selectOperations(previous, next, now);
    const other = report === previous ? next : previous;
    const merged = withMergedTerrain(report, other, now);
    const stations = other.snowByLocation?.filter(row => row.source);
    return stations?.length ? mergeSnowStations(merged, stations) : merged;
}

export function mergeSnowStations(report: ResortReport, stations: NonNullable<ResortReport['snowByLocation']>) {
    const locations = new Map(report.snowByLocation?.map(row => [row.location, row]));
    let changed = false;
    for (const station of stations) {
        const existing = locations.get(station.location);
        if (existing) {
            if (existing.source?.url !== station.source?.url || existing.source?.license !== station.source?.license
                || existing.source?.exportable !== station.source?.exportable) continue;
            const difference = Date.parse(station.observedAt ?? '') - Date.parse(existing.observedAt ?? '');
            if (difference < 0 || difference === 0 && (station.baseCm === existing.baseCm ||
                Date.parse(station.retrievedAt ?? '') <= Date.parse(existing.retrievedAt ?? ''))) continue;
        }
        locations.set(station.location, station);
        changed = true;
    }
    return changed ? { ...report, snowByLocation: [...locations.values()] } : report;
}

export function withSnowStation(report: ResortReport | undefined, station: ResortReport) {
    const observation = station.snowByLocation?.[0];
    const observedAt = station.snowReportedAt;
    if (!observation || !observedAt) throw Error(`Station report for ${station.areaId} lacks a dated reading`);
    const merged = mergeSnowStations(report ?? { ...station, snowByLocation: undefined }, [{ ...observation,
        observedAt, source: station.source, retrievedAt: station.retrievedAt,
    }]);
    // A fallback has no operator clock of its own. Advance it only when the station reading wins.
    if (report && merged !== report && isStationOnlyReport(report)) {
        return { ...station, snowByLocation: merged.snowByLocation };
    }
    return merged;
}

export function reportAgeLabel(report: ReportClock, now: number, timeZone = areaTimeZones.get(report.areaId)) {
    const retrievedAt = Date.parse(report.retrievedAt);
    if (retrievedAt > now) return 'age unknown';
    if (isFreshReport(report, now)) {
        if (!timeZone) return 'age unknown';
        return reportSkiDay(report, timeZone) === localSkiDate(now, timeZone) ? undefined : 'stale';
    }
    const hasReportTime = report.reportedAt ? Date.parse(report.reportedAt) <= now
        : report.reportedOn && (report.validThrough || (timeZone && report.reportedOn < localSkiDate(now, timeZone)));
    return hasReportTime ? 'stale' : 'age unknown';
}

export function matchesOperatingStatus(status: ResortStatus, filter: StatusFilter) {
    if (filter === 'open') return isSkiingStatus(status);
    if (filter === 'closed') return status === 'temporarily-closed' || status === 'season-closed';
    return status === 'unknown';
}

export function reportStatusText(report: ResortReport | undefined, now: number, timeZone?: string) {
    if (!report) return undefined;
    const status = dailyStatus(report);
    if (status === 'unknown') return statusLabels.unknown;
    const age = reportAgeLabel(report, now, timeZone);
    const label = statusLabels[status];
    return age ? `${label} (${age})` : label;
}

function countLift(counts: { open: number; scheduled: number; held: number }, status: Exclude<z.infer<typeof terrainItem>['status'], 'unknown'>) {
    if (status === 'on-hold') counts.held++;
    else if (status !== 'closed') counts[status]++;
}

/** Only a dated lift inventory establishes the most recently reported service.
 * A daily bulletin, page-generation time or snow clock cannot time individual lifts. */
export function liftService(report: ResortReport, now: number) {
    if (suspendedAreas.has(report.areaId)) return;
    const lifts = report.terrain?.items.filter(item => item.kind === 'lift');
    if (!lifts?.length) return;
    let asOf = Infinity;
    const counts = { open: 0, scheduled: 0, held: 0, unknown: 0 };
    for (const item of lifts) {
        if (!item.updatedAt || terrainItemAge(item, report, now, freshHours * hour)) return;
        asOf = Math.min(asOf, Date.parse(item.updatedAt));
        if (item.status === 'unknown') counts.unknown++;
        else countLift(counts, item.status);
    }
    // Matching counts from a different bulletin cannot prove inventory completeness.
    const sameInventory = !report.terrain?.source || report.terrain.source.url === report.source.url;
    const complete = sameInventory && !countsDerivedFromInventory(report) && !counts.unknown &&
        report.lifts?.total === lifts.length && report.lifts.open === counts.open;
    return {
        asOf: new Date(asOf).toISOString(),
        // A daily report can remain valid long after the hourly lift observation.
        recentOpen: complete && now - asOf <= hour ? counts.open : undefined,
        ...counts,
    };
}

function sameBulletin(report: ResortReport) {
    // A fresh bulletin can date its own trails. A second retrieval from the
    // same URL can contain a different inventory, even on the same ski day.
    const inventory = report.terrain;
    return (!inventory?.source || sameSource(inventory.source, report.source))
        && (!inventory?.retrievedAt || Date.parse(inventory.retrievedAt) === Date.parse(report.retrievedAt));
}

export function trailBulletinTime(report: ResortReport, now: number) {
    if (!sameBulletin(report)) return;
    if (report.reportedAt) return { value: report.reportedAt, future: Date.parse(report.reportedAt) > now };
    const zone = areaTimeZones.get(report.areaId);
    if (report.reportedOn && zone) return { value: report.reportedOn, future: report.reportedOn > localSkiDate(now, zone) };
}

function undatedTerrainAge(kind: 'lift' | 'trail', report: ResortReport, now: number) {
    if (!sameBulletin(report)) return 'age unknown';
    return reportAgeLabel(report, now) ?? (kind === 'lift' ? 'age unknown' : undefined);
}

export function terrainItemAge(item: z.infer<typeof terrainItem>, report: ResortReport, now: number,
    maxAge = item.kind === 'lift' ? hour : freshHours * hour) {
    if (!item.updatedAt) return undatedTerrainAge(item.kind, report, now);
    const timeZone = areaTimeZones.get(report.areaId);
    const instant = Date.parse(item.updatedAt);
    if (!timeZone || instant > now || Date.parse(report.terrain?.retrievedAt ?? report.retrievedAt) > now) return 'age unknown';
    if (now - instant > maxAge || localSkiDate(instant, timeZone) !== localSkiDate(now, timeZone)) return 'stale';
}

export function currentTerrainItem(item: z.infer<typeof terrainItem>, report: ResortReport, now: number) {
    return !terrainItemAge(item, report, now);
}

// A sector or mixed-age list can identify specific lifts without proving a resort total.
export function recentLiftEvidence(report: ResortReport, now: number) {
    if (suspendedAreas.has(report.areaId)) return;
    let count = 0;
    let latest = -Infinity;
    let latestHold = -Infinity;
    const counts = { open: 0, scheduled: 0, held: 0 };
    for (const item of report.terrain?.items ?? []) {
        if (item.kind !== 'lift' || item.status === 'unknown' || !item.updatedAt || !currentTerrainItem(item, report, now)) continue;
        count++;
        countLift(counts, item.status);
        const observedAt = Date.parse(item.updatedAt);
        latest = Math.max(latest, observedAt);
        if (item.status === 'on-hold') latestHold = Math.max(latestHold, observedAt);
    }
    return count ? { count, ...counts, latest: new Date(latest).toISOString(),
        heldAt: counts.held ? new Date(latestHold).toISOString() : undefined } : undefined;
}

export function liftUpdateLabel({ count, open, scheduled, held }: NonNullable<ReturnType<typeof recentLiftEvidence>>) {
    return `${count} ${count === 1 ? 'lift' : 'lifts'} updated in the last hour · ${open} open · ${scheduled} scheduled · ${held} on hold · Resort total unverified`;
}

export const terrainStatusLabels = { open: 'Open', closed: 'Closed', 'on-hold': 'On hold', scheduled: 'Scheduled', unknown: 'Unknown' };

export function terrainStatusText(item: z.infer<typeof terrainItem>, report: ResortReport, now: number) {
    const label = terrainStatusLabels[item.status];
    if (item.status === 'unknown') return label;
    const age = terrainItemAge(item, report, now);
    if (age === 'stale' && item.updatedAt) return `${label} (record stale)`;
    return age ? `${label} (${age})` : label;
}

export function isCurrentForecast(forecast: BaseForecast, now: number) {
    return Date.parse(forecast.retrievedAt) <= now && now < Date.parse(forecast.endsAt);
}

export function areaForecast(conditions: Conditions | undefined, areaId: string, level: 'base' | 'summit' = 'base') {
    const forecast = (level === 'base' ? conditions?.forecasts : conditions?.summitForecasts)?.get(areaId);
    return forecast && conditions && isCurrentForecast(forecast, conditions.now) ? forecast : undefined;
}

/** Keep the location and hours with the local day's figures. Never use a rolling 24 h total for a calendar day. */
export function skiDayForecast(conditions: Conditions, area: SkiArea, date?: string) {
    const today = area.location.timeZone && localSkiDate(conditions.now, area.location.timeZone);
    const target = date ?? today;
    if (!target || (today && target < today)) return;
    for (const level of ['base', 'summit'] as const) {
        const forecast = areaForecast(conditions, area.id, level);
        const day = forecast?.days?.find(row => row.date === target);
        if (forecast && day) return { forecast, day, level: level === 'summit' ? 'Summit' : forecastLevel(forecast) };
    }
}

export function localReportTime(value: string, area: SkiArea) {
    return formatLocalTime(value, area.location.timeZone);
}

export function terrainObservationTime(value: string, report: ResortReport) {
    return value.includes('T') ? formatLocalTime(value, areaTimeZones.get(report.areaId)) : value;
}

function formatLocalTime(value: string, timeZone?: string) {
    const time = new Date(value);
    return new Intl.DateTimeFormat('en', {
        timeZone: skiTimeZone(timeZone ?? 'UTC', time.getTime()), dateStyle: 'medium', timeStyle: 'short',
    }).format(time);
}

export function openPercent(values: ResortReport['trails']) {
    return values?.open !== undefined && values.total ? values.open / values.total * 100 : undefined;
}
