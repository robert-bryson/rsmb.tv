import { z } from 'zod';
import { dailyStatus, isSkiingStatus, reportAgeLabel, skiDayStatus, statusLabels, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import type { AreaDiagnostics } from './conditions-diagnostics.ts';
import { publishConditions } from './conditions-publication.ts';
import type { ConditionsStore } from './conditions-store.ts';
import { providerFamily, sourceObservation, sourceProvenance } from './provider-dependency.ts';
import type { Candidate } from './operator-candidates.ts';

// Only daily selection inputs go into the private journal. Do not save provider
// bodies, URLs, or private weather and terrain payloads for these replays.
export const datedDecision = z.object({
    status: z.enum(Object.keys(statusLabels) as (keyof typeof statusLabels)[]),
    reportedAt: isoTime.optional(), reportedOn: z.iso.date().optional(), validThrough: isoTime.optional(),
    freshHours: z.number().positive().max(168).optional(),
});
const summary = datedDecision.extend({ publisher: z.string(), adapter: z.string(), retrievedAt: isoTime });
export const replayInputs = z.object({ primary: summary.optional(), regional: summary.optional() });
type Inputs = z.infer<typeof replayInputs>;
type RecordSummary = z.infer<typeof summary>;
type Pilot = z.infer<typeof datedDecision> & { receivedAt?: string; withdrawal?: boolean };

export function candidateDecision(area: Candidate, candidate: Pilot, at: number) {
    const { receivedAt, status, reportedAt, withdrawal } = candidate;
    if (!receivedAt || !area.fields.some(field => field === 'daily') ||
        reportAgeLabel({ ...candidate, areaId: area.areaId, retrievedAt: receivedAt }, at)) return;
    if (status !== 'unknown') return { status };
    if (area.canWithdraw && withdrawal && reportedAt) return { status, withdrawalAt: Date.parse(reportedAt) };
}

export function withdrawsOpening(withdrawalAt: number | undefined, status?: ResortReport['status'], reportedAt?: string) {
    return Boolean(withdrawalAt !== undefined && status && isSkiingStatus(status) && reportedAt && withdrawalAt >= Date.parse(reportedAt));
}

export function captureDecisions(id: string, diagnostics: AreaDiagnostics | undefined, rows: Record<string, ResortReport>) {
    const inputs: Inputs = {};
    for (const poll of [diagnostics?.resort, diagnostics?.operator, diagnostics?.regional]) {
        if (!poll) continue;
        const row = sourceObservation(rows, poll.provider, id);
        if (!row) continue;
        const { origin } = sourceProvenance(id, poll.provider, row.source.name);
        if (origin === 'unknown') continue;
        const { retrievedAt, reportedAt, reportedOn, validThrough, freshHours } = row;
        inputs[origin === 'regional' ? 'regional' : 'primary'] = { adapter: poll.provider, publisher: row.source.name,
            status: dailyStatus(row), retrievedAt, reportedAt, reportedOn, validThrough, freshHours };
    }
    return inputs;
}

function privateStore(): ConditionsStore {
    const files = new Map<string, Buffer>();
    return {
        read: async key => {
            const body = files.get(key);
            return body && { body };
        },
        write: async (key, body) => { files.set(key, body); },
        commit: async body => { files.set('manifest.json', body); },
    };
}

function identity(id: string, record: RecordSummary) {
    return sourceProvenance(id, record.adapter, record.publisher);
}

type Change = { family: string; pilot?: RecordSummary; origin: Candidate['origin']; withdrawalAt?: number };

export function replayDecisions(area: Candidate, inputs: Inputs, at: number, hosted: boolean, candidate: Pilot) {
    const { status, reportedAt, reportedOn, freshHours, validThrough, receivedAt } = candidate;
    const decision = candidateDecision(area, candidate, at);
    const pilot = receivedAt && decision ? {
        publisher: area.name, adapter: area.family, status, reportedAt, reportedOn, freshHours, validThrough, retrievedAt: receivedAt,
    } : undefined;
    return replaySources(area.areaId, inputs, at, hosted, {
        family: providerFamily(area.family), origin: area.origin, withdrawalAt: decision?.withdrawalAt, pilot,
    });
}

// Use an isolated publisher for each selection. Removing a supplier can
// expose a current fallback even at a resort without a trial reader.
export async function replaySources(areaId: string, inputs: Inputs, at: number, hosted: boolean, change?: Change) {
    const direct = inputs.primary && identity(areaId, inputs.primary);
    const regional = inputs.regional && identity(areaId, inputs.regional);
    if (direct?.origin === 'unknown' || direct?.origin === 'regional' || regional && regional.origin !== 'regional' ||
        (hosted && inputs.regional?.adapter === 'OnTheSnow')) {
        throw Error('Invalid replay publisher');
    }
    const family = change?.family;
    const families = new Set([direct?.family, regional?.family, family]);
    const report = ({ adapter, publisher, ...data }: RecordSummary): ResortReport => ({
        areaId, source: { name: publisher, url: 'https://replay.invalid/' + encodeURIComponent(adapter), exportable: false }, ...data,
    });
    const select = async (enabled: boolean, removed?: string) => {
        const fallback = removed && regional?.family === removed ? undefined : inputs.regional;
        const primary = removed && direct?.family === removed ? undefined : inputs.primary;
        // A scheduled or inconclusive bulletin has no publication authority.
        // An older withdrawal cannot suppress a newer regional opening.
        const withdraw = fallback && withdrawsOpening(change?.withdrawalAt, skiDayStatus(report(fallback), at), fallback.reportedAt);
        const takePilot = enabled && family !== removed && change?.pilot &&
            (!primary || skiDayStatus(report(primary), at) === 'unknown') && (change.pilot.status !== 'unknown' || withdraw);
        const selected = takePilot ? change.pilot : primary;
        if (!selected && !fallback) return { status: 'unknown' as const, family: undefined, origin: undefined };
        const store = privateStore();
        const output = await publishConditions(store, {
            catalogRevision: '0'.repeat(64), privateHistory: true, hosted, now: () => at,
            areas: selected ? [{ ...selected, areaId }] : [],
            reportProvider: row => ({ name: row.adapter, kind: !takePilot && direct?.origin === 'association' ? 'association' : 'resort' }),
            fetchReport: async row => report(row), forecastAreas: [], fetchForecasts: async () => [], refreshForecasts: false,
            regionalReports: fallback ? [{ provider: fallback.adapter, areas: [{ areaId }],
                collect: async () => [{ status: 'fulfilled', value: report(fallback) }] }] : [],
            warn: reason => { throw Error(reason); },
        });
        const row = output.reports[0];
        const source = row?.source.name === fallback?.publisher && fallback ? regional :
            takePilot ? { family, origin: change.origin } : direct;
        return { status: skiDayStatus(row, at), family: source?.family, origin: source?.origin, publisher: row?.source.name,
            reportedAt: row?.reportedAt, reportedOn: row?.reportedOn, retrievedAt: row?.retrievedAt,
            validThrough: row?.validThrough, freshHours: row?.freshHours };
    };
    const compare = async (removed?: string) => {
        const before = await select(false, removed);
        const after = change?.pilot && family !== removed ? await select(true, removed) : before;
        return { before, after, disagreement: before.status !== 'unknown' && after.status !== 'unknown' &&
            isSkiingStatus(before.status) !== isSkiingStatus(after.status) };
    };
    const result = await compare();
    const outages = [];
    for (const removed of families) if (removed) outages.push({ family: removed, ...await compare(removed) });
    return { ...result, outages };
}

export type ReplayResult = Awaited<ReturnType<typeof replayDecisions>>;
