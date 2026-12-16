import { isSkiingStatus, reportAgeLabel, skiDayStatus, type ResortReport, type ResortStatus } from '../../../src/features/ski-status/conditions.ts';
import type { AreaDiagnostics } from './conditions-diagnostics.ts';
import { reportOrigin } from '../../../shared/skiReportOrigin.ts';

// Providers that redistribute the same upstream reports fail together. A generic
// adapter, in contrast, serves unrelated resort websites.
export function providerFamily(adapter?: string, source?: string) {
    const name = adapter === 'Operator pages' ? source : adapter ?? source;
    if (name === 'OnTheSnow' || name === 'Mountain News') return 'Mountain News';
    if (name === 'Ski NH' || name === 'SnoCountry') return 'SnoCountry';
    return name ?? 'Unknown';
}

export function sourceProvenance(areaId: string, adapter?: string, publisher?: string) {
    const source = reportOrigin(areaId, adapter ?? publisher ?? '');
    if (publisher !== undefined && publisher !== source.publisher) return { origin: 'unknown' as const, family: 'Unknown' };
    return { origin: source.kind, family: providerFamily(source.adapter, source.publisher) };
}

// Legacy journals and restored v1 snapshots identify the publisher, not the adapter.
// A terrain-only row has no operating authority, but still belongs to its own reader.
export function observationProvider({ areaId, source }: ResortReport) {
    const origin = reportOrigin(areaId, source.name);
    if (origin.publisher === source.name) return origin.adapter;
    if (source.name === 'Dolomiti Superski / Open Data Hub') return 'Open Data Hub';
    if (areaId === 'castle-mountain-resort' && source.name === 'Castle Mountain Resort') return 'Operator pages';
    if (areaId === 'mammoth-mountain' && source.name === 'Mammoth Mountain') return 'Report Pal';
    if (areaId === 'mt-norquay' && source.name === 'Mt. Norquay') return 'SkiBig3';
    return source.name;
}

export function sourceObservation(observations: Record<string, ResortReport>, provider: string, id: string) {
    const stored = observations[provider + '/' + id];
    if (stored) return stored.areaId === id && observationProvider(stored) === provider ? stored : undefined;
    const legacy = observations['direct/' + id];
    if (legacy?.areaId === id && observationProvider(legacy) === provider) return legacy;
}

type Alternate = Pick<ResortReport, 'reportedAt' | 'reportedOn' | 'validThrough' | 'retrievedAt' | 'freshHours'> &
    { family: string; status: ResortStatus };

export function alternateReport(id: string, diagnostics: AreaDiagnostics | undefined, observations: Record<string, ResortReport>, now: number) {
    const poll = diagnostics?.regional ?? diagnostics?.operator;
    if (!poll || poll.sameClockConflict) return;
    const row = sourceObservation(observations, poll.provider, id);
    const status = skiDayStatus(row, now);
    if (!row || status === 'unknown') return;
    const { reportedAt, reportedOn, validThrough, retrievedAt, freshHours } = row;
    return { family: sourceProvenance(id, poll.provider, row.source.name).family, status, reportedAt, reportedOn, validThrough, retrievedAt, freshHours };
}

export function independent(family: string, other: string) {
    return family !== 'Unknown' && other !== 'Unknown' && family !== other;
}

type Comparison = { backup?: string; disagreement?: Pick<Alternate, 'family' | 'status'> };

export function compareProviders(areaId: string, family: string, status: ResortStatus, other: Alternate | undefined, now: number): Comparison {
    if (!other || status === 'unknown' || other.status === 'unknown' || reportAgeLabel({ areaId, ...other }, now)) return {};
    const alternate = providerFamily(other.family);
    if (!independent(family, alternate)) return {};
    return isSkiingStatus(status) === isSkiingStatus(other.status)
        ? { backup: alternate } : { disagreement: { family: alternate, status: other.status } };
}

type Evidence = Comparison & { status?: ResortStatus; provider?: string; family?: string };

export function dependencyReport(rows: readonly Evidence[]) {
    const counts = new Map<string, { selected: number; backed: number }>();
    let current = 0;
    let disagreements = 0;
    for (const row of rows) {
        if (!row.status || row.status === 'unknown') continue;
        current++;
        const family = providerFamily(row.family ?? row.provider);
        const count = counts.get(family) ?? { selected: 0, backed: 0 };
        count.selected++;
        if (row.disagreement) disagreements++;
        else if (row.backup && independent(family, providerFamily(row.backup))) count.backed++;
        counts.set(family, count);
    }
    const outages = Array.from(counts, ([family, { selected, backed }]) => ({
        family, selected, backed, exposed: selected - backed, remaining: current - selected + backed,
        sharePercent: Math.round(1000 * selected / current) / 10,
    })).sort((a, b) => b.exposed - a.exposed || b.selected - a.selected || a.family.localeCompare(b.family));
    return { current, disagreements, outages };
}
