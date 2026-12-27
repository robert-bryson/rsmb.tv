import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { skiAssetsRoot } from './ski-asset-files.ts';
import { serveSkiAssets } from './ski-assets-plugin.ts';
import { serveSkiMapBenchmark } from './ski-map-fixtures.ts';

const outDir = await mkdtemp(join(tmpdir(), 'ski-map-performance-'));
process.env.VITE_CARTO_API_KEY = 'browser-test-key';
process.env.VITE_ARCGIS_API_KEY = 'browser-test-key';
delete process.env.CARTO_API_KEY;

let server;
try {
    // Use CI's tracked posts so a clean checkout produces the same app shell.
    // Keep the real ski catalog and serve local assets without copying the NAS.
    await build({ mode: 'trip-test', logLevel: 'warn', build: { outDir, emptyOutDir: false, copyPublicDir: false } });
    server = await preview({
        configFile: false, build: { outDir }, publicDir: false,
        preview: { host: '127.0.0.1', port: 0 },
        plugins: [{
            name: 'ski-map-performance-assets',
            configurePreviewServer(server) {
                server.middlewares.use(serveSkiMapBenchmark);
                server.middlewares.use(serveSkiAssets(skiAssetsRoot()));
            },
        }],
    });
    const baseURL = server.resolvedUrls?.local[0];
    if (!baseURL) throw new Error('No local ski map preview URL');
    const child = spawn(process.execPath, [
        'node_modules/@playwright/test/cli.js', 'test', 'tests/e2e/ski-map-performance.spec.ts',
        '--workers=1', '--trace=off', ...process.argv.slice(2),
    ], {
        stdio: 'inherit',
        env: { ...process.env, SKI_MAP_PERFORMANCE: 'bundle', PLAYWRIGHT_WEBKIT: '1',
            PLAYWRIGHT_SKIP_WEB_SERVER: '1', PLAYWRIGHT_BASE_URL: baseURL },
    });
    const [code] = await once(child, 'exit');
    process.exitCode = code ?? 1;
} finally {
    await server?.close();
    await rm(outDir, { recursive: true, force: true });
}
