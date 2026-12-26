import { webkit } from '@playwright/test';
import { once } from 'node:events';

// The test process owns this browser. Close it on normal teardown and if
// the parent exits unexpectedly. Never expose browser control off loopback.
const disconnected = once(process, 'disconnect');
const [options] = await once(process, 'message');
const server = await webkit.launchServer({ ...options, host: '127.0.0.1', port: 0 });
try {
    if (process.connected) process.send?.(server.wsEndpoint());
    await disconnected;
} finally {
    await server.close();
}
