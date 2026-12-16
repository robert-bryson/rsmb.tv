import { z } from 'zod';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsText, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import regions from '../data/conditions/regional-reports.json' with { type: 'json' };
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';

export const regionalProvider = 'OnTheSnow';
const americanSite = new Set(['US', 'CA', 'JP', 'AU', 'NZ', 'CL']);
const mapping = z.array(z.strictObject({
    region: skiId, regionId: z.int().positive(), country: z.string().regex(/^[A-Z]{2}$/), countryCode: z.string().min(2),
    areas: z.record(skiId, z.tuple([z.int().positive(), z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/)])),
}));

function configuredAreas() {
    const catalog = new Map(skiAreas.map(area => [area.id, area]));
    const ids = new Set<string>();
    const resorts = new Set<number>();
    return mapping.parse(regions).flatMap(({ region, regionId, country, countryCode, areas }) => {
        const site = americanSite.has(country) ? 'https://www.onthesnow.com' : 'https://www.onthesnow.co.uk';
        const url = `${site}/${region}/skireport`;
        return Object.entries(areas).map(([areaId, [uuid, path]]) => {
            const area = catalog.get(areaId);
            if (!area?.location.timeZone || area.country !== country ||
                ids.has(areaId) || resorts.has(uuid)) throw Error(`Invalid regional ski report mapping for ${areaId}`);
            ids.add(areaId);
            resorts.add(uuid);
            return { areaId, url, regionId, countryCode, uuid: String(uuid), path, source: `${site}/${path}/skireport` };
        });
    });
}

export const regionalAreas = configuredAreas();
type Target = typeof regionalAreas[number];
const component = <T extends z.ZodType>(props: T) => z.tuple([z.literal('$'), z.string(), z.null(), props]);
const regionPage = component(z.object({
    regionId: z.int(), children: component(z.object({
        type: z.literal('region'), route: z.literal('skireport'),
        resorts: z.record(z.string(), z.object({ data: z.array(z.unknown()) })),
    })),
}));
const counts = z.object({ open: z.int().nonnegative().nullable(), total: z.int().nonnegative() });
const resortRow = z.object({
    uuid: z.string(), slug: z.string(), region: z.string(), country_code: z.string(), updatedAt: isoTime,
    status: z.object({ openFlag: z.int() }), lifts: counts, runs: counts.extend({ openPercent: z.number().nonnegative().nullish() }),
    km: z.object({ open: z.number().nonnegative().nullable(), total: z.number().nonnegative().nullish() }),
});

// The page splits its JSON over several script tags. Read only string chunks,
// then the regional table. Never evaluate scripts or follow component references.
function readTable(html: string, regionId: number) {
    const chunks: string[] = [];
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        const match = /^\s*self\.__next_f\.push\((\[1,[\s\S]*\])\);?\s*$/.exec(script[1]);
        if (!match) continue;
        const chunk = JSON.parse(match[1]);
        if (typeof chunk[1] === 'string') chunks.push(chunk[1]);
    }
    const tables = chunks.join('').split('\n').filter(line => /^[\da-f]+:\[/.test(line) &&
        line.includes('"route":"skireport"') && line.includes('"resorts":'));
    if (tables.length !== 1) throw new ProviderResponseError('missing regional table');
    const page = regionPage.parse(JSON.parse(tables[0].slice(tables[0].indexOf(':') + 1)))[3];
    if (page.regionId !== regionId) throw new ProviderResponseError('wrong region');
    const rows = new Map<string, { group: string; value: unknown } | null>();
    for (const [group, { data }] of Object.entries(page.children[3].resorts)) {
        for (const value of data) {
            if (!value || typeof value !== 'object' || !('uuid' in value) || typeof value.uuid !== 'string') continue;
            rows.set(value.uuid, rows.has(value.uuid) ? null : { group, value });
        }
    }
    return rows;
}

async function fetchTable({ url, regionId }: Target) {
    return withConditionsResponse(url, {
        accept: 'text/html', 'accept-language': 'en',
        'user-agent': 'rsmb.tv-ski-status/1.0 (+https://www.rsmb.tv/projects/ski-status/map)',
    }, async response => {
        const html = decodeConditionsText(await readConditionsBytes(response, 3 * 1024 * 1024, regionalProvider));
        return { rows: readTable(html, regionId), retrievedAt: new Date().toISOString() };
    });
}

function operatingStatus({ status, lifts, runs, km }: z.infer<typeof resortRow>): ResortReport['status'] {
    // The "Closed" table includes pre-season closures. It cannot establish a season end.
    if (status.openFlag === 2 || status.openFlag === 3) {
        return lifts.open || runs.open || runs.openPercent || km.open ? 'unknown' : 'temporarily-closed';
    }
    // Weekends only, no report and permanent listings do not confirm today's operations.
    // Use the share only if both absolute measures are missing. An explicit zero wins.
    const share = runs.openPercent && runs.openPercent <= 100 ? runs.openPercent : undefined;
    if (status.openFlag !== 1 || !lifts.open || !(runs.open ?? km.open ?? share)) return 'unknown';
    if (runs.open === null && km.total && km.open && km.open > km.total) return 'unknown';
    return lifts.open === lifts.total && runs.open === runs.total ? 'open' : 'limited';
}

function reportFor(target: Target, table: Awaited<ReturnType<typeof fetchTable>>): ResortReport {
    const entry = table.rows.get(target.uuid);
    if (!entry) throw new ProviderResponseError(entry === null ? 'duplicate resort' : 'missing resort');
    const row = resortRow.parse(entry.value);
    if (row.country_code !== target.countryCode || `${row.region}/${row.slug}` !== target.path) throw new ProviderResponseError('wrong resort');
    if (String(row.status.openFlag) !== entry.group) throw new ProviderResponseError('inconsistent regional status');
    if (Date.parse(row.updatedAt) > Date.parse(table.retrievedAt)) throw Error('Future regional report time');
    const { lifts, runs } = row;
    const status = operatingStatus(row);
    const available = ({ open, total }: z.infer<typeof counts>) => open === null && !total ? undefined : { open: open ?? undefined, total };
    return reportSnapshotSchema.parse({ version: 1, generatedAt: table.retrievedAt, reports: [{
        areaId: target.areaId, status, reportedAt: row.updatedAt, retrievedAt: table.retrievedAt,
        source: { name: regionalProvider, url: target.source, exportable: false },
        lifts: available(lifts), trails: available(runs),
    }] }).reports[0];
}

export async function collectRegionalReports(areas: readonly Target[]) {
    const tables = new Map<string, ReturnType<typeof fetchTable>>();
    return Promise.allSettled(areas.map(async area => {
        const table = tables.get(area.url) ?? fetchTable(area);
        tables.set(area.url, table);
        return reportFor(area, await table);
    }));
}
