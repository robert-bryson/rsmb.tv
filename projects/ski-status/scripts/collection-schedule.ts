import { z } from 'zod';
import { skiTimeZone } from '../../../shared/skiTimeZone.ts';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { conditionsManifestSchema, reportSnapshotSchema, skiDayStatus } from '../../../src/features/ski-status/conditions.ts';
import { tomorrowSkiDate } from '../../../src/features/ski-status/localSkiDate.ts';
import { isoTime, sha256 } from '../../../src/features/ski-status/schemas.ts';
import { deferredRequest, nordicEvidence, type AreaDiagnostics } from './conditions-diagnostics.ts';
import { associationNames } from './association-reports.ts';
import { partnerProvider, regionalAreas, regionalProvider } from './regional-reports.ts';
import { japanProvider } from './japan-reports.ts';
import { sourceObservation } from './provider-dependency.ts';
import { snotelProvider } from './snotel-source.ts';
import { forecastMinuteLimit, requestState } from './request-policy.ts';

const minute = 60_000;
export const tickMs = 5 * minute;
const zones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));
const fast = new Set(['big-sky-resort', 'sugarloaf', 'sunday-river']);
const regions = new Map(regionalAreas.map(area => [area.areaId, area.url]));
const partnerOffsets = new Map(regionalAreas.map(({ areaId, uuid }) => [areaId, Number(uuid) % 9 * 5]));
const pages = [...new Set(regions.values())];
const pageMembers = new Map(pages.map(page => [page, regionalAreas.filter(area => area.url === page).map(area => area.areaId)]));
const anchors = new Map(regionalAreas.map(area => [area.url, area.areaId]));
const regionalMorning = 425;
const observation = reportSnapshotSchema.shape.reports.element;
export const collectorState = z.object({
    version: z.literal(1).default(1),
    lastWindow: z.number().optional(),
    manifestHash: sha256.optional(),
    pending: z.object({ baseHash: sha256.optional(), manifest: conditionsManifestSchema, summaryAccepted: z.boolean().optional() }).optional(),
    scope: z.string().optional(),
    leaseUntil: z.number().optional(),
    slots: z.record(z.string(), z.string()).default({}),
    nordic: z.record(z.string(), z.object({ reportedOn: z.iso.date(), reportedAt: isoTime.optional(), data: nordicEvidence })).default({}),
    mornings: z.record(z.string(), z.array(z.object({
        day: z.iso.date(), time: z.int().min(0).max(1439),
    })).max(8)).default({}),
    observations: z.record(z.string(), observation).default({}),
    primaryProviders: z.record(z.string(), z.string()).default({}),
    disputedAt: z.record(z.string(), z.int()).default({}),
    checks: z.record(z.string(), z.object({
        attempted: z.number(), succeeded: z.number().optional(), changed: z.number().optional(),
        fingerprint: z.string().optional(), failures: z.int().nonnegative(), failure: z.string().optional(),
    })).default({}),
    http: requestState.prefault({}),
});
export type CollectorState = z.infer<typeof collectorState>;

// Prior journals stored the primary under "direct", including association and platform reports.
export function primaryObservation(state: CollectorState, id: string) {
    return state.observations[(state.primaryProviders[id] ?? 'direct') + '/' + id];
}

const clocks = new Map<string, Intl.DateTimeFormat>();
function localClock(now: number, zone: string) {
    const timeZone = skiTimeZone(zone, now);
    if (!clocks.has(timeZone)) clocks.set(timeZone, new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }));
    const [day, clock] = clocks.get(timeZone)!.format(now).split(' ');
    const [hour, minutes] = clock.split(':').map(Number);
    return { day, time: hour * 60 + minutes };
}

function localSlot(day: string, time: number, slots: readonly number[]) {
    const start = slots.filter(value => value <= time).at(-1);
    if (start !== undefined) return `${day}/${start}`;
    return `${new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10)}/${slots.at(-1)}`;
}

