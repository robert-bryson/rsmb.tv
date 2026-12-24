import { z } from 'zod';
import { reportAgeLabel } from '../../../src/features/ski-status/conditions.ts';
import { localSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, sha256, skiId } from '../../../src/features/ski-status/schemas.ts';
import { nordicEvidence } from './conditions-diagnostics.ts';
import { digest } from './conditions-publication.ts';
import { priorityIds, sampleAgeMs } from './coverage-registry.ts';
import { compareProviders, providerFamily } from './provider-dependency.ts';
import { datedDecision as dated, replayInputs, type ReplayResult } from './operator-replay.ts';

const minute = 60_000;
const candidatePoint = dated.extend({
    family: z.string(), checkedAt: isoTime, receivedAt: isoTime.optional(), liftObservedAt: isoTime.optional(),
    withdrawal: z.boolean().optional(),
    liftAsOf: isoTime.optional(), recentOpen: z.int().nonnegative().optional(),
    held: z.int().nonnegative().optional(), scheduled: z.int().nonnegative().optional(),
    serviceTimes: z.array(z.object({ status: z.enum(['scheduled', 'on-hold']), at: isoTime })).max(500).optional(),
    conflict: z.boolean().optional(), poll: z.string(), freshness: z.string(), failure: z.string().optional(), terrainFailure: z.string().optional(),
});
const point = dated.extend({
    areaId: skiId, receivedAt: isoTime.optional(), nordic: nordicEvidence.optional(), family: z.string().optional(),
    origin: z.enum(['operator', 'platform', 'association', 'regional', 'unknown']).optional(),
    candidate: candidatePoint.optional(), inputs: replayInputs.optional(),
    alternate: dated.extend({ family: z.string(), retrievedAt: isoTime }).optional(),
    freshness: z.enum(['current', 'stale', 'undated', 'missing', 'inconclusive', 'unconfigured']).optional(),
    provider: z.string().optional(), asOf: isoTime.optional(), liftObservedAt: isoTime.optional(), recentOpen: z.int().nonnegative().optional(),
    held: z.int().nonnegative().optional(), heldAt: isoTime.optional(),
    conflict: z.boolean().optional(), poll: z.string().optional(), failure: z.string().optional(),
});
export const record = z.object({
    operatorAreas: z.array(skiId).optional(), operatorRevision: sha256.optional(), catalogRevision: sha256.optional(),
    recoveredAreas: z.array(skiId).optional(),
    operatorPolls: z.array(candidatePoint.extend({ areaId: skiId })).optional(),
    traffic: z.record(z.string(), z.object({ requests: z.int().nonnegative(), bytes: z.int().nonnegative(), failed: z.int().nonnegative() })).optional(),
    scope: z.enum(['hosted', 'local', 'rockies']).optional(), shared: z.boolean().optional(),
    hostedConfigured: z.int().min(0).max(priorityIds.length).optional(),
    scheduledAt: z.number().optional(), startedAt: isoTime, checkedAt: isoTime.optional(), publishedAt: isoTime.optional(), elapsedMs: z.number().nonnegative(),
    reportsReadyMs: z.number().nonnegative().optional(), changes: z.number().nonnegative().optional(), requests: z.object({
        requests: z.int(), units: z.int(), bytes: z.int(), failed: z.int(), denied: z.int(), limited: z.int(), deferred: z.int(),
    }), priority: z.array(point).optional(), catalog: z.array(point).optional(),
});
export type Tick = z.infer<typeof record>;
type Collection = { configuration?: string; scheduledAt?: number; checkedAt: string; shared?: boolean };
export type Point = z.infer<typeof point> & { retrievedAt: string; collection: Collection; replay?: ReplayResult | 'failed' };
export type Sample = { instant: number; collection: Collection; points: Map<string, Point> };

export function configuration(tick: Tick) {
    if (!tick.operatorAreas?.length) return;
    const value = { roster: [...tick.operatorAreas].sort(), operatorRevision: tick.operatorRevision, catalogRevision: tick.catalogRevision };
    return { key: digest(Buffer.from(JSON.stringify(value))), value };
}

