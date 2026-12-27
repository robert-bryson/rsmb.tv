import { skiTimeZone } from '../../../shared/skiTimeZone.ts';
import { isSpecialtySkiing, skiAreas, type Skiing } from '../../../src/features/ski-status/catalog.ts';
import { isSkiingStatus, type ResortStatus } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { includesSeasonMonth, getSeasonCalendar, typicalSkiSeason } from '../../../src/features/ski-status/seasons.ts';
import type { NordicEvidence } from './conditions-diagnostics.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { dependencyReport } from './provider-dependency.ts';
import { drivingLocalTime } from './driving-parsers.ts';

// Freeze the December 15 review cohort across acreage and pass changes.
export const priorityResorts = {
    epic: ['whistler-blackcomb', 'park-city-mountain', 'vail-mountain', 'heavenly', 'kicking-horse',
        'northstar-california-resort', 'keystone-resort', 'breckenridge-ski-resort', 'fernie-alpine-resort', 'kirkwood-mountain-resort'],
    ikon: ['palisades-tahoe', 'big-sky-resort', 'deer-valley-resort', 'sun-peaks-resort', 'mt-bachelor',
        'lake-louise', 'red-mountain-resort', 'steamboat-ski-resort', 'mammoth-mountain', 'banff-sunshine'],
    indy: ['castle-mountain-resort', 'big-white-ski-resort', '49-north-mountain-resort', 'mt-hood-meadows', 'montana-snowbowl',
        'brundage-mountain-resort', 'lost-trail', 'loveland-ski-area', 'mount-washington-alpine-resort', 'bear-valley-mountain-resort'],
} as const;

export const coverageHours = [8, 11, 17] as const;
export const priorityIds = Object.values(priorityResorts).flat();
export const middayTarget = 15;
export const sampleAgeMs = 15 * 60_000;
export const seasonTarget = 0.85;
const passes = new Map(Object.entries(priorityResorts).flatMap(([pass, ids]) => ids.map(id => [id as string, pass] as const)));

function service(skiing: Skiing): 'downhill' | 'nordic' | 'facility' | 'departure' | 'access' {
    if (!isSpecialtySkiing(skiing)) return 'downhill';
    if (skiing === 'cross-country') return 'nordic';
    if (skiing === 'indoor' || skiing === 'dry-slope') return 'facility';
    if (skiing === 'heli-skiing' || skiing === 'cat-skiing') return 'departure';
    return 'access';
}

// A snow station, a lift inventory or a link cannot confirm skiing.
export function operatingSources(sources: ReturnType<typeof conditionsReportSources>) {
    const providers = new Map<string, string[]>();
    function add(id: string, name: string) {
        const list = providers.get(id) ?? [];
        if (!list.includes(name)) list.push(name);
        providers.set(id, list);
    }
    for (const { areaId, provider } of sources.areas) if (provider.kind === 'resort' || provider.kind === 'association') add(areaId, provider.name);
    for (const group of sources.regionalReports) for (const { areaId } of group.areas) add(areaId, group.provider);
    return providers;
}

const local = operatingSources(conditionsReportSources('local'));
// Inventory and read-only audits must work without secrets. A partner-enabled writer
// records the selected provider in its diagnostics, even on a cached tick.
const hosted = operatingSources(conditionsReportSources('hosted', undefined, {}));
// A calendar window defines the denominator only. It never establishes daily status.
function seasonWindows(id: string) {
    const calendar = getSeasonCalendar().byArea.get(id);
    if (!calendar) return [];
    const { actual, planned } = calendar;
    const seasons = new Set([...actual, ...planned].map(item => item.season));
    return [...seasons].flatMap(season => {
        const recorded = actual.find(row => row.season === season);
        const scheduled = planned.find(row => row.season === season);
        const opensOn = recorded?.opensOn ?? scheduled?.opensOn;
        const closesOn = recorded?.closesOn ?? scheduled?.closesOn;
        if (!opensOn || !closesOn || closesOn < opensOn) return [];
        return [{ season, opensOn, closesOn, basis: recorded?.opensOn && recorded.closesOn ? 'actual' : 'schedule' }];
    });
}

