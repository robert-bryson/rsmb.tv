import { currentTerrainItem, liftService, recentLiftEvidence, skiDayStatus, withdrawsService, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { operatorTrialSlot, type CollectorState } from './collection-schedule.ts';
import { deferredRequest, failureCode, resortEvidence, type AreaDiagnostics, type TerrainPolls } from './conditions-diagnostics.ts';
import { readConditionsPage, readOperatorJson } from './conditions-http.ts';
import { digest, retainObservation, retainReport } from './conditions-publication.ts';
import { fetchRcrReport } from './fernie-source.ts';
import { availableCandidates, candidateReport, operatorCandidates, type Candidate } from './operator-candidates.ts';
import { withOperatorDocument } from './operator-document.ts';
import type { InspectPage } from './operator-snow-source.ts';
import { revalidate, type RequestPolicy } from './request-policy.ts';

const key = (area: Candidate) => `pilot/${area.family}/${area.areaId}`;
function previous(state: CollectorState, area: Candidate) {
    const prior = state.observations[key(area)];
    if (prior?.areaId !== area.areaId || prior.source.name !== area.name) return;
    if (prior.source.url === area.url || (area.endpoint.format === 'rcr' &&
        prior.source.url === area.endpoint.resort.endpoint + 'liftReport.json' && !prior.reportedAt)) return prior;
}
type Result = { report?: ResortReport; failure?: string; terrainFailure?: string; terrainOnly?: boolean };
const retry = (failure?: string) => failure === deferredRequest || failure === 'HTTP 429';
export function selectCandidates(value: string) {
    const requested = new Set(value.split(','));
    if (requested.delete('all')) for (const area of operatorCandidates) requested.add(area.areaId);
    const selected = availableCandidates.filter(row => requested.has(row.areaId));
    if (selected.length !== requested.size) throw Error('Unknown operator trial area');
    if (new Set(selected.filter(area => !area.original).map(area => area.endpoint.key)).size > 1) {
        throw Error('Select one new operator endpoint per trial');
    }
    return selected;
}

// One instance per paired tick. Never give these observations to the public merge
// or its request validators. The hosted comparison reuses the same private samples.
export class OperatorTrial {
    private readonly areas: readonly Candidate[];
    private readonly results = new Map<string, Result>();
    private readonly samples = new Map<string, ReturnType<typeof sample>>();
    readonly revision: string;

    constructor(areas: readonly Candidate[]) {
        for (const area of areas) {
            const group = areas.filter(other => other.endpoint.key === area.endpoint.key);
            if (group.some(other => other.url !== area.url || other.zone !== area.zone || other.family !== area.family) ||
                (group.length > 1 && (area.endpoint.format === 'json' || area.endpoint.format === 'rcr'))) {
                throw Error('Inconsistent operator endpoint membership');
            }
        }
        this.areas = areas;
        this.revision = digest(Buffer.from(JSON.stringify({ version: 3, areas: [...areas].sort((a, b) => a.areaId.localeCompare(b.areaId)) })));
    }

    inspect: InspectPage = (id, document, at) => {
        for (const area of this.areas) {
            const endpoint = area.endpoint;
            if (endpoint.format === 'reuse' && endpoint.parents.some(parent => parent === id)) this.parse(area, document, at);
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
        const { endpoint } = first;
        if (endpoint.format === 'reuse') return;
        const slot = operatorTrialSlot(scheduledAt, first.zone, endpoint.slots);
        if (!slot) return;
        // One reservation per endpoint, even if the selected mountains change after restart.
        const dailyKey = 'Operator trial/' + endpoint.key;
        const liftKey = dailyKey + '/terrain';
        const split = endpoint.format === 'rcr';
        // Older paired journals recorded one reservation for both files.
        if (split) state.slots[liftKey] ??= state.slots[dailyKey] ?? '';
        const due = { summary: state.slots[dailyKey] !== slot, terrain: split && state.slots[liftKey] !== slot };
        if (!due.summary && !due.terrain) return;
        let parts: TerrainPolls | undefined;
        try {
            await policy.runPilot(first.family, async () => {
                if (split) {
                    const report = await fetchRcrReport(endpoint.resort, first.zone, first.url, previous(state, first),
                        outcome => { parts = outcome; }, due);
                    this.results.set(first.areaId, { report, failure: parts?.summary?.failure,
                        terrainOnly: !due.summary, terrainFailure: parts?.terrain.failure });
                    return;
                }
                if (endpoint.format === 'json') {
                    const { reader } = endpoint;
                    const report = await revalidate(previous(state, first), () => readOperatorJson(reader.url,
                        first.family, 512 * 1024, (data, at) => reader.parse(data, first, at)));
                    this.results.set(first.areaId, { report });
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
            const endpoint = area.endpoint;
            if (endpoint.format === 'reuse') {
                const poll = endpoint.parents.map(id => byArea[id]).map(parent => parent?.snow ?? parent?.operator ?? parent?.resort)
                    .find(result => result?.failure);
                if (!this.results.has(area.areaId) && poll?.failure) this.results.set(area.areaId, { failure: poll.failure });
            } else {
                groups.set(endpoint.key, [...groups.get(endpoint.key) ?? [], area]);
            }
        }
        await Promise.all([...groups.values()].map(group => this.collect(group, policy, state, scheduledAt)));
        const at = now();
        for (const area of this.areas) {
            const id = key(area);
            const prior = previous(state, area);
            const result = this.results.get(area.areaId);
            const incoming = result?.report;
            // Accept a new date-only narrative as a withdrawal. Merge timed reports
            // using the same clock and inventory rules as the public readers.
            const row = !incoming ? prior : incoming.reportedAt || incoming.terrain
                ? retainReport(prior, incoming, at, 'resort', area.endpoint.format === 'rcr').row : retainObservation(prior, incoming);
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
    const service = row && liftService(row, now);
    const recent = row && recentLiftEvidence(row, now);
    // Mixed-age inventories expire one lift at a time between a poll and the cutoff.
    const serviceTimes = recent && row?.terrain?.items.flatMap(item =>
        item.kind === 'lift' && (item.status === 'scheduled' || item.status === 'on-hold') &&
        item.updatedAt && currentTerrainItem(item, row, now) ? [{ status: item.status, at: item.updatedAt }] : []);
    return { family: area.family, checkedAt: new Date(now).toISOString(), status: skiDayStatus(row, now),
        poll: !result || result.terrainOnly ? 'cached' : result.failure ? 'rejected' : 'accepted',
        failure: result?.failure, terrainFailure: result?.terrainFailure,
        freshness: evidence.freshness, conflict: evidence.sameClockConflict || undefined, reportedOn: row?.reportedOn,
        reportedAt: row?.reportedAt, validThrough: row?.validThrough, freshHours: row?.freshHours, receivedAt: row?.retrievedAt,
        withdrawal: (area.canWithdraw && row?.status === 'unknown' && withdrawsService(row)) || undefined,
        liftObservedAt: recent?.latest, liftAsOf: service?.asOf, recentOpen: service?.recentOpen,
        scheduled: recent?.scheduled, held: recent?.held, serviceTimes: serviceTimes?.length ? serviceTimes : undefined };
}
