import { expect, test, type Page } from '@playwright/test';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { path, prepareBenchmark } from './fixtures/ski-map.ts';

const bundled = process.env.SKI_MAP_PERFORMANCE === 'bundle';
const runnerLoad = process.env.SKI_MAP_RUNNER_LOAD === '1';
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

const cpuSlowdown = 4;
const viewport = { width: 390, height: 844 };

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

test('mobile ski maps render within five seconds under contention', async ({ browser, browserName, baseURL }, testInfo) => {
    // Compare the same mobile globe in both bundles. Keep the development
    // stress cases for the Chromium resort link and ten simultaneous WebKit pages.
    const webkit = browserName === 'webkit';
    const mobile = bundled ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {};
    const globe = bundled || webkit;
    const count = webkit && (!bundled || process.env.SKI_MAP_WEBKIT_STRESS === '1') ? 10 : 2;
    const pages = await Promise.all(Array.from({ length: count }, () => browser.newPage({ baseURL, viewport, ...mobile })));
    const runnerDelay = monitorEventLoopDelay({ resolution: 10 });
    let stopLoad: (() => void) | undefined;
    try {
        await Promise.all(pages.map(page => instrument(page, !webkit)));
        // Log the start even if a navigation or interaction never completes.
        const startedAt = new Date().toISOString();
        console.log('Starting mobile ski map navigation', startedAt);
        runnerDelay.enable();
        if (runnerLoad) stopLoad = loadRunner();
        const samples = await Promise.all(pages.map(async page => {
            await page.goto(`${path}?status=all&view=map${globe ? '' : '&area=the-summit-at-snoqualmie'}`);
            if (globe) {
                // Also exercise the original locator and first interaction. A ready frame can
                // still be followed by enough work to starve polling and input.
                await expect.soft(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
                await page.getByRole('button', { name: 'Layers', exact: true }).click();
                await expect(page.getByRole('dialog', { name: 'Map layers' })).toBeVisible();
            }
            const mark = await page.waitForFunction(() => performance.getEntriesByName('ski-map-ready')[0]?.startTime);
            const ready = await mark.jsonValue();
            return page.evaluate(ready => ({
                navigation: performance.timeOrigin,
                dom: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.domContentLoadedEventEnd,
                canvas: performance.getEntriesByName('ski-map-canvas')[0]?.startTime,
                ready,
                layers: performance.now(),
            }), ready);
        }));
        const starts = samples.map(sample => sample.navigation);
        const readyMs = samples.map(sample => sample.ready);
        const report = { startedAt, browser: browser.version(), bundled, runnerLoad, viewport, ...mobile, cpuSlowdown: webkit ? 1 : cpuSlowdown,
            maxRunnerDelayMs: Math.round(runnerDelay.max / 1e6), navigationSpreadMs: Math.max(...starts) - Math.min(...starts),
            domContentLoadedMs: samples.map(sample => sample.dom),
            canvasAttachedMs: samples.map(sample => sample.canvas), readyMs,
            layersVisibleMs: globe ? samples.map(sample => sample.layers) : undefined };
        console.log('Mobile ski map startup', report);
        await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
        expect(Math.max(...readyMs), JSON.stringify(report)).toBeLessThanOrEqual(5000);
    } finally {
        stopLoad?.();
        runnerDelay.disable();
        await Promise.all(pages.map(page => page.context().close()));
    }
});
