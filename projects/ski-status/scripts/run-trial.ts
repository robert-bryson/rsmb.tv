import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { localJournal } from './collector-store.ts';
import { TrialWindow } from './trial-window.ts';
import { OperatorTrial, selectCandidates } from './operator-trial.ts';
import { tickMs } from './collection-schedule.ts';
import { collectTick } from './collection-run.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';
import { withConditionsStore } from './conditions-store.ts';
import { latestCompletedDay } from './daily-coverage.ts';
import { monitorTrial } from './monitor-trial.ts';
import { failureCode } from './conditions-diagnostics.ts';

// The paired trial has two isolated publishers and one upstream request budget.
const { values, positionals } = parseArgs({ options: {
    'with-hosted': { type: 'boolean' }, operators: { type: 'string' },
}, allowPositionals: true });
const candidates = values.operators === undefined ? [] : selectCandidates(values.operators);
if (positionals.length > 1) throw Error('Supply one UTC end time');
const paired = values['with-hosted'];
const directory = fileURLToPath(new URL('../../../.cache/ski-status/', import.meta.url));
const root = resolve(directory, '.collector/local');
const journal = localJournal(root);
const hostedDirectory = resolve(directory, '../ski-hosted-trial');
const hostedRoot = resolve(hostedDirectory, '.collector/hosted');
const hostedJournal = localJournal(hostedRoot);
const points = conditionsForecastPoints();
const catalogRevision = await conditionsCatalogRevision(points);
const start = Date.now();
// Two extra days cover partial days at both ends of a worldwide audit.
const finish = positionals[0] ? Date.parse(positionals[0]) : start + (paired ? 9 : 7) * 86_400_000;
if (!Number.isFinite(finish) || finish <= start || finish - start > 9 * 86_400_000) throw Error('Expected a trial end within nine days');
await mkdir(root, { recursive: true, mode: 0o700 });
if (paired) await mkdir(hostedRoot, { recursive: true, mode: 0o700 });
console.log(JSON.stringify({ start: new Date(start), finish: new Date(finish), catalogRevision, paired,
    operators: candidates.map(area => area.areaId) }));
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
    for (const path of paired ? [root, hostedRoot] : [root]) {
        const report = await monitorTrial(resolve(path, 'days'), day);
        await writeFile(resolve(path, 'trial.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
        console.log(JSON.stringify({ day, scope: path === root ? 'local' : 'hosted', ticks: report.ticks, gaps: report.gaps,
            catalogGaps: report.catalogGaps, requests: report.requests }));
    }
}

function logTick(scope: string, result: Awaited<ReturnType<typeof collectTick>>) {
    if (!result) return;
    console.log(JSON.stringify({ at: result.run.checkedAt, scope, pending: result.pending, current: result.coverage.recentReports,
        largestLoss: result.dependency.catalog.outages[0], benchmark: result.dependency.benchmark.current, ...result.stats }));
}

while (!stop && Date.now() < finish) {
    const scheduledAt = Date.now();
    try {
        const trial = paired ? new TrialWindow() : undefined;
        const operators = candidates.length ? new OperatorTrial(candidates) : undefined;
        const options = { catalogRevision, scheduledAt, trial, operators, warn: () => {} };
        await withConditionsStore(directory, undefined, async store => {
            const result = await collectTick(store, journal, { ...options, scope: 'local' });
            logTick('local', result);
            if (!result || !trial) return;
            await withConditionsStore(hostedDirectory, undefined, async target => {
                const state = await hostedJournal.load();
                if (!state.manifestHash && !state.pending) {
                    if (!trial.hasReports) return;
                    await trial.warmForecasts(store, result.manifest, catalogRevision, scheduledAt);
                }
                logTick('hosted', await collectTick(target, hostedJournal, { ...options, scope: 'hosted' }));
            });
        });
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
