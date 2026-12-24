import { isSkiingStatus } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { digest } from './conditions-publication.ts';
import { coverageAreas, coverageById, coverageHours, cutoff, priorityIds, type CatalogWindow } from './coverage-registry.ts';
import { availableCandidates } from './operator-candidates.ts';
import { candidateDecision, replayDecisions, replaySources, withdrawsOpening, type ReplayResult } from './operator-replay.ts';
import { dependencyReport, independent, providerFamily } from './provider-dependency.ts';
import { atCutoff, configuration, readyPair, recentLiftTime, sampleAt, totalTraffic, type Point, type Sample, type Tick } from './trial-samples.ts';

// Check the operating publisher even if the decision is unknown. A snow-only
// envelope can have its own clock without supplying an operating decision.
type Selection = ReturnType<typeof atCutoff>;
export type Control = Selection & {
    origin?: Point['origin']; replay?: ReplayResult; mismatch?: boolean; estimate?: boolean; conflict?: boolean;
};
const candidates = new Map<string, typeof availableCandidates[number]>(availableCandidates.map(row => [row.areaId, row]));

function matchesControl(row: Point, control: Selection, before: ReplayResult['before']) {
    const checkedAt = Date.parse(row.collection.checkedAt);
    if (before.status !== control.status || Date.parse(row.retrievedAt) > checkedAt ||
        (row.reportedAt && Date.parse(row.reportedAt) > Date.parse(row.retrievedAt)) ||
        Object.values(row.inputs ?? {}).some(input => input && Date.parse(input.retrievedAt) > checkedAt)) return false;
    if (!before.publisher) {
        return control.status === 'unknown' && ((row.freshness === 'unconfigured' && row.origin === 'unknown') ||
            (!row.receivedAt && !row.reportedAt && !row.reportedOn && (!row.provider || row.freshness === 'missing')));
    }
    // Unchanged publications retain an earlier receipt. Independent snow can
    // give the envelope a later receipt. Compare the operating clock itself.
    return before.publisher === row.provider && before.family === control.family && before.origin === row.origin &&
        before.reportedAt === row.reportedAt && before.reportedOn === row.reportedOn &&
        before.validThrough === row.validThrough && before.freshHours === row.freshHours;
}

export function controlAt(row: Point, instant: number): Control {
    const control = atCutoff(row, instant);
    const replay = row.replay && row.replay !== 'failed' && matchesControl(row, control, row.replay.before) ? row.replay : undefined;
    return { ...control, origin: row.origin, conflict: row.conflict, replay,
        mismatch: Boolean(row.replay && !replay), estimate: Boolean(!row.replay && (row.inputs || row.alternate || row.candidate)) };
}

function liftCounts(candidate: NonNullable<Point['candidate']>, instant: number, zone: string) {
    const freshLift = recentLiftTime(candidate.liftObservedAt, instant, zone);
    const timed = recentLiftTime(candidate.liftAsOf, instant, zone);
    const active = candidate.serviceTimes?.filter(item => recentLiftTime(item.at, instant, zone));
    // Older journals lack per-item times. Only a current full inventory can
    // certify those counts once the check time has passed.
    const counts = (kind: 'scheduled' | 'on-hold', previous?: number) => {
        if (!freshLift) return;
        if (active) return active.filter(item => item.status === kind).length;
        if (timed || previous === 0 || Date.parse(candidate.checkedAt) === instant) return previous;
    };
    return { freshLift, recentOpen: timed ? candidate.recentOpen : undefined,
        held: counts('on-hold', candidate.held), scheduled: counts('scheduled', candidate.scheduled) };
}