// Cold starts must not spend today's trial budget on yesterday's final window.
export const operatorTrialSlots = [460, 555, 640, 990] as const;
export function operatorTrialSlot(now: number, zone: string, slots: readonly number[] = operatorTrialSlots) {
    const { day, time } = localClock(now, zone);
    if (time >= slots[0]) return localSlot(day, time, slots);
}

// Anchor quiet and active intervals separately to avoid extra polls at both boundaries.
function interval(time: number, active: number, quiet: number) {
    const start = time >= 1080 ? 1080 : time >= 360 ? 360 : 0;
    const width = start === 360 ? active : quiet;
    return start + Math.floor((time - start) / width) * width;
}

// Local minutes after midnight. Align with morning bulletins and Big White's late
// withdrawals seen in the December 11–15 replay. Add midday checks for timed lift lists.
const operatorWindows = new Map<string, number[]>([
    ['big-white-ski-resort', [470, 640, 980, 1340]],
    ['mount-washington-alpine-resort', [470, 530, 640, 735, 825, 975]],
    ['lost-trail', [370, 510, 640, 975]],
    ['loveland-ski-area', [375, 510, 640, 975]],
    ['great-glen-trails-outdoor-center', [465, 625, 910]],
    ['garnet-hill-xc', [470, 630, 915]],
    ['montana-snowbowl', [420, 510, 640, 735, 825, 915]],
    ['jay-peak-resort', [420, 510, 640, 735, 825, 915]],
]);

const adaptive = new Set(['Operator pages', 'Mt. Bachelor', 'Chamonix', regionalProvider]);
const morningKey = (provider: string, id: string) => provider + '/' + id;

// Keep the first confirmed bulletin per resort-local day. A repeat fetch,
// a failed poll and a date-only report cannot train the schedule.
export function rememberMorning(state: CollectorState, provider: string, areaId: string, now: number) {
    if (!adaptive.has(provider)) return;
    const zone = zones.get(areaId);
    const key = morningKey(provider, areaId);
    const row = sourceObservation(state.observations, provider, areaId);
    if (!zone || !row?.reportedAt || skiDayStatus(row, now, zone) === 'unknown') return;
    const stamp = localClock(Date.parse(row.reportedAt), zone);
    if (stamp.time < 240 || stamp.time > 630) return;
    const history = state.mornings[key] ?? [];
    if (history.some(sample => sample.day === stamp.day)) return;
    state.mornings[key] = [...history, stamp].slice(-8);
}

// Exclude today so a newly learned time cannot move an already reserved slot.
// A gap of a week resets the estimate, including at the start of a new season.
function expectedMorning(state: CollectorState, provider: string, areaId: string, day: string) {
    const start = new Date(Date.parse(day) - 7 * 86_400_000).toISOString().slice(0, 10);
    const times = state.mornings[morningKey(provider, areaId)]?.filter(item => item.day >= start && item.day < day)
        .map(item => item.time).sort((a, b) => a - b);
    if (!times || times.length < 3) return;
    const middle = Math.floor(times.length / 2);
    const median = times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
    return Math.ceil(median / 5) * 5 + 10;
}

export const hubSummary = 'Open Data Hub summary';
const vailTerrain = 'Vail Resorts terrain';
const fernieTerrain = 'Fernie terrain';

// Independent endpoints need independent reservations even at the same cadence.
export function pollSchedule(provider: string, channel: string) {
    if (provider === 'Vail Resorts' && channel === 'terrain') return vailTerrain;
    if (provider === 'Fernie' && channel === 'terrain') return fernieTerrain;
    return provider === 'Open Data Hub' && (channel === 'resort' || channel === 'operator') ? hubSummary : provider;
}

