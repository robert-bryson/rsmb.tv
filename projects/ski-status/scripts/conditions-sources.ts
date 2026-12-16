import { z } from 'zod';
import { reportSnapshotSchema, forecastSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { failureCode, type Poll } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';

export const pilotAreas = [
    { areaId: 'alta-badia', sourceId: 'SKI04EBE61F5AA0473F871AF0297887D6C2', dssRegionId: '3', location: 'Corvara base', latitude: 46.5547, longitude: 11.8724 },
    { areaId: 'val-gardena-alpe-di-siusi', sourceId: 'SKI2C99CEA3DF2F458FB75E45CA39222E9D', dssRegionId: '4', location: 'Ortisei base', latitude: 46.5751, longitude: 11.6718 },
    { areaId: '3-zinnen-dolomites', sourceId: 'SKI04A713E6479A4BE4BD158019A6DA546C', dssRegionId: '7', location: 'Versciaco base', latitude: 46.7313, longitude: 12.3282 },
    { areaId: 'kronplatz', sourceId: 'SKI8660FA0AAEF54865A7109BAB46AE6C23', dssRegionId: '2', location: 'Costa lift base', latitude: 46.722993, longitude: 11.963306 },
    // These regions have a named terrain inventory and no verified region-wide snow report.
    { areaId: 'cortina-d-ampezzo', sourceId: null, dssRegionId: '1', location: 'Lacedel lift base', latitude: 46.535193, longitude: 12.120962 },
    { areaId: 'val-di-fassa-carezza', sourceId: null, dssRegionId: '5', location: 'Pala del Gheiger lift base', latitude: 46.439832, longitude: 11.733992 },
    { areaId: 'arabba-marmolada', sourceId: null, dssRegionId: '6', location: 'Portados lift base', latitude: 46.495386, longitude: 11.873486 },
    { areaId: 'val-di-fiemme-obereggen', sourceId: null, dssRegionId: '8', location: 'Campanil lift base', latitude: 46.349427, longitude: 11.543301 },
    { areaId: 'san-martino-rolle-pass', sourceId: null, dssRegionId: '9', location: 'San Martino lift base', latitude: 46.268215, longitude: 11.77864 },
    { areaId: 'rio-pusteria-bressanone', sourceId: null, dssRegionId: '10', location: 'Gaisjoch lift base', latitude: 46.834927, longitude: 11.669231 },
    { areaId: 'alpe-lusia-san-pellegrino', sourceId: null, dssRegionId: '11', location: 'Piavac lift base', latitude: 46.35609, longitude: 11.68515 },
    { areaId: 'civetta', sourceId: null, dssRegionId: '12', location: 'Civetta terrain point', latitude: 46.407545, longitude: 12.075271 },
] as const;

type PilotArea = typeof pilotAreas[number];
export type ForecastPoint = {
    areaId: string; location: string; latitude: number; longitude: number; timeZone?: string; elevationM?: number;
};
const openDataHubLicense = 'https://databrowser.opendatahub.com/dataset-overview/f15d894a-b77f-43cf-a802-e1590fc38068';
const openDataHubHeaders = { referer: 'https://rsmb.tv/projects/ski-status/map' };
const publicDomain = 'https://creativecommons.org/publicdomain/zero/1.0/';
const openMeteoLicense = 'https://creativecommons.org/licenses/by/4.0/';
const maxJsonBytes = 4 * 1024 * 1024;
const isoDate = z.iso.date();
const sourceTime = z.iso.datetime({ local: true, offset: true });
const amount = z.number().nonnegative();
const observation = z.object({
    LastUpdate: z.string(), Shortname: z.string().nullable(), SnowHeight: z.string().nullable(),
    newSnowHeight: z.string().nullable(), LastSnowDate: z.string().nullable(), Source: z.string(),
});
const hubReports = z.object({ Items: z.array(z.object({
    RID: z.string(), LastUpdate: z.string(), Measuringpoints: z.array(observation).nullish(),
    openskilift: z.string().nullable(), totalskilift: z.string().nullable(),
    openskislopes: z.string().nullable(), totalskislopes: z.string().nullable(),
})) });
const dssTerrain = z.object({
    TotalResults: z.int().positive(),
    TotalPages: z.literal(1),
    Items: z.array(z.object({
        Id: z.string(), Source: z.literal('dss'), Shortname: z.string().nullish(), 'Detail.en.Title': z.string().nullish(),
        'Mapping.dss.regionId': z.string(), LastChange: isoTime, IsOpen: z.boolean().nullable(),
        LicenseInfo: z.object({ License: z.literal('CC0'), ClosedData: z.literal(false) }),
        TagIds: z.array(z.string()),
    })),
}).refine(({ TotalResults, Items }) => TotalResults === Items.length, 'Incomplete Dolomiti Superski response');
const meteoForecast = z.object({
    utc_offset_seconds: z.literal(0), elevation: z.number(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
    hourly_units: z.object({
        temperature_2m: z.string().nullish(), precipitation_probability: z.string().nullish(), snowfall: z.string().nullish(),
        wind_speed_10m: z.string().nullish(), wind_gusts_10m: z.string().nullish(),
        freezing_level_height: z.string().nullish(),
    }),
    hourly: z.object({
        time: z.array(z.iso.datetime({ local: true, precision: -1 }).refine(value => !value.endsWith('Z'))),
        temperature_2m: z.array(z.number().nullable()).optional(), precipitation_probability: z.array(amount.max(100).nullable()).optional(),
        snowfall: z.array(amount.nullable()).optional(),
        wind_speed_10m: z.array(amount.nullable()).optional(),
        wind_gusts_10m: z.array(amount.nullable()).optional(),
        freezing_level_height: z.array(z.number().nullable()).optional(),
    }).refine(({ time, ...series }) =>
        Object.values(series).every(values => !values || values.length === time.length),
    'Open-Meteo hourly values must match the time series'),
});

async function fetchJson(url: URL, headers: Record<string, string> = {}) {
    return withConditionsResponse(url, { accept: 'application/json', ...headers }, async response =>
        decodeConditionsJson(await readConditionsBytes(response, maxJsonBytes, url.hostname)));
}

function numberOrUnknown(value?: string | null) {
    const clean = value?.trim();
    if (clean && /^\d+(?:\.\d+)?$/.test(clean)) return amount.safeParse(Number(clean)).data;
}

function sourceDate(value?: string | null) {
    if (!value || value.startsWith('0001-')) return;
    if (isoDate.safeParse(value).success) return value;
    if (!sourceTime.safeParse(value).success) return;
    if (!isoTime.safeParse(value).success) return value.slice(0, 10);
    const instant = Date.parse(value);
    if (Number.isFinite(instant)) return localSkiDate(instant, 'Europe/Rome');
}

function openCounts(open: string | null, total: string | null) {
    const counts = { open: numberOrUnknown(open), total: numberOrUnknown(total) };
    return counts.open !== undefined || counts.total !== undefined ? counts : undefined;
}

export function openDataHubReport(payload: unknown, area: PilotArea, url: string, retrievedAt: string) {
    const { Items } = hubReports.parse(payload);
    const matches = Items.filter(entry => entry.RID === area.sourceId);
    if (!matches.length) throw Error(`Open Data Hub omitted ${area.areaId}`);
    if (matches.length > 1) throw Error(`Open Data Hub returned duplicate reports for ${area.areaId}`);
    const [item] = matches;
    const reportedOn = sourceDate(item.LastUpdate);
    const reportedAt = reportedOn && isoTime.safeParse(item.LastUpdate).data;
    const lifts = openCounts(item.openskilift, item.totalskilift);
    const trails = openCounts(item.openskislopes, item.totalskislopes);
    const base = item.Measuringpoints?.flatMap(point => {
        if (point.Source !== 'lts' || point.Shortname !== 'Talstation') return [];
        const snowReportedOn = sourceDate(point.LastUpdate);
        if (!snowReportedOn) return [];
        const baseCm = numberOrUnknown(point.SnowHeight);
        const snowfallOn = sourceDate(point.LastSnowDate);
        const snowfallCm = snowfallOn ? numberOrUnknown(point.newSnowHeight) : undefined;
        if (baseCm === undefined && snowfallCm === undefined) return [];
        return [{ time: point.LastUpdate, baseCm, snowfallCm, snowfallOn: snowfallCm === undefined ? undefined : snowfallOn, snowReportedOn }];
    }).sort((first, second) => second.time.localeCompare(first.time))[0];
    if (!lifts && !trails && !base) throw Error(`Open Data Hub returned no measurements for ${area.areaId}`);

    let status: 'open' | 'limited' | 'unknown' = 'unknown';
    if (lifts?.open && trails?.open && lifts.total !== undefined && trails.total !== undefined) {
        status = lifts.open === lifts.total && trails.open === trails.total ? 'open' : 'limited';
    }
    const { reports: [report] } = reportSnapshotSchema.parse({
        version: 1, generatedAt: retrievedAt,
        reports: [{
            areaId: area.areaId, source: { name: 'Open Data Hub / LTS', url, license: openDataHubLicense, exportable: true },
            retrievedAt, reportedAt, reportedOn, status, lifts, trails, baseCm: base?.baseCm,
            snowfallCm: base?.snowfallCm, snowfallOn: base?.snowfallOn,
            snowReportedOn: base?.snowReportedOn, snowLocation: base && 'Lower station',
        }],
    });
    return report;
}

export function dolomitiTerrainReport(payload: unknown, regionId: string, url: string, retrievedAt: string) {
    const { Items } = dssTerrain.parse(payload);
    const items: NonNullable<ResortReport['terrain']>['items'] = [];
    const ids = new Set<string>();
    for (const { Id, 'Mapping.dss.regionId': region, Shortname, 'Detail.en.Title': title, LastChange, IsOpen, TagIds } of Items) {
        if (region !== regionId || ids.has(Id) || Date.parse(LastChange) > Date.parse(retrievedAt)) {
            throw Error(`Invalid or duplicate Dolomiti Superski record ${Id}`);
        }
        ids.add(Id);
        if (TagIds.includes('skibus') || TagIds.includes('train')) continue;
        const kind = Id.startsWith('urn:odhactivitypoi:dss:lift:') ? 'lift'
            : Id.startsWith('urn:odhactivitypoi:dss:slope:') && TagIds.includes('alpine skiing') ? 'trail' : undefined;
        const name = title?.trim() || Shortname?.trim();
        if (!kind || !name) continue;
        items.push({ id: Id, kind, name, status: IsOpen === null ? 'unknown' : IsOpen ? 'open' : 'closed', updatedAt: LastChange });
    }
    if (!items.length) throw Error('No Dolomiti Superski lift or trail records');
    return {
        retrievedAt,
        items: items.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)),
        source: { name: 'Dolomiti Superski / Open Data Hub', url, license: publicDomain, exportable: true },
    };
}

