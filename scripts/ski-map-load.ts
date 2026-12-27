import { fork } from 'node:child_process';
import { once } from 'node:events';
import { availableParallelism } from 'node:os';

type LoadPlan = { normal: number; background: number };
type LoadGroup = { priority: keyof LoadPlan; workers: number };
type LoadSample = { startedAt: number; elapsedMs: number; cpuMs: number; activeWorkers: number };
export type LoadEvent = 'ready' | 'active' | LoadSample;

export function parseWorkerCount(count = '0') {
    if (!/^\d+$/.test(count) || Number(count) > 32) throw new Error('SKI_MAP_CPU_WORKERS must be an integer from 0 to 32');
    return Number(count);
}

export function planMapLoad(count: string | undefined, policy: string | undefined, runnerLoad: boolean,
    cpus = availableParallelism()): LoadPlan {
    const workers = parseWorkerCount(count);
    if (policy !== undefined && policy !== 'shared' && policy !== 'saturate') {
        throw new Error('SKI_MAP_CPU_POLICY must be shared or saturate');
    }
    // Game Mode can give headless WebKit background priority. Leave room for
    // that class to run even when the test runner also keeps one CPU busy.
    const slots = Math.max(0, cpus - 1 - Number(runnerLoad));
    const normal = policy === 'saturate' ? workers : Math.min(workers, slots);
    return { normal, background: workers - normal };
}

function launchGroup(priority: keyof LoadPlan, workers: number) {
    const clamp = priority === 'background' && process.platform === 'darwin';
    const child = fork(new URL('./ski-map-load-worker.ts', import.meta.url), [priority, String(workers)], {
        execPath: clamp ? '/usr/sbin/taskpolicy' : process.execPath,
        execArgv: clamp ? ['-c', 'background', process.execPath] : [],
    });
    let sample: LoadSample | undefined;
    let failure: Error | undefined;
    let state: 'ready' | 'started' | 'stopped' = 'ready';
    function cancel() {
        if (child.connected) child.disconnect();
    }
    function fail(error: Error) {
        failure ??= error;
        cancel();
    }

    // A failed spawn has no PID or exit event. Keep the error listener
    // through teardown, including a peer closing its channel after ready.
    const exited = new Promise<void>(resolve => {
        child.on('error', error => {
            fail(error);
            if (!child.pid) resolve();
        });
        child.once('exit', (code, signal) => {
            if (code !== 0) failure ??= new Error(`exited with ${signal ?? code}`);
            resolve();
        });
    });
    child.on('message', (message: LoadEvent) => {
        if (typeof message === 'object') sample = message;
    });
    function send(command: number | 'stop') {
        if (!child.connected) {
            failure ??= new Error('disconnected');
            return;
        }
        child.send(command, error => { if (error) fail(error); });
    }

    return {
        ready: Promise.race([once(child, 'message'), exited]).then(reply => {
            if (reply?.[0] !== 'ready') throw failure ?? new Error(`Failed to prepare ${priority} CPU workers`);
        }),
        exited,
        cancel,
        async start(startedAt: number) {
            if (state !== 'ready') return;
            state = 'started';
            // Resolve on actual work, an expired window, or a failed child.
            const active = Promise.race([once(child, 'message'), exited]);
            send(startedAt);
            await active.catch(fail);
        },
        async stop() {
            if (state === 'ready') fail(new Error('stopped before start'));
            else if (state === 'started') send('stop');
            state = 'stopped';
            await exited;
            if (!sample) failure ??= new Error('missing measurement');
            else if (sample.activeWorkers !== workers || !(sample.cpuMs > 0 && sample.elapsedMs > 0)) {
                failure ??= new Error('incomplete CPU load');
            }
            return { priority, workers, sample, failure };
        },
    };
}

export async function prepareMapLoad(plan: LoadPlan) {
    const groups: ReturnType<typeof launchGroup>[] = [];
    try {
        for (const priority of ['normal', 'background'] as const) {
            if (plan[priority]) groups.push(launchGroup(priority, plan[priority]));
        }
        await Promise.all(groups.map(group => group.ready));
    } catch (error) {
        for (const group of groups) group.cancel();
        // A synchronous fork error can occur before Promise.all observes ready.
        await Promise.allSettled(groups.flatMap(group => [group.ready, group.exited]));
        throw error;
    }
    return {
        async start(startedAt = Date.now()) {
            // Let the background group report work before the normal group
            // can starve it. Both groups still use the same deadline.
            for (const group of groups.toReversed()) await group.start(startedAt);
        },
        async stop() {
            const results = await Promise.all(groups.map(group => group.stop()));
            const cpuLoad: (LoadGroup & LoadSample)[] = [];
            const cpuLoadErrors: string[] = [];
            for (const { priority, workers, sample, failure } of results) {
                if (sample) cpuLoad.push({ priority, workers, ...sample });
                if (failure) cpuLoadErrors.push(`${priority} CPU workers (${workers}): ${failure.message}`);
            }
            return { cpuLoad, cpuLoadErrors };
        },
    };
}
