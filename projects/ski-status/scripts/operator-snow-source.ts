import { operatingPages } from '../../../shared/skiReportOrigin.ts';
import { hasSnowDepth, reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import type { NordicEvidence } from './conditions-diagnostics.ts';
import { readConditionsPage } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';
import { withOperatorDocument } from './operator-document.ts';

export type InspectPage = (id: string, document: Document, retrievedAt: string) => void;

export const operatorSnowAreas = [
    ...operatingPages,
    { areaId: 'castle-mountain-resort', name: 'Castle Mountain Resort', snowOnly: true },
    // Stop on all writers, including those with no prior HTTP state. Keep the parser for offline verification.
    { areaId: 'brundage-mountain-resort', name: 'Brundage Mountain Resort', suspended: 'HTTP 403' },
] as const;
type OperatorArea = typeof operatorSnowAreas[number];
type Observation = Pick<ResortReport, 'baseCm' | 'snowfallCm' | 'snowLocation' | 'snowfallLocation' | 'snowByLocation' | 'lifts' | 'trails' | 'acres' | 'status' | 'terrain'>;
type DatedObservation = { nordic?: NordicEvidence; reportedAt?: string | null; reportedOn?: string; snowReportedAt?: string; observation: Observation };
type SnowLocation = NonNullable<ResortReport['snowByLocation']>[number];
const months = 'January February March April May June July August September October November December'.split(' ');

function selectAll(root: ParentNode, selector: string) {
    return Array.from(root.querySelectorAll(selector));
}

function clean(node: Element | null | undefined) {
    return node?.textContent?.normalize('NFC').trim().replace(/\s+/g, ' ') ?? '';
}

function only<T>(items: T[]) {
    return items.length === 1 ? items[0] : undefined;
}

function inches(value: string) {
    const match = /^(\d+(?:\.\d+)?)(?:\s*["”″]?\s*[-–]\s*(\d+(?:\.\d+)?))?\s*["”″]$/.exec(value);
    if (!match) return;
    const min = Math.round(Number(match[1]) * 254) / 100;
    const max = match[2] === undefined ? undefined : Math.round(Number(match[2]) * 254) / 100;
    return max === undefined ? min : [min, max] as [number, number];
}

export function localClock(value: string, timeZone: string, allowsMixedClock = false) {
    const match = /^(\w+) (\d{1,2})(st|nd|rd|th)?, (\d{4}) (\d{1,2}):([0-5]\d) ([ap]m)$/i.exec(value);
    if (!match) return;
    const [, monthName, day, suffix, year, hours, minutes, period] = match;
    const month = months.findIndex(item => item.toLowerCase() === monthName.toLowerCase()) + 1;
    const date = Number(day);
    const ordinal = date >= 11 && date <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][date % 10] ?? 'th';
    if (suffix && suffix.toLowerCase() !== ordinal) return;
    const hour = Number(hours);
    const afternoon = period.toLowerCase() === 'pm';
    const clock24 = hour === 0 || hour > 12;
    if (!month || (clock24 && (!allowsMixedClock || hour > 23 || afternoon !== (hour >= 12)))) return;
    const pad = (value: number) => String(value).padStart(2, '0');
    const hour24 = clock24 ? hour : hour % 12 + (afternoon ? 12 : 0);
    return drivingLocalTime(`${year}-${pad(month)}-${pad(date)}T${pad(hour24)}:${minutes}`, timeZone);
}

function fraction(value: string) {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(value);
    return match ? { open: Number(match[1]), total: Number(match[2]) } : undefined;
}

function winterStatus(lifts: ResortReport['lifts'], trails: ResortReport['trails']): ResortReport['status'] {
    if (!lifts?.open || !trails?.open) return 'unknown';
    return lifts.open === lifts.total && trails.open === trails.total ? 'open' : 'limited';
}

function shortClock(value: string, timeZone: string) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4}) (\d{1,2})(?::([0-5]\d))?\s*([AP]M)(?: (MST|MDT))?:?$/i.exec(value);
    if (!match) return;
    const month = months[Number(match[1]) - 1];
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    const instant = month && localClock(`${month} ${match[2]}, ${year} ${match[4]}:${match[5] ?? '00'} ${match[6]}`, timeZone);
    if (!instant || !match[7]) return instant;
    const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
        .formatToParts(Date.parse(instant)).find(part => part.type === 'timeZoneName')?.value;
    return zone === match[7].toUpperCase() ? instant : undefined;
}