export function scheduledSlot(provider: string, areaId: string, now: number, state?: CollectorState) {
    if (provider === snotelProvider.name) return { key: 'station', slot: String(Math.floor(now / 3_600_000)) };
    const page = provider === regionalProvider && regions.get(areaId);
    const anchor = page ? anchors.get(page)! : areaId;
    const zone = zones.get(anchor);
    if (!zone) throw Error(`Missing time zone for ${anchor}`);
    const { day, time } = localClock(now, zone);
    const key = page || (provider === japanProvider || associationNames.has(provider) ? provider : `${provider}/${areaId}`);
    if (provider === 'Report Pal' || provider === 'Open Data Hub' || provider === hubSummary) {
        // Offset the quiet checks for the two early Report Pal inventories.
        // This keeps the same six requests and samples their pre-opening updates.
        if (provider === 'Report Pal' && ['brighton-resort', 'big-sky-resort'].includes(areaId) &&
            (time < 360 || time >= 1080)) {
            const lastActive = 1080 - (fast.has(areaId) ? 10 : 30);
            return { key, slot: localSlot(day, time, [75, 195, 315, lastActive, 1155, 1275, 1395]) };
        }
        const start = provider === hubSummary ? interval(time, 60, 360) :
            interval(time, provider === 'Report Pal' && fast.has(areaId) ? 10 : 30, 120);
        return { key, slot: `${day}/${start}` };
    }
    let slots: number[];
    if (provider === japanProvider) {
        // Ten minutes after each published SNOLIO slot in JST.
        slots = [400, 505, 610, 730, 850, 970, 1060, 1180, 1315];
    } else if (associationNames.has(provider)) {
        slots = [450, 530, 630, 960];
    } else if (provider === 'Fernie' || provider === fernieTerrain) {
        // Seven pairs of independent bulletins fit the former 14-request budget.
        slots = [405, 465, 555, 645, 720, 810, 930];
    } else if (provider === 'Mt. Bachelor') {
        slots = [465, 600, 735, 915];
    } else if (provider === '4 Vallées' || provider === 'Chamonix') {
        slots = [465, 555, 645, 765, 870, 1000];
    } else if (provider === partnerProvider) {
        slots = [420, 600, 945].map(value => value + (partnerOffsets.get(areaId) ?? 0));
    } else if (page || provider === 'Vail Resorts' || provider === vailTerrain) {
        const offset = page ? (pages.indexOf(page) % 8) * 5 : 0;
        slots = [regionalMorning, 605, 945].map(value => value + offset);
    } else if (provider === 'Operator pages') {
        slots = operatorWindows.get(areaId) ?? [420, 510, 640, 975];
    } else {
        const morning = areaId === 'lake-louise' ? [305, 370] : [360, 405];
        slots = [...morning, 435, 465, 495, 525, 555, 600, 645, 705, 780, 855, 930, 1020];
    }
    if (state && adaptive.has(provider) && !page) {
        const learned = expectedMorning(state, provider, areaId, day);
        if (learned !== undefined) {
            // Move one existing check. Keep the pre-08:00 audit and leave at
            // least 45 minutes before the next check. Never add a poll.
            slots = [Math.max(330, Math.min(470, slots[1] - 45, learned)), ...slots.slice(1)];
        }
    }
    return { key, slot: localSlot(day, time, slots) };
}

// One extra check per shared page if the morning poll still returned yesterday's
// decision. Skip older seasons, failed requests and areas with current direct evidence.
function regionalSlot(state: CollectorState, page: string, slot: string, now: number) {
    const followup = slot + '/followup';
    if (state.slots[page] === followup) return followup;
    if (state.slots[page] !== slot) return slot;
    const start = Number(slot.split('/')[1]);
    if (start !== regionalMorning + (pages.indexOf(page) % 8) * 5) return slot;
    const elapsed = localClock(now, zones.get(anchors.get(page)!)!).time - start;
    if (elapsed < 60 || elapsed > 150) return slot;
    const stale = pageMembers.get(page)!.some(id => {
        const key = regionalProvider + '/' + id;
        const row = state.observations[key];
        const check = state.checks[key + '/operations'];
        if (!row?.reportedAt || row.status === 'unknown' || !check?.succeeded || check.failures) return false;
        const age = (now - check.succeeded) / minute;
        if (age < 60 || age > 150 || skiDayStatus(primaryObservation(state, id), now) !== 'unknown') return false;
        const zone = zones.get(id)!;
        const local = localClock(now, zone);
        if (tomorrowSkiDate(Date.parse(row.reportedAt), zone) !== local.day) return false;
        const expected = expectedMorning(state, regionalProvider, id, local.day);
        // One shared follow-up for all stale members. Keep the existing delay
        // until the source has three distinct reporting days.
        return expected === undefined ? elapsed >= 85 : local.time >= expected || elapsed >= 125;
    });
    return stale ? followup : slot;
}

