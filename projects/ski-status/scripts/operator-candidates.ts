import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { reportSnapshotSchema, type ResortReport, type ResortStatus } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { drivingLocalTime } from './driving-parsers.ts';
import { fourVallees, localClock } from './operator-snow-source.ts';
import { kickingHorse } from './fernie-source.ts';

// These readers have no publication authority. Reuse the two pages already fetched by the primary readers.
const definitions = [
    { areaId: 'castle-mountain-resort', family: 'Castle Mountain Resort', reuse: 'castle-mountain-resort', clock: 'dated narrative' },
    { areaId: kickingHorse.areaId, family: 'Kicking Horse', clock: 'daily and lift save times' },
    { areaId: 'thyon', family: '4 Vallées', reuse: 'verbier', pair: 'Matze', clock: 'lift and run panels' },
    { areaId: 'veysonnaz', family: '4 Vallées', reuse: 'verbier', pair: 'Cheminée', clock: 'lift and run panels' },
    { areaId: 'sun-valley-bald-mountain', family: 'Sun Valley', mountain: 'Bald Mountain', clock: 'operator bulletin' },
    { areaId: 'sun-valley-dollar-mountain', family: 'Sun Valley', mountain: 'Dollar Mountain', clock: 'operator bulletin' },
    { areaId: 'snowriver-mountain-resort-jackson-creek-summit', family: 'Snowriver', mountain: 'Jackson Creek Summit', clock: 'dated narrative' },
    { areaId: 'snowriver-mountain-resort-black-river-basin', family: 'Snowriver', mountain: 'Black River Basin', clock: 'dated narrative' },
] as const;

export const operatorCandidates = definitions.map(definition => {
    const area = skiAreas.find(row => row.id === definition.areaId);
    if (!area?.reportUrl || !area.location.timeZone) throw Error('Missing operator candidate ' + definition.areaId);
    return { ...definition, name: area.name, url: area.reportUrl, zone: area.location.timeZone };
});
export type Candidate = typeof operatorCandidates[number];

function one(document: ParentNode, selector: string) {
    const rows = document.querySelectorAll(selector);
    if (rows.length !== 1) throw Error('Missing or ambiguous operator bulletin');
    return rows[0];
}

function text(el: Element) {
    return el.textContent?.replace(/\s+/g, ' ').replaceAll('’', "'").trim() ?? '';
}

function todayLabel(day: string, format: 'weekday' | 'short' | 'long' = 'long') {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: format === 'short' ? 'short' : 'long', day: 'numeric',
        weekday: format === 'weekday' ? 'long' : undefined }).format(Date.parse(day));
}

