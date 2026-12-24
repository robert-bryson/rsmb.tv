import { skiForecastMaxRefreshAgeMinutes } from '../../../shared/skiConditionsCache.ts';
import { forecastLevel } from '../../../shared/skiConditionsScope.ts';
import { isCurrentForecast, type BaseForecast } from '../../../src/features/ski-status/conditions.ts';

export function forecastScope(points: readonly { areaId: string; location?: string }[]) {
    const expectedBaseAreas: string[] = [];
    const expectedEstimateAreas: string[] = [];
    for (const point of points) {
        const level = forecastLevel({ location: point.location ?? '' });
        (level === 'Base' ? expectedBaseAreas : expectedEstimateAreas).push(point.areaId);
    }
    return { expectedBaseAreas, expectedEstimateAreas };
}

// One coverage gate for the draft publisher and the independent hosted verifier.
export function forecastCoverage(rows: BaseForecast[], scope: {
    expectedBaseAreas: readonly string[]; expectedEstimateAreas?: readonly string[];
}, now: number, minutes = skiForecastMaxRefreshAgeMinutes) {
    const bases = new Set(scope.expectedBaseAreas);
    const estimates = new Set(scope.expectedEstimateAreas);
    const fresh = rows.filter(row => isCurrentForecast(row, now) && now - Date.parse(row.retrievedAt) <= minutes * 60_000);
    const baseForecasts = fresh.filter(row => bases.has(row.areaId) && forecastLevel(row) === 'Base').length;
    const areaEstimates = fresh.filter(row => estimates.has(row.areaId) && forecastLevel(row) === 'Area').length;
    const total = baseForecasts + areaEstimates;
    const expected = bases.size + estimates.size;
    const window = `within the ${minutes}-minute refresh window`;
    const failure = estimates.size && total * 2 <= expected ? `${total} of ${expected} expected forecasts are ${window}`
        : bases.size && baseForecasts * 2 <= bases.size ? `${baseForecasts} of ${bases.size} expected base forecasts are ${window}` : undefined;
    return { failure, totals: { forecasts: total, expectedForecasts: expected, baseForecasts, expectedBaseForecasts: bases.size,
        areaEstimates, expectedAreaEstimates: estimates.size } };
}