export type TerrainPolls = {
    summary?: Poll; snow?: Poll; terrain: Poll;
    summaryFailure?: string; terrainFailure?: string; snowFailure?: string;
};

export async function fetchOpenDataHubReport(
    area: PilotArea, previous?: ResortReport, warn = console.warn, record?: (polls: TerrainPolls) => void,
): Promise<ResortReport> {
    const url = new URL('https://tourism.api.opendatahub.com/v1/Weather/SnowReport');
    if (area.sourceId) url.search = new URLSearchParams({ lang: 'de', skiareaid: area.sourceId, pagesize: '5' }).toString();
    const details = new URL('https://tourism.api.opendatahub.com/v1/ODHActivityPoi');
    details.search = new URLSearchParams({
        source: 'dss', pagesize: '500', rawfilter: `eq(Mapping.dss.regionId,'${area.dssRegionId}')`,
        fields: 'Id,Source,Shortname,Detail.en.Title,Mapping.dss.regionId,LastChange,IsOpen,LicenseInfo,TagIds',
    }).toString();
    const [summary, inventory] = await Promise.allSettled([
        area.sourceId ? fetchJson(url, openDataHubHeaders).then(payload => openDataHubReport(payload, area, url.href, new Date().toISOString())) : undefined,
        fetchJson(details, openDataHubHeaders).then(payload => dolomitiTerrainReport(payload, area.dssRegionId, details.href, new Date().toISOString())),
    ]);
    record?.({
        summary: area.sourceId ? (summary.status === 'fulfilled' && summary.value ? 'accepted' : 'rejected') : undefined,
        terrain: inventory.status === 'fulfilled' ? 'accepted' : 'rejected',
        summaryFailure: summary.status === 'rejected' ? failureCode(summary.reason) : undefined,
        terrainFailure: inventory.status === 'rejected' ? failureCode(inventory.reason) : undefined,
    });
    if (summary.status === 'fulfilled' && summary.value) {
        if (inventory.status === 'fulfilled') return { ...summary.value, terrain: inventory.value };
        warn(`Terrain source for ${area.areaId}: ${String(inventory.reason)}`);
        return summary.value;
    }
    if (inventory.status === 'rejected') {
        if (summary.status === 'fulfilled') throw inventory.reason;
        throw Error(`Open Data Hub reports failed: ${String(summary.reason)}; ${String(inventory.reason)}`);
    }
    if (summary.status === 'rejected') warn(`Resort report for ${area.areaId}: ${String(summary.reason)}`);
    const { source, retrievedAt } = inventory.value;
    return {
        ...previous ?? { areaId: area.areaId, source, retrievedAt, status: 'unknown' },
        terrain: inventory.value,
    };
}

