import { z } from 'zod';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { isoTime, skiId } from '../../../src/features/ski-status/schemas.ts';
import regions from '../data/conditions/regional-reports.json' with { type: 'json' };
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { nextDataLines, readConditionsPage } from './conditions-http.ts';
import { activePolicy } from './request-policy.ts';

export const partnerProvider = 'Mountain News';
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
    const tables = nextDataLines(html).filter(line => /^[\da-f]+:\[/.test(line) &&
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
    return readConditionsPage(url, regionalProvider, 3 * 1024 * 1024, html =>
        ({ rows: readTable(html, regionId), retrievedAt: new Date().toISOString() }), 'en');
}

type OperatingCounts = Pick<z.infer<typeof resortRow>, 'status' | 'lifts' | 'runs' | 'km'>;

function inconsistentDistance(km?: Partial<OperatingCounts['km']>) {
    return km?.open != null && km.total != null && km.open > km.total;
}

function operatingStatus({ status, lifts, runs, km }: OperatingCounts): ResortReport['status'] {
    // The "Closed" table includes pre-season closures. It cannot establish a season end.
    if (status.openFlag === 2 || status.openFlag === 3) {
        return lifts.open || runs.open || runs.openPercent || km.open ? 'unknown' : 'temporarily-closed';
    }
    // Weekends only, no report and permanent listings do not confirm today's operations.
    // Use the share only if both absolute measures are missing. An explicit zero wins.
    const share = runs.openPercent && runs.openPercent <= 100 ? runs.openPercent : undefined;
    if (status.openFlag !== 1 || !lifts.open || !(runs.open ?? km.open ?? share)) return 'unknown';
    if (runs.open === null && inconsistentDistance(km)) return 'unknown';
    return lifts.open === lifts.total && runs.open === runs.total ? 'open' : 'limited';
}

function reportFor(target: Target, table: Awaited<ReturnType<typeof fetchTable>>): ResortReport {
    const entry = table.rows.get(target.uuid);
    if (!entry) throw new ProviderResponseError(entry === null ? 'duplicate resort' : 'missing resort');
    const row = resortRow.parse(entry.value);
    if (row.country_code !== target.countryCode || `${row.region}/${row.slug}` !== target.path) throw new ProviderResponseError('wrong resort');
    if (String(row.status.openFlag) !== entry.group) throw new ProviderResponseError('inconsistent regional status');
    return regionalReport(target, row, row.updatedAt, table.retrievedAt, regionalProvider);
}

function regionalReport(target: Target, row: OperatingCounts, reportedAt: string, retrievedAt: string, provider: string) {
    if (Date.parse(reportedAt) > Date.parse(retrievedAt)) throw Error('Future regional report time');
    const { lifts, runs } = row;
    const status = operatingStatus(row);
    const available = ({ open, total }: z.infer<typeof counts>) => open === null && !total ? undefined : { open: open ?? undefined, total };
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [{
        areaId: target.areaId, status, reportedAt, retrievedAt,
        source: { name: provider, url: target.source, exportable: false },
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

// The partner API uses resort IDs and operating flags from the regional directory.
// Authenticate only on the fixed API origin. Public rows link to the resort's readable report.
const partnerCounts = z.object({ total: z.int().nonnegative(), open: z.int().nonnegative().nullish() });
const partnerRow = z.object({
    resort: z.int().positive(), updatedAt: isoTime.optional(), updatedDt: isoTime.optional(),
    status: z.object({ openFlag: z.int().min(1).max(6) }),
    lifts: partnerCounts.optional(),
    terrain: z.object({
        runs: partnerCounts.extend({ openPercent: z.number().min(0).max(100).nullish() }).optional(),
        km: z.object({ open: z.number().nonnegative().nullish(), total: z.number().nonnegative() }).optional(),
    }).optional(),
});

export function partnerReport(target: Target, payload: unknown, retrievedAt: string) {
    const row = partnerRow.parse(payload);
    if (String(row.resort) !== target.uuid) throw new ProviderResponseError('wrong resort');
    const reportedAt = row.updatedAt ?? row.updatedDt;
    if (!reportedAt || (row.updatedDt && Date.parse(row.updatedDt) !== Date.parse(reportedAt))) throw Error('Invalid report time');
    const { runs, km } = row.terrain ?? {};
    if (inconsistentDistance(km)) throw new ProviderResponseError('inconsistent regional status');
    const normalize = (value?: z.infer<typeof partnerCounts>) => ({ open: value?.open ?? null, total: value?.total ?? 0 });
    return regionalReport(target, {
        status: row.status, lifts: normalize(row.lifts), runs: { ...normalize(runs), openPercent: runs?.openPercent },
        km: { open: km?.open ?? null, total: km?.total },
    }, reportedAt, retrievedAt, partnerProvider);
}

export function partnerGroup(eligible: readonly Target[], ids: string, key: string | undefined) {
    if (!key || !/^[\x21-\x7e]{1,512}$/.test(key)) throw Error('Configure a server-side Mountain News API key');
    const requested = new Set(ids.split(',').map(id => id.trim()));
    const areas = eligible.filter(area => ids === 'all' || requested.has(area.areaId));
    if (!areas.length || (ids !== 'all' && requested.size !== areas.length)) throw Error('Unknown or ineligible Mountain News area');
    const targets = new Map(areas.map(area => [area.areaId, area]));
    return { provider: partnerProvider, areas, collect: (batch: readonly { areaId: string }[]) =>
        Promise.allSettled(batch.map(async ({ areaId }) => {
            const target = targets.get(areaId);
            if (!target) throw Error('Unconfigured Mountain News area');
            const url = `https://partner-api.onthesnow.com/resort/${target.uuid}/snowreport`;
            const policy = activePolicy();
            if (!policy) throw Error('Mountain News requires a metered collector');
            return policy.request(new URL(url), { accept: 'application/json', 'x-api-key': key }, async response => {
                const payload = decodeConditionsJson(await readConditionsBytes(response, 512 * 1024, partnerProvider));
                return partnerReport(target, payload, new Date().toISOString());
            });
        })),
    };
}
