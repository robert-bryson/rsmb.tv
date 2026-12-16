import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { coverageAreas, priorityIds } from './coverage-registry.ts';
import { conditionsReportSources } from './conditions-report-sources.ts';
import { operatorSnowAreas } from './operator-snow-source.ts';
import { regionalAreas } from './regional-reports.ts';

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

export function sourceInventory() {
    const direct = new Set(conditionsReportSources('local').areas.filter(area => area.provider.kind === 'resort').map(area => area.areaId));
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
        const next = suspensions.has(areaId) ? 'keep suspended' : direct.has(areaId) ? 'measure reliability'
            : service !== 'downhill' ? 'check activity report'
            : !reportUrl ? 'find report' : count && count > 1 ? 'check shared site' : 'check operator';
        return { ...area, direct: direct.has(areaId), next, suspended: suspensions.get(areaId), evidence: requirements[service], partnerCandidate: eligible ? partnerId : undefined };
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
    return { summary, goals, pilot, operators, sharedSites: Object.fromEntries(sites), rows };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const { values } = parseArgs({ options: { output: { type: 'string' }, json: { type: 'boolean' } } });
    const result = sourceInventory();
    if (values.output) await writeFile(values.output, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
    if (values.json) console.log(JSON.stringify(result, null, 2));
    else {
        console.table(result.summary);
        const { personal, hosted, partnerCandidates } = result.summary.catalog;
        console.log(`Configured sources against the expansion goals: ${personal}/${result.goals.personal} personal, ${hosted}/${result.goals.hosted} hosted.`);
        console.log(`After verification, the partner candidates could bring hosted coverage to ${hosted + partnerCandidates} areas.`);
        console.log('Shared sites to review for missing downhill reports');
        console.table(Object.entries(result.sharedSites).map(([website, ids]) => ({ website, areas: ids.length })));
        console.log('Priority operator reports to verify', result.operators.filter(id => result.rows.some(row => row.areaId === id && row.pass)).join(', '));
        console.log('Optional Mountain News candidates in the benchmark', result.pilot.join(', '));
    }
}
