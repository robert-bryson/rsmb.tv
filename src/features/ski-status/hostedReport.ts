import { isLinkOnlyReport } from '../../../shared/skiConditionsScope';
import type { ResortReport } from './conditions';

function personal(source?: ResortReport['source']) {
    return source?.name === 'OnTheSnow' || source?.name === 'Vail Resorts';
}

// A regional bulletin, terrain and independent snow stations can share one v1 row.
// Rebuild the fallback from named independent evidence. Never transfer its operator's clock.
export function hostedReport(row: ResortReport): ResortReport | undefined {
    if (isLinkOnlyReport(row)) return;
    const terrain = personal(row.terrain?.source) ? undefined : row.terrain;
    const readings = row.snowByLocation?.filter(reading => !personal(reading.source));
    if (personal(row.source)) {
        const stations = readings?.filter(reading => reading.source?.name === 'USDA NRCS SNOTEL');
        const station = stations?.[0];
        if (station?.observedAt && station.retrievedAt && station.source) return {
            areaId: row.areaId, status: 'unknown', retrievedAt: station.retrievedAt,
            source: station.source, reportedAt: station.observedAt, snowReportedAt: station.observedAt, snowByLocation: stations,
        };
        if (terrain?.source && terrain.retrievedAt) return {
            areaId: row.areaId, status: 'unknown', retrievedAt: terrain.retrievedAt, source: terrain.source, terrain,
        };
        return;
    }
    if (readings?.length === row.snowByLocation?.length && terrain === row.terrain) return row;
    const clean = { ...row, terrain, snowByLocation: readings?.length ? readings : undefined };
    if (readings?.length !== row.snowByLocation?.length) {
        for (const key of ['baseCm', 'snowfallCm', 'snowfallHours', 'snowfallOn', 'snowReportedAt',
            'snowReportedOn', 'snowLocation', 'snowfallLocation'] as const) delete clean[key];
    }
    return clean;
}

export function hostedRows(rows: ResortReport[]) {
    return rows.flatMap(row => hostedReport(row) ?? []);
}
