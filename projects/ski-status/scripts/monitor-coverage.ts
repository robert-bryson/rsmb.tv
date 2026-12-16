import { appendFile, open, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { statusLabels } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { dailyCoverage, latestCompletedDay } from './daily-coverage.ts';

const { values } = parseArgs({ options: {
    date: { type: 'string' }, directory: { type: 'string' }, diagnostics: { type: 'string' }, output: { type: 'string' },
} });
const now = Date.now();
const day = values.date ?? latestCompletedDay(now);
const artifact = z.object({
    publishedAt: isoTime, run: z.object({ byArea: z.record(skiId, z.object({
        resort: z.object({
            poll: z.enum(['accepted', 'rejected']), status: z.enum(Object.keys(statusLabels)).optional(),
            failure: z.string().max(60).optional(), reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(),
        }).optional(),
    })) }),
});

async function local(path: string, limit: number) {
    const handle = await open(path, 'r');
    try {
        if ((await handle.stat()).size > limit) throw Error('Coverage input exceeds the size limit');
        return await handle.readFile();
    } finally {
        await handle.close();
    }
}

async function read(file: string, limit: number) {
    if (values.directory) return local(join(values.directory, file), limit);
    return withConditionsResponse(new URL(file, 'https://data.rsmb.tv/ski-status/'), { accept: 'application/json' },
        response => readConditionsBytes(response, limit, file));
}

const runs = [];
if (values.diagnostics) {
    for (const file of await readdir(values.diagnostics)) {
        if (!file.endsWith('.json')) continue;
        const input = decodeConditionsJson(await local(join(values.diagnostics, file), 2 * 1024 * 1024));
        // Older artifacts only have provider totals. Never assign those failures to a resort.
        const result = artifact.safeParse(input);
        if (result.success) runs.push(result.data);
    }
}
const result = await dailyCoverage(day, read, now, runs);
const output = `${JSON.stringify(result, null, 2)}\n`;
if (values.output) await writeFile(values.output, output);
else process.stdout.write(output);
if (process.env.GITHUB_STEP_SUMMARY) {
    const midday = result.windows.find(row => row.hour === 11)!;
    const joined = result.samples.filter(row => row.poll).length;
    await appendFile(process.env.GITHUB_STEP_SUMMARY, [
        `## Ski coverage for ${day}`, '',
        '| Local hour | Current | Skiing | Closed | Epic | Ikon | Indy | Publication gaps | Failed / matched polls |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...result.windows.map(row => `| ${row.hour} | ${row.current}/${row.total} | ${row.skiing} | ${row.closed} | ${row.byPass.epic} | ${row.byPass.ikon} | ${row.byPass.indy} | ${row.gaps} | ${row.failedPolls === null ? 'Unknown' : `${row.failedPolls}/${row.matchedPolls}`} |`),
        '', `Matched ${joined} resort polls to published snapshots across all windows. Missing diagnostics cannot establish a failed poll.`, '',
        '| Resort | Morning | 11 a.m. | Evening |', '| --- | --- | --- | --- |',
        ...result.samples.filter(row => row.hour === 11).map(({ areaId }) => {
            const states = result.samples.filter(row => row.areaId === areaId).map(row =>
                (row.status === 'unknown' ? row.state : row.status) + (row.poll === 'rejected' && row.state === 'current' ? ' (retained)' : ''));
            return `| ${areaId} | ${states.join(' | ')} |`;
        }), '',
    ].join('\n'));
    if (midday.current < result.target) console.warn(`::warning::At 11 a.m. local time, ${midday.current}/30 resorts had a current status. Target ${result.target}/30.`);
    if (!joined) console.warn('::warning::No matching per-resort diagnostics. Poll failures are unknown.');
    if (result.windows.some(row => row.gaps)) throw Error('One or more local windows lack a timely publication');
}
