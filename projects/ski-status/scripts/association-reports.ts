import { createRequire } from 'node:module';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { readConditionsPage } from './conditions-http.ts';
import { mountainAssociations } from './mountain-associations.ts';
import { drivingLocalTime } from './driving-parsers.ts';

const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
    JSDOM: new (html: string) => { window: { document: Document; close: () => void } };
};

// Match the association's resort link, never the display name or a row position.
// Jay Peak and Loon already have direct operator feeds.
const associations = [
    {
        name: 'Ski Vermont', region: 'VT', url: 'https://skivermont.com/conditions',
        selector: '.card', link: '.name a', prefix: '', parse: vermont,
        members: {
            'bolton-valley-resort': 'bolton-valley', 'burke-mountain-resort': 'burke-mountain-resort',
            killington: 'killington', 'mad-river-glen': 'mad-river-glen', 'magic-mountain-ski-area': 'magic-mountain',
            'middlebury-snowbowl': 'middlebury-snowbowl', 'mount-snow': 'mount-snow-resort',
            'okemo-mountain-resort': 'okemo', 'pico-mountain': 'pico-mountain', 'saskadena-six-ski-area': 'saskadena-six',
            'smugglers-notch-resort': 'smugglers-notch-resort', stowe: 'stowe-mountain-resort',
            'stratton-mountain-resort': 'stratton', 'sugarbush-resort': 'sugarbush',
        },
    },
    {
        name: 'Ski NH', region: 'NH', url: 'https://www.skinh.com/conditions?resortType=AL',
        selector: 'section.list-item', link: 'h3.list-heading-primary a', prefix: 'https://www.skinh.com/resorts/', parse: newHampshire,
        members: {
            'attitash-mountain-resort': 'attitash-mountain-resort', 'bretton-woods': 'bretton-woods',
            'cannon-mountain': 'cannon-mountain', 'cranmore-mountain-resort': 'cranmore-mountain-resort',
            'crotched-mountain': 'crotched-mountain', 'dartmouth-skiway': 'dartmouth-skiway',
            'gunstock-mountain-resort': 'gunstock-mountain-resort', 'king-pine': 'king-pine',
            'mcintyre-ski-area': 'mcintyre-ski-area', 'mount-sunapee': 'mount-sunapee-resort', 'pats-peak': 'pats-peak',
            'ragged-mountain-resort': 'ragged-mountain-resort', 'tenney-mountain': 'tenney-mountain',
            'waterville-valley-resort': 'waterville-valley-resort', whaleback: 'whaleback-mountain', 'wildcat-mountain': 'wildcat-mountain',
        },
    },
] as const;

const zone = 'America/New_York';
const catalog = new Map(skiAreas.map(area => [area.id, area]));
const text = (element: Element) => element.textContent.trim().replace(/\s+/g, ' ');

function one(row: Element, selector: string) {
    const items = row.querySelectorAll(selector);
    if (items.length !== 1) throw new ProviderResponseError('missing regional table');
    return items[0];
}

function scheduleOnly(value: string) {
    return /^(?:Opening Soon for Snow Sports|(?:Plan to Open|Reopen) (?:\d{1,2}\/\d{1,2}|[A-Z][a-z]+day))$/.test(value);
}

function vermont(row: Element) {
    const info = one(row, '.info');
    const panel = one(info, '.mtn_info');
    // Do not accept a broken or empty card as a schedule.
    if (!panel.querySelector('.item') && !info.querySelector('.pull_date') && scheduleOnly(text(panel))) return;
    const items = Array.from(panel.querySelectorAll('.item'), text);
    const count = (label: string) => {
        const rows = items.filter(item => item.endsWith(' ' + label));
        const match = rows.length === 1 && /^(\d+)\s*\/\s*(\d+) (?:Lifts|Trails)$/.exec(rows[0]);
        if (!match) throw new ProviderResponseError('missing terrain data');
        return { open: Number(match[1]), total: Number(match[2]) };
    };
    return { local: text(one(info, '.pull_date')).replace(' ', 'T'), lifts: count('Lifts'), trails: count('Trails') };
}

