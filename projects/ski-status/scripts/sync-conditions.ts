import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { skiConditionsDirectory } from '../../../shared/skiConditionsCache.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { resortPeaks } from '../../../src/features/ski-status/resortPeaks.ts';
import { digest, publishConditions, type ConditionsRun } from './conditions-publication.ts';
import { fetchOpenDataHubReport, fetchOpenMeteoForecasts, pilotAreas, type ForecastPoint } from './conditions-sources.ts';
import { withConditionsStore } from './conditions-store.ts';
import { fetchLakeLouiseReport, lakeLouiseBase } from './lake-louise-source.ts';
import { fetchOperatorSnowReport, operatorSnowAreas } from './operator-snow-source.ts';
import { fetchReportPalReport, mammothBase, reportPalAreas } from './report-pal-source.ts';
import { fetchSkiBig3Report, skiBig3Areas } from './ski-big3-source.ts';
import { fetchSnotelReport, snotelAreas } from './snotel-source.ts';

const { values: options } = parseArgs({ options: {
    directory: { type: 'string' },
    bucket: { type: 'string' },
    diagnostics: { type: 'string' },
    forecasts: { type: 'boolean', default: false },
    'rockies-pilot': { type: 'boolean', default: false },
} });

const rockiesPilot = options['rockies-pilot'];
if (rockiesPilot && options.bucket) throw Error('The Rockies pilot is local pending feed reuse confirmation.');
const directory = options.directory ?? skiConditionsDirectory(rockiesPilot ?? false);
type ReportArea = typeof pilotAreas[number] | typeof skiBig3Areas[number] | typeof lakeLouiseBase
    | typeof reportPalAreas[number] | typeof operatorSnowAreas[number] | typeof snotelAreas[number];
const regularReports = [...pilotAreas, lakeLouiseBase, ...reportPalAreas, ...operatorSnowAreas];
const regularIds = new Set<string>(regularReports.map(area => area.areaId));
const supplementalStations = new Map(snotelAreas.filter(area => regularIds.has(area.areaId)).map(area => [String(area.areaId), area]));
const areas: readonly ReportArea[] = rockiesPilot ? [lakeLouiseBase, ...skiBig3Areas]
    : [...regularReports, ...snotelAreas.filter(area => !regularIds.has(area.areaId))];
const initialForecasts = rockiesPilot ? [lakeLouiseBase, ...skiBig3Areas] : [...pilotAreas, lakeLouiseBase, mammothBase];
const catalogById = new Map(skiAreas.map(area => [area.id, area]));
const forecastAreas = new Map<string, ForecastPoint>(initialForecasts.map(area => [
    area.areaId, { ...area, timeZone: catalogById.get(area.areaId)?.location.timeZone },
]));
const summitForecastAreas: ForecastPoint[] = [];
if (!rockiesPilot) {
    // Buffalo's at the upper Mountaintop Express terminal. The operator's winter map gives 3,430 m.
    // https://assets.vailresorts.com/-/media/vail/files/vail-mountain-grooming-map.ashx?la=en
    // https://www.openstreetmap.org/way/95407543
    summitForecastAreas.push({ areaId: 'vail-mountain', location: 'Mountaintop Express upper terminal',
        latitude: 39.605172, longitude: -106.3569884, elevationM: 3430, timeZone: catalogById.get('vail-mountain')?.location.timeZone });
    for (const area of skiAreas) {
        const base = area.location.base;
        if (!base || area.skiing === 'indoor' || area.skiing === 'dry-slope' || forecastAreas.has(area.id)) continue;
        const [longitude, latitude] = base.coordinates;
        forecastAreas.set(area.id, { areaId: area.id, location: base.name, latitude, longitude, timeZone: area.location.timeZone });
    }
    for (const peak of resortPeaks) {
        if (peak.elevationFt === undefined) continue;
        for (const { areaId, forecast } of peak.trailMaps) {
            if (!forecast) continue;
            const timeZone = catalogById.get(areaId)?.location.timeZone;
            if (!timeZone) throw Error(`Missing local ski time zone for summit forecast at ${areaId}`);
            const [longitude, latitude] = peak.coordinates;
            summitForecastAreas.push({ areaId, location: peak.name, latitude, longitude, timeZone, elevationM: Math.round(peak.elevationFt * 0.3048) });
        }
    }
}
for (const { areaId } of areas) {
    if (!catalogById.has(areaId)) throw Error(`Unknown ski area for conditions: ${areaId}`);
}
const root = new URL('../data/', import.meta.url);
const catalogFiles = await Promise.all(['areas.json', 'locations.json', 'resort-bases.json', 'resort-peaks.json']
    .map(file => readFile(new URL(file, root))));
