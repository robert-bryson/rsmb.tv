import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { chamonixAreas, reportOrigin } from '../../../shared/skiReportOrigin.ts';
import { coverageAreas, priorityIds } from './coverage-registry.ts';
import { conditionsReportSources, hostedOperatorSuspensions } from './conditions-report-sources.ts';
import { availableCandidates } from './operator-candidates.ts';
import { operatorSnowAreas } from './operator-snow-source.ts';
import { providerFamily } from './provider-dependency.ts';
import { regionalAreas } from './regional-reports.ts';
import { reportPalAreas } from './report-pal-source.ts';
import { vailAreas } from './vail-source.ts';

// Keep a failed evidence check out of the request schedule. These entries are
// discovery notes. They do not confer operating authority on a feed.
function missingEvidence(id: string) {
    if (vailAreas.some(area => area.areaId === id)) return 'Need a service timestamp independent of terrain generation and snow';
    switch (id) {
        case 'castle-mountain-resort': return 'Verify a dated downhill decision. Weekly hours cannot confirm skiing';
        case 'kicking-horse': return 'Resolve the contradictory headline. Check lift times independently';
        case 'red-mountain-resort': return 'Report offset differs from the resort clock. The lift file has no service time';
        case 'mt-hood-meadows': return 'Individual lift times only. The availability dates cover an earlier season';
        case 'mammoth-mountain': return 'Verify a dated skiing message against actual chair service on MtnPowder';
        case 'sun-peaks-resort': return 'The timestamps describe snow and grooming';
        case 'bear-valley-mountain-resort': return 'Opening plans lack a confirmed operating date';
        case 'palisades-tahoe':
        case 'snow-valley-mountain-resort':
        case 'snow-summit':
        case 'bear-mountain': return 'Need an area-specific dated decision. The public page embeds MtnFeed';
        case 'andermatt-gemsstock':
        case 'andermatt-sedrun':
        case 'disentis': return 'Need separate sector observation times. First and last rides are schedules';
    }
}

const suspensions = new Map<string, string>(operatorSnowAreas.flatMap(row =>
    'suspended' in row ? [[row.areaId, row.suspended] as const] : []));
const regionalIds = new Map(regionalAreas.map(area => [area.areaId, area.uuid]));
const requirements = {
    downhill: 'Dated downhill service with a ski lift and terrain, or an explicit closure',
    nordic: 'Dated open Nordic trails and groomed distance, or an explicit closure',
    facility: 'Dated indoor or dry slope service bulletin',
    departure: 'Dated departure confirmation or cancellation for the whole day',
    access: 'Dated area access bulletin or restriction',
};

type InventoryArea = typeof coverageAreas[number];

function reportClocks({ areaId, service }: InventoryArea, adapter: string): { status: string; lifts?: string } {
    switch (adapter) {
        case 'Report Pal':
            return reportPalAreas.find(row => row.areaId === areaId)?.clock === 'inventory'
                ? { status: 'oldest feed, lift and trail time', lifts: 'inventory' } : { status: 'feed time' };
        case 'Open Data Hub': return { status: 'report update', lifts: 'per lift' };
        case 'Chamonix': return { status: 'lift and trail times', lifts: 'per lift' };
        case '4 Vallées': return { status: 'lift and trail times', lifts: 'sector panel' };
        case 'Fernie': return { status: 'daily file', lifts: 'lift file' };
        case 'Lake Louise': return { status: 'local date' };
        case 'Operator pages':
            if (service === 'nordic') return { status: 'local date' };
            if (['jay-peak-resort', 'mount-washington-alpine-resort', 'montana-snowbowl'].includes(areaId)) {
                return { status: 'dated report', lifts: 'dispatch' };
            }
    }
    return { status: 'dated report' };
}

