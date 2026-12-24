import { z } from 'zod';
import { reportSnapshotSchema } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsJson, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { withConditionsResponse } from './conditions-http.ts';

export const snotelProvider = { name: 'USDA NRCS SNOTEL', kind: 'station' } as const;

export const snotelAreas = [
    { areaId: 'park-city-mountain', station: '814:UT:SNTL', snowLocation: 'Thaynes Canyon SNOTEL station' },
    { areaId: 'heavenly', station: '518:CA:SNTL', snowLocation: 'Heavenly Valley SNOTEL station' },
    { areaId: 'vail-mountain', station: '842:CO:SNTL', snowLocation: 'Vail Mountain SNOTEL station' },
    { areaId: 'kirkwood-mountain-resort', station: '1067:CA:SNTL', snowLocation: 'Carson Pass SNOTEL station near Kirkwood' },
    { areaId: 'beaver-creek-resort', station: '1040:CO:SNTL', snowLocation: 'McCoy Park SNOTEL station' },
    { areaId: 'crested-butte-mountain-resort', station: '380:CO:SNTL', snowLocation: 'Butte SNOTEL station' },
    { areaId: 'big-sky-resort', station: '590:MT:SNTL', snowLocation: 'Lone Mountain SNOTEL station' },
] as const;

type SnotelArea = typeof snotelAreas[number];
const hourlyTime = z.iso.datetime({ local: true, precision: -1 });
const responseSchema = z.tuple([z.object({
    stationTriplet: z.string(),
    data: z.tuple([z.object({
        stationElement: z.object({
            elementCode: z.literal('SNWD'), durationName: z.literal('HOURLY'), ordinal: z.literal(1),
            storedUnitCode: z.literal('in'), derivedData: z.literal(false),
        }),
        values: z.array(z.object({ date: z.string(), value: z.number().nullish() })),
    })]),
})]);

export function parseSnotelReport(payload: unknown, area: SnotelArea, retrievedAt: string) {
    const [station] = responseSchema.parse(payload);
    if (station.stationTriplet !== area.station) throw Error(`Unexpected SNOTEL station for ${area.areaId}`);
    const retrievedInstant = Date.parse(retrievedAt);
    const seen = new Set<string>();
    const observations = station.data[0].values.flatMap(({ date, value }) => {
        if (value == null || value < 0) return [];
        const time = date.replace(' ', 'T');
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) || !hourlyTime.safeParse(time).success) return [];
        // NRCS reports western US SNOTEL station times in Pacific Standard Time year-round.
        const instant = Date.parse(`${time}:00-08:00`);
        if (instant > retrievedInstant) return [];
        if (seen.has(time)) throw Error(`Duplicate SNOTEL reading for ${area.station} at ${date}`);
        seen.add(time);
        return [{ instant, value }];
    });
    const latest = observations.sort((a, b) => b.instant - a.instant)[0];
    if (!latest) throw Error(`No eligible SNOTEL snow depth for ${area.station}`);
    const stationId = area.station.split(':')[0];
    const reportedAt = new Date(latest.instant).toISOString();
    const { reports: [report] } = reportSnapshotSchema.parse({
        version: 1, generatedAt: retrievedAt,
        reports: [{
            areaId: area.areaId, status: 'unknown',
            source: {
                name: snotelProvider.name, url: `https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=${stationId}`, exportable: false,
            },
            retrievedAt, reportedAt, snowReportedAt: reportedAt,
            snowByLocation: [{ location: area.snowLocation, baseCm: Math.round(latest.value * 254) / 100 }],
        }],
    });
    return report;
}

export async function fetchStationBatch(areas: readonly SnotelArea[]) {
    const url = new URL('https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data');
    const dayMs = 24 * 60 * 60 * 1000;
    const now = Date.now();
    url.search = new URLSearchParams({
        stationTriplets: areas.map(area => area.station).join(','), elements: 'SNWD', duration: 'HOURLY',
        beginDate: new Date(now - 2 * dayMs).toISOString().slice(0, 10),
        endDate: new Date(now + dayMs).toISOString().slice(0, 10),
    }).toString();
    const payload = await withConditionsResponse(url, { accept: 'application/json' }, async response =>
        decodeConditionsJson(await readConditionsBytes(response, 256 * 1024, url.hostname)));
    const rows = z.array(z.unknown()).parse(payload);
    const retrievedAt = new Date().toISOString();
    return new Map(areas.map(area => [area.areaId, () => {
        const matches = rows.filter(row => row && typeof row === 'object' && 'stationTriplet' in row && row.stationTriplet === area.station);
        if (matches.length !== 1) throw Error(`Missing or duplicate SNOTEL station for ${area.areaId}`);
        return parseSnotelReport(matches, area, retrievedAt);
    }]));
}

export async function fetchSnotelReport(area: SnotelArea) {
    return (await fetchStationBatch([area])).get(area.areaId)!();
}