export function atCutoff(row: Point | undefined, instant: number) {
    if (!row) return { state: 'gap' as const, status: undefined, family: undefined, backup: undefined, disagreement: undefined };
    const age = reportAgeLabel(row, instant);
    const status = age ? 'unknown' : row.status;
    const state = status !== 'unknown' ? 'current' : row.poll === 'rejected' ? 'failed'
        : row.freshness === 'unconfigured' || row.freshness === 'missing' ? row.freshness
        : age === 'stale' ? 'stale' : age ? 'undated' : 'inconclusive';
    const family = row.origin === 'unknown' ? 'Unknown' : providerFamily(row.family ?? row.provider);
    return { state, status, family, ...compareProviders(row.areaId, family, status, row.conflict ? undefined : row.alternate, instant) };
}

export function recentLiftTime(timestamp: string | undefined, instant: number, zone: string) {
    if (!timestamp) return false;
    const time = Date.parse(timestamp);
    return time <= instant && instant - time <= 60 * minute && localSkiDate(time, zone) === localSkiDate(instant, zone);
}

export function totalTraffic(ticks: Tick[]) {
    const traffic: NonNullable<Tick['traffic']> = Object.create(null);
    for (const tick of ticks) {
        for (const [name, usage] of Object.entries(tick.traffic ?? {})) {
            const target = traffic[name] ??= { requests: 0, bytes: 0, failed: 0 };
            target.requests += usage.requests;
            target.bytes += usage.bytes;
            target.failed += usage.failed;
        }
    }
    return traffic;
}

function latestIndex(samples: Sample[], instant: number) {
    let start = 0;
    let end = samples.length;
    while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (samples[middle].instant <= instant) start = middle + 1;
        else end = middle;
    }
    return start - 1;
}

export function sampleAt(samples: Sample[], instant: number) {
    const sample = samples[latestIndex(samples, instant)];
    return sample && instant - sample.instant <= sampleAgeMs ? sample : undefined;
}

// The private check can finish after the publisher. Keep both sides of the
// comparison on the same tick, even when the final check missed the cutoff.
export function readyPair(samples: Sample[], areaId: string, instant: number) {
    const last = latestIndex(samples, instant);
    let missing: Point | undefined;
    for (let i = last; i >= 0; i--) {
        const sample = samples[i];
        if (instant - sample.instant > sampleAgeMs || sample.collection.configuration !== samples[last].collection.configuration) break;
        const row = sample.points.get(areaId);
        if (!row?.candidate) continue;
        const checked = Date.parse(row.candidate.checkedAt);
        if (checked > instant || instant - checked > sampleAgeMs) continue;
        if (row.candidate.freshness !== 'missing' && row.candidate.receivedAt) return row;
        missing ??= row;
    }
    return missing;
}

export function publishedSamples(ticks: Tick[]) {
    const scopes = new Set(ticks.map(row => row.scope ?? (row.hostedConfigured === undefined ? 'local' : 'hosted')));
    if (scopes.size > 1) throw Error('Mixed trial scopes');
    const scope = scopes.values().next().value;
    const sampled: Sample[] = [];
    for (const tick of ticks) {
        const { priority, checkedAt, publishedAt } = tick;
        if (!priority || !checkedAt || !publishedAt) continue;
        // A forecast publication can follow an already visible operating report.
        const ready = tick.reportsReadyMs === undefined ? Date.parse(publishedAt) : Date.parse(tick.startedAt) + tick.reportsReadyMs;
        const collection = { configuration: configuration(tick)?.key, scheduledAt: tick.scheduledAt, checkedAt, shared: tick.shared };
        sampled.push({ instant: Math.max(Date.parse(checkedAt), ready), collection,
            points: new Map([...(tick.catalog ?? []), ...priority].map(row =>
                [row.areaId, { ...row, collection, retrievedAt: row.receivedAt ?? checkedAt }])) });
    }
    sampled.sort((a, b) => a.instant - b.instant);
    return { sampled, scope };
}
