import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { drivingLocalTime } from './driving-parsers.ts';
import { withOperatorDocument } from './operator-document.ts';
import { localClock } from './operator-snow-source.ts';

type Lift = NonNullable<ResortReport['terrain']>['items'][number];
type Site = { areaId: string; name: string; url: string; zone: string };
const name = z.string().trim().min(1).max(150);
const total = z.int().min(0).max(500);

// A source offset must describe the actual local wall clock, including at DST changes.
function instant(value: string, zone: string, retrievedAt: string) {
    const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.000)?([+-]\d\d):?(\d\d)$/.exec(value);
    if (!match) throw Error('Invalid operator report time');
    const stamp = drivingLocalTime(match[1], zone);
    if (!stamp || Date.parse(stamp) !== Date.parse(match[1] + match[2] + ':' + match[3]) ||
        Date.parse(stamp) > Date.parse(retrievedAt)) throw Error('Invalid operator report time or offset');
    return stamp;
}

function inventory(site: Site, retrievedAt: string, items: Lift[], expected: number, open: number,
    daily?: Pick<ResortReport, 'reportedAt' | 'status'>) {
    const source = { name: site.name, url: site.url, exportable: false };
    const today = localSkiDate(Date.parse(retrievedAt), site.zone);
    const complete = expected === items.length && open === items.filter(item => item.status === 'open').length &&
        items.every(item => item.status !== 'unknown' && localSkiDate(Date.parse(item.updatedAt!), site.zone) === today);
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: site.areaId, source, retrievedAt, status: complete && daily ? daily.status : 'unknown', reportedAt: daily?.reportedAt,
        reportedOn: daily?.reportedAt && localSkiDate(Date.parse(daily.reportedAt), site.zone),
        lifts: complete ? { open, total: expected } : undefined, terrain: { items, source, retrievedAt },
    }] }).reports[0];
}

const mammoth = z.object({
    Name: z.literal('Mammoth Mountain'), OperatingStatus: name.optional().catch(undefined),
    SnowReport: z.object({ LastUpdate: name.optional().catch(undefined), Report: z.string().max(64_000).optional().catch(undefined),
        TotalLifts: total.positive(), TotalOpenLifts: total }),
    MountainAreas: z.array(z.object({ Id: z.int(), Name: name, Lifts: z.array(z.object({
        Id: z.int().positive(), Name: name, MountainAreaName: name, Status: name, StatusEnglish: name,
        UpdateDate: name, LiftType: name,
    })).max(100) })).max(50),
});
const lodges = new Map([[470, 'Main Lodge'], [471, 'Canyon Lodge'], [472, 'Eagle Lodge']]);
const mammothStates = new Map<string, Lift['status']>([
    ['open', 'open'], ['closed', 'closed'], ['expected', 'scheduled'], ['on hold', 'on-hold'],
]);
const chairs = new Set(['Double', 'Triple Chair', 'Quad Chair', 'High-Speed 6 Chair']);

// The XML feed and the top-level LastUpdate say nothing about individual lifts.
// Require a dated operator message and corroborating ski-chair service for a daily decision.
function mammothDaily(report: z.infer<typeof mammoth>, items: Lift[], site: Site, retrievedAt: string) {
    const { LastUpdate, Report, TotalOpenLifts } = report.SnowReport;
    if (!LastUpdate || !Report) return;
    let saved: string;
    try {
        saved = instant(LastUpdate, site.zone, retrievedAt);
    } catch {
        return; // The individual lift clocks are independent of the daily bulletin.
    }
    const text = withOperatorDocument(Report, doc => {
        if (doc.querySelector('script,style')) return '';
        for (const el of doc.querySelectorAll('br,p,div')) el.after(' ');
        return doc.body.textContent.replace(/\s+/g, ' ').trim();
    });
    const header = /^(\w+), (\w+ \d{1,2}, \d{4} \d{1,2}:\d\d)\s*([AP]M)\s*[-–—]/i.exec(text);
    const reportedAt = header && localClock(header[2] + ' ' + header[3], site.zone);
    const day = localSkiDate(Date.parse(retrievedAt), site.zone);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: site.zone, weekday: 'long' }).format(Date.parse(saved));
    if (!reportedAt || weekday !== header?.[1] || reportedAt > saved ||
        [saved, reportedAt].some(stamp => localSkiDate(Date.parse(stamp), site.zone) !== day)) return;
    const sections = text.split(/\bLift Status:\s*/i);
    const open = sections.length === 2 && /^(\d{1,2}) (?:lifts are|lift is) open[.!](?: |$)/i.exec(sections[1]);
    const skiing = /(?:[-–—.!?] )(?:we are open for skiing today|skiing is open today)[.!](?: |$)/i.test(text);
    const conflict = /\b(?:closed|delayed|suspended|no skiing|(?:not|no longer) (?:open|operating)|(?:all lifts|operations|mountain|resort|skiing) (?:are |is )?(?:now )?on (?:wind |weather )?hold)\b/i.test(text);
    // inventory() also checks every lift date and reconciles the full count.
    const skiLift = items.some(item => item.status === 'open' && item.liftType && chairs.has(item.liftType));
    const confirmed = report.OperatingStatus === 'Open' && skiing && !conflict && skiLift && open && Number(open[1]) === TotalOpenLifts;
    return { reportedAt, status: confirmed ? 'limited' as const : 'unknown' as const };
}

