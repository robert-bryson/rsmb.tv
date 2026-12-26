import { isLinkOnlyReport } from '../../../shared/skiConditionsScope.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import type { ResortReport } from '../../../src/features/ski-status/conditions.ts';
import type { ReportProvider } from './conditions-publication.ts';
import type { TerrainPolls } from './conditions-diagnostics.ts';
import { associationSources } from './association-reports.ts';
import { pollSchedule, type Selection } from './collection-schedule.ts';
import { bachelorId, fetchBachelorReport } from './bachelor-source.ts';
import { chamonixAreas, fetchChamonixReport } from './chamonix-source.ts';
import { fetchOpenDataHubReport, pilotAreas } from './conditions-sources.ts';
import { fernieId, fetchFernieReport } from './fernie-source.ts';
import { collectJapanReports, japanAreas, japanProvider } from './japan-reports.ts';
import { fetchLakeLouiseReport, lakeLouiseBase } from './lake-louise-source.ts';
import { fetchOperatorSnowReport, operatorSnowAreas, sharedSectorReports, type InspectPage } from './operator-snow-source.ts';
import { collectRegionalReports, partnerGroup, regionalAreas, regionalProvider } from './regional-reports.ts';
import { fetchReportPalReport, reportPalAreas } from './report-pal-source.ts';
import { fetchSkiBig3Report, skiBig3Areas } from './ski-big3-source.ts';
import { fetchStationBatch, snotelAreas, snotelProvider } from './snotel-source.ts';
import { fetchVailReport, vailAreas } from './vail-source.ts';

type ReportTarget = {
    areaId: string;
    provider: ReportProvider;
    fetch: (previous: ResortReport | undefined, record: (polls: TerrainPolls) => void) => Promise<ResortReport>;
};

const catalog = new Map(skiAreas.map(area => [area.id, area]));

// GitHub runners start with an empty HTTP journal. Preserve repeated hosted
// denials across runs. Personal collectors have their own journal.
export const hostedOperatorSuspensions: ReadonlyMap<string, string> = new Map([
    ['garnet-hill-xc', 'HTTP 403'],
]);

function resort(areaId: string, name: string, fetch: ReportTarget['fetch']): ReportTarget {
    return { areaId, provider: { name, kind: 'resort' }, fetch };
}

function operatorSettings(areaId: string): [timeZone: string, reportUrl: string] {
    const area = catalog.get(areaId);
    if (!area?.reportUrl) throw Error(`Missing operator report URL for ${areaId}`);
    if (!area.location.timeZone) throw Error(`Missing local ski time zone for ${areaId}`);
    return [area.location.timeZone, area.reportUrl];
}

// Resolve provider metadata locally. Publication expects one result per requested ID, in request order.
function regionalGroup<T extends { areaId: string }, R extends ResortReport>(
    provider: string, areas: readonly T[], read: (batch: readonly T[]) => Promise<PromiseSettledResult<R>[]>,
) {
    const configured = new Map(areas.map(area => [area.areaId, area]));
    async function collect(requested: readonly { areaId: string }[]) {
        const targets = requested.map(({ areaId }) => configured.get(areaId));
        const batch = targets.filter(area => area !== undefined);
        const rows = await read(batch);
        if (rows.length !== batch.length) throw Error(`Unexpected ${provider} result count`);
        let index = 0;
        return targets.map((area): PromiseSettledResult<R> => area ? rows[index++] :
            { status: 'rejected', reason: Error(`Unconfigured ${provider} area`) });
    }
    return { provider, areas, collect };
}