function snowbowl(document: Document, zone: string): DatedObservation {
    const heading = clean(only(selectAll(document, '.hero h4.updated')));
    const reportedAt = localClock(heading.replace(/^UPDATED: /i, '').replace(' at ', ' '), zone);
    const tables = selectAll(document, 'table');
    const title = (table: Element) => selectAll(table, 'thead th').map(clean).join('|');
    const inventory = only(tables.filter(table => title(table) === 'Lift|Status / Hours'));
    const trails = tables.filter(table => title(table) === 'Run|Status|Condition|Comments');
    if (!reportedAt || !inventory || !trails.length) throw Error('Missing Snowbowl inventory or report time');
    const items = selectAll(inventory, 'tbody tr').map(row => {
        const cells = selectAll(row, 'td');
        const name = clean(cells[0]);
        if (cells.length !== 2 || !name) throw Error('Invalid Snowbowl lift');
        const label = clean(cells[1]).toLowerCase();
        const status = liftStates.get(label) ?? (/^\d{1,2}:\d\d\s*(?:am|pm)\s*[-–]/.test(label) ? 'scheduled' : 'unknown');
        return { id: 'lift:' + name, name, kind: 'lift' as const, status, updatedAt: reportedAt };
    });
    if (!items.some(item => item.name === 'GRIZZLY Double Chair')) throw Error('Wrong Snowbowl lift inventory');
    const skiing = items.some(item => item.status === 'open' && /chair|t-bar/i.test(item.name)) &&
        trails.some(table => selectAll(table, 'tbody tr').some(row =>
            clean(row.children[0]) && clean(row.children[1]).toLowerCase() === 'open'));
    // A list of closed lifts is not a whole-day closure. There is no published
    // total against which to verify that this inventory is complete.
    return { reportedAt, observation: { status: skiing ? 'limited' : 'unknown', terrain: { items } } };
}

function lostTrail(document: Document, timeZone: string) {
    const headings = selectAll(document, '.elementor-heading-title');
    const clock = clean(only(headings.filter(node => clean(node).startsWith('Snow Report for '))));
    const value = (label: string) => clean(only(headings.filter(node => clean(node) === label))
        ?.closest('.elementor-widget-heading')?.nextElementSibling);
    const lifts = fraction(value('Number of Lifts Open'));
    const trails = fraction(value('Trails Open'));
    const baseCm = inches(value('Snow Depth - Bottom'));
    const peakCm = inches(value('Snow Depth - Top'));
    const snowfallCm = inches(value('New Snow, 24 hours'));
    const snow48HoursCm = inches(value('New Snow, 48 hours'));
    const snow7DaysCm = inches(value('Week Total Snow'));
    const seasonTotalCm = inches(value('Season Snowfall'));
    const snowfallLocation = 'Resort snowfall report';
    const snowByLocation = [];
    if (baseCm !== undefined) snowByLocation.push({ location: 'Bottom', baseCm });
    if (peakCm !== undefined) snowByLocation.push({ location: 'Top', baseCm: peakCm });
    if ([snowfallCm, snow48HoursCm, snow7DaysCm, seasonTotalCm].some(amount => amount !== undefined)) {
        snowByLocation.push({ location: snowfallLocation, snow24HoursCm: snowfallCm, snow48HoursCm, snow7DaysCm, seasonTotalCm });
    }
    const status = winterStatus(lifts, trails);
    const observation: Observation = { status, baseCm, snowfallCm, snowByLocation, lifts, trails,
        snowLocation: baseCm === undefined ? undefined : 'Bottom', snowfallLocation: snowfallCm === undefined ? undefined : snowfallLocation };
    return { reportedAt: localClock(clock.replace(/^Snow Report for /, ''), timeZone), observation };
}

function castleMountain(document: Document, timeZone: string) {
    const table = only(selectAll(document, '.cml-snow'));
    const heading = clean(table?.querySelector('thead th'));
    const location = clean(table?.querySelector('thead th + th'));
    const clock = clean(table?.nextElementSibling?.matches('.cml-updated') ? table.nextElementSibling : undefined);
    const match = /^Last updated: (\d{4}-\d{2}-\d{2}) - (\d{2}:\d{2}) MT$/.exec(clock);
    const reportedAt = match && drivingLocalTime(`${match[1]}T${match[2]}`, timeZone);
    const rows = table && selectAll(table, 'tbody tr');
    if (heading !== 'Snow Fall (cm)' || !location || !rows || !reportedAt) throw Error('Expected one dated Castle Mountain metric snow table');
    const value = (label: string) => {
        const row = only(rows.filter(item => clean(item.firstElementChild) === label));
        const match = /^(\d+(?:\.\d+)?)$/.exec(clean(row?.children[1]));
        return match ? Number(match[1]) : undefined;
    };
    const baseCm = value('Snow Base');
    const snowfallCm = value('Fresh Snow (24 hrs)');
    const observation: Observation = { status: 'unknown', baseCm, snowfallCm, snowLocation: location, snowByLocation: [{
        location, baseCm, snow24HoursCm: snowfallCm, snow48HoursCm: value('Fresh Snow (48 hrs)'),
        snow72HoursCm: value('Fresh Snow (72 hrs)'), snow7DaysCm: value('Last 7 days'), seasonTotalCm: value('Total Snowfall this season'),
    }] };
    return { reportedAt, observation };
}

