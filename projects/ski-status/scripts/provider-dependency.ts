import { isSkiingStatus, reportAgeLabel, skiDayStatus, type ResortReport, type ResortStatus } from '../../../src/features/ski-status/conditions.ts';
import type { AreaDiagnostics } from './conditions-diagnostics.ts';

// Providers that redistribute the same upstream reports fail together. A generic
// adapter, in contrast, serves unrelated resort websites.
export function providerFamily(adapter?: string, source?: string) {
    const name = adapter === 'Operator pages' ? source : adapter ?? source;
    if (name === 'OnTheSnow' || name === 'Mountain News') return 'Mountain News';
    if (name === 'Ski NH' || name === 'SnoCountry') return 'SnoCountry';
    return name ?? 'Unknown';
}

type Alternate = Pick<ResortReport, 'reportedAt' | 'reportedOn' | 'validThrough' | 'retrievedAt' | 'freshHours'> &
    { family: string; status: ResortStatus };

export function alternateReport(id: string, diagnostics: AreaDiagnostics | undefined, observations: Record<string, ResortReport>, now: number) {
    const poll = diagnostics?.regional ?? diagnostics?.operator;
    if (!poll || poll.sameClockConflict) return;
    const row = observations[(diagnostics?.regional ? poll.provider : 'direct') + '/' + id];
    const status = skiDayStatus(row, now);
    if (!row || status === 'unknown') return;
    const { reportedAt, reportedOn, validThrough, retrievedAt, freshHours } = row;
    return { family: providerFamily(poll.provider, row.source.name), status, reportedAt, reportedOn, validThrough, retrievedAt, freshHours };
}

export function independentBackup(areaId: string, family: string, status: ResortStatus, other: Alternate | undefined, now: number) {
    if (!other || family === 'Unknown' || other.family === 'Unknown' || family === other.family ||
        status === 'unknown' || other.status === 'unknown' || isSkiingStatus(status) !== isSkiingStatus(other.status) ||
        reportAgeLabel({ areaId, ...other }, now)) return;
    return other.family;
}

type Evidence = { status?: ResortStatus; provider?: string; family?: string; backup?: string };

export function dependencyReport(rows: readonly Evidence[]) {
    const counts = new Map<string, { selected: number; backed: number }>();
    let current = 0;
    for (const row of rows) {
        if (!row.status || row.status === 'unknown') continue;
        current++;
        const family = providerFamily(row.family ?? row.provider);
        const count = counts.get(family) ?? { selected: 0, backed: 0 };
        count.selected++;
        if (row.backup && providerFamily(row.backup) !== family) count.backed++;
        counts.set(family, count);
    }
    const outages = Array.from(counts, ([family, { selected, backed }]) => ({
        family, selected, backed, exposed: selected - backed, remaining: current - selected + backed,
        sharePercent: Math.round(1000 * selected / current) / 10,
    })).sort((a, b) => b.exposed - a.exposed || b.selected - a.selected || a.family.localeCompare(b.family));
    return { current, outages };
}
