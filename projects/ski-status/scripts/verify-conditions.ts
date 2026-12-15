import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { skiForecastMaxRefreshAgeMinutes } from '../../../shared/skiConditionsCache.ts';
import {
    conditionsFileDigest, conditionsManifestSchema, forecastSnapshotSchema, isCurrentForecast, isLinkOnlyReport, reportSnapshotSchema, skiDayStatus,
} from '../../../src/features/ski-status/conditions.ts';
import {
    decodeConditionsJson, maxConditionsManifestBytes, maxConditionsSnapshotBytes, readConditionsBytes,
} from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';

const minute = 60_000;
const publicFeed = 'https://data.rsmb.tv/ski-status/';
const defaultOrigins = ['https://www.rsmb.tv', 'https://release-preview.d38ki8k4lanh8s.amplifyapp.com'];

type VerificationOptions = {
    baseUrl?: string;
    origins?: readonly string[];
    notBefore?: string;
    maxPublicationAgeMinutes?: number;
    maxForecastAgeMinutes?: number;
    expectedBaseAreas?: readonly string[];
    expectedCatalogRevision?: string;
    now?: number;
};

export async function verifyConditions({
    baseUrl = publicFeed, origins = defaultOrigins, notBefore, maxPublicationAgeMinutes = 180,
    maxForecastAgeMinutes = skiForecastMaxRefreshAgeMinutes,
    expectedBaseAreas = baseUrl === publicFeed ? catalogBaseAreas() : undefined, expectedCatalogRevision, now = Date.now(),
}: VerificationOptions = {}) {
    const base = new URL(baseUrl);
    if (base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/') ||
        !(base.protocol === 'https:' || base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) {
        throw Error('Use an HTTPS feed directory or an HTTP loopback directory, with a trailing slash');
    }

    async function read(file: string, limit: number, checksum?: string) {
        let body: Uint8Array | undefined;
        let firstDigest: string | undefined;
        for (const origin of origins.length ? origins : [undefined]) {
            const response = await fetch(new URL(file, base), {
                headers: origin ? { Origin: origin } : undefined,
                credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8_000),
            });
            const bytes = await readConditionsBytes(response, limit, file);
            const allowed = response.headers.get('access-control-allow-origin');
            if (origin && allowed !== '*' && allowed !== origin) throw Error(`${file}: CORS disallows ${origin}`);
            const digest = createHash('sha256').update(bytes).digest('hex');
            if (checksum && digest !== checksum) throw Error(`${file}: Invalid checksum`);
            if (!checksum && firstDigest && digest !== firstDigest) throw Error('Manifest differs between browser origins');
            firstDigest ??= digest;
            body ??= bytes;
        }
        if (!body) throw Error(`${file}: Missing response`);
        return decodeConditionsJson(body);
    }

    const manifest = conditionsManifestSchema.parse(await read('manifest.json', maxConditionsManifestBytes));
    const publicationTime = Date.parse(manifest.updatedAt);
    if (publicationTime > now + minute || now - publicationTime > maxPublicationAgeMinutes * minute) {
        throw Error(`Manifest publication ${manifest.updatedAt} is outside the expected time window`);
    }
    if (notBefore && publicationTime < Date.parse(isoTime.parse(notBefore))) throw Error(`Manifest has not reached ${notBefore}`);
    if (expectedCatalogRevision !== undefined && manifest.catalogRevision !== expectedCatalogRevision) {
        throw Error(`Catalog revision mismatch. Expected ${expectedCatalogRevision}, received ${manifest.catalogRevision}`);
    }
    if (!manifest.reports || !manifest.forecasts) throw Error('Manifest is missing the reports or forecasts snapshot');
    const [reports, forecasts] = await Promise.all([
        read(manifest.reports, maxConditionsSnapshotBytes, conditionsFileDigest(manifest.reports)).then(value => reportSnapshotSchema.parse(value)),
        read(manifest.forecasts, maxConditionsSnapshotBytes, conditionsFileDigest(manifest.forecasts)).then(value => forecastSnapshotSchema.parse(value)),
    ]);
    if ([reports.generatedAt, forecasts.generatedAt].some(date => Date.parse(date) > publicationTime)) {
        throw Error('A snapshot is newer than its manifest');
    }
    if (!reports.reports.length || !forecasts.forecasts.length) throw Error('The public conditions feed has an empty snapshot');
    const linkOnly = reports.reports.find(isLinkOnlyReport);
    if (expectedCatalogRevision && linkOnly) throw Error(`Link-only report in release snapshot for ${linkOnly.areaId}`);
    const expected = new Set(expectedBaseAreas ?? forecasts.forecasts.map(row => row.areaId));
    const freshBaseForecasts = forecasts.forecasts.filter(row => expected.has(row.areaId) && isCurrentForecast(row, now) &&
        now - Date.parse(row.retrievedAt) <= maxForecastAgeMinutes * minute).length;
    if (freshBaseForecasts * 2 <= expected.size) {
        throw Error(`${freshBaseForecasts} of ${expected.size} expected base forecasts are within the ${maxForecastAgeMinutes}-minute refresh window`);
    }

    return {
        catalogRevision: manifest.catalogRevision,
        updatedAt: manifest.updatedAt, reportsGeneratedAt: reports.generatedAt, forecastsGeneratedAt: forecasts.generatedAt,
        reports: reports.reports.length, currentOperating: reports.reports.filter(report => skiDayStatus(report, now) !== 'unknown').length,
        forecasts: freshBaseForecasts, expectedBaseForecasts: expected.size,
        summitForecasts: forecasts.summits?.filter(forecast => isCurrentForecast(forecast, now)).length ?? 0,
        browserOrigins: origins,
    };
}

