import { isLinkOnlyReport } from './skiConditionsScope.ts';

type Source = { name: string; url: string; exportable: boolean; license?: string };
type Observation = { source?: Source; retrievedAt?: string; observedAt?: string };
const snowFields = ['baseCm', 'snowfallCm', 'snowfallHours', 'snowfallOn', 'snowReportedAt',
    'snowReportedOn', 'snowLocation', 'snowfallLocation'] as const;
type Report = { areaId: string; source: Source } & Partial<Record<typeof snowFields[number], unknown>>;
type Observations<Terrain, Reading> = { terrain?: Terrain; snowByLocation?: Reading[] };

export function isPersonalProvider(name?: string) {
    return name === 'OnTheSnow' || name === 'Vail Resorts';
}

// A regional bulletin, terrain and independent snow stations can share one v1 row.
// Rebuild the fallback from named independent evidence. Never transfer its operator's clock.
export function hostedReport<Row extends Report, Terrain extends Observation, Reading extends Observation>(
    row: Row & Observations<Terrain, Reading>,
) {
    if (isLinkOnlyReport(row)) return;
    const terrain = isPersonalProvider(row.terrain?.source?.name) ? undefined : row.terrain;
    const readings = row.snowByLocation?.filter(reading => !isPersonalProvider(reading.source?.name));
    if (isPersonalProvider(row.source.name)) {
        const stations = readings?.filter(reading =>
            reading.source?.name === 'USDA NRCS SNOTEL' && reading.observedAt && reading.retrievedAt);
        if (terrain?.source && terrain.retrievedAt) return {
            areaId: row.areaId, status: 'unknown' as const, retrievedAt: terrain.retrievedAt, source: terrain.source, terrain,
            snowByLocation: stations?.length ? stations : undefined,
        };
        const station = stations?.[0];
        if (station?.source && station.retrievedAt) return {
            areaId: row.areaId, status: 'unknown' as const, retrievedAt: station.retrievedAt,
            source: station.source, reportedAt: station.observedAt, snowReportedAt: station.observedAt, snowByLocation: stations,
        };
        return;
    }
    if (readings?.length === row.snowByLocation?.length && terrain === row.terrain) return row;
    const clean = { ...row, terrain, snowByLocation: readings?.length ? readings : undefined };
    if (readings?.length !== row.snowByLocation?.length) {
        for (const key of snowFields) delete clean[key];
    }
    return clean;
}

export function hostedRows<Row extends Report, Terrain extends Observation, Reading extends Observation>(
    rows: (Row & Observations<Terrain, Reading>)[],
) {
    return rows.flatMap(row => hostedReport(row) ?? []);
}
