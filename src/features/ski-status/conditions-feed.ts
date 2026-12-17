import { skiConditionsDirectory } from '../../../shared/skiConditionsCache';
import { hostedRows } from '../../../shared/skiHostedReport';
import {
    conditionsFileDigest, conditionsManifestSchema, forecastSnapshotSchema, reportSnapshotSchema,
    type ConditionsManifest, type ForecastSnapshot, type ReportSnapshot,
} from './conditions';
import { decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes, readConditionsBytes } from './conditions-response';

const localFeed = import.meta.env.DEV && import.meta.env.VITE_SKI_CONDITIONS_LOCAL;
const useLocalFeed = localFeed === '1' || localFeed === 'rockies';
const baseUrl = useLocalFeed
    ? new URL(`/${skiConditionsDirectory(localFeed === 'rockies')}/`, window.location.origin).href
    : 'https://data.rsmb.tv/ski-status/';

type Snapshot<T> = { file: string; data: T; overview?: boolean };
export type ConditionsFeed = {
    manifest?: ConditionsManifest;
    reports?: Snapshot<ReportSnapshot>;
    forecasts?: Snapshot<ForecastSnapshot>;
};

async function getFile(file: string, signal: AbortSignal, limit: number) {
    const response = await fetch(new URL(file, baseUrl), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
        credentials: 'omit',
        redirect: 'error',
    });
    return readConditionsBytes(response, limit, 'Ski conditions');
}

async function loadSnapshot<T extends { generatedAt: string }>(
    file: string | undefined, previous: Snapshot<T> | undefined, updatedAt: number, signal: AbortSignal, parse: (value: unknown) => T,
) {
    if (!file) return undefined;
    if (file === previous?.file) return previous;
    const bytes = await getFile(file, signal, maxConditionsSnapshotBytes);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== conditionsFileDigest(file)) throw Error(`Invalid checksum for ${file}`);
    const data = parse(decodeConditionsJson(bytes));
    if (Date.parse(data.generatedAt) > updatedAt) throw Error(`Snapshot is newer than its manifest for ${file}`);
    return { file, data };
}

async function loadReports(file: string | undefined, previous: Snapshot<ReportSnapshot> | undefined, updatedAt: number,
    signal: AbortSignal, overview: boolean) {
    if (file && previous?.file === file && (!previous.overview || overview)) return previous;
    const parse = (value: unknown) => {
        const snapshot = reportSnapshotSchema.parse(value);
        if (localFeed === '1') return snapshot;
        return { ...snapshot, reports: hostedRows(snapshot.reports) };
    };
    if (overview && file) {
        try {
            const index = decodeConditionsJson(await getFile(file.replace('.json', '.overview.json'), signal, 512));
            if (index && typeof index === 'object' && 'reports' in index && index.reports === file &&
                'file' in index && typeof index.file === 'string' && /^reports-[a-f0-9]{64}\.json$/.test(index.file)) {
                const snapshot = await loadSnapshot(index.file, undefined, updatedAt, signal, parse);
                if (snapshot) return { ...snapshot, file, overview: true };
            }
        } catch {
            // Older publications and incomplete indexes fall back to the full, verified snapshot.
            signal.throwIfAborted();
        }
    }
    return loadSnapshot(file, undefined, updatedAt, signal, parse);
}

export async function loadConditionsFeed(previous: ConditionsFeed, signal: AbortSignal, overview = false): Promise<ConditionsFeed> {
    const manifest = conditionsManifestSchema.parse(decodeConditionsJson(await getFile('manifest.json', signal, maxConditionsManifestBytes)));
    const updatedAt = Date.parse(manifest.updatedAt);
    const lastUpdate = previous.manifest ? Date.parse(previous.manifest.updatedAt) : -Infinity;
    if (updatedAt < lastUpdate) throw Error('Ski conditions manifest is older than the last verified publication');
    if (updatedAt === lastUpdate &&
        (manifest.reports !== previous.manifest?.reports || manifest.forecasts !== previous.manifest?.forecasts)) {
        throw Error('Ski conditions manifest changed its snapshots without a new publication time');
    }

    const [reportResult, forecastResult] = await Promise.allSettled([
        loadReports(manifest.reports, previous.reports, updatedAt, signal, overview),
        loadSnapshot(manifest.forecasts, previous.forecasts, updatedAt, signal, forecastSnapshotSchema.parse),
    ]);
    const reports = reportResult.status === 'fulfilled' && reportResult.value ? reportResult.value : previous.reports;
    const forecasts = forecastResult.status === 'fulfilled' && forecastResult.value ? forecastResult.value : previous.forecasts;
    if (updatedAt === lastUpdate && reports === previous.reports && forecasts === previous.forecasts) return previous;
    return { manifest, reports, forecasts };
}
