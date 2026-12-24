import { liftService, recentLiftEvidence, skiDayStatus, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { forecastEpoch, releaseDeferredSlots, rememberMorning, selectWork, tickMs, type CollectorState } from './collection-schedule.ts';
import type { Journal } from './collector-store.ts';
import { deferredRequest, suspendedRequest } from './conditions-diagnostics.ts';
import { conditionsForecastPoints } from './conditions-forecast-points.ts';
import { digest, evidence, publishConditions, type ConditionsRun } from './conditions-publication.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { fetchOpenMeteoForecasts } from './conditions-sources.ts';
import type { ConditionsStore } from './conditions-store.ts';
import { auditAreaIds, coverageById, priorityIds } from './coverage-registry.ts';
import type { TrialWindow } from './trial-window.ts';
import { alternateReport, compareProviders, dependencyReport, sourceObservation, sourceProvenance } from './provider-dependency.ts';
import { RequestPolicy } from './request-policy.ts';
import type { OperatorTrial } from './operator-trial.ts';
import { captureDecisions } from './operator-replay.ts';

type Scope = 'hosted' | 'local' | 'rockies';
type TickOptions = {
    scope: Scope; catalogRevision: string; scheduledAt: number; manual?: boolean; forceForecasts?: boolean;
    deadline?: number; now?: () => number; warn?: (message: string) => void;
    onRun?: (run: ConditionsRun) => void;
    trial?: TrialWindow;
    operators?: OperatorTrial;
};
type Result = Awaited<ReturnType<typeof publishConditions>>;

function updateChecks(state: CollectorState, run: ConditionsRun) {
    const reportsTime = Date.parse(run.checkedAt);
    const weatherTime = Date.parse(run.forecastsCheckedAt ?? run.checkedAt);
    let changes = 0;
    const polls = [];
    for (const [areaId, diagnostics] of Object.entries(run.byArea)) {
        for (const [channel, poll] of Object.entries(diagnostics)) {
            if (poll.poll === 'cached') continue;
            polls.push({ areaId, channel, ...poll });
            if (poll.failure === deferredRequest || poll.failure === suspendedRequest) continue;
            const now = channel === 'forecast' || channel === 'summit' ? weatherTime : reportsTime;
            // A direct provider can move between the selected resort and the operator channel.
            const kind = ['resort', 'operator', 'regional'].includes(channel) ? 'operations' : channel;
            const key = `${poll.provider}/${areaId}/${kind}`;
            const previous = state.checks[key];
            const success = poll.poll === 'accepted';
            if (kind === 'operations' && success && !poll.retained && !poll.sameClockConflict) {
                rememberMorning(state, poll.provider, areaId, now);
            }
            const row = sourceObservation(state.observations, poll.provider, areaId);
            const value = kind === 'operations' && row ? { ...row, terrain: diagnostics.terrain ? undefined : row.terrain, snowByLocation: undefined, nordic: poll.nordic } :
                kind === 'terrain' ? row?.terrain : { ...poll, poll: undefined, retained: undefined, freshness: undefined };
            const fingerprint = success ? digest(Buffer.from(evidence(value ?? null))) : previous?.fingerprint;
            const changed = success && previous?.fingerprint !== fingerprint;
            if (changed && previous?.fingerprint) changes++;
            state.checks[key] = {
                attempted: now, succeeded: success ? now : previous?.succeeded,
                changed: changed ? now : previous?.changed, fingerprint,
                failures: success ? 0 : (previous?.failures ?? 0) + 1, failure: poll.failure,
            };
        }
    }
    return { changes, polls };
}

export function coverageSample(reports: ResortReport[], run: ConditionsRun, scope: Scope, observations: CollectorState['observations'] = {},
    operators?: OperatorTrial) {
    const now = Date.parse(run.checkedAt);
    const byId = new Map(reports.map(row => [row.areaId, row]));
    const evidence = (areaId: string) => {
        const report = byId.get(areaId);
        const diagnostics = run.byArea[areaId];
        const adapter = diagnostics?.resort?.provider;
        const { origin, family } = sourceProvenance(areaId, adapter, report?.source.name);
        const status = skiDayStatus(report, now);
        const alternate = diagnostics?.resort?.sameClockConflict ? undefined : alternateReport(areaId, diagnostics, observations, now);
        const conflict = diagnostics?.resort?.sameClockConflict || diagnostics?.operator?.sameClockConflict || diagnostics?.regional?.sameClockConflict;
        return { origin, family, status, alternate, conflict: conflict || undefined, ...compareProviders(areaId, family, status, alternate, now) };
    };
    const point = (areaId: string) => {
        const report = byId.get(areaId);
        const diagnostics = run.byArea[areaId];
        const poll = diagnostics?.resort;
        const service = report && liftService(report, now);
        const recent = report && recentLiftEvidence(report, now);
        const candidate = operators?.get(areaId);
        const replay = candidate || (operators && (diagnostics?.operator || diagnostics?.regional));
        const configured = Boolean(poll || (scope !== 'rockies' && coverageById.get(areaId)?.[scope === 'local' ? 'personal' : 'hosted'].length));
        return {
            areaId, ...evidence(areaId), candidate, inputs: replay ? captureDecisions(areaId, diagnostics, observations) : undefined,
            provider: report?.source.name ?? poll?.provider, reportedAt: report?.reportedAt,
            reportedOn: report?.reportedOn, validThrough: report?.validThrough, receivedAt: report?.retrievedAt,
            freshHours: report?.freshHours, freshness: configured ? poll?.freshness ?? 'missing' : 'unconfigured',
            nordic: poll?.nordic, recentOpen: service?.recentOpen, asOf: service?.asOf,
            held: recent?.held, heldAt: recent?.heldAt, liftObservedAt: recent?.latest,
            failure: poll?.failure, poll: poll?.poll,
        };
    };
    const priority = priorityIds.map(point);
    const hostedConfigured = scope === 'hosted' ? priority.filter(row => row.freshness !== 'unconfigured').length : undefined;
    const dependency = { catalog: dependencyReport(reports.map(row => evidence(row.areaId))), benchmark: dependencyReport(priority) };
    return { priority, hostedConfigured, dependency, catalog: auditAreaIds(now).map(point) };
}

function joinRuns(reports: ConditionsRun, weather: ConditionsRun): ConditionsRun {
    const byArea = { ...reports.byArea };
    for (const [id, { forecast, summit }] of Object.entries(weather.byArea)) {
        if (forecast || summit) byArea[id] = { ...byArea[id], ...forecast && { forecast }, ...summit && { summit } };
    }
    return { ...reports, byArea, forecastsCheckedAt: weather.checkedAt,
        forecasts: weather.forecasts, summitForecasts: weather.summitForecasts };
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
    const policy = new RequestPolicy(state.http, deadline, undefined, () => journal.save(state));
    let observed: ConditionsRun | undefined;
    let recoveredAreas: string[] | undefined;
    const publish = async (selection: ReturnType<typeof selectWork>, reports?: Result) => {
        const inspect = scope === 'local' && !reports ? options.operators?.inspect : undefined;
        const sources = conditionsReportSources(scope, selection.due, options.trial ? {} : process.env, inspect);
        const recovery = !reports && scope === 'hosted' ? options.trial : undefined;
        const inputs = options.trial?.inputs(sources, selection, fetchOpenMeteoForecasts, scope === 'hosted', !reports, points)
            ?? { ...sources, selection, fetchForecasts: fetchOpenMeteoForecasts };
        const update = await policy.run(() => publishConditions(store, {
            ...inputs, forecastAreas: points.bases, summitForecastAreas: points.summits, catalogRevision,
            refreshForecasts: false, hosted: scope === 'hosted', privateHistory: true, now, warn,
            recoverReports: recovery && (prior => {
                recoveredAreas = recovery.recoverReports(sources, state, catalogRevision, now(), prior);
            }),
            fetchReport: (area, prior, record) => area.fetch(prior, record), reportProvider: area => area.provider,
            onRun: run => {
                releaseDeferredSlots(state, scheduledAt, run.byArea);
                observed = reports ? joinRuns(reports.run, run) : run;
                // A failed manifest write or an empty cold start must still produce diagnostics.
                options.onRun?.(observed);
            },
        }));
        if (!reports || !observed) return update;
        return { ...update, received: { ...update.received, reports: reports.received.reports }, run: observed };
    };
    let result: Result | undefined;
    let operationsVisibleAt: number | undefined;
    let sample: ReturnType<typeof coverageSample> | undefined;
    try {
        // Commit operating data before reserving any forecast work.
        const operations = await publish(selectWork(state, scheduledAt, 'reports', manual));
        result = operations;
        if (!state.pending) operationsVisibleAt = now();
        const epoch = forecastEpoch(scheduledAt);
        const needed = options.forceForecasts || points.bases.some(area => state.slots['forecast/' + area.areaId] !== epoch) ||
            points.summits.some(area => state.slots['summit/' + area.areaId] !== epoch);
        const sharedWeather = !options.trial || scope !== 'hosted' || options.trial.hasWeather;
        if (needed && sharedWeather && now() + 15_000 < deadline && (state.http.groups.forecast ?? 0) <= now()) {
            await journal.save(state);
            // Forecast observations live only in their snapshot. Do not consume their
            // slots if the second publication fails. Keep the charged request budget.
            const priorSlots = { ...state.slots };
            try {
                const replay = scope === 'hosted' && Boolean(options.trial);
                result = await publish(selectWork(state, scheduledAt, 'forecasts', manual || replay, options.forceForecasts), operations);
                if (!state.pending) operationsVisibleAt ??= now();
            } catch (error) {
                state.slots = priorSlots;
                throw error;
            }
        }
        if (manual && state.pending) throw Error('Insufficient coverage to activate the new hosted catalog');
        if (scope === 'local' && options.operators) {
            await options.operators.finish(state, policy, scheduledAt, result.run.byArea, now);
        }
        sample = coverageSample(result.reports, result.run, scope, state.observations, options.operators);
        if (scope === 'local') options.trial?.rememberReports(state, catalogRevision);
        return { ...result, stats: policy.stats, pending: Boolean(state.pending), dependency: sample.dependency };
    } finally {
        const run = observed ?? result?.run;
        const audit = run && updateChecks(state, run);
        state.leaseUntil = undefined;
        await journal.save(state);
        const at = new Date(start).toISOString();
        await journal.record(`days/${at.slice(0, 10)}/${at.slice(11, 23).replaceAll(':', '-')}.json.gz`, {
            scope, shared: Boolean(options.trial && scope === 'hosted'), startedAt: at, scheduledAt, catalogRevision,
            recoveredAreas: recoveredAreas?.length ? recoveredAreas : undefined,
            publishedAt: state.pending ? undefined : result?.manifest.updatedAt, checkedAt: run?.checkedAt,
            elapsedMs: now() - start, reportsReadyMs: operationsVisibleAt === undefined ? undefined : operationsVisibleAt - start,
            requests: policy.stats, traffic: policy.traffic, ...audit,
            operatorAreas: options.operators?.areaIds(), operatorRevision: options.operators?.revision,
            operatorPolls: options.operators?.polls(),
            ...sample ?? (result && run && coverageSample(result.reports, run, scope, state.observations)),
        });
    }
}
