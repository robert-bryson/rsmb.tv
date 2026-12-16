import { appendFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { skiConditionsDirectory } from '../../../shared/skiConditionsCache.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';
import { publishConditions, type ConditionsRun } from './conditions-publication.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { fetchOpenMeteoForecasts } from './conditions-sources.ts';
import { withConditionsStore } from './conditions-store.ts';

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
const { areas, stationReports } = conditionsReportSources(rockiesPilot);
const forecastPoints = conditionsForecastPoints(rockiesPilot);
const { bases: forecastAreas, summits: summitForecastAreas } = forecastPoints;
const catalogRevision = await conditionsCatalogRevision(forecastPoints);

let run: ConditionsRun | undefined;
let publishedAt: string | undefined;
try {
    const { manifest, coverage, received } = await withConditionsStore(resolve(directory), options.bucket, store => publishConditions(store, {
        areas, forecastAreas, summitForecastAreas, catalogRevision, refreshForecasts: options.forecasts,
        stationReports,
        reportProvider: area => area.provider,
        fetchReport: (area, previous, record) => area.fetch(previous, record),
        onRun: details => { run = details; },
        fetchForecasts: fetchOpenMeteoForecasts, warn: console.error,
    }));
    publishedAt = manifest.updatedAt;
    console.log(JSON.stringify({ publishedAt, catalogRevision, coverage, received, run: { ...run, byArea: undefined } }, null, 2));
} finally {
    if (options.diagnostics) await writeFile(options.diagnostics, `${JSON.stringify({ publishedAt, catalogRevision, run }, null, 2)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
        const rows = run && [...Object.entries(run.reports), ['Open-Meteo base and area', run.forecasts] as const,
            ['Open-Meteo summit', run.summitForecasts] as const];
        for (const [provider, { attempted, accepted }] of rows ?? []) {
            if (attempted && !accepted) console.warn(`::warning title=Ski conditions provider unavailable::${provider} rejected all ${attempted} requested updates.`);
        }
        const table = rows?.map(([provider, { attempted, accepted, rejected, changed, retained, current }]) =>
            `| ${provider} | ${attempted} | ${accepted} | ${rejected} | ${changed} | ${retained} | ${current} |`).join('\n');
        const failures = run ? Object.entries(run.byArea).flatMap(([areaId, channels]) =>
            Object.entries(channels).flatMap(([channel, result]) => result.poll === 'rejected'
                ? [`| ${areaId} | ${channel} | ${result.failure ?? 'Unknown'} | ${result.freshness} |`] : [])) : [];
        await appendFile(process.env.GITHUB_STEP_SUMMARY, [
            '## Ski conditions', '', publishedAt ? `Manifest written at ${publishedAt}.` : 'Publication failed.', '',
            ...table ? ['| Provider | Attempted | Accepted | Rejected | Changed | Retained after poll | Current operating or forecast |',
                '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', table, ''] : [],
            ...failures.length ? ['### Failed requests', '', '| Resort | Check | Failure | Available data |',
                '| --- | --- | --- | --- |', ...failures, ''] : [],
        ].join('\n'));
    }
}