function bigWhite(document: Document, timeZone: string) {
    const metric = only(selectAll(document, '#metric'));
    if (!metric) throw Error('Expected one Big White metric report');
    const clock = clean(only(selectAll(document, 'strong').filter(node => node.parentElement?.textContent?.trim().startsWith('Last Updated:'))));
    // The operator labels local UTC−07:00 time as MST. PCT and PDT share that offset.
    const match = /^(.*) (?:MST|PCT|PDT)$/.exec(clock);
    const reportedAt = match && localClock(match[1], timeZone, true);
    const value = (label: string) => {
        const metricValue = new RegExp(`(?:^| )${label} (\\d+(?:\\.\\d+)?) cm(?:$| )`);
        const values = selectAll(metric, '.text-left').flatMap(item => {
            const text = Array.from(item.childNodes, node => node.textContent?.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
            const match = metricValue.exec(text);
            return match ? [Number(match[1])] : [];
        });
        return only(values);
    };
    const count = (pattern: RegExp) => {
        const text = only(selectAll(metric, '.lifts .text-left').map(clean).filter(value => pattern.test(value)));
        const match = text && pattern.exec(text);
        return match ? { open: Number(match[1]) } : undefined;
    };
    const lifts = count(/^Lift Open (\d+)$/);
    const trails = count(/^Runs Open (\d+) Runs Groomed \d+$/);
    const baseCm = value('Alpine snow Base');
    const snowfallCm = value('New Snow \\(24hrs\\)');
    const location = 'Alpine snow plot';
    const observation: Observation = { status: lifts?.open && trails?.open ? 'open' : 'unknown', lifts, trails, baseCm, snowfallCm,
        snowLocation: location, snowByLocation: [{ location, baseCm, snow24HoursCm: snowfallCm,
            snow7DaysCm: value('New Snow \\(7 Days\\)'), seasonTotalCm: value('Cumulative snowfall') }] };
    return { reportedAt, observation };
}

function brundage(document: Document, timeZone: string): DatedObservation {
    const panel = only(selectAll(document, '.weather-box-dropdown'));
    if (!panel) throw Error('Brundage is missing its winter conditions panel');
    const clock = /^Trail Conditions Report \(Last Updated ([^()]+)\)$/.exec(clean(panel.querySelector('.weather-box-dropdown-top')));
    const reportedAt = clock && shortClock(clock[1], timeZone);
    const columns = selectAll(panel, '.weather-box-title');
    const block = (title: string) => only(columns.filter(node => clean(node) === title))?.nextElementSibling;
    const count = (title: string) => {
        const totals = block(title)?.querySelector(':scope > div');
        return fraction(Array.from(totals?.children ?? [], clean).join('/'));
    };
    const value = (items: Element[], label: string) => {
        const entry = only(items.map(clean).filter(item => item.slice(0, item.indexOf(':')).trim().replace(/\s+\)/g, ')') === label));
        return entry === undefined ? undefined : inches(entry.slice(entry.indexOf(':') + 1).trim());
    };
    const depth = Array.from(block('Snow Depths')?.querySelectorAll('li') ?? []);
    const recent = selectAll(panel, '.weather-box-winter-new-snow > span');
    const periods = selectAll(panel, '.weather-box-winter-locations > div');
    const snowByLocation = ['Base', 'Lakeview', 'Summit'].map((location): SnowLocation => {
        const site = only(periods.filter(item => clean(item.firstElementChild).startsWith(`${location} (`)));
        const totals = Array.from(site?.querySelectorAll('li') ?? []);
        return { location, baseCm: value(depth, location), overnightCm: value(recent, location),
            snow24HoursCm: value(totals, '24 Hours'), snow48HoursCm: value(totals, '48 Hours'),
            snow72HoursCm: value(totals, '72 Hours'), snow7DaysCm: value(totals, '1 Week'),
            seasonTotalCm: value(depth, `Total Season Snowfall (${location})`) };
    }).filter(hasSnowDepth);
    const base = snowByLocation.find(location => location.location === 'Base');
    const lifts = count('Lifts Open');
    const trails = count('Trails Open');
    return { reportedAt, observation: { status: winterStatus(lifts, trails), baseCm: base?.baseCm,
        snowfallCm: base?.snow24HoursCm, snowLocation: base?.location, snowByLocation, lifts, trails } };
}

const liftStates = new Map<string, NonNullable<ResortReport['terrain']>['items'][number]['status']>([
    ['open', 'open'], ['closed', 'closed'], ['hold', 'on-hold'], ['on hold', 'on-hold'], ['scheduled', 'scheduled'],
]);

// A dispatch dates its own lift list only when every row agrees with the summary.
function dispatchLifts(rows: Element[], counts: ResortReport['lifts'], updatedAt: string | undefined,
    selectors: { name: string; status: string; type?: string }): ResortReport['terrain'] {
    if (!updatedAt || !rows.length || rows.length !== counts?.total) return;
    const items: NonNullable<ResortReport['terrain']>['items'] = [];
    for (const row of rows) {
        const name = clean(only(selectAll(row, selectors.name)));
        const status = liftStates.get(clean(only(selectAll(row, selectors.status))).toLowerCase());
        const liftType = selectors.type && clean(row.querySelector(selectors.type));
        if (!name || !status) return;
        items.push({ id: 'lift:' + name, name, kind: 'lift', status, updatedAt, liftType: liftType || undefined });
    }
    if (new Set(items.map(item => item.id)).size !== items.length ||
        items.filter(item => item.status === 'open').length !== counts.open) return;
    return { items };
}

