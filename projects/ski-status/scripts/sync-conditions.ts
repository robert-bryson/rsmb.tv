import { appendFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { skiConditionsDirectory } from '../../../shared/skiConditionsCache.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';
import { S3Client } from '@aws-sdk/client-s3';
import { collectTick } from './collection-run.ts';
import { localJournal, s3Journal } from './collector-store.ts';
import type { ConditionsRun } from './conditions-publication.ts';
import { withConditionsStore } from './conditions-store.ts';
import { formatOperatingStatus } from './operating-status.ts';

export async function syncConditions(args: string[]) {
    const { values: options } = parseArgs({ args, options: {
        directory: { type: 'string' },
        bucket: { type: 'string' },
        diagnostics: { type: 'string' },
        forecasts: { type: 'boolean', default: false },
        status: { type: 'boolean', default: false },
        tick: { type: 'boolean', default: false },
        'state-bucket': { type: 'string' },
        'rockies-pilot': { type: 'boolean', default: false },
    } });

    const rockiesPilot = options['rockies-pilot'];
    if (options.status && (options.bucket || rockiesPilot)) throw Error('Use --status with the local full catalog only.');
    if (rockiesPilot && options.bucket) throw Error('The Rockies pilot is local pending feed reuse confirmation.');
    const directory = options.directory ?? skiConditionsDirectory(rockiesPilot ?? false);
    const scope = rockiesPilot ? 'rockies' : options.status ? 'local' : 'hosted';
    const privateBucket = options['state-bucket'];
    if (privateBucket && (!options.bucket || options.bucket === privateBucket)) throw Error('Use a separate private state bucket');
    if (options.bucket && !privateBucket && process.env.SKI_MOUNTAIN_NEWS_AREAS?.trim()) {
        throw Error('Use --state-bucket to persist Mountain News request limits across hosted runs');
    }
    const forecastPoints = conditionsForecastPoints(rockiesPilot);
    const catalogRevision = await conditionsCatalogRevision(forecastPoints);

    let run: ConditionsRun | undefined;
    let publishedAt: string | undefined;
    let pending = false;
    try {
        const journal = privateBucket ? s3Journal(new S3Client({}), privateBucket) : localJournal(resolve(directory, '.collector', scope));
        const update = await withConditionsStore(resolve(directory), options.bucket, store => collectTick(store, journal, {
            scope, catalogRevision, scheduledAt: Date.now(), manual: !options.tick, forceForecasts: options.forecasts, warn: console.error,
            onRun: observed => { run = observed; },
        }));
        if (!update) {
            console.log('This collection window was already claimed.');
            return;
        }
        const { manifest, coverage, received, reports, run: result } = update;
        pending = update.pending;
        if (!pending) publishedAt = manifest.updatedAt;
        console.log(options.status && !options.tick ? formatOperatingStatus(reports, result.checkedAt, result.byArea)
            : JSON.stringify({ publishedAt, pending, catalogRevision, current: coverage.recentReports, received, requests: update.stats }));
    } finally {
        if (options.diagnostics) await writeFile(options.diagnostics,
            `${JSON.stringify({ publishedAt, pending, catalogRevision, run }, null, 2)}\n`, { mode: 0o600 });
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
                '## Ski conditions', '', pending ? 'Publication pending sufficient coverage.'
                    : publishedAt ? `Published manifest dated ${publishedAt}.` : 'Publication failed.', '',
                ...table ? ['| Provider | Attempted | Accepted | Rejected | Changed | Retained after poll | Current operating or forecast |',
                    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |', table, ''] : [],
                ...failures.length ? ['### Failed requests', '', '| Resort | Check | Failure | Available data |',
                    '| --- | --- | --- | --- |', ...failures, ''] : [],
            ].join('\n'));
        }
    }
}

if (import.meta.main) await syncConditions(process.argv.slice(2));