const hour = 3_600_000;
type MeteoHours = z.infer<typeof meteoForecast>['hourly'];

function completeHours(values: (number | null)[] | undefined, from: number, until: number) {
    const slice = values?.slice(from, until);
    return slice?.length === until - from && slice.every(value => value !== null) ? slice : undefined;
}

function summarizeHours(hourly: MeteoHours, start: number, end: number) {
    const maximum = (series: (number | null)[] | undefined, from: number, until: number) => {
        const values = completeHours(series, from, until);
        return values && Math.max(...values);
    };
    // The provider labels hourly accumulations, probabilities and gust maxima with the interval's end.
    const snow = completeHours(hourly.snowfall, start + 1, end + 1);
    return {
        snowfallCm: snow?.reduce((sum, value) => sum + value, 0),
        precipitationPct: maximum(hourly.precipitation_probability, start + 1, end + 1),
        maxWindKph: maximum(hourly.wind_speed_10m, start, end),
        maxGustKph: maximum(hourly.wind_gusts_10m, start + 1, end + 1),
        maxFreezingLevelM: maximum(hourly.freezing_level_height, start, end),
    };
}

function forecastDays(hourly: MeteoHours, times: number[], start: number, timeZone: string) {
    const days = [];
    let from = start;
    let date = localSkiDate(times[start], timeZone);
    for (let end = start + 1; end < times.length && times[end] === times[end - 1] + hour; end++) {
        const nextDate = localSkiDate(times[end], timeZone);
        if (nextDate === date) continue;
        // A local midnight between GMT hours cannot bound a complete hourly total.
        if (localSkiDate(times[end] - 1, timeZone) === nextDate) break;
        const temperatures = completeHours(hourly.temperature_2m, from, end);
        days.push({
            date, hours: end - from,
            lowC: temperatures && Math.min(...temperatures),
            highC: temperatures && Math.max(...temperatures),
            ...summarizeHours(hourly, from, end),
        });
        if (days.length === 5) break;
        from = end;
        date = nextDate;
    }
    return days.length ? days : undefined;
}

