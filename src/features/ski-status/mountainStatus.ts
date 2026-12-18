import { currentTerrainItem, skiDayStatus, terrainObservationTime, type ResortReport } from './conditions';
import type { MountainView } from './mountainView';
import { mountainColors } from './resortTerrainData';

type Item = NonNullable<ResortReport['terrain']>['items'][number];
interface Observation {
    status: Exclude<Item['status'], 'unknown'>;
    time?: string;
    grade?: { label: string; color: string };
}
export type FeatureStatus = ReadonlyMap<string, Observation>;
export type MountainStatus = Record<Item['kind'], FeatureStatus> & { source?: string };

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

export function mountainStatus(view: MountainView, report: ResortReport | undefined, now: number): MountainStatus {
    if (!report?.terrain || report.areaId !== view.id) return { lift: new Map(), trail: new Map() };
    const area = skiDayStatus(report, now);
    const closed = area === 'temporarily-closed' || area === 'season-closed';
    const inventory = report.terrain.items;
    const times = new Map<string | undefined, string | undefined>();
    const match = (kind: Item['kind'], names: string[]) => {
        const items = inventory.filter(item => item.kind === kind);
        const exact = uniqueBy(items, item => nameKey(item.name));
        const alias = kind === 'lift' ? liftAliases(view, items) : undefined;
        const matches = new Map<string, Observation>();
        for (const [key, name] of uniqueBy(names, nameKey)) {
            if (!name) continue;
            const item = exact.has(key) ? exact.get(key) : alias?.(name);
            if (!item || item.status === 'unknown' || !currentTerrainItem(item, report, now)) continue;
            if (closed && item.status === 'open') continue;
            // Many features share a bulletin. Format each local time once.
            if (!times.has(item.updatedAt)) times.set(item.updatedAt, terrainObservationTime(item, report));
            const observation: Observation = { status: item.status, time: times.get(item.updatedAt) };
            if (kind === 'trail' && item.difficulty) {
                const color = reportedColors.get(nameKey(item.difficulty));
                if (color) observation.grade = { label: item.difficulty, color };
            }
            matches.set(name, observation);
        }
        return matches;
    };
    return { lift: match('lift', view.liftNames), trail: match('trail', view.trailNames),
        source: (report.terrain.source ?? report.source).name };
}

export function openPaths(view: MountainView, status: MountainStatus) {
    const lifts = view.lifts.filter(lift => status.lift.get(lift.name)?.status === 'open');
    const runs = view.runs.flatMap(run => {
        const observation = status.trail.get(run.name);
        return observation?.status === 'open' ? [{ ...run, reportedColor: observation.grade?.color }] : [];
    });
    return lifts.length || runs.length ? { lifts, runs } : undefined;
}
