import { reportSnapshotSchema } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsText, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

const endpoint = 'https://api.mtbachelor.com/api/v1/dor/agent-friendly/snow-reports';
export const bachelorId = 'mt-bachelor';

// The operator publishes Nordic and alpine bulletins through the same URL.
// The separate lift and trail tables have no observation time.
export function bachelorReport(text: string, retrievedAt: string) {
    const dates = [...text.matchAll(/^Published Date: (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*$/gm)];
    const parts = text.split(/^Written Report Information:\s*$/m);
    if (dates.length !== 1 || parts.length !== 2 || !text.includes("Mt. Bachelor's most recent snow report") ||
        !parts[0].split(/\r?\n/).includes('Report title: Snow Report ' + dates[0][1])) throw Error('Invalid Mt. Bachelor report date');
    const reportedAt = drivingLocalTime(dates[0][1].replace(' ', 'T'), 'America/Los_Angeles');
    if (!reportedAt) throw Error('Invalid Mt. Bachelor report time');
    // Require a complete present-tense statement about downhill operations.
    // Do not accept plans, school carpets, quoted passages or partial closures.
    const bulletin = parts[1].trim();
    const statements = bulletin.replace(/\bMt\. Bachelor/gi, 'Mt Bachelor').split(/(?:[.!?]+\s+|\r?\n)+/).map(line => line.trim().replace(/[.!?]+$/, ''));
    const open = statements.some(line => /^(?:Mt\.? Bachelor is open for (?:alpine|downhill) skiing|(?:alpine|downhill) (?:skiing|operations) (?:is|are) open)(?: today)?$/i.test(line));
    const closed = statements.some(line => /^(?:the mountain is|(?:alpine|downhill) (?:skiing is|operations are)) closed (?:today|for the day)$/i.test(line));
    const conflict = open && /\b(?:closed|suspended|delayed|hold|cancelled)\b/i.test(bulletin) ||
        closed && /\b(?:open|reopen|operating)\b/i.test(bulletin);
    const status = conflict || open === closed ? 'unknown' : open ? 'limited' : 'temporarily-closed';
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: bachelorId, source: { name: 'Mt. Bachelor', url: endpoint, exportable: false },
        retrievedAt, reportedAt, status,
    }] }).reports[0];
}

export function fetchBachelorReport() {
    return withConditionsResponse(endpoint, { accept: 'text/plain' }, async response =>
        bachelorReport(decodeConditionsText(await readConditionsBytes(response, 128 * 1024, 'Mt. Bachelor')), new Date().toISOString()));
}
