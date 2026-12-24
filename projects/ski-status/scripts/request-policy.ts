/// <reference types="node" />
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { deferredRequest, ProviderResponseError, suspendedRequest } from './conditions-diagnostics.ts';

const partnerHost = 'partner-api.onthesnow.com';
export const partnerDayLimit = 1200;
const minute = 60_000;
const day = 1440 * minute;
export const forecastMinuteLimit = 250;
export const collectorAgent = 'rsmb.tv-ski-status/1.0 (+https://www.rsmb.tv/projects/ski-status/map)';
const time = z.number().finite().nonnegative();
const endpoint = z.object({
    failures: z.int().nonnegative(), until: time, denied: z.boolean().optional(),
    attempted: time, succeeded: time.optional(), status: z.int().optional(),
    etag: z.string().max(512).optional(), modified: z.string().max(128).optional(),
});
export const requestState = z.object({
    endpoints: z.record(z.string(), endpoint).default({}),
    suspendedBatches: z.record(z.string(), time).default({}),
    groups: z.record(z.string(), time).default({}),
    partnerUsage: z.array(time).default([]),
    operatorUsage: z.array(z.object({ endpoint: z.string(), attempted: time })).default([]),
    usage: z.array(z.object({ at: time, units: z.int().positive() })).default([]),
});
export type RequestState = z.infer<typeof requestState>;
type Entry = z.infer<typeof endpoint>;
type Clock = { now: () => number; wait: (ms: number) => Promise<void> };
const realClock: Clock = { now: () => Date.now(), wait: ms => sleep(ms) };
const current = new AsyncLocalStorage<RequestPolicy>();
const pilot = new AsyncLocalStorage<string>();
const conditional = new AsyncLocalStorage<{ stored: boolean; save?: () => void }>();
class Unchanged extends Error {}

// Only send a validator when a parsed observation from this exact source exists.
// Do not cache response bodies. A malformed replacement cannot acquire a validator.
export async function revalidate<T>(prior: T | undefined, read: () => Promise<T>) {
    const context: { stored: boolean; save?: () => void } = { stored: prior !== undefined };
    try {
        const value = await conditional.run(context, read);
        context.save?.();
        return value;
    } catch (error) {
        if (error instanceof Unchanged && prior !== undefined) return prior;
        throw error;
    }
}

export function requestGroup(url: URL, html: boolean) {
    const host = url.hostname;
    if (host === 'api.open-meteo.com') return 'forecast';
    if (/^www\.onthesnow\.(com|co\.uk)$/.test(host)) return 'regional';
    if (html && url.pathname.includes('/mountain-conditions/')) return 'vail';
    return host;
}

// A different set of coordinates or date range still uses the same service.
// Individual report URLs, validators and transient failures stay query-specific.
function batchEndpoint(url: URL) {
    if (url.hostname === partnerHost) return url.origin;
    if (url.hostname === 'api.open-meteo.com' || url.hostname === 'wcc.sc.egov.usda.gov') return url.origin + url.pathname;
}

function cooldown(value: string | null, now: number) {
    if (!value) return 0;
    if (/^\d+$/.test(value)) return Math.min(8.64e15, now + Number(value) * 1000);
    return Date.parse(value) || 0;
}

export function quotaWait(usage: RequestState['usage'], units: number, now: number) {
    if (units < 1 || units > forecastMinuteLimit) throw Error('Invalid forecast batch size');
    let due = now;
    for (const [period, limit] of [[minute, forecastMinuteLimit], [60 * minute, 5000], [day, 10000]]) {
        let count = units;
        for (let i = usage.length - 1; i >= 0 && usage[i].at > now - period; i--) {
            count += usage[i].units;
            if (count > limit) {
                due = Math.max(due, usage[i].at + period);
                break;
            }
        }
    }
    return due - now;
}

export function activePolicy() {
    return current.getStore();
}

// Each collection has its own queues. The lease protects the persisted budget across invocations.
export class RequestPolicy {
    private readonly queues = new Map<string, Promise<void>>();
    private readonly clock: Clock;
    private readonly state: RequestState;
    private readonly deadline: number;
    private readonly saveBudget?: () => Promise<void>;
    private saving = Promise.resolve();
    readonly stats = { requests: 0, bytes: 0, units: 0, unchanged: 0, denied: 0, limited: 0, deferred: 0, failed: 0 };
    readonly traffic: Record<string, { requests: number; bytes: number; failed: number }> = Object.create(null);

    constructor(state: RequestState, deadline = Infinity, clock = realClock, saveBudget?: () => Promise<void>) {
        this.state = state;
        this.deadline = deadline;
        this.clock = clock;
        this.saveBudget = saveBudget;
        state.partnerUsage = state.partnerUsage.filter(at => at > clock.now() - day);
        state.operatorUsage = state.operatorUsage.filter(row => row.attempted > clock.now() - day);
        state.usage = state.usage.filter(row => row.at > clock.now() - day);
        for (const [key, row] of Object.entries(state.endpoints)) {
            if (!row.denied && row.until <= clock.now() && row.attempted < clock.now() - 7 * day) delete state.endpoints[key];
        }
    }

    run<T>(fn: () => Promise<T>) {
        return current.run(this, fn);
    }

    runPilot<T>(family: string, fn: () => Promise<T>) {
        return this.run(() => pilot.run(family, fn));
    }

    private defer(reason: string = deferredRequest): never {
        this.stats.deferred++;
        throw Error(reason);
    }

    private checkDeadline(start: number) {
        if (start + 1000 >= this.deadline) this.defer();
    }

