import type { Element } from '@xmldom/xmldom';
import { z } from 'zod';
import { reportPalPublishers } from '../../../shared/skiReportOrigin.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import resortBases from '../data/resort-bases.json' with { type: 'json' };
import { conditionsXmlNumber, conditionsXmlRoot, fetchConditionsXml } from './conditions-xml.ts';
import { drivingLocalTime } from './driving-parsers.ts';

const feedBase = 'https://reportpal-cdn.resorts-interactive.com/mtnxml/';
type TerrainItem = NonNullable<ResortReport['terrain']>['items'][number];
const mainLodge = resortBases.bases['mammoth-mountain'];
export const mammothBase = {
    areaId: 'mammoth-mountain', location: mainLodge.name, latitude: mainLodge.coordinates[1], longitude: mainLodge.coordinates[0],
} as const;

type ReportPalArea = {
    areaId: string;
    feedId: number;
    feedName: string;
    units: 'USC' | 'Metric';
    groups: readonly (string | { name: string; only: TerrainItem['kind'] })[];
    clock?: 'inventory' | 'feed-only';
    snowLocation?: string;
    snowClock?: 'report' | 'location';
};

const mammothArea: ReportPalArea = {
    areaId: mammothBase.areaId, feedId: 525, feedName: 'Mammoth Mountain', units: 'USC',
    groups: ['Main Lodge', 'Canyon Lodge', 'Eagle Lodge'], snowLocation: 'Base', snowClock: 'report', clock: 'feed-only',
};

function resortIdentity(areaId: keyof typeof reportPalPublishers) {
    return { areaId, feedName: reportPalPublishers[areaId] };
}

// Group names are the published downhill inventory for each feed. Nordic, summer,
// uphill and service groups are outside that inventory.
export const reportPalAreas: readonly ReportPalArea[] = [
    mammothArea,
    { ...resortIdentity('big-sky-resort'), feedId: 162, units: 'USC', clock: 'inventory',
        snowLocation: 'Big Sky Resort', snowClock: 'location',
        groups: ['Cascade Area', 'Challenger Area', 'Dakota Area', 'Derringer Area', 'Explorer Area', 'Headwaters Area',
            'Iron Horse Area', 'Lone Moose Area', 'Lone Peak Area', 'Lone Tree Area', 'Madison Area',
            { name: 'North Summit Area', only: 'trail' },
            'Pony Express Area', 'Powder Seeker Area', 'Ramcharger Area', 'Shedhorn Area', 'Southern Comfort Area',
            'Spanish Peaks Area', 'Stagecoach Area', 'Swift Current Area', 'Thunder Wolf Area', 'White Otter Area'] },
    { ...resortIdentity('brighton-resort'), feedId: 1924, units: 'USC', clock: 'inventory',
        groups: [{ name: 'Caterpillar', only: 'lift' }, 'Crest 6', 'Explorer', 'Great Western Express', 'Majestic', 'Milly Express',
            { name: 'Porcupine', only: 'lift' }, 'Snake Creek Express'] },
    { ...resortIdentity('cypress-mountain'), feedId: 1925, units: 'Metric', clock: 'inventory',
        groups: ['Eagle Express', 'Lions Express', 'Raven Ridge', 'Easy Rider', 'Sky Quad', 'Midway Chair'] },
    { ...resortIdentity('jackson-hole-mountain-resort'), feedId: 792, units: 'USC',
        groups: ['Jackson Hole'], snowLocation: 'Mid', snowClock: 'report' },
    { ...resortIdentity('loon-mountain-resort'), feedId: 82, units: 'USC', clock: 'inventory',
        groups: ['North Peak', 'South Peak', 'West Basin', 'Loon Peak'] },
    { ...resortIdentity('sugarloaf'), feedId: 1927, units: 'USC', clock: 'inventory',
        groups: ['Base Area', 'Double Runner', 'SuperQuad', 'Skyline', 'Whiffletree', 'King Pine',
            { name: 'Snowfields™ Summit', only: 'trail' }, 'Timberline', 'West Mountain', { name: 'Brackett Basin', only: 'trail' }] },
    { ...resortIdentity('sunday-river'), feedId: 832, units: 'USC', clock: 'inventory',
        groups: ['WHITE CAP', 'LOCKE MOUNTAIN', 'BARKER MOUNTAIN', 'SOUTH RIDGE', 'MERRILL HILL', 'SPRUCE PEAK',
            'NORTH PEAK', 'AURORA PEAK', 'OZ', 'JORDAN BOWL'] },
    { ...resortIdentity('the-summit-at-snoqualmie'), feedId: 80, units: 'USC', clock: 'inventory',
        groups: ['Alpental', 'Summit West', 'Summit Central', 'Summit East'] },
];