const forecastLocations = Buffer.from(JSON.stringify({ bases: [...forecastAreas.values()], summits: summitForecastAreas }));
const catalogRevision = digest(Buffer.concat([...catalogFiles, forecastLocations]));

function reportProvider(area: ReportArea) {
    if ('sourceId' in area) return 'Open Data Hub';
    if ('feed' in area) return 'SkiBig3';
    if ('station' in area) return 'USDA NRCS SNOTEL';
    if ('location' in area) return 'Lake Louise';
    return 'feedId' in area ? 'Report Pal' : 'Operator pages';
}

let run: ConditionsRun | undefined;
let publishedAt: string | undefined;
try {
    const { manifest, coverage, received } = await withConditionsStore(resolve(directory), options.bucket, store => publishConditions(store, {
        areas, forecastAreas: [...forecastAreas.values()], summitForecastAreas, catalogRevision, refreshForecasts: options.forecasts,
        reportProvider,
        stationReports: rockiesPilot ? undefined : {
            areaIds: [...supplementalStations.keys()],
            fetch: areaId => {
                const station = supplementalStations.get(areaId);
                if (!station) throw Error(`Missing SNOTEL station for ${areaId}`);
                return fetchSnotelReport(station);
            },
        },
        onRun: details => { run = details; },
        fetchReport: (area, previous) => {
            if ('sourceId' in area) return fetchOpenDataHubReport(area, previous);
            if ('feed' in area) return fetchSkiBig3Report(area);
            if ('station' in area) return fetchSnotelReport(area);
            if ('location' in area) return fetchLakeLouiseReport();
            const resort = catalogById.get(area.areaId);
            if (!resort?.reportUrl) throw Error(`Missing operator report URL for ${area.areaId}`);
            const { timeZone } = resort.location;
            if (!timeZone) throw Error(`Missing local ski time zone for ${area.areaId}`);
            return 'feedId' in area ? fetchReportPalReport(area, timeZone, resort.reportUrl)
                : fetchOperatorSnowReport(area, timeZone, resort.reportUrl);
        },
        fetchForecasts: fetchOpenMeteoForecasts, warn: console.error,
    }));
    publishedAt = manifest.updatedAt;
    console.log(JSON.stringify({ publishedAt, coverage, received, run }, null, 2));
} finally {
    if (options.diagnostics) await writeFile(options.diagnostics, `${JSON.stringify({ publishedAt, run }, null, 2)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
        const rows = run && [...Object.entries(run.reports), ['Open-Meteo base', run.forecasts] as const,
            ['Open-Meteo summit', run.summitForecasts] as const];
        for (const [provider, { attempted, accepted }] of rows ?? []) {
            if (attempted && !accepted) console.warn(`::warning title=Ski conditions provider unavailable::${provider} rejected all ${attempted} requested updates.`);
        }
        const table = rows?.map(([provider, { attempted, accepted, rejected, changed, retained, current }]) =>
            `| ${provider} | ${attempted} | ${accepted} | ${rejected} | ${changed} | ${retained} | ${current} |`).join('\n');
        await appendFile(process.env.GITHUB_STEP_SUMMARY, [
            '## Ski conditions', '', publishedAt ? `Manifest written at ${publishedAt}.` : 'Publication failed.', '',
            ...table ? ['| Provider | Attempted | Accepted | Rejected | Changed | Retained after poll | Current operating or forecast |',
                '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', table, ''] : [],
        ].join('\n'));
    }
}
