import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { pollResult, ProviderResponseError, type TerrainPolls } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

export const fernieId = 'fernie-alpine-resort';
const endpoint = 'https://skifernie.com/wp-content/themes/kallyas-child/reportData/';
const field = z.string().transform(value => decodeURIComponent(value).trim());
const count = field.pipe(z.string().regex(/^\d{1,4}$/)).transform(Number);
const bulletin = z.object({
    resortName: field.pipe(z.literal('Fernie Alpine Resort')), saveDate: field, editor: field,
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
    throw Error('Invalid Fernie report time or offset');
}

export function fernieReport(payload: unknown, retrievedAt: string, zone: string, url: string) {
    const data = bulletin.parse(payload);
    const reportedAt = saveTime(data.saveDate, zone);
    const reportedOn = localSkiDate(Date.parse(reportedAt), zone);
    const date = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'long', day: 'numeric' }).format(Date.parse(reportedAt));
    // A saved flag can survive season changes. Require a matching dated headline.
    const headline = data.editor.split(/<\/p>|\n/i, 1)[0].replace(/<[^>]*>|&nbsp;/gi, ' ').replace(/&#39;|&rsquo;|’/gi, "'").trim();
    const confirmed = new RegExp(`^(?:[A-Za-z]+, )?${date}\\s*[-–—:]\\s*(?:we(?:'re| are) )?open\\b`, 'i').test(headline)
        && !/\b(?:closed|tomorrow|delayed|hold)\b/i.test(headline);
    const status = confirmed && data.resortOpenFlag === 'Open' && data.liftsOperating && data.runsOpen ? 'limited' : 'unknown';
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: fernieId, source: { name: data.resortName, url, exportable: false }, reportedAt, reportedOn, retrievedAt, status,
        lifts: { open: data.liftsOperating }, trails: { open: data.runsOpen }, baseCm: data.snowPack, snowfallCm: data.newSnow24,
        snowfallHours: data.newSnow24 === undefined ? undefined : 24, snowReportedAt: reportedAt,
    }] }).reports[0];
}

const names = {
    TimberBowl: 'Timber Bowl', WhitePass: 'White Pass', PolarPeak: 'Polar Peak', DeerTriple: 'Deer Triple',
    GreatBear: 'Great Bear', ElkQuad: 'Elk Quad', Boomerang: 'Boomerang', HaulBack: 'Haul Back',
    MightyMoose: 'Mighty Moose', MiniMoose: 'Mini Moose',
};
const liftFeed = bulletin.pick({ resortName: true, saveDate: true }).extend({ formNameEditor: z.literal('liftFormReport') })
    .catchall(z.unknown());

export function fernieLifts(payload: unknown, retrievedAt: string, zone: string) {
    const data = liftFeed.parse(payload);
    const updatedAt = saveTime(data.saveDate, zone);
    if (Date.parse(updatedAt) > Date.parse(retrievedAt)) throw Error('Future report time');
    const items = Object.entries(names).map(([key, name]) => {
        const value = field.parse(data['liftStatus' + key]);
        // Automatic opening follows a timetable and does not establish motion.
        const status = value === 'Open' ? 'open' : value === 'Closed' ? 'closed' : value === 'On Hold' ? 'on-hold' :
            value === 'OpenCloseAuto' ? 'scheduled' : 'unknown';
        return { id: 'lift:' + key, kind: 'lift', name, status, updatedAt } as const;
    });
    if (items.every(item => item.status === 'unknown')) throw new ProviderResponseError('missing terrain data');
    return { items, source: { name: data.resortName, url: endpoint + 'liftReport.json', exportable: false }, retrievedAt };
}

function read<T>(file: string, parse: (payload: unknown, retrievedAt: string) => T) {
    return withConditionsResponse(endpoint + file, { accept: 'application/json' }, async response => {
        const payload = decodeConditionsJson(await readConditionsBytes(response, 256 * 1024, 'Fernie'));
        return parse(payload, new Date().toISOString());
    });
}

export async function fetchFernieReport(zone: string, url: string, previous?: ResortReport, record?: (parts: TerrainPolls) => void): Promise<ResortReport> {
    const [summary, terrain] = await Promise.allSettled([
        read('snowReport.json', (data, at) => fernieReport(data, at, zone, url)),
        read('liftReport.json', (data, at) => fernieLifts(data, at, zone)),
    ]);
    record?.({ summary: pollResult(summary), terrain: pollResult(terrain) });
    if (terrain.status === 'rejected') {
        if (summary.status === 'rejected') throw summary.reason;
        return summary.value;
    }
    const report = summary.status === 'fulfilled' ? summary.value : previous ?? {
        areaId: fernieId, status: 'unknown' as const, source: terrain.value.source, retrievedAt: terrain.value.retrievedAt,
    };
    return { ...report, terrain: terrain.value };
}
