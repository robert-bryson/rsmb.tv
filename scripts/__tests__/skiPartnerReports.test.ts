// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectorState, selectWork } from '../../projects/ski-status/scripts/collection-schedule';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { operatingSources } from '../../projects/ski-status/scripts/coverage-registry';
import { partnerGroup, partnerProvider, partnerReport, regionalAreas } from '../../projects/ski-status/scripts/regional-reports';
import { partnerDayLimit, RequestPolicy, requestState } from '../../projects/ski-status/scripts/request-policy';
import { skiDayStatus } from '../../src/features/ski-status/conditions';

const key = 'test-only-secret';
const target = regionalAreas.find(area => area.areaId === 'vail-mountain')!;
const other = regionalAreas.find(area => area.areaId === 'palisades-tahoe')!;
const retrievedAt = '2026-12-16T18:00:00Z';
const now = Date.parse(retrievedAt);
const updatedAt = '2026-12-16T17:00:00Z';
const payload = { resort: 482, updatedAt, status: { openFlag: 1 }, lifts: { total: 13, open: 7 },
    terrain: { runs: { total: 40, open: 8 } } };
const parse = (changes: Record<string, unknown>) => partnerReport(target, { ...payload, ...changes }, retrievedAt);
const partner = () => partnerGroup([target, other], 'all', key);
const clock = { now: () => now, wait: async () => {} };

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('Mountain News opt-in and identity checks', () => {
    it('requires a key and explicit eligible IDs, and never enables the API for personal collection', () => {
        vi.stubEnv('SKI_MOUNTAIN_NEWS_AREAS', undefined);
        vi.stubEnv('SKI_MOUNTAIN_NEWS_API_KEY', key);
        const providers = (scope: 'hosted' | 'local') => operatingSources(conditionsReportSources(scope));
        expect(providers('hosted').has(target.areaId)).toBe(false);
        vi.stubEnv('SKI_MOUNTAIN_NEWS_AREAS', target.areaId);
        vi.stubEnv('SKI_MOUNTAIN_NEWS_API_KEY', undefined);
        expect(() => providers('hosted')).toThrow(/API key/);
        expect(providers('local').get(target.areaId)).toEqual(['OnTheSnow']);
        vi.stubEnv('SKI_MOUNTAIN_NEWS_API_KEY', key);
        expect(providers('hosted').get(target.areaId)).toEqual([partnerProvider]);
        expect(providers('hosted').has(other.areaId)).toBe(false);
        for (const id of ['invalid', 'red-lodge-mountain', 'big-sky-resort']) {
            vi.stubEnv('SKI_MOUNTAIN_NEWS_AREAS', id);
            expect(() => providers('hosted')).toThrow(/ineligible/);
        }
        vi.stubEnv('SKI_MOUNTAIN_NEWS_AREAS', 'all');
        expect(providers('hosted').size).toBe(439);
        expect(providers('local').size).toBe(441);
    });

    it('matches resort IDs, validates both published clock names and rejects bad totals', () => {
        const report = parse({ updatedAt: undefined, updatedDt: updatedAt });
        expect(report).toMatchObject({ status: 'limited', reportedAt: updatedAt, source: { name: partnerProvider, exportable: false } });
        expect(skiDayStatus(report, now)).toBe('limited');
        expect(skiDayStatus(report, now + 86_400_000)).toBe('unknown');
        expect(() => parse({ resort: 1234 })).toThrow(/wrong resort/);
        expect(() => parse({ updatedAt: undefined })).toThrow(/time/);
        expect(() => parse({ updatedDt: retrievedAt })).toThrow(/time/);
        expect(() => parse({ updatedAt: '2026-12-17T10:00:00Z' })).toThrow(/Future/);
        expect(() => parse({ lifts: { total: 2, open: 3 } })).toThrow();
        expect(() => parse({ terrain: { km: { total: 2, open: 3 } } })).toThrow(/inconsistent/);
        expect(() => parse({ status: { openFlag: 7 } })).toThrow();
    });

    it('requires corroborated skiing and does not manufacture closures, totals or terrain', () => {
        expect(parse({ terrain: { km: { open: 1.5, total: 4 } } }).status).toBe('limited');
        expect(parse({ terrain: { runs: { total: 6, openPercent: 50 } } }).trails?.open).toBeUndefined();
        expect(parse({ terrain: { runs: { total: 6, open: 0, openPercent: 50 } } }).status).toBe('unknown');
        expect(parse({ lifts: undefined }).status).toBe('unknown');
        for (const openFlag of [2, 3, 4, 5, 6]) {
            expect(parse({ status: { openFlag } }).status).toBe('unknown');
            expect(parse({ status: { openFlag }, lifts: undefined, terrain: undefined }).status)
                .toBe(openFlag <= 3 ? 'temporarily-closed' : 'unknown');
        }
    });
});

