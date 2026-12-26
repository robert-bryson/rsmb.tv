import { createHash } from 'node:crypto';
import { skiForecastMaxRefreshAgeMinutes } from '../../../shared/skiConditionsCache.ts';
import { decisionFeedTime, decisionTime } from '../../../shared/skiReportOrigin.ts';
import {
    catalogReport, conditionsFileDigest, conditionsManifestSchema, forecastSnapshotSchema, isCurrentForecast, isStationOnlyReport,
    laterNordicBulletin, matchesOperatingStatus, mergeResortReports, mergeSnowStations, reportAgeHours, reportAgeLabel, reportSnapshotSchema, skiDayStatus,
    withSnowStation, withdrawsService,
    type BaseForecast, type ResortReport,
} from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes } from '../../../src/features/ski-status/conditions-response.ts';
import {
    failureCode, forecastEvidence, resortEvidence, snowEvidence, terrainEvidence, type AreaDiagnostics, type NordicEvidence, type Poll, type TerrainPolls,
} from './conditions-diagnostics.ts';
import { hostedRows } from '../../../shared/skiHostedReport.ts';
import { forecastEpoch, pollSchedule, type CollectorState, type Selection } from './collection-schedule.ts';
import { forecastCoverage, forecastScope } from './forecast-coverage.ts';
import { observationProvider, sourceObservation } from './provider-dependency.ts';
import { revalidate } from './request-policy.ts';
import { manifestName, type ConditionsStore } from './conditions-store.ts';

type PilotArea = { areaId: string };
type CollectRows<T, Row> = (areas: readonly T[], previous: ReadonlyMap<string, Row>) => Promise<PromiseSettledResult<Row>[]>;
type PollCounts = { attempted: number; accepted: number; rejected: number; changed: number; retained: number; current: number };
export type ReportProvider = { name: string; kind: 'resort' | 'association' | 'station' | 'observations'; shared?: boolean };
export type ConditionsRun = {
    checkedAt: string;
    forecastsCheckedAt?: string;
    byArea: Record<string, AreaDiagnostics>;
    reports: Record<string, PollCounts>;
    resortReportPolls: Pick<PollCounts, 'attempted' | 'accepted'>;
    forecasts: PollCounts;
    summitForecasts: PollCounts;
};
type RegionalObservation = ResortReport & { nextDayOnly?: boolean };
type RegionalSource = {
    provider: string;
    areas: readonly PilotArea[];
    collect: (requested: readonly PilotArea[]) => Promise<PromiseSettledResult<RegionalObservation>[]>;
};
type PublicationOptions<T extends PilotArea, F extends PilotArea> = {
    areas: readonly T[];
    forecastAreas: readonly F[];
    summitForecastAreas?: readonly F[];
    catalogRevision: string;
    refreshForecasts: boolean;
    selection?: Selection;
    hosted?: boolean;
    privateHistory?: boolean;
    fetchReport: (area: T, previous: ResortReport | undefined, record: (polls: TerrainPolls) => void) => Promise<ResortReport & { nordic?: NordicEvidence }>;
    fetchForecasts: CollectRows<F, BaseForecast>;
    regionalReports?: readonly RegionalSource[];
    stationReports?: { provider: string; areaIds: readonly string[]; fetch: (areaId: string) => Promise<ResortReport> };
    reportProvider?: (area: T) => ReportProvider;
    recoverReports?: (prior: ReadonlyMap<string, ResortReport>) => void;
    onRun?: (run: ConditionsRun) => void;
    warn: (message: string) => void;
    now?: () => number;
};

function serialize(data: unknown, limit = Infinity) {
    const body = Buffer.from(`${JSON.stringify(data)}\n`);
    if (body.length > limit) throw Error('Ski conditions publication exceeds the size limit');
    return body;
}
export const digest = (body: Buffer) => createHash('sha256').update(body).digest('hex');

export async function readSnapshot<T extends { generatedAt: string }>(
    store: Pick<ConditionsStore, 'read'>, file: string | undefined, updatedAt: string | undefined, parse: (value: unknown) => T, warn: (message: string) => void,
) {
    if (!file || !updatedAt) return;
    const object = await store.read(file, maxConditionsSnapshotBytes);
    const invalid = (reason: string) => {
        warn(`${file}: ${reason}`);
        return undefined;
    };
    if (object && object.body.length > maxConditionsSnapshotBytes) return invalid('Snapshot exceeds the size limit');
    if (!object || digest(object.body) !== conditionsFileDigest(file)) return invalid('Invalid checksum or missing snapshot');
    let data: T;
    try {
        data = parse(decodeConditionsJson(object.body));
    } catch (error) {
        return invalid(failureCode(error));
    }
    if (Date.parse(data.generatedAt) > Date.parse(updatedAt)) return invalid('Snapshot is newer than its manifest');
    return { file, data };
}

