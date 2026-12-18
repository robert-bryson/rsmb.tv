import { decisionTime } from '../../../shared/skiReportOrigin';
import { reportAgeLabel, skiDayStatus, terrainItemAge, terrainObservationTime, type Conditions, type ResortReport } from './conditions';
import type { MountainView } from './mountainView';
import { areaTerrainGroups, mountainColors, terrainAreaIds } from './resortTerrainData';

type Item = NonNullable<ResortReport['terrain']>['items'][number];
interface Observation {
    status: Exclude<Item['status'], 'unknown'>;
    source: string;
    time?: string;
    grade?: { label: string; color: string };
}
export type FeatureStatus = ReadonlyMap<string, Observation>;
export type MountainStatus = Record<Item['kind'], FeatureStatus>;

// Only explicit operator colors are independent of the local grading system.
const reportedColors = new Map([
    ['green', mountainColors.easy], ['green circle', mountainColors.easy],
    ['blue', mountainColors.blue], ['blue square', mountainColors.blue],
    ['red', mountainColors.red], ['black', mountainColors.advanced], ['black diamond', mountainColors.advanced],
    ['double black', mountainColors.advanced], ['double black diamond', mountainColors.advanced],
]);

function nameKey(name: string) {
    return name.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/['’]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function unnumberedLift(name: string) {
    return nameKey(name.replace(/\s+#\d+\s*$/, ''));
}

function liftKey(name: string) {
    return unnumberedLift(name)
        .replace(/(?: (?:high speed|express|chair|chairlift|lift|double|triple|quad|six pack|eight pack|gondola))+$/, '');
}

// Never choose between two sectors, numbered lifts, or conflicting records.
// Include stale/unknown names in the ambiguity check before filtering by age.
function uniqueBy<T>(rows: T[], keyFor: (row: T) => string) {
    const index = new Map<string, T | null>();
    for (const row of rows) {
        const key = keyFor(row);
        if (key) index.set(key, index.has(key) ? null : row);
    }
    return index;
}

const seatCounts = new Map([['double', 2], ['triple', 3], ['quad', 4], ['six pack', 6], ['eight pack', 8]]);
const chairSuffix = / (double|triple|quad|six pack|eight pack)$/;

// Big Sky includes the capacity in its chair names ("Lone Moose 3").
// Elsewhere a trailing number can be a lift ID. Only translate a reviewed
// naming convention when the mapped chair independently confirms its seats.
function operatorChairNames(view: MountainView) {
    const aliases = new Map<string, string>();
    if (view.id !== 'big-sky-resort') return aliases;
    for (const { name, seats } of view.lifts) {
        const key = nameKey(name);
        if (!seats || !key || /\d$/.test(key)) continue;
        const suffix = key.match(chairSuffix);
        if (suffix && seatCounts.get(suffix[1]) !== seats) continue;
        aliases.set(key.replace(chairSuffix, '') + ' ' + seats, key);
    }
    return aliases;
}

function liftAliases(view: MountainView, items: Item[]) {
    const chairs = operatorChairNames(view);
    const chairName = (name: string) => name.includes('#') || !chairs.size ? name : chairs.get(nameKey(name)) ?? name;
    const map = uniqueBy(view.liftNames, name => liftKey(chairName(name)));
    const records = uniqueBy(items, item => liftKey(chairName(item.name)));
    const capacities = new Map(view.lifts.map(lift => [lift.name, lift.seats]));
    return (name: string) => {
        const stem = liftKey(name);
        const candidate = records.get(stem);
        if (!candidate || map.get(stem) !== name) return;
        // Only extend a complete name with recognized lift suffixes.
        // Never turn "Echo #1" into "Echo #2" or a double into a quad.
        const operator = chairName(candidate.name);
        const key = nameKey(name), other = nameKey(operator);
        if (key === unnumberedLift(operator) || other === unnumberedLift(name)) return candidate;
        if (key !== unnumberedLift(name) || other !== unnumberedLift(operator)) return;
        if (!key.startsWith(other + ' ') && !other.startsWith(key + ' ')) return;
        const seats = capacities.get(name);
        const capacity = other.match(chairSuffix)?.[1];
        if (seats && capacity && seatCounts.get(capacity) !== seats) return;
        return candidate;
    };
}

function matchedItems(view: MountainView, kind: Item['kind'], items: Item[]) {
    const names = kind === 'lift' ? view.liftNames : view.trailNames;
    const exact = uniqueBy(items, item => nameKey(item.name));
    const alias = kind === 'lift' ? liftAliases(view, items) : undefined;
    const matches = new Map<string, Item>();
    for (const [key, name] of uniqueBy(names, nameKey)) {
        if (!name) continue;
        const item = exact.has(key) ? exact.get(key) : alias?.(name);
        if (item) matches.set(name, item);
    }
    return matches;
}

// Some resort pins cover precisely the same lift and trail network. For
// partial overlaps, a name alone cannot locate a line in the shared sector.
function networkReports(id: string, { reports, now }: Pick<Conditions, 'reports' | 'now'>) {
    const groups = areaTerrainGroups(id);
    const ids = new Set([id, ...groups.flatMap(terrainAreaIds)]);
    return Array.from(ids).flatMap(areaId => {
        const report = reports.get(areaId);
        if (!report) return [];
        const other = areaTerrainGroups(areaId);
        const sameNetwork = groups.length === other.length && groups.every(group => other.includes(group));
        const day = skiDayStatus(report, now);
        const closed = day === 'temporarily-closed' || day === 'season-closed';
        return [{ report, sameNetwork, closed, current: !reportAgeLabel(report, now) }];
    });
}

type NetworkReport = ReturnType<typeof networkReports>[number];
type Examples = boolean | ReadonlySet<string>;

// A daily zero without a precise time cannot establish a later reopening.
function withdrawalTime({ report, closed, current }: NetworkReport, kind: Item['kind']) {
    if (closed) return Infinity;
    const counts = kind === 'lift' ? report.lifts : report.trails;
    if (!current || counts?.open !== 0) return;
    const time = decisionTime(report);
    return time ? Date.parse(time) : Infinity;
}

function inventory(view: MountainView, kind: Item['kind'], reports: ReturnType<typeof networkReports>, now: number) {
    const matches = new Map<string, Observation>();
    let examples: Examples = true;
    const local = reports.find(row => row.report.areaId === view.id);
    const localWithdrawal = local && withdrawalTime(local, kind);
    for (const row of reports) {
        const { report, sameNetwork } = row;
        const withdrawn = row === local ? localWithdrawal : withdrawalTime(row, kind);
        if (withdrawn !== undefined) examples = false;
        const items = report.terrain?.items.filter(item => item.kind === kind);
        if (!items?.length) continue;
        if (!sameNetwork) {
            examples = false;
            continue;
        }

        const ages = new Map(items.map(item => [item, terrainItemAge(item, report, now)]));
        const names = matchedItems(view, kind, items);
        // A current or unverified list blocks examples. If multiple lists
        // expired, illustrate only names that were open in every list.
        if (examples && [...ages.values()].every(age => age === 'stale')) {
            const open = new Set<string>();
            for (const [name, item] of names) {
                if (item.status === 'open' && (examples === true || examples.has(name))) open.add(name);
            }
            examples = open;
        } else {
            examples = false;
        }

        const times = new Map<string | undefined, string | undefined>();
        const source = (report.terrain?.source ?? report.source).name;
        for (const [name, item] of names) {
            if (item.status === 'unknown' || ages.get(item)) continue;
            if (item.status === 'open' && (localWithdrawal !== undefined || withdrawn !== undefined)) {
                const latest = Math.max(localWithdrawal ?? -Infinity, withdrawn ?? -Infinity);
                if (!item.updatedAt || Date.parse(item.updatedAt) <= latest) continue;
            }
            // A second operator cannot turn a current closure into motion.
            const prior = matches.get(name);
            if (prior?.status === 'closed' || (prior && item.status === 'open')) continue;
            if (!times.has(item.updatedAt)) times.set(item.updatedAt, terrainObservationTime(item, report));
            const observation: Observation = { status: item.status, time: times.get(item.updatedAt), source };
            if (kind === 'trail' && item.difficulty) {
                const color = reportedColors.get(nameKey(item.difficulty));
                if (color) observation.grade = { label: item.difficulty, color };
            }
            matches.set(name, observation);
        }
    }
    return { matches, examples };
}

export function mountainOperations(view: MountainView, conditions: Pick<Conditions, 'reports' | 'now'>) {
    const reports = networkReports(view.id, conditions);
    const lift = inventory(view, 'lift', reports, conditions.now);
    const trail = inventory(view, 'trail', reports, conditions.now);
    return {
        lift: lift.matches, trail: trail.matches,
        hasInventory: reports.some(({ sameNetwork, report }) => sameNetwork && report.terrain),
        hasReport: reports.length > 0,
        examples: { lift: lift.examples, trail: trail.examples },
    };
}

// Planning examples never enter the status maps.
export function mountainMotion(view: MountainView, status: ReturnType<typeof mountainOperations>, planning = false) {
    function illustrate(kind: Item['kind'], name: string) {
        const allowed = status.examples[kind];
        return planning && (allowed === true || (allowed && allowed.has(name)));
    }
    const lifts = view.lifts.filter(lift => status.lift.get(lift.name)?.status === 'open' || illustrate('lift', lift.name));
    const runs = view.runs.flatMap(run => {
        const observation = status.trail.get(run.name);
        if (observation?.status === 'open') return [{ ...run, reportedColor: observation.grade?.color }];
        return illustrate('trail', run.name) ? [run] : [];
    });
    if (!lifts.length && !runs.length) return;
    const examples = { lifts: lifts.length > 0 && !status.lift.size, runs: runs.length > 0 && !status.trail.size };
    return { lifts, runs, examples };
}