export function operatorComparison(row: Point, control: Control, instant: number, zone: string) {
    const candidate = row.candidate;
    if (!candidate) return;
    const area = candidates.get(row.areaId);
    const { replay } = control;
    const method = replay ? 'replayed' : control.mismatch ? 'mismatch' : 'estimate';
    const { checkedAt, receivedAt, reportedAt } = candidate;
    const { scheduledAt, configuration, shared } = row.collection;
    const sampled = Boolean(area?.family === candidate.family && method !== 'mismatch' && receivedAt &&
        Date.parse(receivedAt) <= Date.parse(checkedAt) && (!reportedAt || Date.parse(reportedAt) <= Date.parse(receivedAt)) &&
        candidate.freshness !== 'missing');
    const decision = sampled && area ? candidateDecision(area, candidate, instant) : undefined;
    const status = decision?.status ?? 'unknown';
    const current = status !== 'unknown';
    const known = control.status !== undefined && control.status !== 'unknown';
    const disagreement = Boolean(control.status && known && current && isSkiingStatus(control.status) !== isSkiingStatus(status));
    const eligible = sampled && !candidate.conflict && !row.conflict && !control.disagreement && !disagreement;
    const selected = eligible && current && (!replay || replay.after.family === providerFamily(candidate.family) && replay.after.status === status);
    const gain = selected && !known;
    const backup = Boolean(eligible && current && known && control.family && independent(control.family, providerFamily(candidate.family)));
    const loss = eligible && known && (replay ? replay.after.status === 'unknown' :
        (row.origin === 'regional' || control.family === 'Mountain News') &&
        withdrawsOpening(decision?.withdrawalAt, control.status, row.reportedAt));
    const service = sampled ? liftCounts(candidate, instant, zone) : { freshLift: false, recentOpen: undefined, held: undefined, scheduled: undefined };
    const pairId = scheduledAt !== undefined && scheduledAt <= Date.parse(checkedAt) && configuration
        ? digest(Buffer.from(JSON.stringify([scheduledAt, row.areaId, candidate]))) : undefined;
    return { areaId: row.areaId, ...candidate, serviceTimes: undefined, ...service, sampled, status,
        control: control.status, selected: control.family, disagreement, gain, backup, loss,
        lossReason: loss ? decision?.withdrawalAt !== undefined ? 'withdrawal' : 'unexplained' : undefined,
        origin: row.origin, method, replay, wouldSelect: selected, eligible, configuration, pairId, shared,
        directGain: selected && area?.origin === 'operator' && !(known && row.origin === 'operator') };
}

export type Comparison = NonNullable<ReturnType<typeof operatorComparison>>;
type ControlRow = Pick<CatalogWindow['rows'][number], 'areaId' | 'status' | 'family' | 'origin' | 'backup' | 'pass'> &
    Pick<Control, 'replay' | 'disagreement' | 'conflict' | 'estimate' | 'mismatch'>;

function measure(rows: Comparison[], controls: ControlRow[]) {
    const dependency = dependencyReport(controls);
    const gains = rows.filter(row => row.gain).map(row => row.areaId);
    const losses = rows.filter(row => row.loss).map(row => row.areaId);
    const backups = rows.filter(row => row.backup).map(row => row.areaId);
    const direct = controls.filter(row => row.origin === 'operator' && row.status && row.status !== 'unknown').length;
    const directGain = rows.filter(row => row.directGain).length;
    const families = new Set(dependency.outages.map(row => row.family));
    for (const control of controls) {
        for (const pass of control.replay?.outages ?? []) families.add(pass.family);
    }
    for (const row of rows) if (row.wouldSelect) families.add(providerFamily(row.family));
    const byId = new Map(rows.map(row => [row.areaId, row]));
    function outage(family: string) {
        const recovered: string[] = [];
        const lost: string[] = [];
        const gained: string[] = [];
        const withdrawn: string[] = [];
        let remaining = 0;
        for (const control of controls) {
            const { areaId, status, backup } = control;
            const row = byId.get(areaId);
            const replay = control.replay?.outages.find(pass => pass.family === family);
            const current = Boolean(status && status !== 'unknown');
            const exposed = current && control.family === family;
            // Unverified publishers cannot establish independence from the failed supplier.
            const agrees = !control.conflict && !control.disagreement && !control.mismatch;
            const independentControl = control.family !== 'Unknown' && (!exposed ||
                Boolean(agrees && backup && independent(family, providerFamily(backup))));
            const survives = (value: ReplayResult['before']) => value.status !== 'unknown' &&
                !!value.family && independent(family, value.family);
            const before = replay && agrees ? survives(replay.before) : current && independentControl;
            const independentReader = row && independent(family, providerFamily(row.family));
            const after = replay ? row?.eligible && !replay.disagreement ? survives(replay.after) : before
                : before ? !(independentReader && row?.loss) : independentReader && (row?.gain || row?.backup);
            if (before) remaining++;
            if (before && !after) withdrawn.push(areaId);
            if (!before && after) (current ? recovered : gained).push(areaId);
            if (exposed && !after) lost.push(areaId);
        }
        return { family, remaining, withCandidates: remaining + recovered.length + gained.length - withdrawn.length,
            recovered, gained, withdrawn, lost };
    }
    const outages = [...families].map(outage);
    const skiing = rows.filter(row => row.gain && isSkiingStatus(row.status)).map(row => row.areaId);
    return { gains, losses, backups, skiing, closures: gains.filter(id => !skiing.includes(id)), net: gains.length - losses.length,
        direct, directGain, withDirect: direct + directGain, baseline: dependency.current,
        withCandidates: dependency.current + gains.length - losses.length, outages,
        withoutMountainNews: outages.find(row => row.family === 'Mountain News') ?? outage('Mountain News') };
}

