import { createHash } from 'node:crypto';
import { skiForecastMaxRefreshAgeMinutes } from '../../../shared/skiConditionsCache.ts';
import {
    conditionsFileDigest, conditionsManifestSchema, forecastSnapshotSchema, isCurrentForecast, isStationOnlyReport,
    mergeResortReports, reportAgeHours, reportSnapshotSchema, skiDayStatus, withSnowStation,
    type BaseForecast, type ResortReport,
} from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { manifestName, type ConditionsStore } from './conditions-store.ts';
import type { TerrainPolls } from './conditions-sources.ts';

type PilotArea = { areaId: string };
type CollectRows<T, Row> = (areas: readonly T[], previous: ReadonlyMap<string, Row>) => Promise<PromiseSettledResult<Row>[]>;
type Poll = 'accepted' | 'rejected';
type PollCounts = { attempted: number; accepted: number; rejected: number; changed: number; retained: number; current: number };
export type ReportProvider = { name: string; kind: 'resort' | 'station' };
export type ConditionsRun = {
    checkedAt: string;
    reports: Record<string, PollCounts>;
    resortReportPolls: Pick<PollCounts, 'attempted' | 'accepted'>;
    forecasts: PollCounts;
    summitForecasts: PollCounts;
};
type PublicationOptions<T extends PilotArea, F extends PilotArea> = {
    areas: readonly T[];
    forecastAreas: readonly F[];
    summitForecastAreas?: readonly F[];
    catalogRevision: string;
    refreshForecasts: boolean;
    fetchReport: (area: T, previous: ResortReport | undefined, record: (polls: TerrainPolls) => void) => Promise<ResortReport>;
    fetchForecasts: CollectRows<F, BaseForecast>;
    stationReports?: { provider: string; areaIds: readonly string[]; fetch: (areaId: string) => Promise<ResortReport> };
    reportProvider?: (area: T) => ReportProvider;
    onRun?: (run: ConditionsRun) => void;
    warn: (message: string) => void;
    now?: () => number;
};

function serialize(data: unknown, limit = Infinity) {
    const body = Buffer.from(`${JSON.stringify(data, null, 2)}\n`);
    if (body.length > limit) throw Error('Ski conditions publication exceeds the size limit');
    return body;
}
export const digest = (body: Buffer) => createHash('sha256').update(body).digest('hex');

async function readSnapshot<T extends { generatedAt: string }>(
    store: ConditionsStore, file: string | undefined, updatedAt: string | undefined, parse: (value: unknown) => T, warn: (message: string) => void,
) {
    if (!file || !updatedAt) return;
    const object = await store.read(file, maxConditionsSnapshotBytes);
    try {
        if (object && object.body.length > maxConditionsSnapshotBytes) throw Error('Snapshot exceeds the size limit');
        if (!object || digest(object.body) !== conditionsFileDigest(file)) throw Error('Invalid checksum or missing snapshot');
        const data = parse(decodeConditionsJson(object.body));
        if (Date.parse(data.generatedAt) > Date.parse(updatedAt)) throw Error('Snapshot is newer than its manifest');
        return { file, data };
    } catch (error) {
        warn(`${file}: ${String(error)}`);
    }
}

async function updateRows<T extends PilotArea, Row extends PilotArea>(
    areas: readonly T[], previous: Row[], collect: CollectRows<T, Row>, warn: (message: string) => void,
    needsUpdate?: (previous: Row | undefined) => boolean,
) {
    const lookup = new Set(areas.map(area => area.areaId));
    const rows = new Map(previous.filter(row => lookup.has(row.areaId)).map(row => [row.areaId, row]));
    const requested = needsUpdate ? areas.filter(area => needsUpdate(rows.get(area.areaId))) : areas;
    const results = requested.length ? await collect(requested, rows) : [];
    if (results.length !== requested.length) throw Error('Ski conditions collector returned a different number of results');
    const polls = new Map<string, Poll>();
    const failures = new Map<unknown, string[]>();
    for (const [index, result] of results.entries()) {
        const { areaId } = requested[index];
        if (result.status === 'rejected') {
            polls.set(areaId, 'rejected');
            const affected = failures.get(result.reason) ?? [];
            affected.push(areaId);
            failures.set(result.reason, affected);
        } else if (result.value.areaId === areaId) {
            rows.set(areaId, result.value);
            polls.set(areaId, 'accepted');
        } else {
            polls.set(areaId, 'rejected');
            warn(`${areaId}: Provider returned ${result.value.areaId}`);
        }
    }
    for (const [reason, affected] of failures) warn(`${affected.join(', ')}: ${String(reason)}`);
    return { rows: [...rows.values()].sort((first, second) => first.areaId.localeCompare(second.areaId)), polls };
}

function evidence(row: unknown) {
    return JSON.stringify(row, (key, value: unknown) => {
        if (key === 'retrievedAt' || key === 'feedUpdatedAt') return;
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        // Parsed snapshots and provider objects can have different property orders.
        return Object.fromEntries(Object.entries(value).sort(([first], [second]) => first.localeCompare(second)));
    });
}