export const mammothWinter = {
    url: 'https://www.mtnpowder.com/feed?resortId=60', origin: 'platform', fields: ['daily', 'lifts'], canWithdraw: false,
    parse(input: unknown, site: Site, retrievedAt: string) {
        if (site.areaId !== 'mammoth-mountain') throw Error('Wrong winter report area');
        const data = mammoth.parse(input);
        const items = data.MountainAreas.flatMap(area => area.Lifts.map((lift): Lift => {
            if (lodges.get(area.Id) !== area.Name || lift.MountainAreaName !== area.Name) throw Error('Wrong ski sector');
            const state = lift.Status.toLowerCase();
            return { id: String(lift.Id), name: lift.Name, kind: 'lift', area: area.Name, liftType: lift.LiftType,
                status: state === lift.StatusEnglish.toLowerCase() ? mammothStates.get(state) ?? 'unknown' : 'unknown',
                updatedAt: instant(lift.UpdateDate, site.zone, retrievedAt) };
        }));
        const { TotalLifts, TotalOpenLifts } = data.SnowReport;
        if (TotalOpenLifts > TotalLifts) throw Error('Invalid lift total');
        return inventory(site, retrievedAt, items, TotalLifts, TotalOpenLifts, mammothDaily(data, items, site, retrievedAt));
    },
} as const;

const sector = z.object({
    id: z.literal('736'), parentId: z.literal(644), timeZone: z.literal('America/Los_Angeles'), name: z.literal('Lifts'),
    lifts: z.array(z.object({ id: name.regex(/^\d+$/), name, type: z.literal('SKI_LIFT'),
        openingStatus: name, openingStatusCompl: name, lastModified: name })).min(1).max(100),
});
const meadowsStates = new Map<string, Lift['status']>([
    ['OPEN', 'open'], ['CLOSED', 'closed'], ['FORECAST', 'scheduled'], ['ON_HOLD', 'on-hold'],
]);
const sections = z.array(z.looseObject({ name })).max(100);
const meadows = z.object({ data: sections, counters: sections });
const liftCounts = z.object({ open: total, pending: total, closed: total });

export const meadowsLifts = {
    url: 'https://www.skihood.com/api/weather/poi?include=Nordic%20Center,Lifts,Parking%20Lots,Access%20Gates,TERRAIN_PARKS',
    origin: 'operator', fields: ['lifts'], canWithdraw: false,
    parse(input: unknown, site: Site, retrievedAt: string) {
        const { data, counters } = meadows.parse(input);
        const areas = data.filter(area => area.name === 'Lifts');
        const totals = counters.filter(area => area.name === 'Lifts');
        if (site.areaId !== 'mt-hood-meadows' || areas.length !== 1 || totals.length !== 1) throw Error('Wrong Meadows sector');
        const { lifts, timeZone } = sector.parse(areas[0]);
        if (timeZone !== site.zone) throw Error('Invalid Meadows time zone');
        // The operating flag is also true for closed lifts. Only use the two service fields.
        const items = lifts.map((lift): Lift => ({ id: lift.id, kind: 'lift', name: lift.name,
            updatedAt: instant(lift.lastModified, timeZone, retrievedAt),
            status: lift.openingStatus === lift.openingStatusCompl ? meadowsStates.get(lift.openingStatus) ?? 'unknown' : 'unknown' }));
        const { open, pending, closed } = liftCounts.parse(totals[0]);
        const consistent = items.filter(i => i.status === 'closed').length === closed &&
            items.filter(i => i.status === 'scheduled' || i.status === 'on-hold').length === pending;
        return inventory(site, retrievedAt, items, consistent ? open + pending + closed : 0, open);
    },
} as const;
