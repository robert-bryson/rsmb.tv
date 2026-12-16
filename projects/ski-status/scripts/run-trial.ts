import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { localJournal } from './collector-store.ts';
import { tickMs } from './collection-schedule.ts';
import { collectTick } from './collection-run.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';
import { withConditionsStore } from './conditions-store.ts';
import { latestCompletedDay } from './daily-coverage.ts';
import { monitorTrial } from './monitor-trial.ts';
import { failureCode } from './conditions-diagnostics.ts';

// A single, bounded personal trial. Sleep and missed ticks never create a catch-up burst.
const directory = fileURLToPath(new URL('../../../.cache/ski-status/', import.meta.url));
const root = resolve(directory, '.collector/local');
const journal = localJournal(root);
const catalogRevision = await conditionsCatalogRevision(conditionsForecastPoints());
const start = Date.now();
const finish = process.argv[2] ? Date.parse(process.argv[2]) : start + 7 * 86_400_000;
if (!Number.isFinite(finish) || finish <= start || finish - start > 7 * 86_400_000) throw Error('Expected a trial end within seven days');
await mkdir(root, { recursive: true, mode: 0o700 });
console.log(JSON.stringify({ start: new Date(start), finish: new Date(finish), catalogRevision }));
let stop = false;
const signal = new AbortController();
function shutdown() {
    stop = true;
    signal.abort();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
let priorDay = latestCompletedDay(start);

async function summarize(day: string) {
    const report = await monitorTrial(resolve(root, 'days'), day);
    await writeFile(resolve(root, 'trial.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
    console.log(JSON.stringify({ day, ticks: report.ticks, gaps: report.gaps, catalogGaps: report.catalogGaps, requests: report.requests }));
}

while (!stop && Date.now() < finish) {
    const scheduledAt = Date.now();
    try {
        const result = await withConditionsStore(directory, undefined, store => collectTick(store, journal, {
            scope: 'local', catalogRevision, scheduledAt, warn: () => {},
        }));
        if (result) console.log(JSON.stringify({ at: result.run.checkedAt, current: result.coverage.recentReports, ...result.stats }));
        const day = latestCompletedDay(Date.now());
        if (priorDay !== day) {
            await summarize(day);
            priorDay = day;
        }
    } catch (error) {
        console.error(JSON.stringify({ scheduledAt, failure: failureCode(error) }));
    }
    const now = Date.now();
    await wait(Math.max(0, Math.min(finish - now, tickMs - now % tickMs)), undefined, { signal: signal.signal })
        .catch(error => { if (!stop) throw error; });
}
await summarize(latestCompletedDay(Date.now()));
