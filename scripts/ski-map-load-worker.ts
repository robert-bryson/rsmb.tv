import { on, once } from 'node:events';
import { constants, setPriority } from 'node:os';
import { parentPort, Worker, type MessagePort } from 'node:worker_threads';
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
        const startCommand = await commands.next();
        if (startCommand.done) return;
        const [runnerStart] = startCommand.value;
        if (typeof runnerStart !== 'number' || !Number.isSafeInteger(runnerStart)) throw new Error('Expected CPU load start time');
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
        const stopCommand = await commands.next();
        if (stopCommand.done) return;
        if (stopCommand.value[0] !== 'stop') throw new Error('Expected CPU load stop');
        if (!measured) measure();
    } finally {
        clearTimeout(timer);
        await Promise.all(threads.map(thread => thread.terminate()));
        await commands.return?.();
    }
}

export async function runLoadThread(port: MessagePort) {
    port.postMessage('ready');
    const [deadline] = await once(port, 'message');
    if (!Number.isFinite(deadline) || deadline > performance.now() + durationMs) throw new Error('Invalid CPU deadline');
    let value = 1;
    let active = false;
    while (performance.now() < deadline) {
        for (let i = 1; i <= 100_000; i++) value = Math.sqrt(i + value);
        if (!active) port.postMessage('active');
        active = true;
    }
    if (!Number.isFinite(value)) throw new Error('Invalid CPU calculation');
}

interface LoadChannel extends NodeJS.EventEmitter {
    readonly connected: boolean;
    send?(event: LoadEvent): void;
    disconnect?(): void;
}

export async function runLoadProcess(channel: LoadChannel, priority: string, workerCount: string) {
    const count = parseWorkerCount(workerCount);
    if (!channel.connected || !channel.send || !count || (priority !== 'normal' && priority !== 'background')) {
        throw new Error('Invalid CPU worker group');
    }
    if (priority === 'background' && process.platform !== 'darwin') setPriority(constants.priority.PRIORITY_LOW);
    // A closed channel ends the command stream and releases the threads.
    const commands = on(channel, 'message', { close: ['disconnect'] });
    try {
        await runLoadGroup(count, commands, event => {
            if (channel.connected) channel.send?.(event);
        });
    } finally {
        if (channel.connected) channel.disconnect?.();
    }
}

if (import.meta.main) {
    if (parentPort) await runLoadThread(parentPort);
    else await runLoadProcess(process, process.argv[2], process.argv[3]);
}
