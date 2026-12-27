import { fork } from 'node:child_process';
import { once } from 'node:events';
import { availableParallelism } from 'node:os';

type LoadPlan = { normal: number; background: number };
export type LoadSample = { startedAt: number; elapsedMs: number; cpuMs: number };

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
    const exited = once(child, 'exit');
    const ready = Promise.race([once(child, 'message'), exited]).then(([message]) => {
        if (message !== 'ready') throw new Error(`Failed to prepare ${priority} CPU workers`);
    });
    let sample: LoadSample | undefined;
    child.on('message', message => {
        if (typeof message === 'object' && message !== null && 'cpuMs' in message) sample = message as LoadSample;
    });
    return {
        ready,
        start: () => child.send('start'),
        cancel: () => { if (child.connected) child.disconnect(); },
        async stop() {
            if (child.connected) child.send('stop');
            const [code] = await exited;
            if (code !== 0 || !sample) throw new Error(`Missing CPU measurement for ${priority} workers`);
            return { priority, workers, ...sample };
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
        throw error;
    }
    return {
        start: () => groups.forEach(group => group.start()),
        async stop() {
            const results = await Promise.allSettled(groups.map(group => group.stop()));
            return results.map(result => {
                if (result.status === 'rejected') throw result.reason;
                return result.value;
            });
        },
    };
}
