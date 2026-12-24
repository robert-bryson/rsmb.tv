import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { conditionsManifestSchema, reportSnapshotSchema, skiDayStatus, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, maxConditionsManifestBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';
import { readSnapshot } from './conditions-publication.ts';
import { manifestName, readBounded } from './conditions-store.ts';
import { coverageAreas } from './coverage-registry.ts';
import { drivingLocalTime } from './driving-parsers.ts';
import { coloradoMembers } from './mountain-associations.ts';
import { providerFamily } from './provider-dependency.ts';

const id = z.string().regex(/^\d{5,9}$/);
const mapping = z.object({ id, areaId: z.string(), resortName: z.string().trim().min(1) });
const sample = z.object({ totalItems: z.int().nonnegative(), items: z.array(z.object({
    id, resortName: z.string(), state: z.string(), country: z.string(),
    resortStatus: z.string(), reportDateTime: z.string(), openDownHillLifts: z.string().optional(),
    openDownHillTrails: z.string().optional(), maxOpenDownHillLifts: z.string().optional(), maxOpenDownHillTrails: z.string().optional(),
})).max(5000) }).refine(feed => feed.items.length === feed.totalItems, 'Incomplete sample');

const matches = [
    { id: '802002', areaId: 'bolton-valley-resort', resortName: 'Bolton Valley Resort' },
    { id: '802004', areaId: 'burke-mountain-resort', resortName: 'Burke Mountain Resort' },
    ...Object.entries(coloradoMembers).map(([areaId, [id, resortName]]) => ({ id, areaId, resortName })),
];

function number(value: string | undefined) {
    return value && /^\d{1,4}$/.test(value) ? Number(value) : undefined;
}

// Test demand against the selected snapshot, without a network client, API key
// or publication path. Never guess the offset on a provider's wall clock.
export function evaluateSnoCountry(data: unknown, reports: ResortReport[], now: number, options: { mappings?: unknown; zone?: string } = {}) {
    const { items } = sample.parse(data);
    const areas = coverageAreas.filter(area => ['US', 'CA'].includes(area.country) && area.service === 'downhill');
    const catalog = new Map(areas.map(area => [area.areaId, area]));
    const lookup = new Map<string, z.infer<typeof mapping>>();
    const mapped = new Set<string>();
    for (const pair of [...matches, ...z.array(mapping).parse(options.mappings ?? [])]) {
        if (!catalog.has(pair.areaId) || lookup.has(pair.id) || mapped.has(pair.areaId)) throw Error('Invalid or duplicate SnoCountry mapping');
        lookup.set(pair.id, pair);
        mapped.add(pair.areaId);
    }
    const existing = new Map(reports.map(row => [row.areaId, row]));
    const targets = areas.map(({ areaId, hosted, personal, pass }) => ({
        areaId, benchmark: Boolean(pass), missingHosted: !hosted.length, noSource: !personal.length && !hosted.length,
        mountainNewsOnly: personal.length > 0 && personal.every(name => providerFamily(name) === 'Mountain News'),
        unconfirmed: skiDayStatus(existing.get(areaId), now) === 'unknown',
    }));
    const unique = new Set<string>();
    const rows = items.map(item => {
        if (unique.has(item.id)) throw Error('Duplicate SnoCountry ID');
        unique.add(item.id);
        const match = lookup.get(item.id);
        const area = match && catalog.get(match.areaId);
        if (!match || !area || item.resortName !== match.resortName || item.state !== area.region ||
            item.country !== (area.country === 'US' ? 'USA' : 'Canada')) return { id: item.id, areaId: undefined, reason: 'unmatched' };
        const result = { id: item.id, areaId: match.areaId };
        const lifts = number(item.openDownHillLifts);
        const trails = number(item.openDownHillTrails);
        const totalLifts = number(item.maxOpenDownHillLifts);
        const totalTrails = number(item.maxOpenDownHillTrails);
        if (!['1', '7'].includes(item.resortStatus)) return { ...result, reason: 'no daily decision' };
        const open = item.resortStatus === '1';
        if ((item.openDownHillLifts && lifts === undefined) || (item.openDownHillTrails && trails === undefined) ||
            (item.maxOpenDownHillLifts && totalLifts === undefined) || (item.maxOpenDownHillTrails && totalTrails === undefined) ||
            (totalLifts !== undefined && (lifts ?? 0) > totalLifts) || (totalTrails !== undefined && (trails ?? 0) > totalTrails) ||
            (open ? !lifts || !trails : lifts || trails)) return { ...result, reason: 'missing or conflicting counts' };
        if (!options.zone) return { ...result, reason: 'unverified time zone' };
        const reportedAt = drivingLocalTime(item.reportDateTime.replace(' ', 'T'), options.zone);
        const report: ResortReport = { areaId: area.areaId, source: { name: 'SnoCountry', url: 'https://feeds.snocountry.net/', exportable: false },
            status: open ? 'limited' : 'temporarily-closed', retrievedAt: new Date(now).toISOString(), reportedAt: reportedAt ?? undefined };
        return { ...result, reason: skiDayStatus(report, now, area.zone) === 'unknown' ? 'invalid or expired time' : 'current' };
    });
    const current = new Set(rows.filter(row => row.reason === 'current').map(row => row.areaId));
    const count = (field: 'unconfirmed' | 'noSource' | 'mountainNewsOnly' | 'missingHosted', benchmark = false) => {
        const list = targets.filter(row => row[field] && (!benchmark || row.benchmark));
        return { areas: list.length, coveredBySample: list.filter(row => current.has(row.areaId)).length };
    };
    return { checkedAt: new Date(now).toISOString(), summary: { sample: items.length, matched: rows.filter(row => row.areaId).length,
        current: current.size, noSource: count('noSource'), mountainNewsOnly: count('mountainNewsOnly'), missingHosted: count('missingHosted'),
        missingBenchmark: count('missingHosted', true), unconfirmed: count('unconfirmed') }, rows, targets };
}

async function json(path: string, limit = 8 * 1024 * 1024) {
    const data = await readBounded(path, limit);
    if (data.length > limit) throw Error('Evaluation input exceeds the size limit');
    return decodeConditionsJson(data);
}

export async function evaluateSample(args: string[], now = Date.now()) {
    const { values } = parseArgs({ args, options: {
        sample: { type: 'string' }, mappings: { type: 'string' }, zone: { type: 'string' }, 'as-of': { type: 'string' },
        directory: { type: 'string', default: '.cache/ski-status' }, output: { type: 'string' } } });
    if (!values.sample) throw Error('Supply --sample with a local SnoCountry JSON file');
    const cutoff = values['as-of'] === undefined ? now : Date.parse(isoTime.parse(values['as-of']));
    if (cutoff > now) throw Error('The comparison cutoff cannot be in the future');
    const manifest = conditionsManifestSchema.parse(await json(join(values.directory, manifestName), maxConditionsManifestBytes));
    if (Date.parse(manifest.updatedAt) > cutoff) throw Error('The selected manifest was published after the cutoff');
    if (manifest.catalogRevision !== await conditionsCatalogRevision(conditionsForecastPoints())) throw Error('Catalog mismatch');
    const read = async (file: string, limit: number) => ({ body: await readBounded(join(values.directory, file), limit) });
    const snapshot = await readSnapshot({ read }, manifest.reports, manifest.updatedAt, reportSnapshotSchema.parse, reason => { throw Error(reason); });
    if (!snapshot) throw Error('Missing report snapshot');
    const result = evaluateSnoCountry(await json(values.sample), snapshot.data.reports, cutoff,
        { mappings: values.mappings && await json(values.mappings), zone: values.zone });
    if (values.output) await writeFile(values.output, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
    return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const result = await evaluateSample(process.argv.slice(2));
    console.log(JSON.stringify(result.summary, null, 2));
}
