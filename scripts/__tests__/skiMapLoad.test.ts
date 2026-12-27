// @vitest-environment node
import { setTimeout as delay } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { planMapLoad, prepareMapLoad } from '../ski-map-load.ts';

describe('ski map CPU contention', () => {
    it('keeps all workers busy without filling every CPU with higher priority work', () => {
        expect(planMapLoad('16', undefined, false, 12)).toEqual({ normal: 11, background: 5 });
        expect(planMapLoad('16', undefined, true, 12)).toEqual({ normal: 10, background: 6 });
        expect(planMapLoad('3', undefined, true, 12)).toEqual({ normal: 3, background: 0 });
        expect(planMapLoad('2', undefined, true, 1)).toEqual({ normal: 0, background: 2 });
    });

    it('can reproduce the all-normal control and leaves ordinary benchmarks alone', () => {
        expect(planMapLoad('16', 'saturate', true, 12)).toEqual({ normal: 16, background: 0 });
        expect(planMapLoad(undefined, undefined, false, 12)).toEqual({ normal: 0, background: 0 });
    });

    it('rejects invalid or unbounded workloads', () => {
        for (const input of ['-1', '1.5', '2e2', '3x', '10000']) {
            expect(() => planMapLoad(input, undefined, false, 12)).toThrow('SKI_MAP_CPU_WORKERS');
        }
        expect(() => planMapLoad('16', 'typo', true, 12)).toThrow('SKI_MAP_CPU_POLICY');
    });

    it('can stop immediately after starting, even if both messages arrive together', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        load.start();
        expect(await load.stop()).toMatchObject([{ priority: 'normal', workers: 1 }]);
    });

    it('starts both groups on demand and collects actual CPU time on early shutdown', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 1 });
        const start = Date.now();
        load.start();
        await delay(100);
        const results = await load.stop();
        expect(results.map(group => group.priority)).toEqual(['normal', 'background']);
        for (const result of results) {
            expect(result.startedAt).toBeGreaterThanOrEqual(start);
            expect(result.cpuMs).toBeGreaterThan(0);
            expect(result.elapsedMs).toBeGreaterThan(0);
        }
    });
});