export const coverageAreas = skiAreas.map(area => {
    const zone = area.location.timeZone;
    if (!zone) throw Error(`Missing ski time zone for ${area.id}`);
    const typical = typicalSkiSeason(area);
    return {
        areaId: area.id, name: area.name, country: area.country, region: area.region, zone,
        pass: passes.get(area.id), service: service(area.skiing), skiing: area.skiing,
        personal: local.get(area.id) ?? [], hosted: hosted.get(area.id) ?? [],
        reportUrl: area.reportUrl, website: area.website, windows: seasonWindows(area.id),
        season: typical && { opensIn: typical.opensIn, closesIn: typical.closesIn },
    };
});
export const coverageById = new Map(coverageAreas.map(area => [area.areaId, area]));
if (passes.size !== priorityIds.length || priorityIds.some(id => coverageById.get(id)?.service !== 'downhill')) {
    throw Error('Expected distinct downhill resorts in the benchmark');
}
export const hostedConfigured = priorityIds.filter(id => hosted.has(id)).length;
const zones = [...new Set(coverageAreas.map(area => area.zone))];
const cutoffs = new Map<string, number>();
export function cutoff(day: string, hour: number, zone: string) {
    const wall = `${day}T${String(hour).padStart(2, '0')}:00`;
    const key = wall + '/' + zone;
    const prior = cutoffs.get(key);
    if (prior !== undefined) return prior;
    const time = drivingLocalTime(wall, skiTimeZone(zone, Date.parse(day)));
    if (!time) throw Error(`No unique local time for ${wall} in ${zone}`);
    const instant = Date.parse(time);
    if (cutoffs.size >= 4096) cutoffs.clear();
    cutoffs.set(key, instant);
    return instant;
}

export function latestCompletedDay(now: number) {
    // A local calendar day is complete only after the last zone's evening window.
    return zones.map(zone => {
        const day = localSkiDate(now, zone);
        return now >= cutoff(day, coverageHours.at(-1)!, zone) ? day : new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
    }).sort()[0];
}

// Save extra audit points only when a local window can still use them.
// The benchmark retains a continuous history for the hourly comparison.
export function auditAreaIds(now: number) {
    const due = new Set(zones.filter(zone => {
        const day = localSkiDate(now, zone);
        return coverageHours.some(hour => {
            const until = cutoff(day, hour, zone) - now;
            return until >= 0 && until <= sampleAgeMs;
        });
    }));
    return coverageAreas.filter(area => !area.pass && due.has(area.zone)).map(area => area.areaId);
}

type Evidence = {
    origin?: string;
    nordic?: NordicEvidence; state: string; status?: ResortStatus; configured: boolean; provider?: string; family?: string; backup?: string;
    poll?: string; failure?: string; reportedAt?: string; reportedOn?: string; recentOpen?: number; liftObservedAt?: string;
};

function totals(rows: Evidence[]) {
    const polls = rows.filter(row => row.poll === 'accepted' || row.poll === 'rejected');
    const current = rows.filter(row => row.status && row.status !== 'unknown');
    const skiing = current.filter(row => isSkiingStatus(row.status!)).length;
    const byProvider = new Map<string, number>();
    for (const row of current) {
        const provider = row.provider ?? 'Unknown';
        byProvider.set(provider, (byProvider.get(provider) ?? 0) + 1);
    }
    return { total: rows.length, configured: rows.filter(row => row.configured).length,
        current: current.length, skiing, closed: current.length - skiing, byProvider: Object.fromEntries(byProvider),
        direct: current.filter(row => row.origin === 'operator').length,
        platforms: current.filter(row => row.origin === 'platform').length,
        unattributed: current.filter(row => !row.origin || row.origin === 'unknown').length,
        stale: rows.filter(row => row.state === 'stale').length,
        inconclusive: rows.filter(row => row.state === 'inconclusive').length,
        unconfigured: rows.filter(row => row.state === 'unconfigured').length,
        gaps: rows.filter(row => row.state === 'gap').length, matchedPolls: polls.length,
        failedPolls: polls.length ? polls.filter(row => row.poll === 'rejected').length : null,
        // Legacy samples recorded complete counts only.
        namedLifts: rows.filter(row => row.liftObservedAt || row.recentOpen !== undefined).length,
        timed: rows.filter(row => row.recentOpen !== undefined).length };
}

