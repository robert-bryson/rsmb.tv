import { forecastSnapshotSchema, isCurrentForecast, type BaseForecast, type ConditionsManifest, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { forecastEpoch, type Selection } from './collection-schedule.ts';
import type { TerrainPolls } from './conditions-diagnostics.ts';
import { readSnapshot } from './conditions-publication.ts';
import type { conditionsReportSources } from './conditions-report-sources.ts';
import type { ConditionsStore } from './conditions-store.ts';
import type { fetchOpenMeteoForecasts, ForecastPoint } from './conditions-sources.ts';

type Sources = ReturnType<typeof conditionsReportSources>;
type Report = ResortReport & { nextDayOnly?: boolean };
type Observation = { result: Promise<Report>; parts?: TerrainPolls };
const key = (provider: string, id: string) => provider + '/' + id;
const forecastKey = (point: Pick<ForecastPoint, 'areaId' | 'location'>) => key(point.areaId, point.location);

// Share one tick of upstream work. Each publisher still runs its own selection,
// merge, activation checks, journal and snapshot writes. Only the first can fetch.
export class TrialWindow {
    private readonly observations = new Map<string, Observation>();
    private readonly weather = new Map<string, PromiseSettledResult<BaseForecast>>();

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
            })) };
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
