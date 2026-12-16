import { appendFile, open, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { catalogTable } from './coverage-registry.ts';
import { coverageDiagnostics, dailyCoverage, latestCompletedDay, warnCoverage } from './daily-coverage.ts';

type MonitorOptions = { personal?: boolean; date?: string; directory?: string; diagnostics?: string; output?: string; summary?: string };
type Coverage = Awaited<ReturnType<typeof dailyCoverage>>;

async function local(path: string, limit: number) {
    const handle = await open(path, 'r');
    try {
        if ((await handle.stat()).size > limit) throw Error('Coverage input exceeds the size limit');
        return await handle.readFile();
    } finally {
        await handle.close();
    }
}

async function readPublic(file: string, limit: number) {
    return withConditionsResponse(new URL(file, 'https://data.rsmb.tv/ski-status/'), { accept: 'application/json' },
        response => readConditionsBytes(response, limit, file));
}

async function readDiagnostics(directory: string) {
    const runs = [];
    let unreadable = 0;
    const files = await readdir(directory).catch(() => {
        console.warn('::warning::Cannot read the optional collection diagnostics directory.');
        return [];
    });
    for (const file of files) {
        if (!file.endsWith('.json')) continue;
        try {
            const input = decodeConditionsJson(await local(join(directory, file), 2 * 1024 * 1024));
            // Older artifacts only have provider totals. Never assign those failures to a resort.
            const result = coverageDiagnostics.safeParse(input);
            if (result.success) runs.push(result.data);
        } catch {
            unreadable++;
        }
    }
    if (unreadable) console.warn(`::warning::Skipped ${unreadable} unreadable collection diagnostic file${unreadable === 1 ? '' : 's'}.`);
    return runs;
}

async function writeSummary(path: string, result: Coverage) {
    const midday = result.windows.find(row => row.hour === 11)!;
    const joined = result.samples.filter(row => row.poll).length;
    await appendFile(path, [
        `## Ski coverage for ${result.day}`, '',
        '| Local hour | Current | Skiing | Closed | Epic | Ikon | Indy | Publication gaps | Failed / matched polls |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...result.windows.map(row => `| ${row.hour} | ${row.current}/${row.total} | ${row.skiing} | ${row.closed} | ${row.byPass.epic} | ${row.byPass.ikon} | ${row.byPass.indy} | ${row.gaps} | ${row.failedPolls === null ? 'Unknown' : `${row.failedPolls}/${row.matchedPolls}`} |`),
        '', ...catalogTable(result.catalog),
        `Matched ${joined} resort polls to published snapshots across all windows. Missing diagnostics cannot establish a failed poll.`, '',
        '| Resort | Morning | 11 a.m. | Evening |', '| --- | --- | --- | --- |',
        ...result.samples.filter(row => row.hour === 11).map(({ areaId }) => {
            const states = result.samples.filter(row => row.areaId === areaId).map(row =>
                (row.status === 'unknown' ? row.state : row.status) + (row.poll === 'rejected' && row.state === 'current' ? ' (retained)' : ''));
            return `| ${areaId} | ${states.join(' | ')} |`;
        }), '',
    ].join('\n'));
    warnCoverage(result.day, midday.current, result.hostedConfigured);
    if (!joined) console.warn('::warning::No matching per-resort diagnostics. Poll failures are unknown.');
}

export async function monitorCoverage({ date, directory, diagnostics, output, summary, personal }: MonitorOptions, now = Date.now()) {
    if (personal && !directory) throw Error('Use --personal with a local snapshot directory');
    const read = directory ? (file: string, limit: number) => local(join(directory, file), limit) : readPublic;
    const runs = diagnostics ? await readDiagnostics(diagnostics) : [];
    const result = await dailyCoverage(date ?? latestCompletedDay(now), read, now, runs, personal ? 'personal' : 'hosted');
    const json = `${JSON.stringify(result, null, 2)}\n`;
    if (output) await writeFile(output, json, { mode: 0o600 });
    else process.stdout.write(json);
    if (summary) await writeSummary(summary, result);
    if (result.catalog.some(row => row.gaps)) throw Error('One or more local windows lack a timely publication');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const { values } = parseArgs({ options: {
        personal: { type: 'boolean' }, date: { type: 'string' }, directory: { type: 'string' }, diagnostics: { type: 'string' }, output: { type: 'string' },
    } });
    await monitorCoverage({ ...values, summary: process.env.GITHUB_STEP_SUMMARY });
}