export function catalogWindow(day: string, hour: number, read: (areaId: string, instant: number) => Evidence) {
    const month = Number(day.slice(5, 7));
    const year = Number(day.slice(0, 4));
    const winter = month >= 7 ? year : year - 1;
    const rows = coverageAreas.map(({ areaId, zone, service, season, country, pass, windows }) => {
        const within = (window: typeof windows[number]) => window.opensOn <= day && day <= window.closesOn;
        const calendar = windows.find(within) ?? windows.find(({ season }) =>
            Number(season.slice(0, 4)) === (season.includes('/') ? winter : year));
        const instant = cutoff(day, hour, zone);
        const evidence = read(areaId, instant);
        return { areaId, zone, country, service, pass, asOf: new Date(instant).toISOString(),
            inSeason: calendar ? within(calendar) : season ? includesSeasonMonth(season, month) : null,
            seasonBasis: calendar?.basis ?? (season ? 'typical' : undefined), ...evidence };
    });
    const downhill = rows.filter(row => row.service === 'downhill');
    const inSeason = totals(downhill.filter(row => row.inSeason));
    const byService = Object.fromEntries([...new Set(rows.map(row => row.service))]
        .map(name => [name, totals(rows.filter(row => row.service === name))]));
    return { day, hour, ...totals(rows), dependency: dependencyReport(rows), byService, inSeason: { ...inSeason,
        unknownSeason: downhill.filter(row => row.inSeason === null).length,
        target: hour === 11 && inSeason.total ? Math.ceil(seasonTarget * inSeason.total) : null }, rows };
}

export type CatalogWindow = ReturnType<typeof catalogWindow>;

export function catalogTable(windows: CatalogWindow[]) {
    return [
        '### Catalog coverage', '',
        '| Date | Local hour | Current | With source | Downhill | In season | Unknown season | Nordic | Other | Failed polls | Gaps |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...windows.map(({ day, hour, current, total, configured, byService: { downhill, nordic }, inSeason, gaps, failedPolls }) =>
            `| ${day} | ${hour} | ${current}/${total} | ${configured} | ${downhill.current}/${downhill.total} | ${inSeason.current}/${inSeason.total} | ${inSeason.unknownSeason} | ${nordic.current}/${nordic.total} | ${current - downhill.current - nordic.current}/${total - downhill.total - nordic.total} | ${failedPolls ?? 'Unknown'} | ${gaps} |`),
        '', '### Report freshness and lift coverage', '',
        '| Date | Local hour | Expired | OnTheSnow share | Areas with lift updates | Verified totals |',
        '| --- | ---: | ---: | ---: | ---: | ---: |',
        ...windows.map(({ day, hour, stale, current, byProvider, namedLifts, timed }) =>
            `| ${day} | ${hour} | ${stale} | ${current ? (byProvider.OnTheSnow ?? 0) + '/' + current : '—'} | ${namedLifts} | ${timed} |`),
        '', 'Count only confirmed reports in the provider share. Lift updates include partial lists from the last hour. Verified totals require a complete list.',
        '', '### Largest potential loss by provider', '',
        '| Date | Local hour | Provider family | Selected | Independent backups | Lost | Remaining | All disagreements |',
        '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |',
        ...windows.map(({ day, hour, dependency }) => {
            const risk = dependency.outages[0];
            return `| ${day} | ${hour} | ${risk?.family ?? '—'} | ${risk?.selected ?? 0} | ${risk?.backed ?? 0} | ${risk?.exposed ?? 0} | ${risk?.remaining ?? 0} | ${dependency.disagreements} |`;
        }),
        '', 'A backup must confirm the same daily decision at the cutoff. Older records without backup evidence count as exposed.',
        '', `The 11 a.m. goal is ${seasonTarget * 100}% of downhill areas in season. Use dated windows first, then typical months. Exclude unknown seasons.`, '',
    ];
}
