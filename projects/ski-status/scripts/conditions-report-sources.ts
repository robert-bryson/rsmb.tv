import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import type { ResortReport } from '../../../src/features/ski-status/conditions.ts';
import type { ReportProvider } from './conditions-publication.ts';
import type { TerrainPolls } from './conditions-diagnostics.ts';
import { fetchOpenDataHubReport, pilotAreas } from './conditions-sources.ts';
import { fernieId, fetchFernieReport } from './fernie-source.ts';
import { collectJapanReports, japanAreas, japanProvider } from './japan-reports.ts';
import { fetchLakeLouiseReport, lakeLouiseBase } from './lake-louise-source.ts';
import { fetchOperatorSnowReport, operatorSnowAreas } from './operator-snow-source.ts';
import { collectRegionalReports, regionalAreas, regionalProvider } from './regional-reports.ts';
import { fetchReportPalReport, reportPalAreas } from './report-pal-source.ts';
import { fetchSkiBig3Report, skiBig3Areas } from './ski-big3-source.ts';
import { fetchSnotelReport, snotelAreas, snotelProvider } from './snotel-source.ts';
import { fetchVailReport, vailAreas } from './vail-source.ts';

type ReportTarget = {
    areaId: string;
    provider: ReportProvider;
    fetch: (previous: ResortReport | undefined, record: (polls: TerrainPolls) => void) => Promise<ResortReport>;
};

const catalog = new Map(skiAreas.map(area => [area.id, area]));

function resort(areaId: string, name: string, fetch: ReportTarget['fetch']): ReportTarget {
    return { areaId, provider: { name, kind: 'resort' }, fetch };
}

function operatorSettings(areaId: string): [timeZone: string, reportUrl: string] {
    const area = catalog.get(areaId);
    if (!area?.reportUrl) throw Error(`Missing operator report URL for ${areaId}`);
    if (!area.location.timeZone) throw Error(`Missing local ski time zone for ${areaId}`);
    return [area.location.timeZone, area.reportUrl];
}

export function conditionsReportSources(scope: 'release' | 'local' | 'rockies' = 'release') {
    const rockiesPilot = scope === 'rockies';
    const included = (area: { areaId: string }) => scope === 'local' || !isLinkOnlyReport(area);
    const louise = resort(lakeLouiseBase.areaId, 'Lake Louise', () => fetchLakeLouiseReport());
    const rockies = skiBig3Areas.filter(area => rockiesPilot || area.areaId === 'banff-sunshine')
        .map(area => resort(area.areaId, 'SkiBig3', () => fetchSkiBig3Report(area)));
    const areas = rockiesPilot ? [
        louise, ...rockies,
    ] : [
        ...pilotAreas.map(area => resort(area.areaId, 'Open Data Hub',
            (previous, record) => fetchOpenDataHubReport(area, previous, console.warn, record))),
        louise, ...rockies,
        resort(fernieId, 'Fernie', () => fetchFernieReport(...operatorSettings(fernieId))),
        ...vailAreas.map((area): ReportTarget => ({
            areaId: area.areaId, provider: { name: 'Vail Resorts', kind: 'observations' },
            fetch: (previous, record) => fetchVailReport(area, previous, record, ...operatorSettings(area.areaId)),
        })),
        ...reportPalAreas.map(area => resort(area.areaId, 'Report Pal',
            () => fetchReportPalReport(area, ...operatorSettings(area.areaId)))),
        ...operatorSnowAreas.filter(included).map(area => resort(area.areaId, 'Operator pages',
            () => fetchOperatorSnowReport(area, ...operatorSettings(area.areaId)))),
    ];
    const regions = regionalAreas.filter(included);
    const regionalReports = rockiesPilot ? [] : [
        { provider: regionalProvider, areas: regions, collect: () => collectRegionalReports(regions) },
        { provider: japanProvider, areas: japanAreas, collect: () => collectJapanReports(japanAreas) },
    ];
    const regionalIds = regionalReports.flatMap(group => group.areas.map(area => area.areaId));
    if (new Set(regionalIds).size !== regionalIds.length) throw Error('Overlapping regional ski report sources');
    // A station can add snow to a daily report, but must never replace it.
    const primary = new Set([...areas.map(area => area.areaId), ...regionalIds]);
    const supplemental = new Map<string, typeof snotelAreas[number]>();
    if (!rockiesPilot) {
        for (const area of snotelAreas) {
            if (primary.has(area.areaId)) supplemental.set(area.areaId, area);
            else areas.push({ areaId: area.areaId, provider: snotelProvider, fetch: () => fetchSnotelReport(area) });
        }
    }
    for (const { areaId } of areas) {
        if (!catalog.has(areaId)) throw Error(`Unknown ski area for conditions: ${areaId}`);
    }
    const stationReports = supplemental.size ? {
        provider: snotelProvider.name,
        areaIds: [...supplemental.keys()],
        fetch: (areaId: string) => {
            const station = supplemental.get(areaId);
            if (!station) throw Error(`Missing SNOTEL station for ${areaId}`);
            return fetchSnotelReport(station);
        },
    } : undefined;
    return { areas, regionalReports, stationReports };
}