function jayPeak(document: Document, timeZone: string, retrievedAt: string): DatedObservation {
    const now = Date.parse(retrievedAt);
    const today = localSkiDate(now, timeZone);
    const clock = /^(\w+ \w+ \d{1,2}) at (\d{1,2}:\d{2} [AP]M)$/.exec(clean(only(selectAll(document, '.update-info dd'))));
    const heading = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' })
        .format(now).replace(',', '');
    // The resort omits the year. Accept its clock on a matching local ski day.
    const reportedAt = clock?.[1] === heading
        ? localClock(`${heading.replace(/^\w+ /, '')}, ${today.slice(0, 4)} ${clock[2]}`, timeZone) : undefined;
    if (!reportedAt) throw Error('Jay Peak report date does not match the local ski day');
    const measures = selectAll(document, '.SnowReport-measure');
    const value = (label: string) => clean(only(measures.filter(item => clean(item.querySelector('dt')) === label))?.querySelector('dd'));
    const baseCm = inches(value('Base Depth'));
    const snowfallCm = inches(value('Last 24 Hours'));
    const lifts = fraction(value('Open Lifts'));
    const trails = fraction(value('Open Trails'));
    const terrain = dispatchLifts(selectAll(document, '.SnowReport-section--lifts article.SnowReport-Lift'), lifts, reportedAt, {
        name: '.SnowReport-feature-title', status: '.SnowReport-item-status .SnowReport-sr-label',
        type: '.SnowReport-item-type .SnowReport-sr-label',
    });
    const location = 'Jay Peak';
    const snowByLocation = [{ location, baseCm, snow24HoursCm: snowfallCm, snow48HoursCm: inches(value('Last 48 Hours')),
        snow7DaysCm: inches(value('Last 7 Days')), seasonTotalCm: inches(value('Season Total')), surface: value('Primary Surface') || undefined }].filter(hasSnowDepth);
    return { reportedAt, observation: { status: winterStatus(lifts, trails), baseCm, snowfallCm, snowLocation: location, snowByLocation, lifts, trails, terrain } };
}

function redLodgePostTime(label: Element, timeZone: string) {
    const text = clean(label);
    if (!/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(text)) return shortClock(text, timeZone);

    // The operator sometimes puts the date alone and starts the next paragraph with a bold clock.
    const paragraph = label.parentElement;
    const next = paragraph?.nextElementSibling;
    const clock = next?.firstElementChild;
    if (clean(paragraph) !== text || !next?.matches('p') || !clock?.matches('strong') ||
        !clean(next).startsWith(`${clean(clock)}:`)) return;
    return shortClock(`${text} ${clean(clock)}`, timeZone);
}

function redLodge(document: Document, timeZone: string): DatedObservation {
    const dateText = clean(only(selectAll(document, '.col-sm-6.left').filter(item => clean(item).startsWith('Daily Report for:'))));
    const match = /^Daily Report for: \w+, (\w+ \d{1,2}, \d{4})$/.exec(dateText);
    const date = match && localClock(`${match[1]} 12:00 PM`, timeZone);
    const reportedOn = date ? localSkiDate(Date.parse(date), timeZone) : undefined;
    // The dated snow narrative has its own clock. The lift totals have the report day.
    const snowReportedAt = only(selectAll(document, 'p > strong').map(item => redLodgePostTime(item, timeZone))
        .filter(instant => instant !== undefined));
    if (!snowReportedAt || localSkiDate(Date.parse(snowReportedAt), timeZone) !== reportedOn) {
        throw Error('Red Lodge snow post does not match the report date');
    }
    const counts = selectAll(document, '#lift-stats-wrapper .subhead');
    const count = (label: string) => {
        const row = only(counts.filter(item => clean(item) === label))?.parentElement;
        return fraction(`${clean(row?.querySelector('.numerator'))}${clean(row?.querySelector('.denominator'))}`);
    };
    const snowByLocation = selectAll(document, '.area-wrapper').map((row): SnowLocation => {
        const value = (selector: string) => inches(row.querySelector(selector)?.parentElement?.lastChild?.textContent?.trim() ?? '');
        return { location: clean(row.querySelector('.area-title .sr-head')), baseCm: value('.base-depth'),
            overnightCm: value('.overnight-snow-total'), snow24HoursCm: value('.snow-24-hr .item-subhead'),
            snow48HoursCm: value('[class~="48-hour-snow-total"]'), snow7DaysCm: value('[class~="7-day-snow-total"]') };
    }).filter(location => location.location && hasSnowDepth(location));
    const base = snowByLocation.find(site => site.location === 'Base');
    const lifts = count('Lifts Open');
    const trails = count('Runs Open');
    return { reportedOn, snowReportedAt, observation: { status: winterStatus(lifts, trails), baseCm: base?.baseCm,
        snowfallCm: base?.snow24HoursCm, snowLocation: base?.location, snowByLocation, lifts, trails } };
}

function mountWashington(document: Document, timeZone: string): DatedObservation {
    const dispatch = only(selectAll(document, '.mw-dispatch-card .pgri-conditions'));
    const clock = clean(dispatch?.querySelector('.pgri-conditions__updated'));
    const reportedAt = clock.startsWith('Updated ') ? localClock(clock.slice('Updated '.length), timeZone) : undefined;
    const base = /^(\d+(?:\.\d+)?) cm$/.exec(clean(dispatch?.querySelector('.pgri-conditions__base > strong')));
    const baseCm = base ? Number(base[1]) : undefined;
    const lifts = fraction(clean(dispatch?.querySelector('.pgri-conditions__lifts > strong')));
    const trails = fraction(clean(dispatch?.querySelector('.pgri-conditions__trails > strong')));
    const list = only(selectAll(document, '.pgri-clist--lifts'));
    // The page repeats Boomerang Quad. Collapse identical markup only. A different
    // state for the same name still invalidates the inventory.
    const rows = list ? selectAll(list, '.pgri-clist__row') : [];
    const unique = [...new Map(rows.map(row => [row.outerHTML, row])).values()];
    const selectors = { name: '.pgri-clist__name', status: '.pgri-clist__pill' };
    const terrain = dispatchLifts(unique, lifts, reportedAt, selectors);
    // A pending chair can invalidate the inventory without invalidating the
    // evidence that the only open lift in the dispatch is a tubing carpet.
    const tubing = unique.filter(row => /\btub(?:e|ing)\b/i.test(clean(row.querySelector(selectors.name))) &&
        /^open$/i.test(clean(row.querySelector(selectors.status)))).length;
    const skiLifts = tubing && lifts?.open === tubing ? { open: 0 } : lifts;
    const status = tubing && !terrain ? 'unknown' : winterStatus(skiLifts, trails);
    const snowLocation = 'Reported resort base';
    return { reportedAt, observation: { status, lifts: skiLifts, trails, baseCm, snowLocation, terrain: tubing ? undefined : terrain,
        snowByLocation: baseCm === undefined ? undefined : [{ location: snowLocation, baseCm }] } };
}