function profile(area: InventoryArea, adapter: string) {
    const { areaId, hosted, zone, service } = area;
    const { kind, publisher } = reportOrigin(areaId, adapter);
    const sector = kind === 'operator' && [...chamonixAreas, ...operatorSnowAreas].find(row => row.areaId === areaId);
    const family = kind === 'unknown' ? 'Unknown' : providerFamily(adapter, publisher);
    return { adapter, kind, publisher, family, delivery: kind === 'operator' ? 'operator site' : adapter,
        areaId, service, zone, sector: sector && 'sector' in sector ? sector.sector : areaId,
        personal: area.personal.includes(adapter), hosted: hosted.includes(adapter),
        clocks: reportClocks(area, adapter) };
}

function supplements({ areas, stationReports }: ReturnType<typeof conditionsReportSources>) {
    const feeds = areas.flatMap(({ areaId, provider }) => {
        if (provider.kind !== 'observations' && provider.kind !== 'station') return [];
        const snow = provider.name !== 'Open Data Hub' ? 'measurement time' : undefined;
        const terrain = provider.name === 'Open Data Hub' ? 'per item' : provider.name === 'Operator pages' ||
            provider.kind === 'station' ? undefined : 'undated inventory';
        return [{ areaId, adapter: provider.name, snow, terrain }];
    });
    if (stationReports) {
        for (const areaId of stationReports.areaIds) {
            feeds.push({ areaId, adapter: stationReports.provider, snow: 'measurement time', terrain: undefined });
        }
    }
    return feeds;
}

export function sourceInventory() {
    const local = conditionsReportSources('local', undefined, {});
    const primaries = local.areas.filter(area => area.provider.kind === 'resort');
    const direct = new Set(primaries.filter(({ areaId, provider }) => reportOrigin(areaId, provider.name).kind === 'operator')
        .map(area => area.areaId));
    const personalFeeds = supplements(local);
    const hostedFeeds = supplements(conditionsReportSources('hosted', undefined, {}));
    const shared = new Map<string, string[]>();
    for (const { areaId, service, personal, reportUrl } of coverageAreas) {
        if (personal.length || service !== 'downhill' || !reportUrl) continue;
        const host = new URL(reportUrl).hostname;
        shared.set(host, [...shared.get(host) ?? [], areaId]);
    }
    const rows = coverageAreas.map(area => {
        const { areaId, hosted, service, reportUrl } = area;
        const partnerId = regionalIds.get(areaId);
        const eligible = partnerId && !isLinkOnlyReport(area) && !hosted.length;
        const count = reportUrl && shared.get(new URL(reportUrl).hostname)?.length;
        const candidate = availableCandidates.find(row => row.areaId === areaId);
        const hostedSuspended = hostedOperatorSuspensions.get(areaId);
        const next = suspensions.has(areaId) ? 'keep suspended' : hostedSuspended ? 'review hosted access'
            : candidate && !candidate.original ? 'optional private trial'
            : candidate ? 'review private trial' : direct.has(areaId) ? 'measure reliability'
            : service !== 'downhill' ? 'check activity report'
            : !reportUrl ? 'find report' : count && count > 1 ? 'check shared site' : 'check operator';
        const sources = [...new Set([...area.personal, ...hosted])].map(name => profile(area, name));
        const observations = personalFeeds.filter(feed => feed.areaId === areaId).map(feed => ({
            ...feed, zone: area.zone, personal: true, hosted: hostedFeeds.some(row => row.areaId === areaId && row.adapter === feed.adapter),
        }));
        return { ...area, sources, observations, candidate, direct: direct.has(areaId), next, suspended: suspensions.get(areaId), hostedSuspended,
            missingEvidence: missingEvidence(areaId),
            evidence: requirements[service], partnerCandidate: eligible ? partnerId : undefined };
    });
    function counts(group: typeof rows) {
        return { total: group.length, personal: group.filter(r => r.personal.length).length,
            hosted: group.filter(r => r.hosted.length).length,
            partnerCandidates: group.filter(r => r.partnerCandidate).length,
            withoutSource: group.filter(r => !r.personal.length && !r.hosted.length).length };
    }
    const sites = [...shared].filter(([, ids]) => ids.length > 1).sort((a, b) => b[1].length - a[1].length);
    const summary = { catalog: counts(rows), benchmark: counts(rows.filter(row => row.pass)),
        ...Object.fromEntries(Object.keys(requirements).map(key => [key, counts(rows.filter(row => row.service === key))])) };
    const goals = { personal: 500, hosted: 450 };
    const pilot = priorityIds.filter(id => rows.some(row => row.areaId === id && row.partnerCandidate));
    const operators = rows.filter(row => row.service === 'downhill' && !row.direct && !row.suspended && row.reportUrl)
        .sort((a, b) => Number(Boolean(b.pass)) - Number(Boolean(a.pass)) || Number(Boolean(a.hosted.length)) - Number(Boolean(b.hosted.length)) ||
            Number(Boolean(a.personal.length)) - Number(Boolean(b.personal.length)) || a.areaId.localeCompare(b.areaId))
        .map(row => row.areaId);
    const origins = { operator: direct.size, platforms: primaries.filter(a => reportOrigin(a.areaId, a.provider.name).kind === 'platform').length,
        hostedOperator: rows.filter(row => row.sources.some(source => source.kind === 'operator' && source.hosted)).length };
    const trials = availableCandidates.map(area => ({ areaId: area.areaId, provider: area.family, clock: area.clock,
        default: area.original, origin: area.origin, fields: area.fields, endpoint: area.endpoint.key,
        request: area.endpoint.format === 'reuse' ? 'reuse ' + area.endpoint.parents[0] :
            area.endpoint.format === 'rcr' ? 'two files' : area.endpoint.format === 'json' ? 'one file' : 'shared page',
        coverage: !area.fields.some(field => field === 'daily') ? 'lifts only' :
            rows.find(row => row.areaId === area.areaId)!.personal.length ? 'backup' : 'new' }));
    const benchmarkGaps = rows.filter(row => row.pass && !row.hosted.length).map(row => ({
        areaId: row.areaId, action: row.next, reason: row.suspended ?? row.missingEvidence,
    }));
    return { summary, goals, origins, trials, benchmarkGaps, pilot, operators, sharedSites: Object.fromEntries(sites), rows };
}

