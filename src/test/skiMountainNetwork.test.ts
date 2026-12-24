import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '../data/fetchCache';
import { loadMountainNetwork, mountainNetworkSchema } from '../features/ski-status/mountainNetwork';

const path = [[-120, 39], [-120, 39.01]];
const lift = { name: 'Peak', kind: 'chair_lift', low: 2000, high: 2400, seats: 4, path };
const network = { outline: path, lifts: [lift] };

describe('mountain network validation', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        clearCache();
        vi.useRealTimers();
    });

    it.each([
        { outline: [] }, { outline: [[181, 48]] }, { outline: [[15, 90]] }, { range: [100, 50] },
        { lifts: [] }, { lifts: [{ ...lift, path: [] }] }, { lifts: [{ ...lift, low: 2500 }] },
        { lifts: [{ ...lift, seats: 2400 }] }, { lifts: [{ ...lift, kind: 'gondola' }] },
        { trails: [{ name: 'Lower', use: 'nordic', path: [path[0]] }] },
        { runs: [{ name: 'Home', grade: 'unrated', convention: 'europe', path }] },
    ])('rejects unsafe camera or drawing data %j', invalid => {
        expect(mountainNetworkSchema.safeParse({ ...network, ...invalid }).success).toBe(false);
    });

    it('discards a malformed 200 response, then shares the retry across callers', async () => {
        const get = vi.fn()
            .mockResolvedValueOnce(Response.json({ ...network, outline: null }))
            .mockResolvedValueOnce(Response.json(network));
        vi.stubGlobal('fetch', get);
        await expect(loadMountainNetwork('heavenly')).rejects.toThrow();
        const results = await Promise.all([loadMountainNetwork('heavenly'), loadMountainNetwork('heavenly')]);
        expect(results).toEqual([network, network]);
        expect(get).toHaveBeenCalledTimes(2);
        expect(get.mock.calls[0][0]).toMatch(/\/ski-mountains-[a-f0-9]{16}\/heavenly\.json$/);
    });

    it('aborts a stalled request and lets Refit issue a new one', async () => {
        vi.useFakeTimers();
        const get = vi.fn<typeof fetch>()
            .mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
            }))
            .mockResolvedValueOnce(Response.json(network));
        vi.stubGlobal('fetch', get);
        const pending = expect(loadMountainNetwork('heavenly')).rejects.toThrow('aborted');
        await vi.advanceTimersByTimeAsync(12_000);
        await pending;
        await expect(loadMountainNetwork('heavenly')).resolves.toEqual(network);
        expect(get).toHaveBeenCalledTimes(2);
    });

    it('checks the area ID before requesting any files', () => {
        const get = vi.fn();
        vi.stubGlobal('fetch', get);
        expect(() => loadMountainNetwork('../other')).toThrow();
        expect(get).not.toHaveBeenCalled();
    });
});
