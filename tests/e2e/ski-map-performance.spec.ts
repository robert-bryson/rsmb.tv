import { expect, test as base, type Page } from '@playwright/test';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { path, prepareBenchmark, skiMapTimings } from './fixtures/ski-map.ts';

const bundled = process.env.SKI_MAP_PERFORMANCE === 'bundle';
const runnerLoad = process.env.SKI_MAP_RUNNER_LOAD === '1';

const cpuSlowdown = 4;
const viewport = { width: 390, height: 844 };

// Playwright tears down test fixtures even when the test body times out.
// Collect every available mark before closing the independent contexts.
const test = base.extend<{ benchmark: { pages: Page[]; globe: boolean } }>({
    benchmark: async ({ browser, browserName, baseURL }, provide, testInfo) => {
        const webkit = browserName === 'webkit';
        const mobile = bundled ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {};
        const globe = bundled || webkit;
        const count = webkit && (!bundled || process.env.SKI_MAP_WEBKIT_STRESS === '1') ? 10 : 2;
        const pages: Page[] = [];
        try {
            const setup = await Promise.allSettled(Array.from({ length: count }, async (_, index) => {
                const page = await browser.newPage({ baseURL, viewport, ...mobile });
                pages[index] = page;
                await instrument(page, !webkit);
            }));
            for (const result of setup) if (result.status === 'rejected') throw result.reason;

            const startedAt = new Date().toISOString();
            console.log('Starting mobile ski map navigation', startedAt);
            const runnerDelay = monitorEventLoopDelay({ resolution: 10 });
            runnerDelay.enable();
            const stopLoad = runnerLoad ? loadRunner() : undefined;
            try {
                await provide({ pages, globe });
            } finally {
                stopLoad?.();
                runnerDelay.disable();
            }
            const report = {
                startedAt, status: testInfo.status, browser: browser.version(), bundled, runnerLoad,
                viewport, ...mobile, cpuSlowdown: webkit ? 1 : cpuSlowdown,
                maxRunnerDelayMs: Math.round(runnerDelay.max / 1e6),
                ...await skiMapTimings(pages, globe),
            };
            console.log('Mobile ski map startup', report);
            await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
        } finally {
            await Promise.all(pages.map(page => page.context().close()));
        }
    },
});

test.skip(!bundled && process.env.SKI_MAP_PERFORMANCE !== '1', 'Run explicitly with SKI_MAP_PERFORMANCE=1 or npm run test:ski-map-performance.');
test.skip(({ browserName }) => browserName === 'firefox', 'This benchmark covers Chromium and WebKit.');

// WebKit waits for Playwright to acknowledge each new worker. If the test
// runner also drains the browser protocol, the MapLibre worker can spend
// seconds waiting behind module events even after its script has arrived.
test.use({
    connectOptions: async ({ browserName, connectOptions, headless, launchOptions }, provide) => {
        if (browserName !== 'webkit' || connectOptions) return provide(connectOptions);
        const driver = fork(new URL('./fixtures/ski-map-webkit.ts', import.meta.url), { execArgv: [] });
        const exited = once(driver, 'exit');
        try {
            driver.send({ ...launchOptions, headless });
            const [wsEndpoint] = await Promise.race([once(driver, 'message'), exited]);
            if (typeof wsEndpoint !== 'string') throw new Error('WebKit driver exited before startup');
            await provide({ wsEndpoint });
        } finally {
            if (driver.connected) driver.disconnect();
            await exited;
        }
    },
});

// About 40 ms per turn on the reference M4 Pro. Use a fixed number of
// operations so faster runners can finish each turn sooner.
function loadRunner() {
    let value = 1;
    function compute() {
        for (let i = 1; i <= 7_000_000; i++) value = Math.sqrt(i + value);
        pending = setImmediate(compute).unref();
    }
    let pending = setImmediate(compute).unref();
    return () => clearImmediate(pending);
}

async function instrument(page: Page, throttle: boolean) {
    await prepareBenchmark(page);
    if (throttle) {
        const session = await page.context().newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
    }
    // Timestamp the change in the page. Locator polling can miss an entire busy frame.
    await page.addInitScript(() => {
        let canvasAttached = false;
        const observer = new MutationObserver(() => {
            const map = document.querySelector('[data-testid="ski-status-map"]');
            if (!canvasAttached && map?.querySelector('.maplibregl-canvas')) {
                performance.mark('ski-map-canvas');
                canvasAttached = true;
            }
            if (map?.getAttribute('data-map-state') !== 'ready') return;
            performance.mark('ski-map-ready');
            observer.disconnect();
        });
        observer.observe(document, { subtree: true, childList: true, attributeFilter: ['data-map-state'] });
    });
}

test('mobile ski maps render within five seconds under contention', async ({ benchmark }) => {
    const { pages, globe } = benchmark;
    const readyMs = await Promise.all(pages.map(async page => {
        await page.goto(`${path}?status=all&view=map${globe ? '' : '&area=the-summit-at-snoqualmie'}`);
        if (globe) {
            // A ready frame can still be followed by enough work to starve polling and input.
            await expect.soft(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
            await page.getByRole('button', { name: 'Layers', exact: true }).click();
            await expect(page.getByRole('dialog', { name: 'Map layers' })).toBeVisible();
            await page.evaluate(() => { performance.mark('ski-map-layers'); });
        }
        const mark = await page.waitForFunction(() => performance.getEntriesByName('ski-map-ready', 'mark')[0]);
        return mark.evaluate(entry => entry.startTime);
    }));
    expect(Math.max(...readyMs)).toBeLessThanOrEqual(5000);
});