const kinds = ['lift', 'trail'] as const;
const snowTime = z.iso.datetime({ local: true, offset: true });
const statuses: ReadonlyMap<string, TerrainItem['status']> = new Map([
    ['open', 'open'], ['closed', 'closed'], ['on hold', 'on-hold'], ['delayed', 'on-hold'],
    ['scheduled', 'scheduled'], ['expected', 'scheduled'], ['closed for season', 'closed'],
]);

function children(element: Element | undefined, tag: string) {
    return Array.from(element?.children ?? []).filter(child => child.tagName === tag);
}

function attribute(element: Element, name: string) {
    const value = element.getAttribute(name)?.trim();
    return value && !/^(?:--|n\/a)$/i.test(value) ? value : undefined;
}

function flag(element: Element, name: string) {
    const value = attribute(element, name)?.toLowerCase();
    if (value === 'yes') return true;
    if (value === 'no') return false;
}

function alpineInventory(root: Element, resort: ReportPalArea, updated: { lift?: string; trail?: string }) {
    const [facilities] = children(root, 'facilities');
    const [areas] = children(facilities, 'areas');
    const groups = children(areas, 'area');
    return resort.groups.flatMap(scope => {
        const area = typeof scope === 'string' ? scope : scope.name;
        const matches = groups.filter(group => attribute(group, 'name') === area);
        if (matches.length !== 1) throw Error(`Expected one ${resort.feedName} terrain group for ${area}`);
        const [group] = matches;
        return kinds.flatMap(kind => {
            if (typeof scope !== 'string' && scope.only !== kind) return [];
            const [list, duplicate] = children(group, `${kind}s`);
            if (!list || duplicate) throw Error(`${resort.feedName} did not provide one ${kind} inventory for ${area}`);
            return children(list, kind).map((feature): TerrainItem => {
                const name = attribute(feature, 'name');
                if (!name) throw Error(`${resort.feedName} omitted a ${kind} name in ${area}`);
                const status = statuses.get(attribute(feature, 'status')?.toLowerCase() ?? '') ?? 'unknown';
                const item = { id: `${kind}:${area}:${name}`, name, kind, area, status, updatedAt: updated[kind] };
                return kind === 'lift' ? { ...item, liftType: attribute(feature, 'type') } : {
                    ...item, difficulty: attribute(feature, 'difficulty'),
                    groomed: flag(feature, 'groomed'), snowmaking: flag(feature, 'snowMaking'),
                };
            });
        });
    });
}

function openCounts(items: TerrainItem[], kind: TerrainItem['kind'], name: string) {
    const inventory = items.filter(item => item.kind === kind);
    if (!inventory.length) throw Error(`${name} omitted its alpine ${kind} inventory`);
    return {
        open: inventory.some(item => item.status === 'unknown') ? undefined : inventory.filter(item => item.status === 'open').length,
        total: inventory.length,
    };
}

function snowDepth(element: Element, name: string, units: ReportPalArea['units']): ResortReport['baseCm'] {
    const parts = attribute(element, name)?.split(/\s*[-–]\s*/u);
    if (!parts || parts.length > 2) return;
    const [first, second] = parts.map(part => conditionsXmlNumber(part));
    if (first === undefined || (parts.length === 2 && (second === undefined || second < first))) return;
    const toCm = (value: number) => units === 'Metric' ? value : Math.round(value * 254) / 100;
    return second === undefined ? toCm(first) : [toCm(first), toCm(second)];
}

function locationSnow(root: Element, resort: ReportPalArea, timeZone: string, retrievedAt: string) {
    const [conditions] = children(root, 'currentConditions');
    const [locations] = children(conditions, 'resortLocations');
    return children(locations, 'location').flatMap(element => {
        const location = attribute(element, 'name');
        if (!location) return [];
        if (!resort.snowClock) return [];
        let observedAt: string | undefined;
        if (resort.snowClock === 'location') {
            const measured = snowTime.safeParse(attribute(element, 'snowUpdateTime')).data;
            observedAt = measured ? drivingLocalTime(measured, timeZone) : undefined;
            if (!observedAt || Date.parse(observedAt) > Date.parse(retrievedAt)) return [];
        }
        const units = resort.units;
        const values = {
            baseCm: snowDepth(element, 'base', units), surface: attribute(element, 'primarySurface'),
            overnightCm: snowDepth(element, 'snowOverNight', units), snow24HoursCm: snowDepth(element, 'snow24Hours', units),
            snow48HoursCm: snowDepth(element, 'snow48Hours', units), snow72HoursCm: snowDepth(element, 'snow72Hours', units),
            snow7DaysCm: snowDepth(element, 'snow7Days', units), seasonTotalCm: snowDepth(element, 'snowSeasonTotal', units),
        };
        return Object.values(values).some(value => value !== undefined) ? [{ location, observedAt, ...values }] : [];
    });
}