function newHampshire(row: Element) {
    const info = one(row, '.data');
    const counts = Array.from(info.querySelectorAll('.datum'), text).filter(value => /Trails|Lifts/.test(value));
    if (!counts.length && !info.querySelector('.bottom') && scheduleOnly(text(info).split('Last Updated:')[0].trim())) return;
    const match = counts.length === 1 && /^(\d+) of (\d+) Trails\s*(\d+) of (\d+) Lifts$/.exec(counts[0]);
    if (!match) throw new ProviderResponseError('missing terrain data');
    const stamp = /^Last Updated: (\d\d)\.(\d\d)\.(\d{4}) (\d{1,2}):(\d\d)(am|pm)$/i.exec(text(one(info, '.timestamp')));
    if (!stamp || !Number(stamp[4]) || Number(stamp[4]) > 12) throw Error('Invalid report time');
    const hour = Number(stamp[4]) % 12 + (stamp[6].toLowerCase() === 'pm' ? 12 : 0);
    const local = `${stamp[3]}-${stamp[1]}-${stamp[2]}T${String(hour).padStart(2, '0')}:${stamp[5]}`;
    return { local, lifts: { open: Number(match[3]), total: Number(match[4]) }, trails: { open: Number(match[1]), total: Number(match[2]) } };
}

type Association = typeof associations[number];
function parsePage(page: Association, html: string, retrievedAt: string) {
    const { window } = new JSDOM(html);
    try {
        const cards = new Map<string, Element | null>();
        for (const row of window.document.querySelectorAll(page.selector)) {
            const links = row.querySelectorAll(page.link);
            const href = links.length === 1 && links[0].getAttribute('href');
            if (href) cards.set(href, cards.has(href) ? null : row);
        }
        const results = new Map<string, ResortReport | Error>();
        for (const [areaId, slug] of Object.entries(page.members)) {
            const card = cards.get(page.prefix + slug);
            try {
                if (!card) throw new ProviderResponseError(card === null ? 'duplicate resort' : 'missing resort');
                const counts = page.parse(card);
                const reportedAt = counts && drivingLocalTime(counts.local, zone);
                if (counts && (!reportedAt || Date.parse(reportedAt) > Date.parse(retrievedAt))) throw Error('Invalid report time');
                const { lifts, trails } = counts ?? {};
                const status = lifts?.open && trails?.open
                    ? lifts.open === lifts.total && trails.open === trails.total ? 'open' : 'limited' : 'unknown';
                const source = { name: page.name, url: page.url, exportable: false };
                const row = { areaId, source, retrievedAt, reportedAt, lifts, trails, status };
                results.set(areaId, reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [row] }).reports[0]);
            } catch (error) {
                results.set(areaId, error instanceof Error ? error : Error('Invalid association report'));
            }
        }
        return results;
    } finally {
        window.close();
    }
}

const feeds = [
    ...associations.map(page => ({
        name: page.name, region: page.region, zone, ids: Object.entries(page.members),
        collect: () => readConditionsPage(page.url, page.name, 512 * 1024, html => parsePage(page, html, new Date().toISOString())),
    })),
    ...mountainAssociations,
];
export const associationNames = new Set<string>(feeds.map(feed => feed.name));

// Each collection owns its page promises. Only parsed rows survive the DOM.
export function associationSources() {
    const assigned = new Set<string>();
    return feeds.flatMap(({ name, region, zone, ids, collect }) => {
        let batch: Promise<Map<string, ResortReport | Error>> | undefined;
        const partners = new Set<string>();
        return ids.map(([areaId, id]) => {
            const area = catalog.get(areaId);
            if (area?.country !== 'US' || area.region !== region || area.location.timeZone !== zone || partners.has(id) || assigned.has(areaId)) {
                throw Error('Invalid association mapping for ' + areaId);
            }
            partners.add(id);
            assigned.add(areaId);
            return {
                areaId, provider: { name, kind: 'association' as const, shared: true },
                fetch: async () => {
                    const row = (await (batch ??= collect())).get(areaId);
                    if (!row) throw new ProviderResponseError('missing resort');
                    if (row instanceof Error) throw row;
                    return row;
                },
            };
        });
    });
}