function northStatus(notes: string, day: string, lifts: { open: number }, trails: { open: number }): ResortReport['status'] {
    // Only the operator's full-day wording can confirm a closure. A date beside
    // "closed for night skiing" or "closed for tubing" has a different scope.
    const closure = /\b(?:we (?:will be|are)|(?:the )?mountain (?:will be|is)) closed\b/i.exec(notes);
    if (!closure) return winterStatus(lifts, trails);
    if (closure.index !== 0) return 'unknown';
    const suffix = notes.slice(closure[0].length);
    const range = /^\s*(?:([a-z]+day) through ([a-z]+day)(?: this week)?\s*)?\(\s*(\d{1,2})\/(\d{1,2})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\s*\)(?:, reopening ([a-z]+day))?[!.]?$/i.exec(suffix);
    if (!range) return 'unknown';
    const [, startDay, endDay, startMonth, startDate, endMonth, endDate, reopening] = range;
    const date = (month: string, date: string) => `${day.slice(0, 4)}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`;
    const from = date(startMonth, startDate);
    const until = date(endMonth, endDate);
    const valid = (value: string) => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
    if (!valid(from) || !valid(until) || from > until) return 'unknown';
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });
    if (startDay && (weekday.format(Date.parse(from)).toLowerCase() !== startDay.toLowerCase() ||
        weekday.format(Date.parse(until)).toLowerCase() !== endDay.toLowerCase())) return 'unknown';
    if (reopening && weekday.format(Date.parse(until) + 86_400_000).toLowerCase() !== reopening.toLowerCase()) return 'unknown';
    if (day < from || day > until) return winterStatus(lifts, trails);
    return lifts.open || trails.open ? 'unknown' : 'temporarily-closed';
}

// The operator includes the conveyor. Accept only complete names so a
// scheduled opening or a wind hold cannot be counted as service.
const northLifts = new Set([
    'northern spirit high speed quad', 'grubstake double', 'dreamer quad', 'silver lode double',
    'sunrise quad', 'angel peak double', 'gold fever conveyor',
]);

function northOperatingLifts(text: string, notes: string) {
    // A day closure can replace the entire operating list during a power outage.
    // It withdraws lift service even if the trail count has not changed.
    if (/^closed today(?: power outage)?[.!]?$/i.test(text)) return { open: 0 };
    const names = /^\d{1,3}$/.test(text) ? [] : text.toLowerCase().split(',').map(name => name.trim());
    const open = names.length || Number(text);
    if (open > northLifts.size || names.some(name => !northLifts.has(name)) || new Set(names).size !== names.length) {
        throw Error('Invalid 49° North lift count or list');
    }
    if (!open) return { open };
    // A warning for a different chair or a tubing schedule does not cancel this list.
    const restriction = /\b(?:(?:wind |weather |mechanical |on )hold|on standby|scheduled|closed|not (?:open|running|operating))\b/;
    const holdLabel = /[:–—-]\s*hold\b|\bhold\s*$/;
    for (const sentence of notes.toLowerCase().split(/[.!?;\n]|\b(?:while|but)\b/)) {
        if (/\bno (?:lifts|chairs) (?:are )?(?:running|operating|open)\b/.test(sentence)) return;
        let applies = false;
        for (const clause of sentence.split(/,|\band\b/)) {
            const all = /(?:^\s*|\ball )(?:the )?(?:lifts|chairs)\b/.test(clause);
            applies ||= all || names.some(name => clause.includes(name));
            if (applies && (restriction.test(clause) || holdLabel.test(clause))) return;
            // A list can share a hold. An explicit operating status ends that list.
            if (/\b(?:open|operating|running)\b/.test(clause)) applies = false;
        }
    }
    return { open };
}