function feedTime(value?: string) {
    if (value && /^\d{10}$/.test(value)) return new Date(Number(value) * 1000).toISOString();
    return isoTime.parse(value?.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

function operatingStatus(root: Element, items: TerrainItem[], lifts: ReturnType<typeof openCounts>,
    trails: ReturnType<typeof openCounts>): ResortReport['status'] {
    const [operations] = children(root, 'operations');
    const declared = operations && attribute(operations, 'resortStatus')?.toLowerCase();
    if (declared === 'closed') {
        return lifts.open === 0 && trails.open === 0 ? 'temporarily-closed' : 'unknown';
    }
    if (lifts.open && trails.open) {
        return lifts.open === lifts.total && trails.open === trails.total ? 'open' : 'limited';
    }
    if (declared === 'open' && items.some(item => item.kind === 'trail' && item.status === 'open')
        && items.some(item => item.kind === 'lift' && item.status === 'open')) return 'limited';
    return 'unknown';
}

export function reportPalReport(xml: string, retrievedAt: string, resort: ReportPalArea, timeZone: string, reportUrl: string) {
    const root = conditionsXmlRoot(xml, resort.feedName);
    if (root?.tagName !== 'report' || attribute(root, 'name') !== resort.feedName || attribute(root, 'units') !== resort.units) {
        throw Error(`Unexpected Report Pal resort or units for ${resort.feedName}`);
    }
    const feedUpdated = feedTime(attribute(root, 'updated'));
    const updated = resort.clock === 'inventory'
        ? { lift: feedTime(attribute(root, 'liftsUpdated')), trail: feedTime(attribute(root, 'trailsUpdated')) } : {};
    if ([feedUpdated, updated.lift, updated.trail].some(time => time && Date.parse(time) > Date.parse(retrievedAt))) {
        throw Error(`Future Report Pal update for ${resort.feedName}`);
    }
    // A new comment does not refresh the lift or trail inventory.
    const feedOnly = resort.clock === 'feed-only';
    const inventoryAt = updated.lift && updated.trail
        ? [feedUpdated, updated.lift, updated.trail].reduce((older, time) => Date.parse(time) < Date.parse(older) ? time : older)
        : feedUpdated;
    const reportedAt = feedOnly ? undefined : inventoryAt;
    const reportedOn = reportedAt && localSkiDate(Date.parse(reportedAt), timeZone);
    const items = alpineInventory(root, resort, updated);
    const lifts = openCounts(items, 'lift', resort.feedName);
    const trails = openCounts(items, 'trail', resort.feedName);
    const status = feedOnly ? 'unknown' : operatingStatus(root, items, lifts, trails);
    const snow = locationSnow(root, resort, timeZone, retrievedAt);
    const base = snow.find(row => row.location === resort.snowLocation);
    const baseCm = base?.baseCm;
    const snowfallCm = base?.snow24HoursCm;
    const summarySnowTime = base?.observedAt ?? (feedOnly ? undefined : feedUpdated);
    const snowReportedOn = summarySnowTime && (baseCm !== undefined || snowfallCm !== undefined)
        ? localSkiDate(Date.parse(summarySnowTime), timeZone) : undefined;
    const { reports: [report] } = reportSnapshotSchema.parse({
        version: 1, generatedAt: retrievedAt,
        reports: [{
            areaId: resort.areaId, source: { name: resort.feedName, url: reportUrl, exportable: false },
            retrievedAt, reportedAt, reportedOn, feedUpdatedAt: feedOnly ? feedUpdated : undefined, status, lifts, trails, terrain: { items },
            baseCm, snowfallCm, snowfallHours: snowfallCm === undefined ? undefined : 24,
            snowLocation: baseCm !== undefined || snowfallCm !== undefined ? base?.location : undefined,
            snowReportedAt: base?.observedAt,
            snowReportedOn,
            snowByLocation: snow.length ? snow : undefined,
        }],
    });
    return report;
}

export function mammothReport(xml: string, retrievedAt: string) {
    return reportPalReport(xml, retrievedAt, mammothArea, 'America/Los_Angeles',
        'https://www.mammothmountain.com/on-the-mountain/mountain-report#lifts-and-trails');
}

export async function fetchReportPalReport(resort: ReportPalArea, timeZone: string, reportUrl: string) {
    const { xml, retrievedAt } = await fetchConditionsXml(feedBase + resort.feedId, resort.feedName);
    return reportPalReport(xml, retrievedAt, resort, timeZone, reportUrl);
}
