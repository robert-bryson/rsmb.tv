// @vitest-environment node
import { fork as spawnGroup, type ChildProcess } from 'node:child_process';
import { EventEmitter, on, once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planMapLoad, prepareMapLoad, type LoadEvent } from '../ski-map-load.ts';
import { remainingLoadMs, runLoadGroup } from '../ski-map-load-worker.ts';

vi.mock('node:child_process', { spy: true });
const fork = vi.mocked(spawnGroup);
const original = await vi.importActual<typeof import('node:child_process')>('node:child_process');
afterEach(() => { fork.mockReset(); });

describe('ski map CPU contention', () => {
    it('shares the available CPUs with WebKit and the busy runner', () => {
        expect(planMapLoad('16', undefined, false, 12)).toEqual({ normal: 11, background: 5 });
        expect(planMapLoad('16', 'shared', true, 12)).toEqual({ normal: 10, background: 6 });
        expect(planMapLoad('3', undefined, true, 12)).toEqual({ normal: 3, background: 0 });
        expect(planMapLoad('2', undefined, true, 1)).toEqual({ normal: 0, background: 2 });
    });

    it('can reproduce the all-normal control and leaves ordinary benchmarks alone', async () => {
        expect(planMapLoad('32', 'saturate', true, 12)).toEqual({ normal: 32, background: 0 });
        const load = await prepareMapLoad(planMapLoad(undefined, undefined, false, 12));
        await load.start();
        expect(await load.stop()).toEqual({ cpuLoad: [], cpuLoadErrors: [] });
        expect(fork).not.toHaveBeenCalled();
    });

    it('rejects invalid or unbounded workloads', () => {
        for (const input of ['', '-1', '1.5', '2e2', '3x', '33', '10000']) {
            expect(() => planMapLoad(input, undefined, false, 12)).toThrow('SKI_MAP_CPU_WORKERS');
        }
        expect(() => planMapLoad('16', 'typo', true, 12)).toThrow('SKI_MAP_CPU_POLICY');
    });

    it('can stop immediately even if both messages arrive together', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        const starting = load.start();
        const { cpuLoad, cpuLoadErrors } = await load.stop();
        await starting;
        expect(cpuLoad).toMatchObject([{ priority: 'normal', workers: 1 }]);
        expect(cpuLoadErrors).toHaveLength(cpuLoad[0].activeWorkers ? 0 : 1);
    });

    it('returns the same measurement if two cleanup paths stop the load', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        await load.start();
        const child = fork.mock.results[0].value as ChildProcess;
        const send = vi.spyOn(child, 'send');
        const [first, second] = await Promise.all([load.stop(), load.stop()]);
        expect(send).toHaveBeenCalledTimes(1);
        expect(first.cpuLoadErrors).toEqual([]);
        expect(second).toEqual(first);
    });

    it('lets background threads do work before normal threads can starve them', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 1 });
        const [normal, background] = fork.mock.results.map(result => result.value as ChildProcess);
        const active = vi.fn();
        background.once('message', active);
        const send = vi.spyOn(normal, 'send');
        const start = Date.now();
        await load.start(start);
        const { cpuLoadErrors } = await load.stop();
        expect(cpuLoadErrors).toEqual([]);
        expect(active.mock.calls[0][0]).toBe('active');
        expect(active).toHaveBeenCalledBefore(send);
        expect(send.mock.calls[0][0]).toBe(start);
    });

    it('cancels the waiting group on an early stop without starting it later', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 1 });
        const normal = fork.mock.results[0].value as ChildProcess;
        const send = vi.spyOn(normal, 'send');
        const starting = load.start();
        const { cpuLoadErrors } = await load.stop();
        await starting;
        expect(send).not.toHaveBeenCalled();
        expect(normal.connected).toBe(false);
        expect(cpuLoadErrors).toContainEqual(expect.stringContaining('normal CPU workers (1): stopped before start'));
    });

    it('measures both groups after each thread has done work', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 1 });
        const start = Date.now();
        await load.start(start);
        const { cpuLoad, cpuLoadErrors } = await load.stop();
        expect(cpuLoadErrors).toEqual([]);
        expect(cpuLoad.map(group => group.priority)).toEqual(['normal', 'background']);
        for (const result of cpuLoad) {
            expect(result.startedAt).toBeGreaterThanOrEqual(start);
            expect(result.cpuMs).toBeGreaterThan(0);
            expect(result.elapsedMs).toBeGreaterThan(0);
        }
    });

    it('deducts late starts without extending the load if the clock moves back', () => {
        expect(remainingLoadMs(1000, 900)).toBe(12_500);
        expect(remainingLoadMs(1000, 4000)).toBe(9500);
        expect(remainingLoadMs(1000, 14_000)).toBe(0);
    });

    it('does not give a delayed child another 12.5 seconds of CPU time', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        await load.start(Date.now() - 12_501);
        const { cpuLoad, cpuLoadErrors } = await load.stop();
        expect(cpuLoad).toMatchObject([{ priority: 'normal', cpuMs: 0, elapsedMs: 0 }]);
        expect(cpuLoadErrors).toEqual([expect.stringContaining('normal')]);
    });

    it('measures once when the deadline passes before the stop command', async () => {
        const channel = new EventEmitter();
        const events: LoadEvent[] = [];
        await runLoadGroup(1, on(channel, 'message'), event => {
            events.push(event);
            if (event === 'ready') channel.emit('message', Date.now() - 12_500);
            if (typeof event === 'object') channel.emit('message', 'stop');
        });
        expect(events).toEqual(['ready', { startedAt: expect.any(Number), cpuMs: 0, elapsedMs: 0, activeWorkers: 0 }]);
    });

    it.each(['ready', 'active'])('cancels the group on disconnect at %s without sending a sample', async phase => {
        const channel = new EventEmitter();
        const events: LoadEvent[] = [];
        const commands = on(channel, 'message', { close: ['disconnect'] });
        await runLoadGroup(1, commands, event => {
            events.push(event);
            if (event === phase) channel.emit('disconnect');
            else if (event === 'ready') channel.emit('message', Date.now());
        });
        expect(events).toEqual(phase === 'ready' ? ['ready'] : ['ready', 'active']);
        expect(channel.listenerCount('message')).toBe(0);
    });

    it('cancels workers when the start command is malformed', async () => {
        const channel = new EventEmitter();
        const run = runLoadGroup(1, on(channel, 'message'), () => channel.emit('message', 'stop'));
        await expect(run).rejects.toThrow('Expected CPU load start time');
    });

    it('stops all active threads on a malformed command', async () => {
        const channel = new EventEmitter();
        const result = runLoadGroup(2, on(channel, 'message'), event => {
            if (event === 'ready') channel.emit('message', Date.now());
            if (event === 'active') channel.emit('message', 'unexpected');
        });
        await expect(result).rejects.toThrow('Expected CPU load stop');
    });

    it('preserves the channel error if a child fails during the run', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        await load.start();
        const child = fork.mock.results[0].value as ChildProcess;
        child.emit('error', new Error('IPC failure'));
        const { cpuLoadErrors } = await load.stop();
        expect(cpuLoadErrors).toEqual([expect.stringContaining('IPC failure')]);
        expect(child.connected).toBe(false);
    });

    it('rejects a failed spawn without waiting for an exit event', async () => {
        fork.mockImplementationOnce(file => original.fork(file, [], {
            execPath: '/missing/ski-map-test-node', execArgv: [],
        }));
        await expect(prepareMapLoad({ normal: 1, background: 0 })).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('reports a nonzero exit before the group signals readiness', async () => {
        fork.mockImplementationOnce(file => original.fork(file, [], { execArgv: ['--eval', 'process.exit(7)'] }));
        await expect(prepareMapLoad({ normal: 1, background: 0 })).rejects.toThrow('exited with 7');
    });

    it('preserves the signal when an active group terminates unexpectedly', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        await load.start();
        const child = fork.mock.results[0].value as ChildProcess;
        const exited = once(child, 'exit');
        child.kill('SIGTERM');
        await exited;
        expect(await load.stop()).toEqual({
            cpuLoad: [], cpuLoadErrors: [expect.stringContaining('exited with SIGTERM')],
        });
    });

    it('reports a send error if the channel closes between the connection check and the write', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 0 });
        const child = fork.mock.results[0].value as ChildProcess;
        const send = child.send.bind(child);
        vi.spyOn(child, 'send').mockImplementationOnce((...args) => {
            child.disconnect();
            return send(...args);
        });
        await load.start();
        expect(await load.stop()).toEqual({
            cpuLoad: [], cpuLoadErrors: [expect.stringMatching(/channel closed/i)],
        });
    });

    it('reports a disconnected group and retains the surviving sample', async () => {
        const load = await prepareMapLoad({ normal: 1, background: 1 });
        const child = fork.mock.results[0].value as ChildProcess;
        const exited = once(child, 'exit');
        child.disconnect();
        await exited;
        await load.start();
        const { cpuLoad, cpuLoadErrors } = await load.stop();
        expect(cpuLoad).toMatchObject([{ priority: 'background', workers: 1 }]);
        expect(cpuLoadErrors).toEqual([expect.stringContaining('normal')]);
    });

    it('reaps the first child if the second fork throws', async () => {
        fork.mockImplementationOnce(original.fork)
            .mockImplementationOnce(() => { throw new Error('Cannot fork'); });
        await expect(prepareMapLoad({ normal: 1, background: 1 })).rejects.toThrow('Cannot fork');
        const child = fork.mock.results[0].value as ChildProcess;
        expect(child.connected).toBe(false);
        expect(child.exitCode ?? child.signalCode).not.toBeNull();
    });
});
