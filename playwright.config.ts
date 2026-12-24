import { defineConfig, devices } from '@playwright/test';

function parsePort(value: string | undefined): number {
    if (value !== undefined && !/^\d+$/.test(value)) {
        throw new Error(`Invalid PLAYWRIGHT_PORT: ${value}`);
    }
    const port = Number(value ?? '4174');
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`Invalid PLAYWRIGHT_PORT: ${value}`);
    }
    return port;
}

const port = parsePort(process.env.PLAYWRIGHT_PORT);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const skipWebServer = process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1';
const splitTerrain = process.env.PLAYWRIGHT_SPLIT_TERRAIN === '1';
const terrain = /@ski-terrain\b/;

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    reporter: process.env.CI ? 'github' : 'list',
    use: {
        baseURL,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        // Software rendering on the hosted runner can block input for several
        // seconds. Run one terrain scene at a time alongside the other tests.
        ...(splitTerrain ? [{
            name: 'chromium-terrain',
            use: { ...devices['Desktop Chrome'] },
            grep: terrain,
            workers: 1,
            timeout: 150_000,
            expect: { timeout: 20_000 },
        }] : []),
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
            grepInvert: splitTerrain ? terrain : undefined,
        },
        ...(process.env.PLAYWRIGHT_WEBKIT === '1' ? [{
            name: 'webkit',
            use: { ...devices['Desktop Safari'] },
        }] : []),
    ],
    webServer: skipWebServer ? undefined : {
        env: {
            PLAYWRIGHT_VITE_CACHE_DIR: 'node_modules/.vite-playwright',
            VITE_CARTO_API_KEY: 'browser-test-key',
            VITE_ARCGIS_API_KEY: 'browser-test-key',
            CARTO_API_KEY: '',
            VITE_SKI_CONDITIONS_LOCAL: '0',
            VITE_SKI_DRIVING_LOCAL: '0',
        },
        command: `npm run build-flights && npx vite --config scripts/playwright-vite.config.ts --host 127.0.0.1 --port ${port} --strictPort`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