function retainObservation<T>(prior: T | undefined, next: T): T {
    return prior && prior !== next && evidence(prior) === evidence(next) ? prior : next;
}

function retainReport(prior: ResortReport | undefined, next: ResortReport | undefined, now: number, separateTerrain: boolean) {
    if (!prior || !next || prior === next) return { summary: next, row: next };
    const merged = mergeResortReports(prior, next, now);
    if (!separateTerrain) {
        const row = retainObservation(prior, merged);
        return { summary: row, row };
    }
    // Independent sources share a snapshot row. A change in one must not refresh the other.
    const terrain = retainObservation(prior.terrain, merged.terrain);
    const sameSummary = evidence({ ...prior, terrain: undefined }) === evidence({ ...merged, terrain: undefined });
    const summary = sameSummary ? prior : merged;
    return { summary, row: terrain === summary.terrain ? summary : { ...summary, terrain } };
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

function forecastCounts(rows: BaseForecast[], previous: ReadonlyMap<string, BaseForecast>, polls: ReadonlyMap<string, Poll>, now: number) {
    const counts = pollCounts();
    const byArea = new Map(rows.map(row => [row.areaId, row]));
    for (const areaId of new Set([...byArea.keys(), ...polls.keys()])) {
        const row = byArea.get(areaId);
        countPoll(counts, polls.get(areaId), row, previous.get(areaId), Boolean(row && isCurrentForecast(row, now)));
    }
    return counts;
}

async function writeVersion(store: ConditionsStore, prefix: string, body: Buffer) {
    const file = `${prefix}-${digest(body)}.json`;
    await store.write(file, body);
    return file;
}

const reportFields: (keyof ResortReport)[] = [
    'status', 'lifts', 'trails', 'acres', 'baseCm', 'snowfallCm', 'temperature', 'nightOpen', 'opensOn', 'terrain',
    'snowByLocation', 'forecastDays',
];

export async function publishConditions<T extends PilotArea, F extends PilotArea>(store: ConditionsStore, {
    areas, forecastAreas, summitForecastAreas = [], catalogRevision, refreshForecasts, fetchReport, fetchForecasts, stationReports,
    reportProvider = () => ({ name: 'Operator', kind: 'resort' }), onRun, warn, now = Date.now,
}: PublicationOptions<T, F>) {
    const previousObject = await store.read(manifestName, maxConditionsManifestBytes);
    if (previousObject && previousObject.body.length > maxConditionsManifestBytes) throw Error('Ski conditions manifest exceeds the size limit');
    const previous = previousObject && conditionsManifestSchema.parse(decodeConditionsJson(previousObject.body));
    const [oldReports, oldForecasts] = await Promise.all([
        readSnapshot(store, previous?.reports, previous?.updatedAt, reportSnapshotSchema.parse, warn),
        readSnapshot(store, previous?.forecasts, previous?.updatedAt, forecastSnapshotSchema.parse, warn),
    ]);
    const previousReports = oldReports?.data.reports ?? [];
    const previousForecasts = oldForecasts?.data.forecasts ?? [];
    const previousSummits = oldForecasts?.data.summits ?? [];
    const collectionStartedAt = now();
    const sameCatalog = previous?.catalogRevision === catalogRevision;
    const needsForecast = (prior: BaseForecast | undefined) => refreshForecasts || !prior || !isCurrentForecast(prior, collectionStartedAt)
        || collectionStartedAt - Date.parse(prior.retrievedAt) > skiForecastMaxRefreshAgeMinutes * 60_000;
    // A collector can publish named terrain even if the separate resort summary failed.
    const terrainPolls = new Map<string, TerrainPolls>();
    const [reports, forecasts, summits, stations] = await Promise.all([
        updateRows(areas, previousReports, (requested, cached) => Promise.allSettled(
            requested.map(async area => fetchReport(area, cached.get(area.areaId), polls => terrainPolls.set(area.areaId, polls)))), warn),
        updateRows(forecastAreas, sameCatalog ? previousForecasts : [], fetchForecasts, warn, needsForecast),
        updateRows(summitForecastAreas, sameCatalog ? previousSummits : [], fetchForecasts, message => warn(`Summit ${message}`), needsForecast),
        stationReports && updateRows(stationReports.areaIds.map(areaId => ({ areaId })), [] as ResortReport[],
            requested => Promise.allSettled(requested.map(({ areaId }) => stationReports.fetch(areaId))), message => warn(`${stationReports.provider} ${message}`)),
    ]);
    const observedAt = now();
    const reportsByArea = new Map(previousReports.map(report => [report.areaId, report]));
    const baseByArea = new Map(previousForecasts.map(forecast => [forecast.areaId, forecast]));
    const summitByArea = new Map(previousSummits.map(forecast => [forecast.areaId, forecast]));
    const baseRows = forecasts.rows.map(row => retainObservation(baseByArea.get(row.areaId), row));
    const summitRows = summits.rows.map(row => retainObservation(summitByArea.get(row.areaId), row));
    const reportsByProvider = new Map<string, PollCounts>();
    const resortReportPolls = { attempted: 0, accepted: 0 };
    const currentReportsByArea = new Map(reports.rows.map(report => [report.areaId, report]));
    for (const area of areas) {
        const { name, kind } = reportProvider(area);
        const parts = terrainPolls.get(area.areaId);
        const prior = reportsByArea.get(area.areaId);
        const { summary, row } = retainReport(prior, currentReportsByArea.get(area.areaId), observedAt, Boolean(parts));
        if (row) currentReportsByArea.set(area.areaId, row);
        if (parts) {
            const terrainName = `${name} terrain`;
            const terrainCounts = reportsByProvider.get(terrainName) ?? pollCounts();
            countPoll(terrainCounts, parts.terrain, row?.terrain, prior?.terrain, false);
            reportsByProvider.set(terrainName, terrainCounts);
            if (!parts.summary) continue;
        }
        const poll = parts ? parts.summary : reports.polls.get(area.areaId);
        const counts = reportsByProvider.get(name) ?? pollCounts();
        // A snapshot can exist solely to carry a station reading or a separate inventory.
        const fallbackOnly = prior && kind === 'resort' && (isStationOnlyReport(prior)
            || (parts && prior.terrain?.source?.url === prior.source.url));
        const observation = poll === 'rejected' ? (fallbackOnly ? undefined : prior) : summary;
        countPoll(counts, poll, observation, prior, skiDayStatus(observation, observedAt) !== 'unknown');
        reportsByProvider.set(name, counts);
        if (kind === 'resort' && poll) {
            resortReportPolls.attempted++;
            if (poll === 'accepted') resortReportPolls.accepted++;
        }
    }
    if (stations && stationReports) {
        const counts = reportsByProvider.get(stationReports.provider) ?? pollCounts();
        const byArea = new Map(stations.rows.map(station => [station.areaId, station]));
        for (const areaId of stationReports.areaIds) {
            const station = byArea.get(areaId);
            const prior = currentReportsByArea.get(areaId);
            const next = station ? withSnowStation(prior, station) : prior;
            const hadStation = prior?.snowByLocation?.some(row => row.source);
            countPoll(counts, station ? 'accepted' : 'rejected', station || hadStation ? next : undefined, hadStation ? prior : undefined, false);
            if (next) currentReportsByArea.set(areaId, next);
        }
        reportsByProvider.set(stationReports.provider, counts);
    }
    const reportRows = [...currentReportsByArea.values()].sort((a, b) => a.areaId.localeCompare(b.areaId));
    const run: ConditionsRun = {
        checkedAt: new Date(observedAt).toISOString(), reports: Object.fromEntries(reportsByProvider), resortReportPolls,
        forecasts: forecastCounts(baseRows, baseByArea, forecasts.polls, observedAt),
        summitForecasts: forecastCounts(summitRows, summitByArea, summits.polls, observedAt),
    };
    onRun?.(run);
    const received = {
        reports: new Set([...reports.polls, ...(stations?.polls ?? [])].filter(([, poll]) => poll === 'accepted').map(([areaId]) => areaId)).size,
        forecasts: run.forecasts.accepted, ...summitForecastAreas.length ? { summitForecasts: run.summitForecasts.accepted } : {},
    };
    if (!received.reports && !received.forecasts && !received.summitForecasts) throw Error('No valid ski conditions updates received');
    const manifestTime = previous ? Math.max(observedAt, Date.parse(previous.updatedAt) + 1) : observedAt;
    const updatedAt = new Date(manifestTime).toISOString();
    const reportAges = reportRows.flatMap(report => {
        const age = reportAgeHours(report, observedAt);
        return age === undefined ? [] : [{ id: report.areaId, age }];
    });
    const coverage = {
        areas: new Set([...areas, ...forecastAreas, ...summitForecastAreas].map(area => area.areaId)).size, reports: reportRows.length,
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
    const reportsChanged = reportRows.length !== previousReports.length || reportRows.some(row => row !== reportsByArea.get(row.areaId));
    const forecastsChanged = run.forecasts.changed || run.summitForecasts.changed || baseRows.length !== previousForecasts.length ||
        summitRows.length !== previousSummits.length;
    const reportsBody = reportsChanged ? serialize(reportsData, maxConditionsSnapshotBytes) : undefined;
    const forecastsBody = forecastsChanged ? serialize(forecastsData, maxConditionsSnapshotBytes) : undefined;
    const manifest = conditionsManifestSchema.parse({
        version: 1, updatedAt, catalogRevision, coverage,
        reports: reportsBody ? await writeVersion(store, 'reports', reportsBody) : oldReports?.file,
        forecasts: forecastsBody ? await writeVersion(store, 'forecasts', forecastsBody) : oldForecasts?.file,
        previousManifest: previousObject && await writeVersion(store, 'manifest', previousObject.body),
    });
    const manifestBody = serialize(manifest, maxConditionsManifestBytes);
    const historyPrefix = `history/${updatedAt.slice(0, 10)}/${updatedAt.replaceAll(':', '-')}`;
    await writeVersion(store, historyPrefix, serialize({ ...manifest, received, run }));
    await store.commit(manifestBody, previousObject);
    return { manifest, coverage, received, run };
}