function catalogBaseAreas(points = conditionsForecastPoints()) {
    return points.bases.map(point => point.areaId);
}

function minutes(value: string, option: string) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) throw Error(`--${option} must be a positive number`);
    return number;
}

async function main() {
    const { values } = parseArgs({ options: {
        'base-url': { type: 'string' }, origin: { type: 'string', multiple: true }, 'not-before': { type: 'string' },
        'catalog-scope': { type: 'boolean', default: false },
        'publication-max-age-minutes': { type: 'string', default: '180' },
        'forecast-max-age-minutes': { type: 'string', default: String(skiForecastMaxRefreshAgeMinutes) }, 'wait-seconds': { type: 'string', default: '0' },
    } });
    const waitSeconds = Number(values['wait-seconds']);
    if (!Number.isFinite(waitSeconds) || waitSeconds < 0 || waitSeconds > 180) throw Error('--wait-seconds must be between 0 and 180');
    const points = values['catalog-scope'] ? conditionsForecastPoints() : undefined;
    const options: VerificationOptions = {
        baseUrl: values['base-url'], origins: values.origin ?? (values['base-url'] ? [] : undefined), notBefore: values['not-before'],
        maxPublicationAgeMinutes: minutes(values['publication-max-age-minutes'], 'publication-max-age-minutes'),
        maxForecastAgeMinutes: minutes(values['forecast-max-age-minutes'], 'forecast-max-age-minutes'),
        expectedBaseAreas: points && catalogBaseAreas(points),
        expectedCatalogRevision: points && await conditionsCatalogRevision(points),
    };
    const deadline = Date.now() + waitSeconds * 1000;
    for (;;) {
        try {
            console.log(JSON.stringify(await verifyConditions(options), null, 2));
            return;
        } catch (error) {
            const remaining = deadline - Date.now();
            if (remaining <= 0) throw error;
            console.warn(String(error));
            await new Promise<void>(resolve => setTimeout(resolve, Math.min(15_000, remaining)));
        }
    }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    await main().catch(error => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
