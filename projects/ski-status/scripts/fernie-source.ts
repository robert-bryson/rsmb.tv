import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { pollResult, ProviderResponseError, type TerrainPolls } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

export const fernieId = 'fernie-alpine-resort';
const reportPath = '/wp-content/themes/kallyas-child/reportData/';
const fernie = {
    areaId: fernieId, name: 'Fernie Alpine Resort', endpoint: 'https://skifernie.com' + reportPath,
    lifts: {
        TimberBowl: 'Timber Bowl', WhitePass: 'White Pass', PolarPeak: 'Polar Peak', DeerTriple: 'Deer Triple',
        GreatBear: 'Great Bear', ElkQuad: 'Elk Quad', Boomerang: 'Boomerang', HaulBack: 'Haul Back',
        MightyMoose: 'Mighty Moose', MiniMoose: 'Mini Moose',
    },
};
export const kickingHorse = {
    areaId: 'kicking-horse', name: 'Kicking Horse Mountain Resort', endpoint: 'https://kickinghorseresort.com' + reportPath,
    lifts: { GoldenEagle: 'Golden Eagle', Stairway: 'Stairway', Pioneer: 'Pioneer', Catamount: 'Catamount', JellyBean: 'Jelly Bean' },
};
type Resort = typeof fernie | typeof kickingHorse;
const field = z.string().transform(value => decodeURIComponent(value).trim());
const count = field.pipe(z.string().regex(/^\d{1,4}$/)).transform(Number);
const bulletin = z.object({
    resortName: field, saveDate: field, editor: field,
    resortOpenFlag: field, liftsOperating: count, runsOpen: count, snowPack: count.optional(), newSnow24: count.optional(),
});
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

function saveTime(value: string, zone: string) {
    const parts = /^\w{3} (\w{3}) (\d{1,2}) (\d{4}) (\d\d:\d\d:\d\d) GMT([+-]\d\d)(\d\d)(?: \([^)]+\))?$/.exec(value);
    if (parts) {
        const [, , day, year, clock, offset, minute] = parts;
        const month = String(months.indexOf(parts[1]) + 1).padStart(2, '0');
        const local = `${year}-${month}-${day.padStart(2, '0')}T${clock}`;
        const time = drivingLocalTime(local, zone);
        if (time && Date.parse(time) === Date.parse(`${local}${offset}:${minute}`)) return time;
    }
    throw Error('Invalid report time or offset');
}

export function rcrReport(resort: Resort, payload: unknown, retrievedAt: string, zone: string, url: string) {
    const data = bulletin.parse(payload);
    if (data.resortName !== resort.name) throw new ProviderResponseError('wrong resort');
    const reportedAt = saveTime(data.saveDate, zone);
    const reportedOn = localSkiDate(Date.parse(reportedAt), zone);
    const date = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'long', day: 'numeric' }).format(Date.parse(reportedAt));
    // A saved flag can survive season changes. Require a matching dated headline.
    const [headline, ...updates] = data.editor.split(/<\/p>|\n/i).map(line =>
        line.replace(/<[^>]*>|&nbsp;/gi, ' ').replace(/&#39;|&rsquo;|’/gi, "'").replace(/\s+/g, ' ').trim());
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long' }).format(Date.parse(reportedAt));
    const dated = new RegExp(`^(?:${weekday}, )?${date}\\s*[-–—:]\\s*(?:we(?:'re| are) )?(.+)$`, 'i').exec(headline)?.[1];
    const confirmed = dated && /^open(?: for skiing)?(?: today)?[!.]*(?:\s*\(\d{1,2}:\d\d\s*[ap]m update\))?$/i.test(dated)
        && !updates.some(line => /\b(?:closed (?:today|for the day)|no skiing|(?:we are|we're|resort is) (?:now )?(?:closed|not open))\b/i.test(line));
    // Only the private Kicking Horse trial is testing the explicit closure rule.
    const closed = resort.areaId === kickingHorse.areaId && dated && /^closed (?:today|for the day)[!.]*$/i.test(dated)
        && data.resortOpenFlag === 'Closed' && !data.liftsOperating && !data.runsOpen
        && !updates.some(line => /\b(?:open|operating|skiing and riding)\b/i.test(line));
    const status = closed ? 'temporarily-closed' :
        confirmed && data.resortOpenFlag === 'Open' && data.liftsOperating && data.runsOpen ? 'limited' : 'unknown';
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: resort.areaId, source: { name: data.resortName, url, exportable: false }, reportedAt, reportedOn, retrievedAt, status,
        lifts: { open: data.liftsOperating }, trails: { open: data.runsOpen }, baseCm: data.snowPack, snowfallCm: data.newSnow24,
        snowfallHours: data.newSnow24 === undefined ? undefined : 24, snowReportedAt: reportedAt,
    }] }).reports[0];
}