export function openMeteoForecast(payload: unknown, area: ForecastPoint, url: string, retrievedAt: string) {
    const { hourly: values, hourly_units: units, elevation, latitude, longitude } = meteoForecast.parse(payload);
    // Open-Meteo returns the selected model cell. Allow coarse grids and longitude wrap near the antimeridian.
    const longitudeOffset = ((longitude - area.longitude + 540) % 360) - 180;
    const distanceDegrees = Math.hypot(latitude - area.latitude, longitudeOffset * Math.cos(area.latitude * Math.PI / 180));
    if (distanceDegrees > 0.35) throw Error(`Open-Meteo returned a different forecast location for ${area.areaId}`);
    if (area.elevationM !== undefined && Math.abs(elevation - area.elevationM) > 1) {
        throw Error(`Open-Meteo returned a different forecast elevation for ${area.areaId}`);
    }
    const hourly = {
        ...values,
        temperature_2m: units.temperature_2m === '°C' ? values.temperature_2m : undefined,
        precipitation_probability: units.precipitation_probability === '%' ? values.precipitation_probability : undefined,
        snowfall: units.snowfall === 'cm' ? values.snowfall : undefined,
        wind_speed_10m: units.wind_speed_10m === 'km/h' ? values.wind_speed_10m : undefined,
        wind_gusts_10m: units.wind_gusts_10m === 'km/h' ? values.wind_gusts_10m : undefined,
        freezing_level_height: units.freezing_level_height === 'm' ? values.freezing_level_height : undefined,
    };
    const times = hourly.time.map(value => Date.parse(`${value}Z`));
    const start = times.findIndex(value => value >= Date.parse(retrievedAt));
    const end = start + 24;
    if (start < 0 || end >= times.length || times.slice(start, end + 1).some((value, index) => value !== times[start] + index * hour)) {
        throw Error(`Open-Meteo lacks 24 consecutive hours for ${area.areaId}`);
    }
    const { forecasts: [forecast] } = forecastSnapshotSchema.parse({
        version: 1, generatedAt: retrievedAt,
        forecasts: [{
            areaId: area.areaId, source: { name: 'Open-Meteo', url, license: openMeteoLicense, exportable: true },
            retrievedAt, startsAt: new Date(times[start]).toISOString(), endsAt: new Date(times[end]).toISOString(),
            location: area.location, elevationM: elevation, temperatureC: hourly.temperature_2m?.[start] ?? undefined,
            ...summarizeHours(hourly, start, end),
            days: area.timeZone ? forecastDays(hourly, times, start, area.timeZone) : undefined,
        }],
    });
    return forecast;
}

