import { recentLiftEvidence, skiDayStatus, withdrawsService, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { operatorTrialSlot, type CollectorState } from './collection-schedule.ts';
import { deferredRequest, failureCode, resortEvidence, type AreaDiagnostics, type TerrainPolls } from './conditions-diagnostics.ts';
import { readConditionsPage } from './conditions-http.ts';
import { retainObservation, retainReport } from './conditions-publication.ts';
import { fetchRcrReport, kickingHorse } from './fernie-source.ts';
import { candidateReport, operatorCandidates, type Candidate } from './operator-candidates.ts';
import { withOperatorDocument, type InspectPage } from './operator-snow-source.ts';
import type { RequestPolicy } from './request-policy.ts';

const key = (area: Candidate) => `pilot/${area.family}/${area.areaId}`;
type Result = { report?: ResortReport; failure?: string; terrainFailure?: string; terrainOnly?: boolean };
const retry = (failure?: string) => failure === deferredRequest || failure === 'HTTP 429';
export function selectCandidates(value: string) {
    const requested = new Set(value.split(','));
    if (value === 'all') return operatorCandidates;
    const selected = operatorCandidates.filter(row => requested.has(row.areaId));
    if (selected.length !== requested.size) throw Error('Unknown operator trial area');
    return selected;
}

// One instance per paired tick. Never give these observations to the public merge
// or its request validators. The hosted comparison reuses the same private samples.
export class OperatorTrial {
    private readonly areas: readonly Candidate[];
    private readonly results = new Map<string, Result>();
    private readonly samples = new Map<string, ReturnType<typeof sample>>();

    constructor(areas: readonly Candidate[]) {
        this.areas = areas;
    }

    inspect: InspectPage = (id, document, at) => {
        const anchor = id === 'la-tzoumaz' ? 'verbier' : id;
        for (const area of this.areas) {
            if ('reuse' in area && area.reuse === anchor) this.parse(area, document, at);
        }
    };

    private parse(area: Candidate, document: Document, at: string) {
        // A missing sector must not reject the shared page or its other mountains.
        try {
            this.results.set(area.areaId, { report: candidateReport(document, area, at) });
        } catch (error) {
            this.results.set(area.areaId, { failure: failureCode(error) });
        }
    }

    private async collect(group: Candidate[], policy: RequestPolicy, state: CollectorState, scheduledAt: number) {
        const [first] = group;
        const slot = operatorTrialSlot(scheduledAt, first.zone);
        if (!slot) return;
        // One reservation per endpoint, even if the selected mountains change after restart.
        const anchor = operatorCandidates.find(area => area.url === first.url)!;
        const dailyKey = 'Operator trial/' + anchor.areaId;
        const liftKey = dailyKey + '/terrain';
        const split = first.family === 'Kicking Horse';
        // Older paired journals recorded one reservation for both files.
        if (split) state.slots[liftKey] ??= state.slots[dailyKey] ?? '';
        const due = { summary: state.slots[dailyKey] !== slot, terrain: split && state.slots[liftKey] !== slot };
        if (!due.summary && !due.terrain) return;
        let parts: TerrainPolls | undefined;
        try {
            await policy.runPilot(first.family, async () => {
                if (split) {
                    const report = await fetchRcrReport(kickingHorse, first.zone, first.url, state.observations[key(first)],
                        outcome => { parts = outcome; }, due);
                    this.results.set(first.areaId, { report, failure: parts?.summary?.failure,
                        terrainOnly: !due.summary, terrainFailure: parts?.terrain.failure });
                    return;
                }
                await readConditionsPage(first.url, first.family, 1024 * 1024, html => withOperatorDocument(html, document => {
                    const at = new Date().toISOString();
                    for (const area of group) this.parse(area, document, at);
                }));
            });
        } catch (error) {
            for (const area of group) this.results.set(area.areaId, { failure: due.summary ? failureCode(error) : undefined,
                terrainOnly: !due.summary, terrainFailure: parts?.terrain.failure });
        }
        const result = this.results.get(first.areaId);
        if (due.summary && !retry(result?.failure)) state.slots[dailyKey] = slot;
        if (due.terrain && !retry(result?.terrainFailure)) state.slots[liftKey] = slot;
    }

    async finish(state: CollectorState, policy: RequestPolicy, scheduledAt: number,
        byArea: Record<string, AreaDiagnostics>, now = Date.now) {
        const groups = new Map<string, Candidate[]>();
        for (const area of this.areas) {
            if ('reuse' in area) {
                const parent = byArea[area.reuse];
                const poll = parent?.snow ?? parent?.operator ?? parent?.resort;
                if (!this.results.has(area.areaId) && poll?.failure) this.results.set(area.areaId, { failure: poll.failure });
            } else {
                groups.set(area.url, [...groups.get(area.url) ?? [], area]);
            }
        }
        await Promise.all([...groups.values()].map(group => this.collect(group, policy, state, scheduledAt)));
        const at = now();
        for (const area of this.areas) {
            const id = key(area);
            const prior = state.observations[id];
            const result = this.results.get(area.areaId);
            const incoming = result?.report;
            // Accept a new date-only narrative as a withdrawal. Merge timed reports
            // using the same clock and inventory rules as the public readers.
            const row = !incoming ? prior : incoming.reportedAt || incoming.terrain
                ? retainReport(prior, incoming, at, 'resort', area.family === 'Kicking Horse').row : retainObservation(prior, incoming);
            if (row) state.observations[id] = row;
            const diagnostic = resortEvidence(row, prior, incoming, at, id, state.disputedAt);
            this.samples.set(area.areaId, sample(area, row, result, diagnostic, at));
        }
    }

    get(areaId: string) {
        return this.samples.get(areaId);
    }

    areaIds() {
        return this.areas.map(area => area.areaId);
    }

    polls() {
        return [...this.samples].flatMap(([areaId, row]) => this.results.has(areaId) ? [{ areaId, ...row }] : []);
    }
}

function sample(area: Candidate, row: ResortReport | undefined, result: Result | undefined,
    evidence: ReturnType<typeof resortEvidence>, now: number) {
    return { family: area.family, checkedAt: new Date(now).toISOString(), status: skiDayStatus(row, now),
        poll: !result || result.terrainOnly ? 'cached' : result.failure ? 'rejected' : 'accepted',
        failure: result?.failure, terrainFailure: result?.terrainFailure,
        freshness: evidence.freshness, conflict: evidence.sameClockConflict || undefined, reportedOn: row?.reportedOn,
        reportedAt: row?.reportedAt, validThrough: row?.validThrough, freshHours: row?.freshHours, receivedAt: row?.retrievedAt,
        withdrawal: (row?.status === 'unknown' && withdrawsService(row)) || undefined,
        liftObservedAt: row && recentLiftEvidence(row, now)?.latest };
}
