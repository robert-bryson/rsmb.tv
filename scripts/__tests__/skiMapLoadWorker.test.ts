// @vitest-environment node
import { EventEmitter, once } from 'node:events';
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';
import type { LoadEvent } from '../ski-map-load.ts';
import { runLoadProcess, runLoadThread } from '../ski-map-load-worker.ts';

async function threadMessages(deadline: unknown) {
    const { port1, port2 } = new MessageChannel();
    try {
        const run = runLoadThread(port1);
        expect(await once(port2, 'message')).toEqual(['ready']);
        port2.postMessage(deadline);
        await run;
        const messages: unknown[] = [];
        for (let event = receiveMessageOnPort(port2); event; event = receiveMessageOnPort(port2)) {
            messages.push(event.message);
        }
        return messages;
    } finally {
        port1.close();
        port2.close();
    }
}

describe('ski map CPU thread', () => {
    it.each([NaN, Infinity, Number.MAX_VALUE, '123', null])('rejects an invalid deadline of %s', async deadline => {
        await expect(threadMessages(deadline)).rejects.toThrow('Invalid CPU deadline');
    });

    it('skips expired work without reporting activity', async () => {
        expect(await threadMessages(0)).toEqual([]);
    });

    it('reports activity once across multiple blocks of work', async () => {
        // The worker spins synchronously, so advance the clock on each read.
        let now = 0;
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => ++now);
        try {
            expect(await threadMessages(20)).toEqual(['active']);
        } finally {
            clock.mockRestore();
        }
    });
});

describe('ski map CPU process', () => {
    function createChannel() {
        const channel = Object.assign(new EventEmitter(), { connected: true, send: vi.fn<(event: LoadEvent) => void>() });
        return Object.assign(channel, {
            disconnect: vi.fn(() => {
                channel.connected = false;
                channel.emit('disconnect');
            }),
        });
    }

    it.each([['backgrond', '1'], ['normal', '0'], ['normal', '33']])('rejects invalid group %s / %s', async (priority, count) => {
        const channel = createChannel();
        channel.send.mockImplementation(channel.disconnect);
        await expect(runLoadProcess(channel, priority, count)).rejects.toThrow();
        expect(channel.send).not.toHaveBeenCalled();
    });

    it('requires an open parent channel', async () => {
        const channel = createChannel();
        channel.disconnect();
        await expect(runLoadProcess(channel, 'normal', '1')).rejects.toThrow('Invalid CPU worker group');
        const missingSend = Object.assign(new EventEmitter(), { connected: true });
        await expect(runLoadProcess(missingSend, 'normal', '1')).rejects.toThrow('Invalid CPU worker group');
    });

    it('sends a single measurement before disconnecting and releases its listeners', async () => {
        const channel = createChannel();
        channel.send.mockImplementation(event => {
            if (event === 'ready') channel.emit('message', Date.now());
            if (event === 'active') channel.emit('message', 'stop');
        });
        await runLoadProcess(channel, 'normal', '2');
        expect(channel.send.mock.calls).toEqual([
            ['ready'], ['active'], [expect.objectContaining({ activeWorkers: 2, cpuMs: expect.any(Number) })],
        ]);
        expect(channel.disconnect).toHaveBeenCalledTimes(1);
        expect(channel.eventNames()).toEqual([]);
    });

    it('does not send a late ready message when the parent leaves during setup', async () => {
        const channel = createChannel();
        const run = runLoadProcess(channel, 'normal', '1');
        channel.disconnect();
        await run;
        expect(channel.send).not.toHaveBeenCalled();
        expect(channel.disconnect).toHaveBeenCalledTimes(1);
        expect(channel.eventNames()).toEqual([]);
    });
});
