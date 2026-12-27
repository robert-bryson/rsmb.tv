// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer, resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function cacheDir(configFile: string, mode = 'development') {
    const config = await resolveConfig({ configFile, mode, logLevel: 'silent' }, 'serve');
    return resolve(config.cacheDir);
}

it('serves Playwright pages and workers without Fast Refresh or inline source maps', async ({ onTestFinished }) => {
    const cache = await mkdtemp(resolve(tmpdir(), 'playwright-vite-test-'));
    onTestFinished(() => rm(cache, { recursive: true, force: true }));
    const server = await createServer({
        configFile: 'scripts/playwright-vite.config.ts',
        cacheDir: cache,
        logLevel: 'silent',
        server: { middlewareMode: true, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
        const html = await server.transformIndexHtml('/', '<html><head></head><body></body></html>');
        expect(html).not.toContain('/@react-refresh');
        for (const path of ['/src/pages/SkiStatus.tsx', '/src/index.css', '/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs']) {
            const result = await server.transformRequest(path);
            expect(result?.code.length, path).toBeGreaterThan(0);
            expect(result?.code, path).not.toContain('sourceMappingURL=data:');
            // Vite appends a fallback map to JS unless mappings is explicitly empty.
            if (!path.endsWith('.css')) expect(result?.map?.mappings === '', path).toBe(true);
        }
    } finally {
        await server.close();
    }
});

describe('Vite dependency caches', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('minifies third-party dependencies only on the Playwright server', async () => {
        const server = (configFile: string) => resolveConfig({ configFile, logLevel: 'silent' }, 'serve');
        const browser = await server('scripts/playwright-vite.config.ts');
        const site = await server('vite.config.ts');
        expect(browser.optimizeDeps.rolldownOptions?.output?.minify).toBe(true);
        expect(site.optimizeDeps.rolldownOptions?.output?.minify).toBeFalsy();
    });

    it('uses the cache override only for the Playwright server', async () => {
        // The build tests start Vite in both modes. Replacing the browser's
        // optimized dependencies breaks the next lazy import, such as hls.js.
        const browser = resolve('node_modules/.vite-camera-test');
        vi.stubEnv('PLAYWRIGHT_VITE_CACHE_DIR', browser);
        expect(await cacheDir('scripts/playwright-vite.config.ts')).toBe(browser);
        expect(await cacheDir('vite.config.ts', 'development')).not.toBe(browser);
        expect(await cacheDir('vite.config.ts', 'test')).not.toBe(browser);
        vi.stubEnv('VITEST', undefined);
        expect(await cacheDir('vite.config.ts')).not.toBe(browser);
    });

    it('separates the default browser, unit and site caches even in development mode', async () => {
        vi.stubEnv('PLAYWRIGHT_VITE_CACHE_DIR', undefined);
        const unit = await cacheDir('vite.config.ts');
        vi.stubEnv('VITEST', undefined);
        const site = await cacheDir('vite.config.ts');
        const browser = await cacheDir('scripts/playwright-vite.config.ts');
        expect(browser).toBe(resolve('node_modules/.vite-playwright'));
        expect(site).not.toBe(browser);
        expect(unit).not.toBe(browser);
        expect(unit).not.toBe(site);
    });
});