function fortyNineNorth(document: Document, timeZone: string): DatedObservation {
    const stats = only(selectAll(document, '.mountain-stats .stats-box'));
    if (!stats || !/49(?:°| Degrees)? North/i.test(document.title)) throw Error('Missing 49° North report');
    const stamp = clean(only(selectAll(stats, '.copy > p').filter(node => clean(node).startsWith('Last updated:'))));
    const reportedAt = shortClock(stamp.replace('Last updated: ', '').replace(' at ', ' '), timeZone);
    if (!reportedAt) throw Error('Invalid 49° North report time');
    const value = (root: Element, label: string) => clean(only(selectAll(root, '.box > h4')
        .filter(node => clean(node) === label))?.nextElementSibling);
    const trailCount = value(stats, 'No. Trails Open');
    if (!/^\d{1,3}$/.test(trailCount)) throw Error('Invalid 49° North trail count');
    const trails = { open: Number(trailCount) };
    const notes = selectAll(stats, '.box > h4').filter(node => clean(node) === 'Special Notes')
        .map(node => clean(node.nextElementSibling)).join('\n');
    const lifts = northOperatingLifts(value(stats, 'Chairs Operating'), notes);
    const status = lifts ? northStatus(notes, localSkiDate(Date.parse(reportedAt), timeZone), lifts, trails) : 'unknown';
    const snowByLocation = ['Base', 'Summit'].flatMap(location => {
        const row = only(selectAll(stats, '.row').filter(section =>
            clean(section.querySelector('.box > h3')) === location && value(section, '24 Hours')));
        if (!row) return [];
        const snow = { location, baseCm: inches(value(row, 'Snow Depth')), snow24HoursCm: inches(value(row, '24 Hours')),
            snow48HoursCm: inches(value(row, '48 Hours')), snow72HoursCm: inches(value(row, '72 Hours')) };
        return hasSnowDepth(snow) ? [snow] : [];
    });
    const base = snowByLocation.find(site => site.location === 'Base');
    return { reportedAt, observation: { status, lifts, trails, snowByLocation, baseCm: base?.baseCm,
        snowfallCm: base?.snow24HoursCm, snowLocation: base?.location } };
}

// The snow report dates the available terrain. The operator explicitly excludes
// short weather and mechanical interruptions from its separate lift page.
function loveland(document: Document, timeZone: string): DatedObservation {
    const heading = clean(only(selectAll(document, 'table.report-8am h2')));
    const clock = /^(\d{1,2}:\d\d [AP]M) REPORT [–—-] (\w+ \d{1,2}),? (\d{4})$/i.exec(heading);
    const report = only(selectAll(document, 'table.report-full'));
    if (!clock || !report || !/Loveland Ski Area/i.test(document.title)) throw Error('Missing Loveland bulletin');
    function counts(kind: 'lifts' | 'trails' | 'acres') {
        const value = only(selectAll(report!, `.${kind}-total`));
        const total = /^of (\d{1,3}(?:,\d{3})*|\d+) (lifts|trails|acres)$/i.exec(clean(value?.closest('td')?.querySelector('h5')));
        if (!total || total[2].toLowerCase() !== kind || !/^\d{1,4}$/.test(clean(value))) throw Error('Invalid Loveland count');
        return { open: Number(clean(value)), total: Number(total[1].replaceAll(',', '')) };
    }
    const lifts = counts('lifts');
    const trails = counts('trails');
    const acres = counts('acres');
    // A complete zero bulletin withdraws skiing. Mixed zeros do not establish a consistent report.
    if ([lifts, trails, acres].some(row => !row.total || Boolean(row.open) !== Boolean(lifts.open))) {
        throw Error('Inconsistent Loveland counts');
    }
    return { reportedAt: localClock(`${clock[2]}, ${clock[3]} ${clock[1]}`, timeZone),
        observation: { lifts, trails, acres, status: winterStatus(lifts, trails) } };
}

// This page also lists facilities in other villages. A valley total cannot
// establish service in any one of them. Exclude the village transport gondola.
export function fourVallees(document: Document, zone: string, sector: string, pair?: { lift: string; trail: string }): DatedObservation {
    // The Pistes panel also lists sledding runs. Named trial pairs require a difficulty rating.
    const skiRun = pair ? /^(?:Bleue|Rouge|Noire)$/u : /^(?:piste|(?:piste )?(?:verte|bleue|rouge|noire))$/iu;
    function section(title: string, lift: boolean) {
        const header = only(selectAll(document, 'h2.facility-item__title').filter(el => clean(el) === title));
        const panel = header?.closest('button')?.nextElementSibling;
        if (!panel || panel.id !== header?.closest('button')?.getAttribute('aria-controls')) throw Error('Missing 4 Vallées sector');
        const match = /^Mise à jour (\d\d)\.(\d\d)\.(\d{4}) (\d\d:\d\d)$/.exec(clean(only(selectAll(panel, '.text-grey.text-end.small'))));
        const time = match && drivingLocalTime(`${match[3]}-${match[2]}-${match[1]}T${match[4]}`, zone);
        if (!time) throw Error('Invalid 4 Vallées report time');
        const rows = selectAll(panel, 'section.facility-item').filter(el => !pair ||
            clean(only(selectAll(el, 'h3.facility-item__title'))) === (lift ? pair.lift : pair.trail));
        if (pair && rows.length !== 1) throw Error('Missing or duplicate 4 Vallées facility');
        if (!rows.length) throw Error('Missing 4 Vallées facilities');
        const items: NonNullable<ResortReport['terrain']>['items'] = [];
        let active = false;
        for (const el of rows) {
            const text = clean(only(selectAll(el, '.facility-item__status-text')));
            if (!text) throw Error('Missing 4 Vallées facility state');
            const name = clean(only(selectAll(el, 'h3.facility-item__title')));
            if (lift && /^Le Châble\s*[-–]\s*Verbier$/iu.test(name)) continue;
            const kind = clean(only(selectAll(el, '.facility-item__subtitle')));
            const skiFacility = lift ? /^(?:Télésiège|Téléski|Télémixte)\b/u.test(kind) : skiRun.test(kind);
            if (text === 'ouvert' && skiFacility) active = true;
            if (!lift || !name || !kind) continue;
            const status = text === 'ouvert' ? 'open' : text === 'fermé' ? 'closed' : 'unknown';
            items.push({ id: 'lift:' + name, name, kind: 'lift', liftType: kind, area: sector, updatedAt: time, status });
        }
        return { time, active, items };
    }
    const lifts = section('Installations ' + sector, true);
    const trails = section('Pistes ' + sector, false);
    if (lifts.time !== trails.time) throw Error('Inconsistent 4 Vallées report time');
    // The operator dates the sector list but does not publish a matching resort total.
    const terrain = lifts.items.length && new Set(lifts.items.map(item => item.id)).size === lifts.items.length
        ? { items: lifts.items } : undefined;
    return { reportedAt: lifts.time, observation: { status: lifts.active && trails.active ? 'limited' : 'unknown', terrain } };
}

