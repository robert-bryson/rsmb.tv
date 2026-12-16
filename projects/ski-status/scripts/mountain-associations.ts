import { createRequire } from 'node:module';
import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { readConditionsPage, withConditionsResponse } from './conditions-http.ts';
import { collectorAgent } from './request-policy.ts';

const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
    JSDOM: new (html: string) => { window: { document: Document; close: () => void } };
};

const colorado = 'Colorado Ski Country';
const utah = 'Ski Utah';
const coloradoPage = 'https://www.coloradoski.com/snow-report/';
const utahPage = 'https://www.skiutah.com/snowreport/';

// Only count named member areas. Loveland and Brighton already have direct
// reports. Keep Park City's separate Vail snow and terrain channel intact.
type Members = Record<string, readonly [id: string, name: string]>;
export const coloradoMembers: Members = {
    'arapahoe-basin': ['303001', 'Arapahoe Basin'], 'aspen-highlands': ['303004', 'Aspen Highlands'],
    'aspen-mountain': ['303003', 'Aspen Mountain'], buttermilk: ['303027', 'Buttermilk'],
    cooper: ['719003', 'Cooper'], 'copper-mountain': ['303009', 'Copper Mountain'],
    'eldora-mountain-resort': ['303011', 'Eldora'], 'granby-ranch': ['303018', 'Granby Ranch'],
    'howelsen-hill': ['303013', 'Howelsen Hill'], 'monarch-mountain': ['719002', 'Monarch'],
    'powderhorn-mountain-resort': ['303016', 'Powderhorn'], 'purgatory-resort': ['303017', 'Purgatory Resort'],
    snowmass: ['303020', 'Snowmass'], 'steamboat-ski-resort': ['303021', 'Steamboat'],
    'telluride-ski-resort': ['303022', 'Telluride'], 'winter-park-resort': ['303024', 'Winter Park'],
    'echo-mountain': ['720001', 'Echo Mountain'], 'sunlight-mountain-resort': ['303019', 'Sunlight Mountain Resort'],
};
const utahMembers: Members = {
    alta: ['1072139158', 'Alta Ski Area'], 'beaver-mountain': ['1072140701', 'Beaver Mountain'],
    'brian-head-resort': ['1072141315', 'Brian Head Ski Resort'], 'deer-valley-resort': ['1072139403', 'Deer Valley Resort'],
    'powder-mountain': ['1072140050', 'Powder Mountain'], 'snowbasin-resort': ['1072140134', 'Snowbasin Resort'],
    snowbird: ['1072139134', 'Snowbird'], 'solitude-mountain-resort': ['1072139200', 'Solitude Mountain Resort'],
    'sundance-mountain-resort': ['1072139637', 'Sundance Mountain Resort'], 'cherry-peak': ['1072140845', 'Cherry Peak'],
    'eagle-point': ['1072139260', 'Eagle Point'],
};

type Bulletin = Pick<ResortReport, 'status' | 'reportedAt' | 'lifts' | 'trails'>;
type Batch = Map<string, ResortReport | Error>;
type Parse = (id: string, name: string) => Bulletin;

function reports(members: Members, name: string, url: string, parse: Parse): Batch {
    const retrievedAt = new Date().toISOString();
    const source = { name, url, exportable: false };
    const result: Batch = new Map();
    for (const [areaId, identity] of Object.entries(members)) {
        try {
            const row = { areaId, source, retrievedAt, ...parse(...identity) };
            if (row.reportedAt && Date.parse(row.reportedAt) > Date.parse(retrievedAt)) throw Error('Future report time');
            result.set(areaId, reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [row] }).reports[0]);
        } catch (error) {
            result.set(areaId, error instanceof Error ? error : Error('Invalid association report'));
        }
    }
    return result;
}

function single<T>(rows: T[]) {
    if (rows.length !== 1) throw new ProviderResponseError(rows.length ? 'duplicate resort' : 'missing resort');
    return rows[0];
}

const identity = z.object({ resort: z.object({ snocountry_resort_id: z.string() }) });
const member = z.object({
    resort: z.object({ resort_title: z.string(), is_open: z.boolean(), enable_status_override: z.boolean(),
        status_override_text: z.string().nullish() }),
    snow_report: z.record(z.string(), z.unknown()),
});
const count = z.int().min(0).max(5000);

// An override may leave the previous positive counts in the feed. Only
// explicit zeroes can corroborate a withdrawal. Neither proves a closure.
function withdrawal(reportedAt: string | undefined, lifts: unknown, trails?: unknown): Bulletin {
    return { status: 'unknown', reportedAt,
        lifts: lifts === 0 ? { open: 0 } : undefined, trails: trails === 0 ? { open: 0 } : undefined };
}

function coloradoReport(data: z.infer<typeof member>): Bulletin {
    const snow = data.snow_report;
    if (!data.resort.is_open || data.resort.enable_status_override && data.resort.status_override_text?.trim()) {
        return withdrawal(isoTime.nullish().parse(snow.updated) ?? undefined, snow.open_lifts);
    }
    const reportedAt = isoTime.parse(snow.updated);
    const lifts = { open: count.parse(snow.open_lifts), total: count.parse(snow.available_lifts) };
    const trails = { open: 0, total: 0 };
    let complete = true;
    for (const level of ['green', 'intermediate', 'black', 'expert']) {
        const available = count.parse(snow['available_' + level + '_trails']);
        const open = snow['open_' + level + '_trails'];
        if (open === '') {
            if (available) complete = false;
            continue;
        }
        const value = count.parse(open);
        if (value > available) throw new ProviderResponseError('inconsistent regional status');
        trails.open += value;
        trails.total += available;
    }
    // A blank category with nonzero capacity prevents a resort total. Other
    // categories can still prove that a downhill trail is open.
    const status = lifts.open && trails.open ? 'limited' : 'unknown';
    return { reportedAt, status, lifts, trails: complete && trails.total ? trails : undefined };
}

