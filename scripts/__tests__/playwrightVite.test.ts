// @vitest-environment node
import { resolve } from 'node:path';
import { resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function cacheDir(configFile: string, mode = 'development') {
    const config = await resolveConfig({ configFile, mode, logLevel: 'silent' }, 'serve');
    return resolve(config.cacheDir);
}

describe('Vite dependency caches', () => {
    afterEach(() => vi.unstubAllEnvs());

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