function openMeteoUrl(areas: readonly ForecastPoint[]) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
        latitude: areas.map(area => area.latitude).join(','), longitude: areas.map(area => area.longitude).join(','),
        timezone: 'GMT', forecast_days: '6',
        hourly: 'temperature_2m,snowfall,precipitation_probability,wind_speed_10m,wind_gusts_10m,freezing_level_height',
    }).toString();
    if (areas.every(area => area.elevationM !== undefined)) url.searchParams.set('elevation', areas.map(area => area.elevationM).join(','));
    return url;
}

export async function fetchOpenMeteoForecast(area: ForecastPoint) {
    const url = openMeteoUrl([area]);
    return openMeteoForecast(await fetchJson(url), area, url.href, new Date().toISOString());
}

async function fetchForecastBatch(areas: readonly ForecastPoint[]) {
    if (areas.length === 1) return Promise.allSettled([fetchOpenMeteoForecast(areas[0])]);
    try {
        const data: unknown = await fetchJson(openMeteoUrl(areas));
        if (!Array.isArray(data) || data.length !== areas.length) throw Error('Open-Meteo omitted forecast locations');
        const retrievedAt = new Date().toISOString();
        return Promise.allSettled(areas.map(async (area, index) =>
            openMeteoForecast(data[index], area, openMeteoUrl([area]).href, retrievedAt)));
    } catch (reason) {
        return areas.map((): PromiseRejectedResult => ({ status: 'rejected', reason }));
    }
}

export async function fetchOpenMeteoForecasts(areas: readonly ForecastPoint[]) {
    const batchSize = 25;
    const batches = [];
    for (let start = 0; start < areas.length;) {
        // An elevation list must cover every point in a request.
        const hasElevation = areas[start].elevationM !== undefined;
        const limit = Math.min(start + batchSize, areas.length);
        let end = start + 1;
        while (end < limit && (areas[end].elevationM !== undefined) === hasElevation) end++;
        batches.push(fetchForecastBatch(areas.slice(start, end)));
        start = end;
    }
    return (await Promise.all(batches)).flat();
}