export function operatorSummary(rows: Comparison[], baseline: CatalogWindow, paired: Map<string, Control>) {
    const controls: ControlRow[] = baseline.rows.map(row => ({ ...row, ...paired.get(row.areaId) }));
    const benchmark = new Set<string>(priorityIds);
    return { sampled: rows.filter(row => row.sampled).length, disagreements: rows.filter(row => row.disagreement).length,
        estimates: controls.filter(row => row.estimate).length,
        mismatches: controls.filter(row => row.mismatch).map(row => row.areaId),
        ...measure(rows, controls), benchmark: measure(rows.filter(row => benchmark.has(row.areaId)), controls.filter(row => row.pass)), rows };
}

// Only compare a fixed set of candidates on fully sampled local days. Control
// gaps and missing trial windows do not count as zero gains or as successful days.
export function reviewOperators(catalog: { day: string; hour: number; operators?: ReturnType<typeof operatorSummary> }[],
    complete: string[], dates: string[], ticks: Tick[]) {
    const all = catalog.flatMap(window => window.operators?.rows ?? []);
    const versions = new Map<string, NonNullable<ReturnType<typeof configuration>>['value']>();
    const byDay = new Map<string, Set<string>>();
    for (const tick of ticks) {
        const version = configuration(tick);
        if (!version) continue;
        const { value: config, key } = version;
        for (const id of config.roster) {
            const zone = coverageById.get(id)?.zone;
            if (!zone) continue;
            const day = localSkiDate(Date.parse(tick.startedAt), zone);
            if (!dates.includes(day)) continue;
            versions.set(key, config);
            const seen = byDay.get(day) ?? new Set<string>();
            seen.add(key);
            byDay.set(day, seen);
        }
    }
    const latest = dates.findLast(day => byDay.has(day));
    const active = latest && [...byDay.get(latest)!].at(-1);
    const ids = new Set(active ? versions.get(active)!.roster : all.map(row => row.areaId));
    if (!ids.size) return;
    const stable = versions.size <= 1;
    const transition = dates.findLastIndex(day => [...byDay.get(day) ?? []].some(version => version !== active));
    const days = complete.filter(day => dates.indexOf(day) > transition && catalog.every(window => window.day !== day ||
        window.operators?.sampled === ids.size && !window.operators.mismatches.length &&
        window.operators.rows.every(row => ids.has(row.areaId) && row.configuration === active)));
    const replayedDays = days.filter(day => catalog.every(w => w.day !== day || w.operators?.estimates === 0));
    // Both journals must contain the same scheduled collection and the same
    // candidate evidence at each cutoff. Separate runs cannot form a pair.
    const pairs: Record<string, string> = {};
    const hosted = ticks.some(tick => tick.scope === 'hosted');
    for (const day of replayedDays) {
        const rows = catalog.filter(window => window.day === day).flatMap(window => window.operators?.rows ?? []);
        if (rows.every(row => row.pairId && Boolean(row.shared) === hosted)) {
            pairs[day] = digest(Buffer.from(JSON.stringify(rows.map(row => row.pairId))));
        }
    }
    const daily = catalog.flatMap(({ day, hour, operators }) => {
        if (!operators || hour !== 11 || !days.includes(day)) return [];
        const { benchmark, rows, ...catalog } = operators;
        return rows.length ? [{ day, catalog, benchmark }] : [];
    });
    const verified = daily.filter(row => replayedDays.includes(row.day));
    const daysAtTarget = verified.filter(row => row.catalog.net >= 5).length;
    const daysAtDirectTarget = verified.filter(row => row.catalog.directGain >= 5).length;
    const minimum = (scope: 'catalog' | 'benchmark') => daily.length ? Math.min(...daily.map(row => row[scope].net)) : null;
    const midday = catalog.filter(window => window.hour === 11 && days.includes(window.day)).flatMap(window => window.operators?.rows ?? []);
    const families = new Map(availableCandidates.filter(area => ids.has(area.areaId)).map(area => [area.family, area.zone]));
    const polls = ticks.flatMap(tick => tick.operatorPolls ?? []);
    const suppliers = [...families].map(([family, zone]) => {
        const rows = midday.filter(row => row.family === family);
        const gains = rows.filter(row => row.gain).length;
        const period = ticks.filter(tick => days.includes(localSkiDate(Date.parse(tick.startedAt), zone)));
        const { requests, bytes, failed } = totalTraffic(period)[family] ?? { requests: 0, bytes: 0, failed: 0 };
        const reused = period.filter(tick => tick.operatorPolls?.some(poll => poll.family === family &&
            (tick.shared || candidates.get(poll.areaId)?.endpoint.format === 'reuse') && poll.poll === 'accepted')).length;
        const memberFailures = period.flatMap(tick => tick.operatorPolls ?? []).filter(poll =>
            poll.family === family && (poll.failure || poll.terrainFailure)).length;
        const losses = rows.filter(row => row.loss).length;
        const known = rows.filter(row => row.status !== 'unknown');
        const skiing = known.filter(row => isSkiingStatus(row.status)).length;
        return { family, samples: rows.length, gains, backups: rows.filter(row => row.backup).length,
            losses, skiing, closed: known.length - skiing,
            namedLifts: rows.filter(row => row.freshLift).length, disagreements: rows.filter(row => row.disagreement).length,
            requests, bytes, failed, memberFailures, reused, net: gains - losses,
            gainsPerRequest: requests ? Math.round(1000 * gains / requests) / 1000 : null };
    });
    const byArea = [...ids].map(areaId => {
        const rows = all.filter(row => row.areaId === areaId);
        const area = candidates.get(areaId);
        const middayRows = midday.filter(row => row.areaId === areaId);
        const checks = polls.filter(row => row.areaId === areaId && area &&
            days.includes(localSkiDate(Date.parse(row.checkedAt), area.zone)));
        const decisions = checks.filter(row => row.status !== 'unknown' && !row.conflict && row.poll === 'accepted');
        const first = area ? days.map(day => ({ day, checkedAt: decisions.find(row =>
            localSkiDate(Date.parse(row.checkedAt), area.zone) === day)?.checkedAt })) : [];
        return { areaId, family: area?.family, benchmark: Boolean(coverageById.get(areaId)?.pass), first,
            sampled: rows.filter(row => row.sampled).length, replayed: rows.filter(row => row.sampled && row.method === 'replayed').length,
            mismatches: rows.filter(row => row.method === 'mismatch').length,
            polls: checks.length, failures: checks.filter(row => row.failure || row.terrainFailure).length,
            conflicts: rows.filter(row => row.conflict).length, disagreements: rows.filter(row => row.disagreement).length,
            gains: middayRows.filter(row => row.gain).length, losses: middayRows.filter(row => row.loss).length,
            backups: middayRows.filter(row => row.backup).length,
            timedTotals: middayRows.filter(row => row.recentOpen !== undefined).length,
            namedLifts: middayRows.filter(row => row.freshLift).length };
    });
    return { candidates: ids.size, completeDays: days, daysAtTarget, suppliers, stable, versions: [...versions.values()],
        byArea, daysAtDirectTarget, replayedDays, pairs,
        daily, minimumNet: { catalog: minimum('catalog'), benchmark: minimum('benchmark') } };
}

// Reproduce the selection for trial readers and resorts with multiple
// operating sources. A single-source resort cannot reveal another supplier.
export async function replayPairs(samples: Sample[], dates: string[], hosted: boolean) {
    for (const day of dates) for (const hour of coverageHours) for (const { areaId, zone } of coverageAreas) {
        const instant = cutoff(day, hour, zone);
        const area = candidates.get(areaId);
        const pair = area && readyPair(samples, areaId, instant);
        const row = pair ?? sampleAt(samples, instant)?.points.get(areaId);
        if (!row?.inputs) continue;
        try {
            row.replay = area && row.candidate ? await replayDecisions(area, row.inputs, instant, hosted, row.candidate)
                : await replaySources(areaId, row.inputs, instant, hosted);
        } catch {
            row.replay = 'failed';
        }
    }
}