export function conditionsReportSources(scope: 'release' | 'local' | 'rockies' | 'hosted' = 'hosted',
    due: Selection['due'] = () => true,
    environment: NodeJS.ProcessEnv = process.env,
    inspect?: InspectPage,
) {
    const hosted = scope === 'hosted' || scope === 'release';
    const rockiesPilot = scope === 'rockies';
    const included = (area: { areaId: string }) => scope === 'local' || !isLinkOnlyReport(area);
    const louise = resort(lakeLouiseBase.areaId, 'Lake Louise', () => fetchLakeLouiseReport());
    const rockies = skiBig3Areas.filter(area => rockiesPilot || area.areaId === 'banff-sunshine')
        .map(area => resort(area.areaId, 'SkiBig3', () => fetchSkiBig3Report(area)));
    const fetchSector = sharedSectorReports(inspect);
    const operators = operatorSnowAreas.filter(area => included(area) && !('suspended' in area)
        && (!hosted || !hostedOperatorSuspensions.has(area.areaId)));
    const areas = rockiesPilot ? [
        louise, ...rockies,
    ] : [
        ...pilotAreas.map((area): ReportTarget => ({
            areaId: area.areaId, provider: { name: 'Open Data Hub', kind: area.sourceId ? 'resort' : 'observations' },
            fetch: (previous, record) => fetchOpenDataHubReport(area, previous, console.warn, record,
                Boolean(area.sourceId && due(pollSchedule('Open Data Hub', 'resort'), area.areaId)), due('Open Data Hub', area.areaId)),
        })),
        louise, ...rockies, ...associationSources(),
        resort(bachelorId, 'Mt. Bachelor', fetchBachelorReport),
        ...chamonixAreas.map(area => resort(area.areaId, 'Chamonix', () => fetchChamonixReport(area, operatorSettings(area.areaId)[1]))),
        { areaId: fernieId, provider: { name: 'Fernie', kind: 'resort' as const, shared: true },
            fetch: (previous: ResortReport | undefined, record: (parts: TerrainPolls) => void) =>
                fetchFernieReport(...operatorSettings(fernieId), previous, record, {
                    summary: due('Fernie', fernieId), terrain: due(pollSchedule('Fernie', 'terrain'), fernieId),
                }) },
        ...(hosted ? [] : vailAreas).map((area): ReportTarget => ({
            areaId: area.areaId, provider: { name: 'Vail Resorts', kind: 'observations' },
            fetch: (previous, record) => fetchVailReport(area, previous, record, ...operatorSettings(area.areaId), {
                snow: due('Vail Resorts', area.areaId), terrain: due(pollSchedule('Vail Resorts', 'terrain'), area.areaId),
            }),
        })),
        ...reportPalAreas.map((area): ReportTarget => ({
            areaId: area.areaId, provider: { name: 'Report Pal', kind: area.clock === 'feed-only' ? 'observations' : 'resort' },
            fetch: () => fetchReportPalReport(area, ...operatorSettings(area.areaId)),
        })),
        ...operators.map((area): ReportTarget => 'sector' in area ? {
            areaId: area.areaId, provider: { name: '4 Vallées', kind: 'resort', shared: true },
            fetch: () => fetchSector(area, ...operatorSettings(area.areaId)),
        } : {
            areaId: area.areaId, provider: { name: 'Operator pages', kind: 'snowOnly' in area ? 'observations' : 'resort' },
            fetch: () => fetchOperatorSnowReport(area, ...operatorSettings(area.areaId), inspect),
        }),
    ];
    const regions = hosted ? [] : regionalAreas.filter(included);
    const partnerIds = hosted && environment.SKI_MOUNTAIN_NEWS_AREAS?.trim();
    const primaryReports = new Set(areas.filter(({ provider }) => provider.kind === 'resort' || provider.kind === 'association').map(area => area.areaId));
    const regionalReports = rockiesPilot ? [] : [
        ...regions.length ? [regionalGroup(regionalProvider, regions, collectRegionalReports)] : [],
        ...partnerIds ? [partnerGroup(regionalAreas.filter(area => included(area) && !primaryReports.has(area.areaId)),
            partnerIds, environment.SKI_MOUNTAIN_NEWS_API_KEY)] : [],
        regionalGroup(japanProvider, japanAreas, collectJapanReports),
    ];
    const regionalIds = regionalReports.flatMap(group => group.areas.map(area => area.areaId));
    if (new Set(regionalIds).size !== regionalIds.length) throw Error('Overlapping regional ski report sources');
    // A station can add snow to a daily report, but must never replace it.
    const primary = new Set([...areas.map(area => area.areaId), ...regionalIds]);
    // All consumers of this source share one batch within a collection.
    let batch: ReturnType<typeof fetchStationBatch> | undefined;
    const stationFor = async (areaId: typeof snotelAreas[number]['areaId']) => {
        const stations = await (batch ??= fetchStationBatch(snotelAreas));
        return stations.get(areaId)!();
    };
    const supplemental = new Map<string, typeof snotelAreas[number]>();
    if (!rockiesPilot) {
        for (const area of snotelAreas) {
            if (primary.has(area.areaId)) supplemental.set(area.areaId, area);
            else areas.push({ areaId: area.areaId, provider: snotelProvider, fetch: () => stationFor(area.areaId) });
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
            return stationFor(station.areaId);
        },
    } : undefined;
    return { areas, regionalReports, stationReports };
}
