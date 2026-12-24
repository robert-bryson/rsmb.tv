import { scotlandImages } from './traffic-scotland-image.ts';
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import { drivingDirectory, drivingRefreshMs } from '../shared/skiDriving.ts';

const exec = promisify(execFile);
const retryInterval = 5 * 60_000;

async function waitForManifest(refresh: Promise<void>, waitMs: number) {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([refresh, new Promise<void>(resolve => { deadline = setTimeout(resolve, waitMs); })]);
    } finally {
        clearTimeout(deadline);
    }
}

export function skiDrivingDevPlugin(enabled: boolean, udotKey?: string): Plugin {
    const env = udotKey ? { ...process.env, UDOT_API_KEY: udotKey } : process.env;
    return {
        name: 'ski-driving-dev',
        apply: 'serve',
        configureServer(server) {
            if (!enabled) return;
            const manifestRoute = `/${drivingDirectory}/manifest.json`;
            const manifestPath = resolve(server.config.root, manifestRoute.slice(1));
            const command = ['--import', 'tsx/esm', 'projects/ski-status/scripts/sync-driving.ts'];
            let refresh: Promise<void> | undefined;
            let lastAttempt = -Infinity;

            async function refreshIfDue() {
                const published = await stat(manifestPath).catch(error => {
                    if (error.code !== 'ENOENT') throw error;
                    return undefined;
                });
                const now = Date.now();
                if (published && published.mtimeMs <= now && now - published.mtimeMs < drivingRefreshMs) return;
                if (refresh) return refresh;
                if (now - lastAttempt < retryInterval) return;
                lastAttempt = now;
                refresh = exec(process.execPath, command, { cwd: server.config.root, env }).then(() => undefined, error => {
                    server.config.logger.warn(`Could not refresh local ski driving. ${error.message}`);
                }).finally(() => { refresh = undefined; });
                return refresh;
            }

            server.middlewares.use((request, _response, next) => {
                if (request.method !== 'GET' || request.url?.split('?')[0] !== manifestRoute) {
                    next();
                    return;
                }
                void waitForManifest(refreshIfDue(), 17_000).then(() => next(), next);
            });
            server.middlewares.use(scotlandImages());
        },
    };
}
