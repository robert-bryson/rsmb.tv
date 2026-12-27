import { on, once } from 'node:events';
import { constants, setPriority } from 'node:os';
import { parentPort, Worker } from 'node:worker_threads';
import { parseWorkerCount, type LoadSample } from './ski-map-load.ts';

// Match the original 12.5 s stress run. Bound each thread independently
// in case the process that coordinates the threads cannot run on time.
const durationMs = 12_500;

if (parentPort) {
    parentPort.postMessage('ready');
    const [deadline] = await once(parentPort, 'message');
    let value = 1;
    while (performance.now() < deadline) {
        for (let i = 1; i <= 100_000; i++) value = Math.sqrt(i + value);
    }
    parentPort.postMessage(value);
} else {
    const priority = process.argv[2];
    const count = parseWorkerCount(process.argv[3]);
    if (!process.connected || !process.send || !count) throw new Error('Invalid CPU worker group');
    if (priority === 'background' && process.platform !== 'darwin') setPriority(constants.priority.PRIORITY_LOW);
    const abort = () => process.exit(0);
    process.once('disconnect', abort);
    const threads = Array.from({ length: count }, () => new Worker(new URL(import.meta.url)));
    await Promise.all(threads.map(thread => once(thread, 'message')));
    // Queue messages before signalling readiness. A fast failure
    // can put the start and stop messages in the same IPC read.
    const commands = on(process, 'message');
    process.send('ready');
    if ((await commands.next()).value?.[0] !== 'start') throw new Error('Expected CPU load start');
    const startedAt = Date.now();
    const start = performance.now();
    const usage = process.cpuUsage();
    for (const thread of threads) thread.postMessage(start + durationMs);

    let sample: LoadSample | undefined;
    function measure() {
        const { user, system } = process.cpuUsage(usage);
        sample = { startedAt, elapsedMs: Math.round(performance.now() - start), cpuMs: Math.round((user + system) / 1000) };
    }
    const timer = setTimeout(measure, durationMs);
    if ((await commands.next()).value?.[0] !== 'stop') throw new Error('Expected CPU load stop');
    clearTimeout(timer);
    if (!sample) measure();
    await Promise.all(threads.map(thread => thread.terminate()));
    process.send(sample);
    process.off('disconnect', abort);
    process.disconnect?.();
}