function castle(document: Document, day: string): ResortStatus {
    if (!/Castle Mountain Resort/i.test(document.title)) throw Error('Wrong Castle Mountain page');
    const lines = Array.from(one(document, '.cml-report').querySelectorAll('p'), text);
    const heading = lines.shift()?.replace(/^(?:Here's what to expect for |Report for )/i, '').replace(/[!.:]$/, '');
    if (heading !== todayLabel(day, 'weekday')) throw Error('Castle Mountain report date mismatch');
    const bulletin = lines.join(' ');
    const open = /(?:^|[.!?] )(?:We are|We're|Castle Mountain is) open for (?:skiing|skiing and riding)(?: today)?[!.]/i.test(bulletin);
    const closed = /(?:^|[.!?] )(?:We are|We're|Castle Mountain is) closed (?:today|for the day)[!.]/i.test(bulletin);
    const counts = Array.from(document.querySelectorAll('.cml-count'), text);
    const count = (kind: 'lifts' | 'trails') => {
        const pattern = new RegExp(`^(\\d{1,4}) of (\\d{1,4}) ${kind} open$`, 'i');
        const matches = counts.map(line => pattern.exec(line)).filter(match => match !== null);
        if (matches.length !== 1) throw Error('Missing or ambiguous Castle count');
        const [, active, total] = matches[0].map(Number);
        if (!total || active > total) throw Error('Invalid Castle count');
        return active;
    };
    const lifts = count('lifts');
    const trails = count('trails');
    // Undated counters can veto a contradiction. They cannot prove service or date the lifts.
    if (open && lifts && trails && !openingConflict.test(bulletin)) return 'limited';
    if (closed && !lifts && !trails && !closingConflict.test(bulletin)) return 'temporarily-closed';
    return 'unknown';
}

const openingConflict = /\b(?:closed|delayed|hold|suspended|no skiing|(?:not|no longer) (?:open|operating))\b/i;
const closingConflict = /\b(?:open|reopen|operating|skiing and riding|not closed)\b/i;

// Separate named decisions, but keep unqualified updates as a veto for both mountains.
// An uphill restriction does not describe downhill service.
function mountainDecision(paragraphs: string[], subject: string, neighbor: string, opening: RegExp): ResortStatus {
    const named = new RegExp(`\\b${subject}\\b`, 'i');
    const other = new RegExp(`\\b${neighbor}\\b`, 'i');
    const closed = new RegExp(`^${subject} is closed (?:today|for the day)[.!]$`, 'i');
    const statements = paragraphs.flatMap(line => line.split(/(?<=[.!?])\s+/)).filter(line =>
        (named.test(line) || !other.test(line)) && !/\b(?:closed to (?:all )?uphill|uphill (?:access|travel) (?:is|will remain) closed)\b/i.test(line));
    const open = statements.some(line => opening.test(line));
    if (open && !statements.some(line => openingConflict.test(line))) return 'limited';
    if (!open && statements.some(line => closed.test(line)) && !statements.some(line => closingConflict.test(line))) return 'temporarily-closed';
    return 'unknown';
}

function snowriver(document: Document, day: string, mountain: string): ResortStatus {
    const daily = one(document, '.field--name-field-daily-report');
    if (text(one(daily, 'h3')) !== 'Snowriver | ' + todayLabel(day)) throw Error('Snowriver report date mismatch');
    const neighbor = mountain === 'Black River Basin' ? 'Jackson Creek Summit' : 'Black River Basin';
    return mountainDecision(Array.from(daily.querySelectorAll('p'), text), mountain, neighbor,
        new RegExp(`^Today at Snowriver we have skiing and riding at ${mountain}[.!]$`, 'i'));
}

function sunValley(document: Document, zone: string, day: string, mountain: string) {
    if (!/Sun Valley/i.test(document.title)) throw Error('Wrong Sun Valley page');
    const report = one(document, '.mc__callout .forecast-text');
    const stamp = text(one(report, '.mc__timestamp-gray'));
    const clock = stamp.match(/^Last Updated (\w+ \d{1,2}), (\d{1,2}:\d\d [AP]M) MT$/);
    if (!clock || clock[1] !== todayLabel(day, 'short')) throw Error('Sun Valley report date mismatch');
    const reportedAt = localClock(`${todayLabel(day)}, ${day.slice(0, 4)} ${clock[2]}`, zone);
    if (!reportedAt) throw Error('Sun Valley report time mismatch');
    const paragraphs = Array.from(report.querySelectorAll('p'), text);
    const bald = '(?:Baldy|Bald Mountain)';
    const subject = mountain === 'Bald Mountain' ? bald : 'Dollar Mountain';
    const neighbor = subject === bald ? 'Dollar Mountain' : bald;
    const statements = paragraphs.map(line =>
        /^Top-to-bottom skiing is open on River Run & Warm Springs!.*\bon Baldy\b/.test(line)
            ? line.replace(/^.*?Warm Springs!/, 'Baldy is open for skiing!') : line);
    const status = mountainDecision(statements, subject, neighbor,
        new RegExp(`^(?:Skiing is open on ${subject}|${subject} is open for skiing)(?: today)?[!.]$`, 'i'));
    return { status, reportedAt };
}

export function candidateReport(document: Document, area: Candidate, retrievedAt: string): ResortReport {
    const { areaId, name, url, zone } = area;
    const reportedOn = localSkiDate(Date.parse(retrievedAt), zone);
    const source = { name, url, exportable: false };
    let data: Pick<ResortReport, 'status' | 'reportedAt' | 'validThrough' | 'terrain'>;
    if ('pair' in area) {
        const { observation, reportedAt } = fourVallees(document, zone, '4 Vallées', { lift: area.pair, trail: area.pair });
        if (!reportedAt || localSkiDate(Date.parse(reportedAt), zone) !== reportedOn) throw Error('4 Vallées report date mismatch');
        data = { status: observation.status, reportedAt, terrain: observation.terrain && { ...observation.terrain, source, retrievedAt } };
    } else if (area.family === 'Sun Valley') {
        data = sunValley(document, zone, reportedOn, area.mountain);
    } else {
        if (area.family === 'Kicking Horse') throw Error('Expected JSON for Kicking Horse');
        const status = area.family === 'Snowriver' ? snowriver(document, reportedOn, area.mountain) : castle(document, reportedOn);
        const validThrough = drivingLocalTime(reportedOn + 'T23:59:59', zone)?.replace(/\.000Z$/, '.999Z');
        if (!validThrough) throw Error('Invalid end of local day');
        data = { status, validThrough };
    }
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt,
        reports: [{ areaId, source, retrievedAt, reportedOn, ...data }] }).reports[0];
}