async function collectColorado() {
    const url = 'https://snow.coloradoski.com/view/publicreport-feed';
    const headers = { accept: 'application/json', 'user-agent': collectorAgent };
    const data = await withConditionsResponse(url, headers, async response => {
        const rows = z.array(z.unknown()).max(100);
        return z.object({ open_resorts: rows, closed_resorts: rows }).parse(
            decodeConditionsJson(await readConditionsBytes(response, 512 * 1024, colorado)));
    });
    const groups = [data.open_resorts, data.closed_resorts].flatMap((rows, i) => rows.flatMap(row => {
        const parsed = identity.safeParse(row);
        return parsed.success ? [{ id: parsed.data.resort.snocountry_resort_id, open: i === 0, row }] : [];
    }));
    return reports(coloradoMembers, colorado, coloradoPage, (id, name) => {
        const match = single(groups.filter(row => row.id === id));
        const row = member.parse(match.row);
        if (row.resort.resort_title !== name) throw new ProviderResponseError('wrong resort');
        // The public page uses the group and resort.is_open. Its legacy
        // resort_status string is "Closed" even for published open areas.
        if (row.resort.is_open !== match.open) throw new ProviderResponseError('inconsistent regional status');
        return coloradoReport(row);
    });
}

const clean = (node: Element) => node.textContent.trim().replace(/\s+/g, ' ');
const all = (node: ParentNode, selector: string) => Array.from(node.querySelectorAll(selector));
const one = (node: ParentNode, selector: string) => single(all(node, selector));

async function collectUtah() {
    // The dated bulletin and the print table are two views of the same report.
    // Neither the print generation time nor a forecast date is a resort clock.
    const page = (path: string) => readConditionsPage(utahPage + path, utah, 512 * 1024, html => html);
    const html = await page('');
    const print = await page('print');
    const { window: main } = new JSDOM(html);
    const { window: table } = new JSDOM(print);
    try {
        const cards = all(main.document, '.snowreport-item');
        const alpine = single(all(table.document, 'table').filter(node =>
            all(node, 'thead th').map(clean).join('|') === 'Alpine Ski Areas|Base|New Snow last 24 hours|New Snow last 48 hours|Runs Open|Lifts Open|Parks Open'));
        const rows = all(alpine, 'tbody tr');
        return reports(utahMembers, utah, utahPage, (id, name) => {
            const href = 'https://www.skiutah.com/go/to/service/' + id + '?_ct=Snow+Report';
            const card = single(cards.filter(node => node.querySelector('.snowreport-title a')?.getAttribute('href') === href));
            if (clean(one(card, '.snowreport-title a')) !== name) throw new ProviderResponseError('wrong resort');
            const row = single(rows.filter(node => all(node, 'th').some(th => clean(th) === name)));
            const values = all(row, 'td').map(clean);
            if (values.length !== 6 || !values.every(value => /^\d{1,4}$/.test(value))) throw new ProviderResponseError('missing terrain data');
            const state = clean(one(card, '.resort-status .title'));
            if (/^(?:\d+ Days? until open for winter|TBA Opening day to be announced)$/.test(state)) return { status: 'unknown' };
            const closed = /^Closed\b/.test(state);
            if (!closed && !/^Open \d{1,2}:\d\d [AP]M - \d{1,2}:\d\d [AP]M$/.test(state)) {
                throw new ProviderResponseError('inconsistent regional status');
            }
            const update = one(card, '.snowfall .update');
            const timestamp = clean(one(update, 'span'));
            if (timestamp !== clean(one(update, 'em'))) throw Error('Invalid report time');
            const reportedAt = isoTime.parse(timestamp.replace(' ', 'T'));
            const facts = all(card, '.snowfall dl .snowfall-item').map(clean);
            const [base, snow, , runs, lifts] = values;
            if (!facts.includes('base total ' + base + '”') || !facts.includes('24 hours ' + snow + '”')) {
                throw new ProviderResponseError('inconsistent regional status');
            }
            if (closed) return withdrawal(reportedAt, Number(lifts), Number(runs));
            // Cross-check published daily service. No lift inventory, dispatch
            // time or whole-mountain totals are available in either view.
            return { reportedAt, status: Number(runs) && Number(lifts) ? 'limited' : 'unknown',
                lifts: { open: Number(lifts) }, trails: { open: Number(runs) } };
        });
    } finally {
        main.close();
        table.close();
    }
}

const feeds = [
    { name: colorado, region: 'CO', members: coloradoMembers, collect: collectColorado },
    { name: utah, region: 'UT', members: utahMembers, collect: collectUtah },
];
export const mountainAssociations = feeds.map(({ name, region, members, collect }) => ({
    name, region, zone: 'America/Denver', collect,
    ids: Object.entries(members).map(([areaId, [id]]) => [areaId, id] as const),
}));