export const fernieReport = rcrReport.bind(null, fernie);
const liftFeed = bulletin.pick({ resortName: true, saveDate: true }).extend({ formNameEditor: z.literal('liftFormReport') })
    .catchall(z.unknown());

export function rcrLifts(resort: Resort, payload: unknown, retrievedAt: string, zone: string) {
    const data = liftFeed.parse(payload);
    if (data.resortName !== resort.name) throw new ProviderResponseError('wrong resort');
    const updatedAt = saveTime(data.saveDate, zone);
    if (Date.parse(updatedAt) > Date.parse(retrievedAt)) throw Error('Future report time');
    const items = Object.entries(resort.lifts).map(([key, name]) => {
        const value = field.parse(data['liftStatus' + key]);
        // Automatic opening follows a timetable and does not establish motion.
        const status = value === 'Open' ? 'open' : value === 'Closed' ? 'closed' : value === 'On Hold' ? 'on-hold' :
            value === 'OpenCloseAuto' ? 'scheduled' : 'unknown';
        return { id: 'lift:' + key, kind: 'lift', name, status, updatedAt } as const;
    });
    if (items.every(item => item.status === 'unknown')) throw new ProviderResponseError('missing terrain data');
    return { items, source: { name: data.resortName, url: resort.endpoint + 'liftReport.json', exportable: false }, retrievedAt };
}

export const fernieLifts = rcrLifts.bind(null, fernie);

function read<T>(resort: Resort, file: string, parse: (payload: unknown, retrievedAt: string) => T) {
    return withConditionsResponse(resort.endpoint + file, { accept: 'application/json' }, async response => {
        const payload = decodeConditionsJson(await readConditionsBytes(response, 256 * 1024, resort.name));
        return parse(payload, new Date().toISOString());
    });
}

export async function fetchRcrReport(resort: Resort, zone: string, url: string, previous?: ResortReport,
    record?: (parts: TerrainPolls) => void, due = { summary: true, terrain: true }): Promise<ResortReport> {
    const [summary, terrain] = await Promise.allSettled([
        due.summary ? read(resort, 'snowReport.json', (data, at) => rcrReport(resort, data, at, zone, url)) : undefined,
        due.terrain ? read(resort, 'liftReport.json', (data, at) => rcrLifts(resort, data, at, zone)) : undefined,
    ]);
    record?.({ summary: due.summary ? pollResult(summary) : undefined, terrain: due.terrain ? pollResult(terrain) : { poll: 'cached' } });
    if (terrain.status === 'rejected' || !terrain.value) {
        if (summary.status === 'rejected') throw summary.reason;
        if (summary.value) return summary.value;
        if (terrain.status === 'rejected') throw terrain.reason;
        throw Error('No RCR report requested');
    }
    const report = summary.status === 'fulfilled' && summary.value ? summary.value : previous ?? {
        areaId: resort.areaId, status: 'unknown' as const, source: terrain.value.source, retrievedAt: terrain.value.retrievedAt,
    };
    return { ...report, terrain: terrain.value };
}

export const fetchFernieReport = fetchRcrReport.bind(null, fernie);