async function updateRows<T extends PilotArea, Row extends PilotArea>(
    areas: readonly T[], previous: Row[], collect: CollectRows<T, Row>, warn: (message: string) => void,
    needsUpdate?: (previous: Row | undefined, area: T) => boolean,
) {
    const lookup = new Set(areas.map(area => area.areaId));
    const rows = new Map(previous.filter(row => lookup.has(row.areaId)).map(row => [row.areaId, row]));
    const requested = needsUpdate ? areas.filter(area => needsUpdate(rows.get(area.areaId), area)) : areas;
    const results = requested.length ? await collect(requested, rows) : [];
    if (results.length !== requested.length) throw Error('Ski conditions collector returned a different number of results');
    const polls = new Map<string, Poll>();
    const failures = new Map<string, string[]>();
    const reasons = new Map<string, string>();
    for (const [index, result] of results.entries()) {
        const { areaId } = requested[index];
        if (result.status === 'rejected') {
            polls.set(areaId, 'rejected');
            const failure = failureCode(result.reason);
            reasons.set(areaId, failure);
            const affected = failures.get(failure) ?? [];
            affected.push(areaId);
            failures.set(failure, affected);
        } else if (result.value.areaId === areaId) {
            rows.set(areaId, result.value);
            polls.set(areaId, 'accepted');
        } else {
            polls.set(areaId, 'rejected');
            reasons.set(areaId, 'wrong area');
            warn(`${areaId}: Provider returned the wrong area`);
        }
    }
    for (const [reason, affected] of failures) warn(`${affected.join(', ')}: ${reason}`);
    return { rows: [...rows.values()].sort((first, second) => first.areaId.localeCompare(second.areaId)), polls, reasons };
}

export function evidence(row: unknown) {
    return JSON.stringify(row, function (this: Partial<ResortReport>, key, value: unknown) {
        if (key === 'retrievedAt' || (key === 'feedUpdatedAt' && !decisionFeedTime(this))) return;
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        // Parsed snapshots and provider objects can have different property orders.
        return Object.fromEntries(Object.entries(value).sort(([first], [second]) => first.localeCompare(second)));
    });
}

export function retainObservation<T>(prior: T | undefined, next: T): T {
    return prior && prior !== next && evidence(prior) === evidence(next) ? prior : next;
}

// A validated schedule cancels earlier openings without supplying a report clock.
function supersededBySchedule(schedule: ResortReport, other?: ResortReport) {
    return !schedule.reportedAt && !schedule.reportedOn &&
        (!other?.reportedAt || Date.parse(other.reportedAt) <= Date.parse(schedule.retrievedAt));
}

export function retainReport(prior: ResortReport | undefined, next: ResortReport | undefined, now: number,
    kind: ReportProvider['kind'], separateTerrain: boolean) {
    if (!prior || !next || prior === next) return { summary: next, row: next };
    // Association readers distinguish a validated non-operating group or
    // schedule from a missing or malformed member. The latter rejects the poll.
    if (kind === 'association' && prior.source.url === next.source.url) {
        const older = next.reportedAt && (supersededBySchedule(prior, next) ||
            (prior.reportedAt && Date.parse(next.reportedAt) < Date.parse(prior.reportedAt)));
        const row = !older && Date.parse(next.retrievedAt) >= Date.parse(prior.retrievedAt)
            ? retainObservation(prior, next) : prior;
        return { summary: row, row };
    }
    if (prior.source.url === next.source.url && withdrawsService(prior) && !reportAgeLabel(prior, now) && snowBulletin(next)) {
        return { summary: prior, row: prior };
    }
    const merged = mergeResortReports(prior, next, now);
    if (!separateTerrain) {
        const terrain = merged.terrain?.source && retainObservation(prior.terrain, merged.terrain);
        const row = retainObservation(prior, terrain && terrain !== merged.terrain ? { ...merged, terrain } : merged);
        return { summary: row, row };
    }
    // Independent sources share a snapshot row. A change in one must not refresh the other.
    const terrain = retainObservation(prior.terrain, merged.terrain);
    const sameSummary = evidence({ ...prior, terrain: undefined }) === evidence({ ...merged, terrain: undefined });
    const summary = sameSummary ? prior : merged;
    return { summary, row: terrain === summary.terrain ? summary : { ...summary, terrain } };
}

// A regional summary owns only daily operations. Keep independently sourced
// observations separate when replaying the previous snapshot through each collector.
function regionalSummary(row: ResortReport): ResortReport {
    const { areaId, source, retrievedAt, reportedAt, reportedOn, validThrough, freshHours, status, lifts, trails } = row;
    const feedUpdatedAt = decisionFeedTime(row);
    return { areaId, source, retrievedAt, reportedAt, reportedOn, validThrough, freshHours, status, lifts, trails,
        ...feedUpdatedAt && { feedUpdatedAt } };
}