// Classic and skate distances can overlap. Never add them or count snowshoe paths.
function greatGlen(document: Document, timeZone: string, retrievedAt: string): DatedObservation {
    const title = only(selectAll(document, 'h1').filter(node => clean(node) === 'SNOW REPORT'));
    const header = title?.parentElement?.nextElementSibling;
    const update = /^(?:(Morning|Afternoon) Update: )?(\w+ \d{1,2}(?:st|nd|rd|th)?)(?:, (\d{4}))?( \(.*\))?$/i;
    const date = header && only(selectAll(header, 'p').map(node => update.exec(clean(node))).filter(match => match !== null));
    if (!date) throw Error('Missing Great Glen report date');
    const [, label, day, year, suffix] = date;
    const time = suffix && /^ \((\d{1,2})(?::([0-5]\d))? ([ap]m)\)$/i.exec(suffix);
    if (suffix && !time) throw Error('Invalid Great Glen report time');
    const clock = time && `${time[1]}:${time[2] ?? '00'} ${time[3]}`;
    const today = localSkiDate(Date.parse(retrievedAt), timeZone);
    const stamp = localClock(`${day}, ${year ?? today.slice(0, 4)} ${clock ?? '12:00 pm'}`, timeZone);
    const period = label ? label.toLowerCase() === 'morning' ? 'morning' : 'afternoon' : undefined;
    const clockPeriod = time ? time[3].toLowerCase() === 'am' ? 'morning' : 'afternoon' : undefined;
    if (!stamp || (!year && localSkiDate(Date.parse(stamp), timeZone) !== today) || (period && clockPeriod && period !== clockPeriod)
        || ((clock || period === 'afternoon') && Date.parse(stamp) > Date.parse(retrievedAt))) {
        throw Error('Invalid Great Glen report time');
    }
    const block = only(selectAll(document, 'h3').filter(el => clean(el) === 'TRAILS STATUS'))?.closest('table');
    if (!block) throw Error('Missing Great Glen trail table');
    const values = selectAll(block, 'td').map(clean);
    const value = (pattern: RegExp) => only(values.flatMap(row => pattern.exec(row)?.[1] ?? []));
    const openPercent = Number(value(/^Total Open:? (\d+)%$/));
    const trackedKm = Number(value(/^Tracked (\d+(?:\.\d+)?) km$/i));
    const skateKm = Number(value(/^Skate (\d+(?:\.\d+)?) km$/i));
    const grooming = value(/^Grooming \(24 hrs\) (Yes|No)$/i);
    if (!grooming || ![openPercent, trackedKm, skateKm].every(Number.isFinite) || openPercent > 100) {
        throw Error('Invalid Great Glen trail report');
    }
    return {
        reportedOn: localSkiDate(Date.parse(stamp), timeZone), reportedAt: clock ? stamp : undefined,
        nordic: { period: period ?? clockPeriod, openPercent, trackedKm, skateKm, groomedLast24h: grooming.toLowerCase() === 'yes' },
        observation: { status: openPercent && (trackedKm || skateKm) ? 'limited' : 'unknown' },
    };
}

function garnetHillNotes(first: Element | null) {
    const paragraphs: Element[] = [];
    if (first?.matches('p')) {
        for (let p: Element | null = first; p?.matches('p'); p = p.nextElementSibling) paragraphs.push(p);
    } else if (first) {
        // The same wrapper can contain earlier seasons beneath a heading.
        for (const node of selectAll(first, 'p, h1, h2, h3, h4, h5, h6')) {
            if (!node.matches('p')) break;
            paragraphs.push(node);
        }
    }
    return paragraphs;
}

