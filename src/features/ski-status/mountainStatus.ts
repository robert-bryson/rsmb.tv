import { decisionTime } from '../../../shared/skiReportOrigin';
import {
    reportAgeLabel, skiDayStatus, terrainItemAge, terrainObservationTime, trailBulletinTime, type Conditions, type ResortReport,
} from './conditions';
import type { MountainView } from './mountainView';
import { areaTerrainGroups, mountainColors, terrainAreaIds } from './resortTerrainData';

type Item = NonNullable<ResortReport['terrain']>['items'][number];
interface Observation {
    status: Exclude<Item['status'], 'unknown'>;
    source: string;
    url?: string;
    age?: ReturnType<typeof terrainItemAge>;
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

function operatorLiftNames(view: MountainView) {
    const aliases = new Map<string, string>();
    if (view.id === 'heavenly') {
        // The operator shortens these three names in the lift inventory.
        // Keep these aliases local to the mapped lifts they describe.
        for (const { name, kind, seats } of view.lifts) {
            if (name === 'Heavenly Gondola' && kind === 'gondola') aliases.set('gondola', name);
            if (name === 'Aerial Tramway' && kind === 'cable_car') aliases.set('the tram', name);
            if (name === 'Mott Canyon' && seats === 2) aliases.set('mott', name);
        }
        return aliases;
    }
    // At Big Sky a final number can describe a chair's capacity.
    // The mapped chair must independently confirm the number of seats.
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

function liftMatcher(view: MountainView, items: Item[]) {
    const aliases = operatorLiftNames(view);
    const mappedName = (name: string) => name.includes('#') || !aliases.size ? name : aliases.get(nameKey(name)) ?? name;
    const map = uniqueBy(view.liftNames, name => liftKey(mappedName(name)));
    const records = uniqueBy(items, item => liftKey(mappedName(item.name)));
    const capacities = new Map(view.lifts.map(lift => [lift.name, lift.seats]));
    return (name: string, exact?: Item) => {
        const stem = liftKey(name);
        // Two numbered lifts can share a stem. Only the exact name is safe
        // in that case. A unique mapped stem also needs one operator record.
        if (map.get(stem) !== name) return exact;
        const candidate = records.get(stem);
        if (!candidate) return;
        if (exact) return exact;
        const operator = mappedName(candidate.name);
        // Only extend a complete name with recognized lift suffixes.
        // Never turn "Echo #1" into "Echo #2" or a double into a quad.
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
    const keyFor = (name: string) => {
        const key = nameKey(name);
        if (kind !== 'trail' || view.id !== 'heavenly') return key;
        // The report puts the segment last, e.g. "Dipper Return Lower".
        // Keep the segment in the key so it cannot close the entire run.
        return key === 'cloud nine' ? 'cloud 9' : key.replace(/^(.+) (upper|lower)$/, '$2 $1');
    };
    const exact = uniqueBy(items, item => keyFor(item.name));
    const matchLift = kind === 'lift' ? liftMatcher(view, items) : undefined;
    const matches = new Map<string, Item>();
    for (const [key, name] of uniqueBy(names, keyFor)) {
        const direct = exact.get(key);
        if (!name || direct === null) continue;
        const item = matchLift ? matchLift(name, direct) : direct;
        // Two Cortina rows say 5 Torri. Only the #4 chair matches both mapped
        // stations. Even a partial feed containing only #5 must not color #4.
        if (view.id === 'cortina-d-ampezzo' && kind === 'lift' && key === '5 torri'
            && item?.id !== 'urn:odhactivitypoi:dss:lift:1_217') continue;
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
const statusPriority = { closed: 4, 'on-hold': 3, scheduled: 2, open: 1 };

// A daily zero without a precise time cannot establish a later reopening.
function withdrawalTime({ report, closed, current }: NetworkReport, kind: Item['kind']) {
    if (closed) return Infinity;
    const counts = kind === 'lift' ? report.lifts : report.trails;
    if (!current || counts?.open !== 0) return;
    const time = decisionTime(report);
    return time ? Date.parse(time) : Infinity;
}

function inventoryLimits(reports: NetworkReport[], kind: Item['kind']) {
    let withdrawnAt: number | undefined;
    let blockExamples = false;
    for (const row of reports) {
        const time = withdrawalTime(row, kind);
        if (time === undefined) continue;
        // Only identical networks can revoke a verified opening. A partial
        // overlap still makes it unsafe to illustrate an unverified route.
        if (row.sameNetwork) withdrawnAt = Math.max(withdrawnAt ?? time, time);
        if (row.closed || !row.sameNetwork) blockExamples = true;
    }
    return { withdrawnAt, blockExamples };
}

function inventory(view: MountainView, kind: Item['kind'], reports: NetworkReport[], now: number, planning: boolean) {
    const matches = new Map<string, Observation>();
    const examples = new Set<string>();
    const limits = inventoryLimits(reports, kind);
    let hasList = false;
    for (const { report, sameNetwork } of reports) {
        const items = report.terrain?.items.filter(item => item.kind === kind);
        if (!items?.length) continue;
        hasList = true;
        if (!sameNetwork || Date.parse(report.terrain?.retrievedAt ?? report.retrievedAt) > now) {
            limits.blockExamples = true;
            continue;
        }
        const bulletin = kind === 'trail' ? trailBulletinTime(report, now) : undefined;
        const ages = new Map(items.map(item => [item, terrainItemAge(item, report, now)] as const));
        const expired = items.every(item => ages.get(item) === 'stale');
        const times = new Map<string, string>();
        const source = report.terrain?.source ?? report.source;
        for (const [name, item] of matchedItems(view, kind, items)) {
            if (item.status === 'unknown') continue;
            if (item.updatedAt ? Date.parse(item.updatedAt) > now : bulletin?.future) continue;
            const age = ages.get(item);
            if (age && !planning) continue;
            const observed = item.updatedAt ?? bulletin?.value;
            if (item.status === 'open' && limits.withdrawnAt !== undefined) {
                if (!observed?.includes('T') || Date.parse(observed) <= limits.withdrawnAt) continue;
            }

            // Current evidence wins over older or undated records. At the
            // same confidence level, prefer the more restrictive status.
            const prior = matches.get(name);
            if (prior && !prior.age && age) continue;
            if (prior && Boolean(prior.age) === Boolean(age) && statusPriority[prior.status] >= statusPriority[item.status]) continue;
            if (observed && !times.has(observed)) times.set(observed, terrainObservationTime(observed, report));
            const observation: Observation = { status: item.status, age, time: observed && times.get(observed), source: source.name, url: source.url };
            if (kind === 'trail' && item.difficulty) {
                const color = reportedColors.get(nameKey(item.difficulty));
                if (color) observation.grade = { label: item.difficulty, color };
            }
            matches.set(name, observation);

            // Only the winning record determines motion. A pre-opening zero
            // still permits scheduled chairs, even if no lifts are open yet.
            const scheduled = kind === 'lift' && item.status === 'scheduled';
            const undated = !item.updatedAt && (!observed || age === 'age unknown');
            const lastOpen = limits.withdrawnAt === undefined && item.status === 'open' && (expired || undated);
            if (scheduled || lastOpen) examples.add(name);
            else examples.delete(name);
        }
    }
    if (limits.blockExamples) examples.clear();
    else if (!hasList && limits.withdrawnAt === undefined) {
        for (const path of kind === 'lift' ? view.lifts : view.runs) examples.add(path.name);
    }
    return { matches, examples };
}

export function mountainOperations(view: MountainView, conditions: Pick<Conditions, 'reports' | 'now'>, planning = false) {
    const reports = networkReports(view.id, conditions);
    const lift = inventory(view, 'lift', reports, conditions.now, planning);
    const trail = inventory(view, 'trail', reports, conditions.now, planning);
    return {
        lift: lift.matches, trail: trail.matches,
        hasInventory: reports.some(({ sameNetwork, report }) => sameNetwork && report.terrain),
        hasReport: reports.length > 0,
        examples: { lift: lift.examples, trail: trail.examples },
    };
}

// Keep the provenance of each path. An undated lift can share the screen
// with a verified one, and either may move out of view on the next pan.
export function mountainMotion(view: MountainView, status: ReturnType<typeof mountainOperations>, allowExamples = false) {
    const examples = { lifts: new Set<string>(), runs: new Set<string>() };
    function moving(kind: Item['kind'], name: string) {
        const observation = status[kind].get(name);
        if (observation?.status === 'open' && !observation.age) return true;
        if (!allowExamples || !status.examples[kind].has(name)) return false;
        (kind === 'lift' ? examples.lifts : examples.runs).add(name);
        return true;
    }
    const lifts = view.lifts.filter(lift => moving('lift', lift.name));
    const runs = view.runs.filter(run => moving('trail', run.name)).map(run => ({
        ...run, reportedColor: status.trail.get(run.name)?.grade?.color,
    }));
    return lifts.length || runs.length ? { lifts, runs, examples } : undefined;
}