function independentObservations(row: ResortReport): ResortReport[] {
    if (!row.terrain && !row.snowReportedAt) return [];
    const observation: ResortReport = { ...row, source: row.terrain?.source ?? row.source,
        status: 'unknown', reportedAt: undefined, reportedOn: undefined, validThrough: undefined, lifts: undefined, trails: undefined };
    // Restore a standalone dated snow bulletin for the direct collector.
    const snow = row.snowByLocation?.find(reading => reading.observedAt === row.snowReportedAt);
    if (!row.terrain && row.snowReportedOn && snow?.source && snow.retrievedAt) {
        return [{ ...observation, source: snow.source, retrievedAt: snow.retrievedAt, reportedAt: row.snowReportedAt,
            reportedOn: row.snowReportedOn, snowReportedAt: undefined,
            snowByLocation: row.snowByLocation?.map(reading => reading.source?.url === snow.source?.url
                ? { ...reading, source: undefined, observedAt: undefined, retrievedAt: undefined } : reading) }];
    }
    return [observation];
}

function snowBulletin(row: ResortReport) {
    return row.status === 'unknown' && !row.lifts && !row.trails && !row.terrain && row.reportedAt && row.snowByLocation?.length;
}

function withRegionalSummary(regional: ResortReport, observations?: ResortReport): ResortReport {
    // JSON drops absent fields. Restore every operating field before spreading
    // a cached row over a snow bulletin, especially its independent local date.
    const summary = regionalSummary(regional);
    if (!observations) return summary;
    if (isStationOnlyReport(observations)) return { ...summary, snowByLocation: observations.snowByLocation };
    const terrain = observations.terrain && { source: observations.source, retrievedAt: observations.retrievedAt, ...observations.terrain };
    // The v1 snapshot receipt must cover all measurements in the row. A later
    // weather receipt must never change the operating report's source time.
    const retrievedAt = Date.parse(summary.retrievedAt) >= Date.parse(observations.retrievedAt)
        ? summary.retrievedAt : observations.retrievedAt;
    if (snowBulletin(observations)) {
        const { source, reportedAt, snowByLocation } = observations;
        return { ...observations, ...summary, retrievedAt, snowReportedAt: reportedAt,
            snowByLocation: snowByLocation?.map(reading => reading.source ? reading :
                { ...reading, observedAt: reportedAt, source, retrievedAt: observations.retrievedAt }) };
    }
    return { ...observations, ...summary, terrain, retrievedAt };
}

function pollCounts() {
    return { attempted: 0, accepted: 0, rejected: 0, changed: 0, retained: 0, current: 0 };
}

function countPoll<Row>(counts: PollCounts, poll: Poll | undefined, row: Row | undefined, prior: Row | undefined, current: boolean) {
    if (poll) {
        counts.attempted++;
        counts[poll]++;
        if (prior && row === prior) counts.retained++;
        if (row && row !== prior) counts.changed++;
    }
    if (current) counts.current++;
}

function forecastCounts(rows: BaseForecast[], previous: ReadonlyMap<string, BaseForecast>,
    { polls, reasons }: { polls: Map<string, Poll>; reasons: Map<string, string> }, now: number,
    byArea: Record<string, AreaDiagnostics>, channel: 'forecast' | 'summit') {
    const counts = pollCounts();
    const lookup = new Map(rows.map(row => [row.areaId, row]));
    for (const areaId of new Set([...lookup.keys(), ...polls.keys()])) {
        const row = lookup.get(areaId);
        const prior = previous.get(areaId);
        const poll = polls.get(areaId);
        countPoll(counts, poll, row, prior, Boolean(row && isCurrentForecast(row, now)));
        (byArea[areaId] ??= {})[channel] = {
            provider: 'Open-Meteo', poll: poll ?? 'cached', failure: reasons.get(areaId),
            retained: Boolean(row && row === prior), ...forecastEvidence(row, now),
        };
    }
    return counts;
}

async function writeVersion(store: ConditionsStore, prefix: string, body: Buffer) {
    const file = `${prefix}-${digest(body)}.json`;
    await store.write(file, body);
    return file;
}

// A small immutable index ties a v1 report file to its content-addressed overview.
// Keep lift observations and all source clocks. Only the details panel uses named trails.
export function reportOverview(snapshot: ReturnType<typeof reportSnapshotSchema.parse>) {
    return reportSnapshotSchema.parse({ ...snapshot, reports: snapshot.reports.map(row => {
        if (!row.terrain) return row;
        const lifts = row.terrain.items.filter(item => item.kind === 'lift');
        return { ...row, terrain: lifts.length ? { ...row.terrain, items: lifts } : undefined };
    }) });
}

async function writeOverview(store: ConditionsStore, reports: string, data: ReturnType<typeof reportSnapshotSchema.parse>) {
    const body = serialize(reportOverview(data), maxConditionsSnapshotBytes);
    const file = await writeVersion(store, 'reports', body);
    await store.write(reports.replace('.json', '.overview.json'), serialize({ reports, file }));
}