    async request<T>(url: URL, headers: Record<string, string>, read: (response: Response) => Promise<T>) {
        const html = headers.accept?.includes('text/html') ?? false;
        const group = requestGroup(url, html);
        const previous = this.queues.get(group);
        let release!: () => void;
        const tail = new Promise<void>(resolve => { release = resolve; });
        this.queues.set(group, tail);
        await previous;
        try {
            const key = createHash('sha256').update(url.href).digest('hex');
            const prior = this.state.endpoints[key];
            const now = this.clock.now();
            const units = group === 'forecast' ? (url.searchParams.get('latitude') ?? '').split(',').length : 0;
            const delay = Math.max(0, (this.state.groups[group] ?? 0) - now, units ? quotaWait(this.state.usage, units, now) : 0);
            // A long provider cooldown is deferred to the next run, never slept through in Lambda.
            const batch = batchEndpoint(url);
            const suspended = prior?.denied || (batch && this.state.suspendedBatches[batch] !== undefined);
            const partner = group === partnerHost;
            if (suspended) this.defer(suspendedRequest);
            if ((partner && this.state.partnerUsage.length >= partnerDayLimit) || prior?.until > now || delay > 65_000) this.defer();
            this.checkDeadline(now + delay);
            if (delay) await this.clock.wait(delay);
            const reservedAt = this.clock.now();
            this.checkDeadline(reservedAt);
            const family = pilot.getStore();
            const usage = this.state.operatorUsage;
            // Charge each physical attempt. Check after waiting so concurrent queues
            // cannot spend the last slot twice.
            if (family && (usage.length >= 20 || usage.filter(row => row.endpoint === key).length >= 4)) this.defer();
            if (partner) this.state.partnerUsage.push(reservedAt);
            if (family) usage.push({ endpoint: key, attempted: reservedAt });
            // Reserve before sending. A crash can consume an unused slot but cannot
            // reset the rolling cap. Concurrent hosts must never reorder journal writes.
            let started = reservedAt;
            if ((partner || family) && this.saveBudget) {
                this.saving = this.saving.then(this.saveBudget);
                try {
                    await this.saving;
                } catch {
                    this.defer();
                }
                // Journal latency consumes the remaining time, never the gap between requests.
                started = this.clock.now();
                this.checkDeadline(started);
            }
            const gap = html ? 5000 : group === 'forecast' ? 100 : 200;
            this.state.groups[group] = started + gap + Math.floor(Math.random() * 150);
            if (units) this.state.usage.push({ at: started, units });
            this.stats.units += units;
            this.stats.requests++;
            const entry: Entry = this.state.endpoints[key] = { ...prior, attempted: started, until: 0, failures: prior?.failures ?? 0 };
            const traffic = this.traffic[family ?? group] ??= { requests: 0, bytes: 0, failed: 0 };
            traffic.requests++;
            try {
                return await this.send(url, headers, group, entry, read, traffic);
            } catch (error) {
                if (!(error instanceof Unchanged)) traffic.failed++;
                throw error;
            }
        } finally {
            release();
            if (this.queues.get(group) === tail) this.queues.delete(group);
        }
    }

    private async send<T>(url: URL, headers: Record<string, string>, group: string, entry: Entry, read: (response: Response) => Promise<T>,
        traffic: { bytes: number }) {
        const context = conditional.getStore();
        const outgoing: Record<string, string> = { ...headers, 'user-agent': collectorAgent };
        if (context?.stored && entry.etag) outgoing['if-none-match'] = entry.etag;
        else if (context?.stored && entry.modified) outgoing['if-modified-since'] = entry.modified;
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.min(30_000, this.deadline - entry.attempted))]);
        let response: Response | undefined;
        try {
            response = await fetch(url, { headers: outgoing, redirect: 'error', signal });
            entry.status = response.status;
            const restricted = /\bno-store\b/i.test(response.headers.get('cache-control') ?? '');
            if (response.status === 304 && (outgoing['if-none-match'] || outgoing['if-modified-since'])) {
                if (restricted) entry.etag = entry.modified = undefined;
                entry.succeeded = this.clock.now();
                entry.failures = 0;
                this.stats.unchanged++;
                throw new Unchanged();
            }
            entry.etag = entry.modified = undefined;
            if (!response.ok || !response.body) {
                void response.body?.cancel().catch(() => undefined);
                throw Error(`Provider returned HTTP ${response.status}`);
            }
            const etag = response.headers.get('etag');
            const modified = response.headers.get('last-modified');
            const stats = this.stats;
            const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
                transform(chunk, dest) { stats.bytes += chunk.length; traffic.bytes += chunk.length; dest.enqueue(chunk); },
            }));
            const result = await read(new Response(body, { headers: response.headers, status: response.status }));
            entry.succeeded = this.clock.now();
            entry.failures = 0;
            if (context && !restricted) context.save = () => {
                if (etag && etag.length <= 512) entry.etag = etag;
                if (modified && modified.length <= 128) entry.modified = modified;
            };
            return result;
        } catch (error) {
            if (error instanceof Unchanged) throw error;
            controller.abort();
            const now = this.clock.now();
            this.stats.failed++;
            entry.status = response?.status;
            entry.failures++;
            entry.denied = response?.status === 401 || response?.status === 403 ||
                (error instanceof ProviderResponseError && error.problem === 'access denied page');
            if (entry.denied) {
                this.stats.denied++;
                const batch = batchEndpoint(url);
                if (batch) this.state.suspendedBatches[batch] = now;
            }
            if (response?.status === 429) this.stats.limited++;
            const retryAt = cooldown(response?.headers.get('retry-after') ?? null, now);
            entry.until = Math.max(retryAt, now + Math.min(360, 5 * 2 ** (entry.failures - 1)) * minute);
            if (response?.status === 429 || retryAt > now) this.state.groups[group] = Math.max(this.state.groups[group], entry.until);
            throw error;
        }
    }
}