async function writeInventory(path: string, json: string) {
    // Replace the directory entry so a previous file's permissions or symlink target cannot leak into the export.
    const staging = await mkdtemp(join(dirname(path), '.ski-sources-'));
    const file = join(staging, 'inventory.json');
    try {
        await writeFile(file, json + '\n', { mode: 0o600 });
        await rename(file, path);
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
}

export async function runSourceInventory(args: string[]) {
    const { values } = parseArgs({ args, options: { output: { type: 'string' }, json: { type: 'boolean' } } });
    if (values.output === '') throw Error('Expected an output path');
    const result = sourceInventory();
    if (values.output || values.json) {
        const json = JSON.stringify(result, null, 2);
        if (values.output) await writeInventory(values.output, json);
        if (values.json) {
            console.log(json);
            return;
        }
    }
    console.table(result.summary);
    console.log('Operating sources by delivery', result.origins);
    console.log('Private candidates excluded from configured totals');
    console.table(result.trials);
    console.log('Benchmark resorts without a hosted operating source');
    console.table(result.benchmarkGaps);
    const { personal, hosted, partnerCandidates } = result.summary.catalog;
    console.log(`Configured sources against the expansion goals: ${personal}/${result.goals.personal} personal, ${hosted}/${result.goals.hosted} hosted.`);
    console.log(`After verification, the partner candidates could bring hosted coverage to ${hosted + partnerCandidates} areas.`);
    console.log('Shared sites to review for missing downhill reports');
    console.table(Object.entries(result.sharedSites).map(([website, ids]) => ({ website, areas: ids.length })));
    const priority = new Set<string>(priorityIds);
    console.log('Priority operator reports to verify', result.operators.filter(id => priority.has(id)).join(', '));
    console.log('Optional Mountain News candidates in the benchmark', result.pilot.join(', '));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    await runSourceInventory(process.argv.slice(2));
}