const reportFields: (keyof ResortReport)[] = [
    'status', 'lifts', 'trails', 'acres', 'baseCm', 'snowfallCm', 'temperature', 'nightOpen', 'opensOn', 'terrain',
    'snowByLocation', 'forecastDays',
];

// A writer switch or manual rollback invalidates the private inputs to that publication.
// Rebuild them from the verified snapshot. Keep request budgets and access suspensions.
function alignObservations(state: CollectorState, baseHash: string | undefined, sameCatalog: boolean) {
    const replaced = state.manifestHash !== baseHash;
    if (replaced || !sameCatalog) {
        // An old claim cannot prove that a restored manifest includes the forecast.
        for (const key of Object.keys(state.slots)) {
            if (/^(forecast|summit)\//.test(key)) delete state.slots[key];
        }
    }
    if (!replaced) return false;
    state.manifestHash = baseHash;
    state.observations = {};
    state.primaryProviders = {};
    state.disputedAt = {};
    state.nordic = {};
    for (const entry of Object.values(state.http.endpoints)) {
        delete entry.etag;
        delete entry.modified;
    }
    return true;
}

export async function publishConditions<T extends PilotArea, F extends PilotArea>(store: ConditionsStore, {
    areas, forecastAreas, summitForecastAreas = [], catalogRevision, refreshForecasts, fetchReport, fetchForecasts, stationReports, regionalReports = [],
    selection, hosted = false, privateHistory = false,
    reportProvider = () => ({ name: 'Operator', kind: 'resort' }), recoverReports, onRun, warn, now = Date.now,
}: PublicationOptions<T, F>) {
    const previousObject = await store.read(manifestName, maxConditionsManifestBytes);
    if (previousObject && previousObject.body.length > maxConditionsManifestBytes) throw Error('Ski conditions manifest exceeds the size limit');
    const active = previousObject && conditionsManifestSchema.parse(decodeConditionsJson(previousObject.body));
    const baseHash = previousObject && digest(previousObject.body);
    // A new catalog can require three forecast ticks. Keep a private draft until the
    // forecast coverage gate passes, with the live manifest as the only rollback point.
    const journal = hosted ? selection?.state : undefined;
    if (journal?.pending && (journal.pending.baseHash !== baseHash || journal.pending.manifest.catalogRevision !== catalogRevision)) {
        journal.pending = undefined;
    }
    const previous = journal?.pending?.manifest ?? active;
    const [oldReports, oldForecasts] = await Promise.all([
        readSnapshot(store, previous?.reports, previous?.updatedAt, reportSnapshotSchema.parse, warn),
        readSnapshot(store, previous?.forecasts, previous?.updatedAt, forecastSnapshotSchema.parse, warn),
    ]);
    if (selection && ((previous?.reports && !oldReports) || (previous?.forecasts && !oldForecasts))) {
        throw Error('Cannot perform a partial refresh with an invalid prior snapshot');
    }
    const sameCatalog = previous?.catalogRevision === catalogRevision;
    const replaced = selection && alignObservations(selection.state, baseHash, sameCatalog);
    const storedReports = oldReports?.data.reports ?? [];
    const eligible: ResortReport[] = hosted ? hostedRows(storedReports) : storedReports;
    const observations = selection?.state.observations;
    const due = (provider: string, id: string) => !selection || selection.due(provider, id);
    // A newly configured operator may inherit a standalone station from an older snapshot.
    const previousReports = eligible.map(row => stationReports?.areaIds.includes(row.areaId) &&
        row.source.name === stationReports.provider && !isStationOnlyReport(row) ? withSnowStation(undefined, row) : row);
    const previousByArea = new Map(previousReports.map(report => [report.areaId, report]));
    const regionalProviders = new Set(regionalReports.map(group => group.provider));
    const directReports = previousReports.flatMap(row =>
        regionalProviders.has(row.source.name) ? independentObservations(row) : [row]);
    const directByArea = new Map(directReports.map(report => [report.areaId, report]));
    // Recover only after a restored manifest has invalidated the old journal.
    if (hosted && selection) recoverReports?.(directByArea);
    for (const area of areas) {
        if (!selection) continue;
        const { state } = selection;
        const id = area.areaId;
        const provider = reportProvider(area).name;
        const legacy = 'direct/' + id;
        const old = state.observations[legacy];
        // Migrate only the original reader. Leave unmatched observations and their
        // disputes intact until that reader returns. Do not trust a restored snapshot
        // as the new provider's HTTP validator or fallback.
        if (old?.areaId === id && observationProvider(old) === provider) {
            const key = provider + '/' + id;
            if (!state.observations[key]) {
                state.observations[key] = old;
                if (state.disputedAt[legacy] !== undefined) state.disputedAt[key] = state.disputedAt[legacy];
            }
            delete state.observations[legacy];
            delete state.disputedAt[legacy];
        }
        const snapshot = directByArea.get(id);
        if (snapshot && !isStationOnlyReport(snapshot) && observationProvider(snapshot) !== provider) directByArea.delete(id);
        state.primaryProviders[id] = provider;
        const cached = sourceObservation(state.observations, provider, id);
        if (cached) directByArea.set(area.areaId, cached);
    }
    const previousForecasts = oldForecasts?.data.forecasts ?? [];
    const previousSummits = oldForecasts?.data.summits ?? [];
    const collectionStartedAt = now();
    const needsForecast = (prior: BaseForecast | undefined) => refreshForecasts || !prior || !isCurrentForecast(prior, collectionStartedAt)
        || collectionStartedAt - Date.parse(prior.retrievedAt) > skiForecastMaxRefreshAgeMinutes * 60_000;
    if (sameCatalog && selection && (replaced || selection.reuseCurrentForecasts)) {
        for (const [level, rows] of [['forecast', previousForecasts], ['summit', previousSummits]] as const) {
            for (const row of rows) {
                const key = `${level}/${row.areaId}`;
                if (!needsForecast(row)) {
                    const at = selection.reuseCurrentForecasts ? collectionStartedAt : Date.parse(row.retrievedAt);
                    selection.state.slots[key] ??= forecastEpoch(at);
                }
            }
        }
    }
    // A collector can publish named terrain even if the separate resort summary failed.
    // Nordic distances are private diagnostics. Keep the v1 snapshot compatible with existing readers.
    const nordic = new Map<string, NordicEvidence>();
    const terrainPolls = new Map<string, TerrainPolls>();
    const [reports, forecasts, summits, stations, groups] = await Promise.all([
        updateRows(areas, [...directByArea.values()], (requested, cached) => Promise.allSettled(
            requested.map(async area => {
                const prior = cached.get(area.areaId);
                const read = async () => {
                    const result = await fetchReport(area, prior, polls => terrainPolls.set(area.areaId, polls));
                    if (!result.nordic) return result;
                    const { nordic: distances, ...report } = result;
                    nordic.set(area.areaId, distances);
                    return report;
                };
                const provider = reportProvider(area);
                // A shared response cannot use a validator for only one member of the batch.
                return !provider.shared && provider.kind === 'resort' && provider.name !== 'Open Data Hub'
                    ? revalidate(prior && !isStationOnlyReport(prior) ? prior : undefined, read) : read();
            })), warn, (_, area) => {
                const { name, kind } = reportProvider(area);
                const schedule = pollSchedule(name, kind);
                const terrain = pollSchedule(name, 'terrain');
                return due(schedule, area.areaId) || terrain !== schedule && due(terrain, area.areaId);
            }),
        updateRows(forecastAreas, sameCatalog ? previousForecasts : [], fetchForecasts, warn,
            (prior, area) => selection ? selection.forecast('forecast', area.areaId) : needsForecast(prior)),
        updateRows(summitForecastAreas, sameCatalog ? previousSummits : [], fetchForecasts, message => warn(`Summit ${message}`),
            (prior, area) => selection ? selection.forecast('summit', area.areaId) : needsForecast(prior)),
        stationReports && updateRows(stationReports.areaIds.map(areaId => ({ areaId })), [] as ResortReport[],
            requested => Promise.allSettled(requested.map(({ areaId }) => stationReports.fetch(areaId))), message => warn(`${stationReports.provider} ${message}`),
            (_, area) => due(stationReports.provider, area.areaId)),
        Promise.all(regionalReports.map(async ({ provider, areas, collect }) => ({
            provider, areas, ...await updateRows(areas, [] as RegionalObservation[], collect, message => warn(provider + ' ' + message),
                (_, area) => due(provider, area.areaId)),
        }))),
    ]);
    const observedAt = now();
    const baseByArea = new Map(previousForecasts.map(forecast => [forecast.areaId, forecast]));
    const summitByArea = new Map(previousSummits.map(forecast => [forecast.areaId, forecast]));
    const baseRows = forecasts.rows.map(row => retainObservation(baseByArea.get(row.areaId), row));
    const summitRows = summits.rows.map(row => retainObservation(summitByArea.get(row.areaId), row));
    const byArea: Record<string, AreaDiagnostics> = Object.create(null);
    const reportsByProvider = new Map<string, PollCounts>();
    const resortReportPolls = { attempted: 0, accepted: 0 };
    const associationIds = new Set<string>();
    const currentReportsByArea = new Map(reports.rows.map(report => [report.areaId, report]));
    for (const area of areas) {
        const { name, kind } = reportProvider(area);
        if (kind === 'association') associationIds.add(area.areaId);
        const parts = terrainPolls.get(area.areaId);
        const details: AreaDiagnostics = byArea[area.areaId] = {};
        const failure = reports.reasons.get(area.areaId);
        const prior = directByArea.get(area.areaId);
        const cacheKey = name + '/' + area.areaId;
        const incoming = currentReportsByArea.get(area.areaId);
        const data = nordic.get(area.areaId);
        const cached = selection?.state.nordic[area.areaId];
        const previousData = prior && cached?.reportedOn === prior.reportedOn && cached?.reportedAt === prior.reportedAt
            ? cached?.data : undefined;
        const delayed = prior && incoming && laterNordicBulletin(prior, incoming, previousData?.period, data?.period) === prior;
        const { summary, row } = retainReport(prior, delayed ? prior : incoming, observedAt, kind, Boolean(parts && !parts.snow));
        if (row) {
            currentReportsByArea.set(area.areaId, row);
            if (observations) observations[cacheKey] = row;
        }
        if (parts) {
            const terrainName = `${name} terrain`;
            const terrainCounts = reportsByProvider.get(terrainName) ?? pollCounts();
            if (parts.terrain.poll !== 'cached') countPoll(terrainCounts, parts.terrain.poll, row?.terrain, prior?.terrain, false);
            reportsByProvider.set(terrainName, terrainCounts);
            details.terrain = { provider: name, ...parts.terrain,
                retained: Boolean(row?.terrain && row.terrain === prior?.terrain), ...terrainEvidence(row, observedAt) };
            if (parts.snow) {
                const snowName = `${name} snow`;
                const counts = reportsByProvider.get(snowName) ?? pollCounts();
                const snow = row?.snowReportedAt && !isStationOnlyReport(row) ? row : undefined;
                const previous = prior?.snowReportedAt && !isStationOnlyReport(prior) ? prior : undefined;
                const retained = Boolean(snow && previous && snow.snowReportedAt === previous.snowReportedAt &&
                    evidence(snow.baseCm) === evidence(previous.baseCm) && evidence(snow.snowfallCm) === evidence(previous.snowfallCm));
                if (parts.snow.poll !== 'cached') countPoll(counts, parts.snow.poll, retained ? previous : snow, previous, false);
                reportsByProvider.set(snowName, counts);
                const receipt = snow?.snowByLocation?.find(reading => reading.location === snow.snowLocation &&
                    reading.observedAt === snow.snowReportedAt)?.retrievedAt;
                details.snow = { provider: name, ...parts.snow, retained,
                    ...snowEvidence(area.areaId, snow?.snowReportedAt, receipt ?? snow?.retrievedAt, observedAt) };
            }
            if (!parts.summary && (!selection || !prior?.reportedAt && !prior?.reportedOn)) continue;
        }
        const poll = parts ? parts.summary?.poll : reports.polls.get(area.areaId);
        const counts = reportsByProvider.get(name) ?? pollCounts();
        // A snapshot can exist solely to carry a station reading or a separate inventory.
        const operations = kind === 'resort' || kind === 'association';
        const fallbackOnly = prior && operations && (isStationOnlyReport(prior)
            || (parts && prior.terrain?.source?.url === prior.source.url));
        const observation = poll === 'rejected' ? (fallbackOnly ? undefined : prior) : summary;
        countPoll(counts, poll, observation, prior, skiDayStatus(observation, observedAt) !== 'unknown');
        reportsByProvider.set(name, counts);
        const outcome = { provider: name, poll: poll ?? 'cached' as const, failure: parts?.summary?.failure ?? failure,
            retained: Boolean(observation && observation === prior) };
        if (kind === 'station') {
            details.station = { ...outcome, ...snowEvidence(area.areaId, observation?.snowReportedAt, observation?.retrievedAt, observedAt) };
        } else if (kind === 'observations' && !parts) {
            // Feed-only inventories and snow measurements have no operating authority.
            if (row?.terrain) details.terrain = { ...outcome, ...terrainEvidence(row, observedAt) };
            else details.snow = { ...outcome, ...snowEvidence(area.areaId, row?.snowReportedAt ?? row?.reportedAt, row?.retrievedAt, observedAt) };
        } else if (operations) {
            const reportedOn = observation?.reportedOn;
            const reportedAt = observation?.reportedAt;
            const accepted = data && !delayed && poll === 'accepted' && reportedOn && reportedOn === incoming?.reportedOn &&
                reportedAt === incoming.reportedAt && observation.status === incoming.status;
            if (accepted && selection) selection.state.nordic[area.areaId] = { reportedOn, reportedAt, data };
            details.resort = { ...outcome, ...resortEvidence(observation, prior, incoming, observedAt, cacheKey, selection?.state.disputedAt),
                nordic: accepted ? data : cached?.reportedOn === reportedOn && cached?.reportedAt === reportedAt ? cached?.data : undefined };
        }
        if (kind === 'resort' && poll) {
            resortReportPolls.attempted++;
            if (poll === 'accepted') resortReportPolls.accepted++;
        }
    }
    for (const regional of groups) {
        const counts = pollCounts();
        const incoming = new Map(regional.rows.map(report => [report.areaId, report]));
        for (const { areaId } of regional.areas) {
            const details = byArea[areaId] ??= {};
            const stored = previousByArea.get(areaId);
            const cacheKey = `${regional.provider}/${areaId}`;
            const prior = observations?.[cacheKey] ?? (stored?.source.name === regional.provider ? regionalSummary(stored) : undefined);
            const next = incoming.get(areaId);
            const priorTime = decisionTime(prior);
            const nextTime = decisionTime(next);
            const older = priorTime && nextTime && Date.parse(nextTime) < Date.parse(priorTime);
            const keepToday = next?.nextDayOnly && skiDayStatus(prior, observedAt) !== 'unknown';
            const summary = next && !older && !keepToday ? retainObservation(prior, regionalSummary(next)) : prior;
            if (summary && observations) observations[cacheKey] = summary;
            const poll = regional.polls.get(areaId);
            const regionalStatus = skiDayStatus(summary, observedAt);
            countPoll(counts, poll, summary, prior, regionalStatus !== 'unknown');
            const diagnostic = { provider: regional.provider, poll: poll ?? 'cached' as const, failure: regional.reasons.get(areaId),
                retained: Boolean(summary && summary === prior), ...resortEvidence(summary, prior, next, observedAt, cacheKey, selection?.state.disputedAt),
                ...next?.nextDayOnly && { reason: 'next-day bulletin' } };
            const direct = currentReportsByArea.get(areaId);
            const schedule = direct && associationIds.has(areaId) && supersededBySchedule(direct, summary);
            const directBulletin = direct && (direct.reportedAt || direct.reportedOn || schedule) &&
                !isStationOnlyReport(direct) && !snowBulletin(direct);
            // Preserve an operator withdrawal. An association's earlier lift counts
            // must not hide a subsequent confirmed closure from a regional report.
            const newerClosure = associationIds.has(areaId) && matchesOperatingStatus(regionalStatus, 'closed') &&
                direct?.reportedAt && summary?.reportedAt && Date.parse(summary.reportedAt) > Date.parse(direct.reportedAt);
            if (directBulletin && !newerClosure && (details.resort?.freshness !== 'stale' || regionalStatus === 'unknown')) {
                details.regional = diagnostic;
                continue;
            }
            if (details.resort) details.operator = details.resort;
            details.resort = diagnostic;
            if (summary) {
                const observations = directBulletin ? undefined : direct;
                const row = withRegionalSummary(summary, observations);
                // A stale summary does not expire its separately dated inventory.
                if (directBulletin && direct.terrain?.source && direct.terrain.retrievedAt) row.terrain = direct.terrain;
                // Stations can be the only locally available evidence during a regional outage.
                if (!observations && stored?.snowByLocation && (prior || isStationOnlyReport(stored))) {
                    row.snowByLocation = stored.snowByLocation;
                }
                currentReportsByArea.set(areaId, retainObservation(stored, row));
            } else if (!direct && stored && isStationOnlyReport(stored)) {
                currentReportsByArea.set(areaId, stored);
            }
        }
        reportsByProvider.set(regional.provider, counts);
    }
    if (stations && stationReports) {
        const counts = reportsByProvider.get(stationReports.provider) ?? pollCounts();
        const stationRows = new Map(stations.rows.map(station => [station.areaId, station]));
        for (const areaId of stationReports.areaIds) {
            const station = stationRows.get(areaId);
            const stationReading = (report?: ResortReport) => report?.snowByLocation?.find(row => station
                ? row.source?.url === station.source.url : row.source?.name === stationReports.provider);
            // The direct cache omits supplemental observations. Compare the incoming
            // station against its last published sample, even on a report-only tick.
            const stored = previousByArea.get(areaId);
            const previousReading = stationReading(stored);
            const current = currentReportsByArea.get(areaId);
            const prior = current && previousReading ? mergeSnowStations(current, [previousReading]) : current;
            const next = station ? withSnowStation(prior, station) : prior;
            const reading = retainObservation(previousReading, stationReading(next));
            const poll = stations.polls.get(areaId);
            countPoll(counts, poll, reading, previousReading, false);
            (byArea[areaId] ??= {}).station = {
                provider: stationReports.provider, poll: poll ?? 'cached', failure: stations.reasons.get(areaId),
                retained: Boolean(reading && reading === previousReading),
                ...snowEvidence(areaId, reading?.observedAt, reading?.retrievedAt, observedAt),
            };
            if (next) currentReportsByArea.set(areaId, next);
        }
        reportsByProvider.set(stationReports.provider, counts);
    }
    const merged = [...currentReportsByArea.values()];
    const reportRows: ResortReport[] = (hosted ? hostedRows(merged) : merged)
        .map(row => retainObservation(previousByArea.get(row.areaId), catalogReport(row)))
        .sort((a, b) => a.areaId.localeCompare(b.areaId));
    const run: ConditionsRun = {
        checkedAt: new Date(observedAt).toISOString(), byArea, reports: Object.fromEntries(reportsByProvider), resortReportPolls,
        forecasts: forecastCounts(baseRows, baseByArea, forecasts, observedAt, byArea, 'forecast'),
        summitForecasts: forecastCounts(summitRows, summitByArea, summits, observedAt, byArea, 'summit'),
    };
    onRun?.(run);
    const received = {
        reports: new Set([...reports.polls, ...groups.flatMap(group => [...group.polls]), ...(stations?.polls ?? [])].filter(([, poll]) => poll === 'accepted').map(([areaId]) => areaId)).size,
        forecasts: run.forecasts.accepted, ...summitForecastAreas.length ? { summitForecasts: run.summitForecasts.accepted } : {},
    };
    const accepted = Boolean(received.reports || received.forecasts || received.summitForecasts);
    if (!accepted && (!selection || !previous)) throw Error('No valid ski conditions updates received');
    const manifestTime = previous ? Math.max(observedAt, Date.parse(previous.updatedAt) + 1) : observedAt;
    const updatedAt = new Date(manifestTime).toISOString();
    const reportAges = reportRows.flatMap(report => {
        const age = reportAgeHours(report, observedAt);
        return age === undefined ? [] : [{ id: report.areaId, age }];
    });
    const coverage = {
        areas: new Set([...areas, ...regionalReports.flatMap(group => group.areas), ...forecastAreas, ...summitForecastAreas].map(area => area.areaId)).size, reports: reportRows.length,
        recentReports: reportRows.filter(report => skiDayStatus(report, observedAt) !== 'unknown').length,
        reportAgesHours: Object.fromEntries(reportAges.map(({ id, age }) => [id, Math.round(age * 10) / 10])),
        reportFields: Object.fromEntries(reportFields.map(field => [field, reportRows.filter(report =>
            field === 'status' ? report.status !== 'unknown' : report[field] !== undefined).length])),
        forecasts: run.forecasts.current,
        summitForecasts: summitForecastAreas.length ? run.summitForecasts.current : undefined,
    };

    const reportsData = reportSnapshotSchema.parse({ version: 1, generatedAt: updatedAt, reports: reportRows });
    const forecastsData = forecastSnapshotSchema.parse({
        version: 1, generatedAt: updatedAt, forecasts: baseRows, summits: summitRows.length ? summitRows : undefined,
    });
    const reportsChanged = reportRows.length !== storedReports.length || reportRows.some((row, i) => row !== storedReports[i]);
    const forecastsChanged = run.forecasts.changed || run.summitForecasts.changed || baseRows.length !== previousForecasts.length ||
        summitRows.length !== previousSummits.length;
    if (selection && previous && !journal?.pending && sameCatalog && !reportsChanged && !forecastsChanged &&
        (!accepted || observedAt - Date.parse(previous.updatedAt) < 60 * 60_000)) {
        return { manifest: previous, coverage, received, run, reports: reportRows };
    }
    const reportsBody = reportsChanged ? serialize(reportsData, maxConditionsSnapshotBytes) : undefined;
    const forecastsBody = forecastsChanged ? serialize(forecastsData, maxConditionsSnapshotBytes) : undefined;
    const manifest = conditionsManifestSchema.parse({
        version: 1, updatedAt, catalogRevision, coverage,
        reports: reportsBody ? await writeVersion(store, 'reports', reportsBody) : oldReports?.file,
        forecasts: forecastsBody ? await writeVersion(store, 'forecasts', forecastsBody) : oldForecasts?.file,
        previousManifest: journal?.pending?.manifest.previousManifest ?? (previousObject && await writeVersion(store, 'manifest', previousObject.body)),
    });
    if (selection && reportsBody && manifest.reports) await writeOverview(store, manifest.reports, reportsData);
    const manifestBody = serialize(manifest, maxConditionsManifestBytes);
    const summaryAccepted = Boolean(run.resortReportPolls.accepted || journal?.pending?.summaryAccepted);
    if (journal && active?.catalogRevision !== catalogRevision &&
        (!summaryAccepted || !manifest.reports || !reportRows.length || !manifest.forecasts ||
            forecastCoverage(baseRows, forecastScope(forecastAreas), observedAt).failure)) {
        journal.pending = { baseHash, manifest, summaryAccepted };
        return { manifest, coverage, received, run, reports: reportsData.reports };
    }
    const historyPrefix = `history/${updatedAt.slice(0, 10)}/${updatedAt.replaceAll(':', '-')}`;
    if (!privateHistory && !hosted) await writeVersion(store, historyPrefix, serialize({ ...manifest, received, run }));
    await store.commit(manifestBody, previousObject);
    if (selection) selection.state.manifestHash = digest(manifestBody);
    if (journal) journal.pending = undefined;
    return { manifest, coverage, received, run, reports: reportsData.reports };
}