function garnetHill(document: Document): DatedObservation {
    const block = only(selectAll(document, '.conditionswrap'));
    if (!block || clean(document.querySelector('h1')) !== 'Current Garnet Hill Ski Conditions') throw Error('Missing Garnet Hill report');
    const values = selectAll(block, '.conditionstext, .conditionsboxbottom').map(clean);
    const match = (pattern: RegExp) => only(values.flatMap(text => pattern.exec(text)?.[1] ?? []));
    const day = match(/^Updated (\d{1,2}\/\d{1,2}\/\d\d)$/);
    const openKm = Number(match(/^(\d+(?:\.\d+)?) KM\s*Total KM Open$/));
    const trackedKm = Number(match(/^(\d+(?:\.\d+)?) KM\s*Classic KM Open$/));
    const skateKm = Number(match(/^KM Skating Open (\d+(?:\.\d+)?)$/));
    const trails = Number(match(/^Trails Open (\d+)$/));
    if (!day || ![openKm, trackedKm, skateKm, trails].every(Number.isFinite)) throw Error('Missing Nordic report date or distance');
    const [month, date, year] = day.split('/');
    // Visitor hours can precede or follow the closure in the same report.
    // Match a complete sentence, not a conditional such as "when ski trails are closed".
    const paragraphs = garnetHillNotes(block.nextElementSibling);
    const closed = paragraphs.some(p => /(?:^|[.!?]\s+)ski trails are closed for the season(?:[.!?]|$)/i.test(clean(p)));
    const skiing = openKm && trails && (trackedKm || skateKm);
    return {
        reportedOn: `20${year}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`,
        nordic: { openKm, trackedKm, skateKm },
        observation: { trails: { open: trails }, status: closed && !openKm && !trails && !trackedKm && !skateKm
            ? 'season-closed' : !closed && skiing ? 'limited' : 'unknown' },
    };
}

const parsers: Record<Exclude<OperatorArea, { sector: string }>['areaId'], (document: Document, timeZone: string, retrievedAt: string) => DatedObservation> = {
    'montana-snowbowl': snowbowl,
    'great-glen-trails-outdoor-center': greatGlen, 'garnet-hill-xc': garnetHill,
    'loveland-ski-area': loveland, 'big-white-ski-resort': bigWhite, 'castle-mountain-resort': castleMountain, 'lost-trail': lostTrail,
    'brundage-mountain-resort': brundage, 'jay-peak-resort': jayPeak, 'red-lodge-mountain': redLodge,
    'mount-washington-alpine-resort': mountWashington, '49-north-mountain-resort': fortyNineNorth,
};

export function parseOperatorSnowReport(html: string, area: OperatorArea, timeZone: string, url: string, retrievedAt: string, inspect?: InspectPage) {
    return withOperatorDocument(html, document => {
        inspect?.(area.areaId, document, retrievedAt);
        const parsed = 'sector' in area ? fourVallees(document, timeZone, area.sector)
            : parsers[area.areaId](document, timeZone, retrievedAt);
        const { observation, snowReportedAt } = parsed;
        const reportedAt = parsed.reportedAt ?? undefined;
        const reportedOn = parsed.reportedOn ?? (reportedAt && localSkiDate(Date.parse(reportedAt), timeZone));
        const today = localSkiDate(Date.parse(retrievedAt), timeZone);
        const hasSnow = Boolean(observation.snowByLocation?.length);
        const hasOperations = parsed.nordic || observation.terrain || 'sector' in area || area.areaId === 'loveland-ski-area' ||
            area.areaId === '49-north-mountain-resort' || (area.areaId === 'mount-washington-alpine-resort' && observation.lifts && observation.trails);
        if (!reportedOn || reportedOn > today || !(hasSnow || hasOperations)) throw Error(`${area.name} omitted a dated snow report`);
        const validThrough = (!reportedAt || parsed.nordic) && reportedOn === today
            ? drivingLocalTime(`${today}T23:59:59`, timeZone)?.replace(/\.000Z$/, '.999Z') : undefined;
        const source = { name: area.name, url, exportable: false };
        const report = reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
            ...observation, areaId: area.areaId, source,
            retrievedAt, reportedAt, reportedOn, validThrough, snowReportedOn: hasSnow ? reportedOn : undefined, snowReportedAt,
            snowByLocation: hasSnow ? observation.snowByLocation : undefined,
            snowfallHours: observation.snowfallCm === undefined ? undefined : 24,
            terrain: observation.terrain && { ...observation.terrain, source, retrievedAt },
        }] }).reports[0];
        return parsed.nordic ? { ...report, nordic: parsed.nordic } : report;
    });
}

// Both areas use the same operator page. A malformed panel must not discard its sibling.
export function sharedSectorReports(inspect?: InspectPage) {
    const pages = new Map<string, Promise<{ html: string; retrievedAt: string }>>();
    return async (area: Extract<OperatorArea, { sector: string }>, zone: string, url: string) => {
        const cached = pages.get(url);
        const page = cached ?? readConditionsPage(url, '4 Vallées', 1024 * 1024, html =>
            ({ html, retrievedAt: new Date().toISOString() }), 'fr');
        pages.set(url, page);
        const { html, retrievedAt } = await page;
        return parseOperatorSnowReport(html, area, zone, url, retrievedAt, cached ? undefined : inspect);
    };
}

export async function fetchOperatorSnowReport(area: OperatorArea, timeZone: string, url: string, inspect?: InspectPage) {
    if ('suspended' in area) throw Error(`Operator collection suspended for ${area.name} (${area.suspended})`);
    const reportUrl = area.areaId === 'jay-peak-resort' ? 'https://digital.jaypeakresort.com/conditions/snow-report/snow-report/' : url;
    return readConditionsPage(reportUrl, area.name, 1024 * 1024, html =>
        parseOperatorSnowReport(html, area, timeZone, reportUrl, new Date().toISOString(), inspect));
}