describe('metered partner collection', () => {
    it('sends credentials only in a fixed-origin header and isolates malformed resort results', async () => {
        const fetch = vi.fn<(url: URL, options: RequestInit) => Promise<Response>>(async () => Response.json(payload));
        vi.stubGlobal('fetch', fetch);
        vi.useFakeTimers({ now, toFake: ['Date'] });
        const group = partner();
        const state = requestState.parse({});
        const policy = new RequestPolicy(state, Infinity, clock);
        expect((await group.collect([target]))[0].status).toBe('rejected');
        expect(fetch).not.toHaveBeenCalled();
        const result = await policy.run(() => group.collect([target, other]));
        expect(result.map(row => row.status)).toEqual(['fulfilled', 'rejected']);
        const [url, init] = fetch.mock.calls[0];
        expect(url.href).toBe('https://partner-api.onthesnow.com/resort/482/snowreport');
        expect(init).toMatchObject({ redirect: 'error', headers: { 'x-api-key': key } });
        expect(JSON.stringify({ group, state, result, stats: policy.stats })).not.toContain(key);
        expect(state.partnerUsage).toHaveLength(2);
    });

    it.each([401, 403, 429])('blocks sibling paths and persists HTTP %i across cold starts', async status => {
        const fetch = vi.fn(async () => new Response('denied', { status, headers: { 'retry-after': '1200' } }));
        vi.stubGlobal('fetch', fetch);
        const state = requestState.parse({});
        const policy = new RequestPolicy(state, Infinity, clock);
        await policy.run(() => partner().collect([target, other]));
        const restored = new RequestPolicy(requestState.parse(JSON.parse(JSON.stringify(state))), Infinity, clock);
        await restored.run(() => partner().collect([other]));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(state.partnerUsage).toHaveLength(1);
        expect(restored.stats.deferred).toBe(1);
        expect(policy.stats.denied).toBe(status === 429 ? 0 : 1);
    });

    it('reserves the last partner request across restarts and defers the request if the save fails', async () => {
        const fetch = vi.fn(async () => Response.json(payload));
        vi.stubGlobal('fetch', fetch);
        const initial = requestState.parse({ partnerUsage: Array<number>(partnerDayLimit - 1).fill(now - 1) });
        const failed = new RequestPolicy(requestState.parse(initial), Infinity, clock, async () => { throw Error('write failed'); });
        await failed.run(() => partner().collect([target]));
        expect(fetch).not.toHaveBeenCalled();
        expect(failed.stats.deferred).toBe(1);

        let saved = initial;
        const state = requestState.parse(initial);
        const first = new RequestPolicy(state, Infinity, clock, async () => { saved = requestState.parse(state); });
        await first.run(() => partner().collect([target]));
        const restored = new RequestPolicy(saved, Infinity, clock);
        await restored.run(() => partner().collect([other]));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(restored.stats.deferred).toBe(1);
    });

    it('checks the remaining request time after a slow budget write', async () => {
        const fetch = vi.fn(async () => Response.json(payload));
        vi.stubGlobal('fetch', fetch);
        let time = now;
        const state = requestState.parse({});
        const policy = new RequestPolicy(state, now + 2000, { ...clock, now: () => time }, async () => { time += 1500; });
        await policy.run(() => partner().collect([target]));
        expect(fetch).not.toHaveBeenCalled();
        expect(state.partnerUsage).toEqual([now]);
        expect(policy.stats).toMatchObject({ deferred: 1, requests: 0 });
    });

    it('charges failed attempts, expires old requests and caps each tick including forced ticks', async () => {
        const fetch = vi.fn(async () => new Response('down', { status: 500 }));
        vi.stubGlobal('fetch', fetch);
        const usage = Array<number>(partnerDayLimit).fill(now - 1);
        usage[0] = now - 86_400_000;
        const state = requestState.parse({ partnerUsage: usage });
        const policy = new RequestPolicy(state, Infinity, clock);
        await policy.run(() => partner().collect([target, other]));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(state.partnerUsage).toHaveLength(partnerDayLimit);
        expect(policy.stats).toMatchObject({ failed: 1, deferred: 1 });
        const schedule = collectorState.parse({});
        const batch = regionalAreas.slice(0, 30);
        const due = (force: boolean) => {
            const selection = selectWork(schedule, now, 'reports', true, force);
            return batch.filter(area => selection.due(partnerProvider, area.areaId));
        };
        expect(due(false)).toHaveLength(24);
        expect(due(false)).toHaveLength(6);
        expect(due(true)).toHaveLength(24);
    });
});
