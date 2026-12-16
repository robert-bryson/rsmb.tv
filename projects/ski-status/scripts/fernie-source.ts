import { z } from 'zod';
import { reportSnapshotSchema } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

export const fernieId = 'fernie-alpine-resort';
const endpoint = 'https://skifernie.com/wp-content/themes/kallyas-child/reportData/snowReport.json';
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

export async function fetchFernieReport(zone: string, url: string) {
    const payload = await withConditionsResponse(endpoint, { accept: 'application/json' }, async response =>
        decodeConditionsJson(await readConditionsBytes(response, 256 * 1024, 'Fernie')));
    return fernieReport(payload, new Date().toISOString(), zone, url);
}
