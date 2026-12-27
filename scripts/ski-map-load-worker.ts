import { on, once } from 'node:events';
import { constants, setPriority } from 'node:os';
import { parentPort, Worker } from 'node:worker_threads';
import { parseWorkerCount, type LoadEvent } from './ski-map-load.ts';

const durationMs = 12_500;

// All groups share the runner's budget. Convert it to a local monotonic
// deadline and never grant extra time if the wall clock moves backwards.
export function remainingLoadMs(runnerStart: number, now: number) {
    return Math.min(durationMs, Math.max(0, runnerStart + durationMs - now));
}

export async function runLoadGroup(count: number, commands: AsyncIterator<unknown[]>, send: (event: LoadEvent) => void) {
    const threads: Worker[] = [];
    let timer;
    try {
        for (let i = 0; i < count; i++) threads.push(new Worker(new URL(import.meta.url)));
        await Promise.all(threads.map(thread => once(thread, 'message')));
        send('ready');
        const runnerStart = (await commands.next()).value?.[0];
        if (!Number.isSafeInteger(runnerStart)) throw new Error('Expected CPU load start time');
        const startedAt = Date.now();
        const start = performance.now();
        const remaining = remainingLoadMs(runnerStart, startedAt);
        const usage = process.cpuUsage();
        let activeWorkers = 0;
        let measured = false;
        function measure() {
            measured = true;
            const { user, system } = process.cpuUsage(usage);
            const elapsedMs = remaining ? performance.now() - start : 0;
            const cpuMs = remaining ? (user + system) / 1000 : 0;
            send({ startedAt, elapsedMs, cpuMs, activeWorkers });
        }
        for (const thread of threads) {
            thread.once('message', () => {
                if (++activeWorkers === count && !measured) send('active');
            });
            thread.postMessage(start + remaining);
        }
        timer = setTimeout(measure, remaining);
        if ((await commands.next()).value?.[0] !== 'stop') throw new Error('Expected CPU load stop');
        if (!measured) measure();
    } finally {
        clearTimeout(timer);
        await Promise.all(threads.map(thread => thread.terminate()));
    }
}

if (import.meta.main && parentPort) {
    parentPort.postMessage('ready');
    const [deadline] = await once(parentPort, 'message');
    let value = 1;
    let active = false;
    while (performance.now() < deadline) {
        for (let i = 1; i <= 100_000; i++) value = Math.sqrt(i + value);
        if (!active) parentPort.postMessage('active');
        active = true;
    }
    if (!Number.isFinite(value)) throw new Error('Invalid CPU calculation');
} else if (import.meta.main) {
    const priority = process.argv[2];
    const count = parseWorkerCount(process.argv[3]);
    if (!process.connected || !process.send || !count) throw new Error('Invalid CPU worker group');
    if (priority === 'background' && process.platform !== 'darwin') setPriority(constants.priority.PRIORITY_LOW);
    const abort = () => process.exit(0);
    process.once('disconnect', abort);
    // Queue both commands before signalling readiness. They can arrive together.
    await runLoadGroup(count, on(process, 'message'), event => process.send?.(event));
    process.off('disconnect', abort);
    process.disconnect?.();
}
