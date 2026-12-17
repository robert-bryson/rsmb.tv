import { z } from 'zod';
import { vermontMembers, newHampshireMembers } from '../../../shared/skiAssociationMembers.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { readConditionsPage } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';
import { mountainAssociations } from './mountain-associations.ts';
import { withOperatorDocument } from './operator-document.ts';

// Match the association's resort link, never the display name or a row position.
// Jay Peak and Loon already have direct operator feeds.
const associations = [
    {
        name: 'Ski Vermont', region: 'VT', url: 'https://skivermont.com/conditions',
        selector: '.card', link: '.name a', prefix: '', parse: vermont,
        members: vermontMembers,
    },
    {
        name: 'Ski NH', region: 'NH', url: 'https://www.skinh.com/conditions?resortType=AL',
        selector: 'section.list-item', link: 'h3.list-heading-primary a', prefix: 'https://www.skinh.com/resorts/', parse: newHampshire,
        members: newHampshireMembers,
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

const calendarDate = z.iso.date();
function scheduleOnly(value: string) {
    if (value === 'Opening Soon for Snow Sports') return true;
    const target = /^(?:Plan to Open|Reopen) (\S+)$/.exec(value)?.[1];
    if (!target) return false;
    if (/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/.test(target)) return true;
    const date = /^(\d{1,2})\/(\d{1,2})$/.exec(target);
    // A yearless notice can include February 29. It supplies no report time.
    return !!date && calendarDate.safeParse('2000-' + date[1].padStart(2, '0') + '-' + date[2].padStart(2, '0')).success;
}

function vermont(row: Element) {
    const info = one(row, '.info');
    const panel = one(info, '.mtn_info');
    // Do not accept a broken or empty card as a schedule.
    const schedule = !panel.querySelector('.item') && scheduleOnly(text(panel));
    if (schedule && !info.querySelector('.pull_date')) return;
    const local = text(one(info, '.pull_date')).replace(' ', 'T');
    if (schedule) return { local };
    const items = Array.from(panel.querySelectorAll('.item'), text);
    const count = (label: string) => {
        const rows = items.filter(item => item.endsWith(' ' + label));
        const match = rows.length === 1 && /^(\d+)\s*\/\s*(\d+) (?:Lifts|Trails)$/.exec(rows[0]);
        if (!match) throw new ProviderResponseError('missing terrain data');
        return { open: Number(match[1]), total: Number(match[2]) };
    };
    return { local, lifts: count('Lifts'), trails: count('Trails') };
}

function newHampshire(row: Element) {
    const info = one(row, '.data');
    const counts = Array.from(info.querySelectorAll('.datum'), text).filter(value => /Trails|Lifts/.test(value));
    const stamps = info.querySelectorAll('.timestamp');
    if (stamps.length > 1) throw Error('Ambiguous report time');
    const timestamp = stamps.length ? text(stamps[0]) : undefined;
    const body = text(info);
    const notice = timestamp && body.endsWith(timestamp) ? body.slice(0, -timestamp.length).trim() : body;
    const schedule = !counts.length && !info.querySelector('.bottom') && scheduleOnly(notice);
    if (schedule && timestamp === undefined) return;
    const match = counts.length === 1 && /^(\d+) of (\d+) Trails\s*(\d+) of (\d+) Lifts$/.exec(counts[0]);
    if (!schedule && !match) throw new ProviderResponseError('missing terrain data');
    const stamp = /^Last Updated: (\d\d)\.(\d\d)\.(\d{4}) (\d{1,2}):(\d\d)(am|pm)$/i.exec(timestamp ?? '');
    if (!stamp || !Number(stamp[4]) || Number(stamp[4]) > 12) throw Error('Invalid report time');
    const hour = Number(stamp[4]) % 12 + (stamp[6].toLowerCase() === 'pm' ? 12 : 0);
    const local = `${stamp[3]}-${stamp[1]}-${stamp[2]}T${String(hour).padStart(2, '0')}:${stamp[5]}`;
    if (!match) return { local };
    return { local, lifts: { open: Number(match[3]), total: Number(match[4]) }, trails: { open: Number(match[1]), total: Number(match[2]) } };
}

type Association = typeof associations[number];
function parsePage(page: Association, html: string, retrievedAt: string) {
    return withOperatorDocument(html, document => {
        const cards = new Map<string, Element | null>();
        for (const row of document.querySelectorAll(page.selector)) {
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
    });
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
