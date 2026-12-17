import { forecastSnapshotSchema, isCurrentForecast, isSkiingStatus, reportAgeLabel, skiDayStatus,
    type BaseForecast, type ConditionsManifest, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { hostedReport } from '../../../shared/skiHostedReport.ts';
import { forecastEpoch, type CollectorState, type Selection } from './collection-schedule.ts';
import { resortEvidence, type TerrainPolls } from './conditions-diagnostics.ts';
import { readSnapshot, retainReport } from './conditions-publication.ts';
import type { conditionsReportSources } from './conditions-report-sources.ts';
import type { ConditionsStore } from './conditions-store.ts';
import type { fetchOpenMeteoForecasts, ForecastPoint } from './conditions-sources.ts';
import { observationProvider, sourceObservation, sourceProvenance } from './provider-dependency.ts';

type Sources = ReturnType<typeof conditionsReportSources>;
type Report = ResortReport & { nextDayOnly?: boolean };
type Observation = { result: Promise<Report>; parts?: TerrainPolls; failed?: boolean };
const key = (provider: string, id: string) => provider + '/' + id;
const forecastKey = (point: Pick<ForecastPoint, 'areaId' | 'location'>) => key(point.areaId, point.location);

// Share one tick of upstream work. Each publisher still runs its own selection,
// merge, activation checks, journal and snapshot writes. Only the first can fetch.
export class TrialWindow {
    private readonly observations = new Map<string, Observation>();
    private readonly weather = new Map<string, PromiseSettledResult<BaseForecast>>();
    private published?: { state: CollectorState; revision: string };

    // Only a successful personal publication can supply a previous observation.
    // Keep these out of the request map and the hosted activation counters.
    rememberReports(state: CollectorState, revision: string) {
        if (state.scope === 'local' && state.manifestHash && !state.pending) this.published = { state, revision };
    }

    recoverReports(sources: Sources, target: CollectorState, revision: string, now: number,
        snapshot?: ReadonlyMap<string, ResortReport>) {
        const recovered: string[] = [];
        if (!this.published || this.published.revision !== revision || target.scope !== 'hosted') return recovered;
        const { state } = this.published;
        for (const { areaId, provider } of sources.areas) {
            if (provider.kind !== 'resort' && provider.kind !== 'association') continue;
            const id = key(provider.name, areaId);
            const shared = this.observations.get(id);
            if (state.primaryProviders[areaId] !== provider.name ||
                (shared && !shared.failed && shared.parts?.summary?.poll !== 'rejected')) continue;
            const row = sourceObservation(state.observations, provider.name, areaId);
            if (!row || sourceProvenance(areaId, provider.name, row.source.name).origin === 'unknown' ||
                reportAgeLabel(row, now) || hostedReport(row) !== row) continue;
            const published = snapshot?.get(areaId);
            const prior = sourceObservation(target.observations, provider.name, areaId) ??
                (published && observationProvider(published) === provider.name ? published : undefined);
            if (prior && (prior.source.url !== row.source.url || Date.parse(row.retrievedAt) < Date.parse(prior.retrievedAt))) continue;
            const clock = row.reportedAt && Date.parse(row.reportedAt);
            const sameTime = typeof clock === 'number' && prior?.reportedAt && clock === Date.parse(prior.reportedAt);
            if (typeof clock === 'number' && state.disputedAt[id] === clock && sameTime) target.disputedAt[id] = clock;
            // A correction can withdraw service without moving the source clock.
            // A cached opening at that clock cannot undo a hosted withdrawal.
            if (prior && (Date.parse(row.retrievedAt) === Date.parse(prior.retrievedAt) ||
                (prior.reportedAt && !row.reportedAt && !reportAgeLabel(prior, now)) ||
                (sameTime && isSkiingStatus(row.status) && !isSkiingStatus(skiDayStatus(prior, now))))) continue;
            const merged = retainReport(prior, row, now, provider.kind, false).row;
            if (!merged || merged === prior) continue;
            target.observations[id] = merged;
            resortEvidence(merged, prior, row, now, id, target.disputedAt);
            if (typeof clock === 'number' && state.disputedAt[id] === clock && merged.reportedAt === row.reportedAt) {
                target.disputedAt[id] = clock;
            }
            const nordic = state.nordic[areaId];
            if (nordic && nordic.reportedOn === merged.reportedOn && nordic.reportedAt === merged.reportedAt) target.nordic[areaId] = nordic;
            else delete target.nordic[areaId];
            recovered.push(areaId);
        }
        return recovered;
    }

    // The two trials can start in different forecast windows. Warm the second from
    // the verified catalog snapshot without changing any source time.
    async warmForecasts(store: ConditionsStore, manifest: ConditionsManifest, revision: string, now = Date.now()) {
        if (manifest.catalogRevision !== revision) throw Error('Trial catalog mismatch');
        const snapshot = await readSnapshot(store, manifest.forecasts, manifest.updatedAt, forecastSnapshotSchema.parse,
            reason => { throw Error(reason); });
        if (!snapshot) return;
        for (const value of [...snapshot.data.forecasts, ...snapshot.data.summits ?? []]) {
            if (!isCurrentForecast(value, now) || forecastEpoch(Date.parse(value.retrievedAt)) !== forecastEpoch(now)) continue;
            const id = forecastKey(value);
            if (!this.weather.has(id)) this.weather.set(id, { status: 'fulfilled', value });
        }
    }

    inputs(sources: Sources, selection: Selection, forecasts: typeof fetchOpenMeteoForecasts, hosted: boolean, reports: boolean,
        points: { bases: ForecastPoint[]; summits: ForecastPoint[] }) {
        const read = (name: string, id: string, request: (record: (parts: TerrainPolls) => void) => Promise<Report>,
            record?: (parts: TerrainPolls) => void) => {
            const k = key(name, id);
            if (hosted) {
                const saved = this.observations.get(k);
                if (!saved) throw Error('No shared report');
                if (saved.parts) record?.(saved.parts);
                return saved.result;
            }
            const entry: Observation = { result: Promise.resolve().then(() => request(parts => {
                entry.parts = parts;
                record?.(parts);
            })).catch(error => {
                entry.failed = true;
                throw error;
            }) };
            this.observations.set(k, entry);
            return entry.result;
        };
        const areas = sources.areas.map(area => ({
            ...area, fetch: async (previous: ResortReport | undefined, record: (parts: TerrainPolls) => void) => {
                let parts: TerrainPolls | undefined;
                const row = await read(area.provider.name, area.areaId, save => area.fetch(previous, save), data => {
                    parts = data;
                    record(data);
                });
                // A combined reader can retain a personal summary when only its
                // terrain request succeeds. Rebuild it from the hosted prior.
                if (hosted && parts && !parts.snow && parts.summary?.poll !== 'accepted' && row.terrain?.source && row.terrain.retrievedAt) {
                    return { ...previous ?? { areaId: row.areaId, source: row.terrain.source,
                        retrievedAt: row.terrain.retrievedAt, status: 'unknown' as const }, terrain: row.terrain };
                }
                return row;
            },
        }));
        const station = sources.stationReports;
        const stationReports = station && { ...station, fetch: (id: string) => read(station.provider, id, () => station.fetch(id)) };
        const regionalReports = sources.regionalReports.map(group => ({
            ...group, collect: async (requested: readonly { areaId: string }[]) => {
                const batch = !hosted && group.collect(requested);
                return Promise.allSettled(requested.map(({ areaId }, i) => read(group.provider, areaId, async () => {
                    if (!batch) throw Error('No shared regional report');
                    const row = (await batch)[i];
                    if (row.status === 'rejected') throw row.reason;
                    return row.value;
                })));
            },
        }));
        const fetchForecasts = async (points: readonly ForecastPoint[]) => {
            if (hosted) return points.map(point => this.weather.get(forecastKey(point)) ??
                { status: 'rejected' as const, reason: Error('Missing shared forecast') });
            const rows = await forecasts(points);
            rows.forEach((row, i) => this.weather.set(forecastKey(points[i]), row));
            return rows;
        };
        // Cached personal rows must never appear as successful hosted polls. In
        // particular, an unavailable source cannot unlock the first publication.
        const available = new Set<string>();
        if (hosted && !reports) {
            for (const [level, list] of [['forecast', points.bases], ['summit', points.summits]] as const) {
                for (const point of list) if (this.weather.has(forecastKey(point))) available.add(key(level, point.areaId));
            }
        }
        const replay: Selection = {
            ...selection, due: (provider, id) => reports && this.observations.has(key(provider, id)),
            forecast: (level, id) => available.has(key(level, id)) && selection.forecast(level, id),
        };
        return { areas, regionalReports, stationReports, fetchForecasts, selection: hosted ? replay : selection };
    }

    get hasReports() { return this.observations.size > 0; }
    get hasWeather() { return this.weather.size > 0; }
}
