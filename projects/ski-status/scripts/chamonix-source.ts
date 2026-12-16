import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { nextDataLines, readConditionsPage } from './conditions-http.ts';

// The Brévent sector can establish limited skiing, never a full-area total or closure.
export const chamonixAreas = [
    { areaId: 'balme-vallorcine', sector: '984', name: 'Domaine de Balme' },
    { areaId: 'grands-montets', sector: '990', name: 'Grands Montets' },
    { areaId: 'brevent-flegere', sector: '981', name: 'Brévent' },
    { areaId: 'les-houches', sector: '81', name: 'Les Houches' },
] as const;
type Area = typeof chamonixAreas[number];
const ref = z.string().regex(/^\$[0-9a-f]+$/);
const root = z.object({ sectors: ref, availability: ref, generatedAt: z.iso.datetime({ local: true }) });
const sector = z.object({ id: z.string(), lifts: ref, trails: ref });
const item = z.object({
    id: z.string().min(1), name: z.string().trim().optional(), type: z.enum(['SKI_LIFT', 'TRAIL']), openingStatus: z.string(), operating: z.boolean(),
    lastModified: isoTime.nullish(), liftType: z.string().optional(), trailType: z.string().optional(), countInTotals: z.boolean().optional(),
});

export function chamonixReport(html: string, area: Area, url: string, retrievedAt: string) {
    const entries = new Map<string, unknown>();
    for (const line of nextDataLines(html)) {
        const match = /^([0-9a-f]+):([[{].*)$/.exec(line);
        if (!match) continue;
        const id = '$' + match[1];
        if (entries.has(id)) throw new ProviderResponseError('ambiguous terrain data');
        entries.set(id, JSON.parse(match[2]));
    }
    const roots = [...entries.values()].flatMap(value => {
        const result = root.safeParse(value);
        return result.success ? [result.data] : [];
    });
    if (roots.length !== 1) throw new ProviderResponseError('missing terrain data');
    const data = roots[0];
    const query = z.object({ type: z.literal('SectorsQuery'), sector: ref }).parse(entries.get(data.sectors));
    const target = sector.parse(entries.get(query.sector));
    if (target.id !== area.sector) throw new ProviderResponseError('wrong resort');
    const availability = z.object({ openingStatus: z.string() }).parse(entries.get(data.availability));
    const day = data.generatedAt.slice(0, 10);
    if (day > localSkiDate(Date.parse(retrievedAt), 'Europe/Paris')) throw Error('Future report date');
    // A page generation time has no UTC offset. Use only offset-bearing item clocks for evidence.
    function read(key: string, type: 'SKI_LIFT' | 'TRAIL') {
        const rows = z.array(ref).min(1).parse(entries.get(key)).map(id => item.parse(entries.get(id)));
        if (rows.some(row => row.type !== type) || new Set(rows.map(row => row.id)).size !== rows.length) {
            throw new ProviderResponseError('ambiguous terrain data');
        }
        if (rows.some(row => row.lastModified && Date.parse(row.lastModified) > Date.parse(retrievedAt))) throw Error('Future report time');
        return rows;
    }
    const inventory = read(target.lifts, 'SKI_LIFT');
    const lifts = inventory.filter(row => ['SURFACE_LIFT', 'CHAIRLIFT', 'DETACHABLE_CHAIRLIFT'].includes(row.liftType ?? ''));
    const trails = read(target.trails, 'TRAIL').filter(row => row.trailType === 'DOWNHILL_SKIING' && row.countInTotals);
    const items: NonNullable<ResortReport['terrain']>['items'] = [];
    for (const row of inventory) {
        if (!row.name || !row.lastModified) continue;
        const status = row.openingStatus === 'CLOSED' ? 'closed' : row.openingStatus === 'OPEN' && row.operating ? 'open' : 'unknown';
        items.push({ id: 'lift:' + row.id, name: row.name, kind: 'lift', liftType: row.liftType || undefined, area: area.name,
            status, updatedAt: row.lastModified });
    }
    const newestOpen = (rows: typeof lifts) => Math.max(...rows.flatMap(row => row.operating && row.openingStatus === 'OPEN' &&
        row.lastModified && localSkiDate(Date.parse(row.lastModified), 'Europe/Paris') === day ? [Date.parse(row.lastModified)] : []));
    const confirmation = Math.min(newestOpen(lifts), newestOpen(trails));
    const skiing = availability.openingStatus === 'OPEN' && Number.isFinite(confirmation);
    const latest = Math.max(...[...lifts, ...trails].flatMap(row => row.lastModified ? [Date.parse(row.lastModified)] : []));
    if (!Number.isFinite(latest)) throw Error('Missing report time');
    const source = { name: area.name, url, exportable: false };
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: area.areaId, source, retrievedAt, terrain: items.length ? { items, source, retrievedAt } : undefined,
        reportedAt: new Date(skiing ? confirmation : latest).toISOString(), status: skiing ? 'limited' : 'unknown',
    }] }).reports[0];
}

export function fetchChamonixReport(area: Area, url: string) {
    return readConditionsPage(url, area.name, 1024 * 1024, html => chamonixReport(html, area, url, new Date().toISOString()));
}