export const forecastEpoch = (time: number) => String(Math.floor(time / (360 * minute)));

// Selection reserves a slot for all readers of one source. Unsent work and rate-limited
// requests remain due. The HTTP policy still enforces the provider's retry deadline.
export function releaseDeferredSlots(state: CollectorState, now: number, byArea: Record<string, AreaDiagnostics>) {
    const released = new Set<string>();
    for (const [areaId, details] of Object.entries(byArea)) {
        for (const [channel, poll] of Object.entries(details)) {
            if (poll.failure !== deferredRequest && poll.failure !== 'HTTP 429') continue;
            if (channel === 'forecast' || channel === 'summit') {
                delete state.slots[`${channel}/${areaId}`];
                continue;
            }
            const schedule = pollSchedule(poll.provider, channel);
            const siblingSucceeded = Object.entries(details).some(([other, result]) =>
                result.poll === 'accepted' && pollSchedule(result.provider, other) === schedule);
            if (siblingSucceeded) continue;
            const { key, slot } = scheduledSlot(schedule, areaId, now);
            if (released.has(key)) continue;
            released.add(key);
            // All members share one reservation. A deferred follow-up must not
            // reopen the completed morning slot, even on a second member's error.
            if (poll.provider === regionalProvider && state.slots[key] === slot + '/followup') {
                state.slots[key] = slot;
            } else {
                delete state.slots[key];
            }
        }
    }
}

export type Selection = {
    due: (provider: string, areaId: string) => boolean;
    forecast: (level: 'forecast' | 'summit', areaId: string) => boolean;
    state: CollectorState;
    reuseCurrentForecasts?: boolean;
};

export function selectWork(state: CollectorState, now: number, phase: 'reports' | 'forecasts', eager = false, force = false): Selection {
    const decisions = new Map<string, boolean>();
    let remaining = eager ? Infinity : forecastMinuteLimit;
    let partnerLeft = 24;
    let pagesLeft = eager ? Infinity : 5;
    function choose(key: string, slot: string) {
        if (!decisions.has(key)) {
            const due = force || state.slots[key] !== slot;
            decisions.set(key, due);
            if (due) state.slots[key] = slot;
        }
        return decisions.get(key)!;
    }
    return {
        state,
        reuseCurrentForecasts: eager && !force,
        due(provider, areaId) {
            if (phase !== 'reports') return false;
            const { key, slot: base } = scheduledSlot(provider, areaId, now, state);
            if (decisions.has(key)) return decisions.get(key)!;
            const slot = provider === regionalProvider ? regionalSlot(state, key, base, now) : base;
            const previous = sourceObservation(state.observations, provider, areaId);
            if (previous?.status === 'season-closed' && provider !== regionalProvider && provider !== japanProvider && provider !== partnerProvider &&
                provider !== snotelProvider.name && provider !== hubSummary && !associationNames.has(provider) && provider !== '4 Vallées') {
                const zone = zones.get(areaId)!;
                const local = localClock(now, zone);
                if (!previous.opensOn || local.day < previous.opensOn) return choose(key, localSlot(local.day, local.time, [480]));
            }
            if (provider === partnerProvider && (force || state.slots[key] !== slot)) {
                if (!partnerLeft) return false;
                partnerLeft--;
            }
            if (provider === regionalProvider && (force || state.slots[key] !== slot)) {
                if (!pagesLeft) return false;
                pagesLeft--;
            }
            return choose(key, slot);
        },
        forecast(level, areaId) {
            if (phase !== 'forecasts' || !remaining) return false;
            if (!choose(`${level}/${areaId}`, forecastEpoch(now))) return false;
            remaining--;
            return true;
        },
    };
}
