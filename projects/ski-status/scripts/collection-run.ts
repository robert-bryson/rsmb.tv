import { liftService, skiDayStatus, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { forecastEpoch, hubSummary, selectWork, tickMs, type CollectorState } from './collection-schedule.ts';
import type { Journal } from './collector-store.ts';
import { conditionsForecastPoints } from './conditions-forecast-points.ts';
import { digest, evidence, publishConditions, type ConditionsRun } from './conditions-publication.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { fetchOpenMeteoForecasts } from './conditions-sources.ts';
import type { ConditionsStore } from './conditions-store.ts';
import { priorityResorts } from './daily-coverage.ts';
import { RequestPolicy } from './request-policy.ts';

const priority = Object.values(priorityResorts).flat();
type Scope = 'hosted' | 'local' | 'rockies';
type TickOptions = {
    scope: Scope; catalogRevision: string; scheduledAt: number; manual?: boolean; forceForecasts?: boolean;
    deadline?: number; now?: () => number; warn?: (message: string) => void;
};
type Result = Awaited<ReturnType<typeof publishConditions>>;

function updateChecks(state: CollectorState, run: ConditionsRun) {
    const now = Date.parse(run.checkedAt);
    let changes = 0;
    const polls = [];
    for (const [areaId, diagnostics] of Object.entries(run.byArea)) {
        for (const [channel, poll] of Object.entries(diagnostics)) {
            if (poll.poll === 'cached') continue;
            // A direct provider can move between the selected resort and the operator channel.
            const kind = ['resort', 'operator', 'regional'].includes(channel) ? 'operations' : channel;
            const key = `${poll.provider}/${areaId}/${kind}`;
            const previous = state.checks[key];
            const success = poll.poll === 'accepted';
            const row = state.observations[`${poll.provider}/${areaId}`] ??
                state.observations[`${kind === 'station' ? 'station' : 'direct'}/${areaId}`];
            const value = kind === 'operations' && row ? { ...row, terrain: undefined, snowByLocation: undefined } :
                kind === 'terrain' ? row?.terrain : { ...poll, poll: undefined, retained: undefined, freshness: undefined };
            const fingerprint = success ? digest(Buffer.from(evidence(value ?? null))) : previous?.fingerprint;
            const changed = success && previous?.fingerprint !== fingerprint;
            if (changed && previous?.fingerprint) changes++;
            state.checks[key] = {
                attempted: now, succeeded: success ? now : previous?.succeeded,
                changed: changed ? now : previous?.changed, fingerprint,
                failures: success ? 0 : (previous?.failures ?? 0) + 1, failure: poll.failure,
            };
            polls.push({ areaId, channel, ...poll });
        }
    }
    return { changes, polls };
}

export function prioritySample(reports: ResortReport[], run: ConditionsRun) {
    const now = Date.parse(run.checkedAt);
    const byId = new Map(reports.map(row => [row.areaId, row]));
    return priority.map(areaId => {
        const report = byId.get(areaId);
        const poll = run.byArea[areaId]?.resort;
        const service = report && liftService(report, now);
        return {
            areaId, status: skiDayStatus(report, now), provider: report?.source.name, reportedAt: report?.reportedAt,
            reportedOn: report?.reportedOn, validThrough: report?.validThrough, receivedAt: report?.retrievedAt,
            recentOpen: service?.recentOpen, held: service?.held, asOf: service?.asOf,
            conflict: poll?.sameClockConflict || undefined, failure: poll?.failure, poll: poll?.poll,
        };
    });
}

function joinRuns(first: ConditionsRun, second: ConditionsRun) {
    for (const [id, details] of Object.entries(second.byArea)) {
        const area = first.byArea[id] ??= {};
        if (details.forecast) area.forecast = details.forecast;
        if (details.summit) area.summit = details.summit;
    }
    first.forecasts = second.forecasts;
    first.summitForecasts = second.summitForecasts;
    return first;
}

export async function collectTick(store: ConditionsStore, journal: Journal, options: TickOptions) {
    const { scheduledAt, scope, now = Date.now, catalogRevision, manual = false, warn = console.warn } = options;
    const start = now();
    const window = Math.floor(scheduledAt / tickMs);
    if (!Number.isSafeInteger(window) || scheduledAt > start + 30_000 || start - scheduledAt >= tickMs) {
        throw Error('Invalid or expired collection window');
    }
    const state = await journal.load();
    if (state.scope && state.scope !== scope) throw Error('Use separate private journals for personal and hosted collection');
    if ((state.leaseUntil ?? 0) > start || (!manual && (state.lastWindow ?? -1) >= window)) return;
    state.scope = scope;
    if (!manual) state.lastWindow = window;
    state.leaseUntil = start + (manual ? 900_000 : tickMs - 10_000);
    // This conditional save must succeed before any upstream request.
    await journal.save(state);
    const deadline = options.deadline ?? (manual ? start + 840_000 : start + 215_000);
    const points = conditionsForecastPoints(scope === 'rockies');
    const policy = new RequestPolicy(state.http, deadline);
    let observed: ConditionsRun | undefined;
    const publish = (selection: ReturnType<typeof selectWork>) => {
        const sources = conditionsReportSources(scope, id => selection.due(hubSummary, id));
        return policy.run(() => publishConditions(store, {
            ...sources, forecastAreas: points.bases, summitForecastAreas: points.summits, catalogRevision,
            refreshForecasts: false, selection, hosted: scope === 'hosted', privateHistory: true, now, warn,
            fetchReport: (area, prior, record) => area.fetch(prior, record), reportProvider: area => area.provider,
            fetchForecasts: fetchOpenMeteoForecasts, onRun: run => { observed = run; },
        }));
    };
    let result: Result | undefined;
    let operationsVisibleAt: number | undefined;
    try {
        if (state.revision !== catalogRevision) {
            for (const key of Object.keys(state.slots)) {
                if (/^(forecast|summit)\//.test(key)) delete state.slots[key];
            }
            state.revision = catalogRevision;
        }
        // Commit operating data before reserving any forecast work.
        const operations = await publish(selectWork(state, scheduledAt, 'reports', manual));
        result = operations;
        operationsVisibleAt = now();
        const epoch = forecastEpoch(scheduledAt);
        const needed = options.forceForecasts || points.bases.some(area => state.slots['forecast/' + area.areaId] !== epoch) ||
            points.summits.some(area => state.slots['summit/' + area.areaId] !== epoch);
        if (needed && now() + 15_000 < deadline) {
            await journal.save(state);
            const weather = await publish(selectWork(state, scheduledAt, 'forecasts', manual, options.forceForecasts));
            result = { ...weather, received: { ...weather.received, reports: operations.received.reports },
                run: joinRuns(operations.run, weather.run) };
        }
        if (manual && state.pending) throw Error('Insufficient coverage to activate the new hosted catalog');
        return { ...result, stats: policy.stats, pending: Boolean(state.pending) };
    } finally {
        const run = result?.run ?? observed;
        const audit = run && updateChecks(state, run);
        state.leaseUntil = undefined;
        await journal.save(state);
        const at = new Date(start).toISOString();
        await journal.record(`days/${at.slice(0, 10)}/${at.slice(11, 23).replaceAll(':', '-')}.json.gz`, {
            startedAt: at, scheduledAt, publishedAt: state.pending ? undefined : result?.manifest.updatedAt, checkedAt: run?.checkedAt,
            elapsedMs: now() - start, reportsReadyMs: operationsVisibleAt && operationsVisibleAt - start,
            requests: policy.stats, ...audit,
            priority: result && run ? prioritySample(result.reports, run) : undefined,
        });
    }
}
