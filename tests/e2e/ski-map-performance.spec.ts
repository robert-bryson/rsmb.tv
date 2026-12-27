import { expect, test as base, type Page } from '@playwright/test';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { planMapLoad, prepareMapLoad } from '../../scripts/ski-map-load.ts';
import {
    checkDocumentArrivals, checkMapPages, navigateBenchmark, path, prepareBenchmark, skiMapTimings,
} from './fixtures/ski-map.ts';

const bundled = process.env.SKI_MAP_PERFORMANCE === 'bundle';
const runnerLoad = process.env.SKI_MAP_RUNNER_LOAD === '1';
const budgetMs = 5000;

const cpuSlowdown = 4;
const viewport = { width: 390, height: 844 };

// Playwright tears down test fixtures even when the test body times out.
// Collect every available mark before closing the independent contexts.
type Benchmark = {
    pages: Page[];
    globe: boolean;
    start: number;
    serverReceivedMs: (number | null)[];
    checks?: ReturnType<typeof checkMapPages>;
};
const test = base.extend<{ benchmark: Benchmark }>({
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
                await instrument(page, !webkit, globe);
            }));
            for (const result of setup) if (result.status === 'rejected') throw result.reason;

            const plan = planMapLoad(process.env.SKI_MAP_CPU_WORKERS, process.env.SKI_MAP_CPU_POLICY, runnerLoad);
            const load = await prepareMapLoad(plan);
            const start = Date.now();
            const startedAt = new Date(start).toISOString();
            console.log('Starting mobile ski map navigation', startedAt);
            const runnerDelay = monitorEventLoopDelay({ resolution: 10 });
            runnerDelay.enable();
            const benchmark: Benchmark = { pages, globe, start, serverReceivedMs: pages.map(() => null) };
            let stopLoad;
            let loadStartupMs;
            let loadResult;
            let failures;
            try {
                // Include the wait for CPU work in the document arrival budget.
                await load.start(start);
                loadStartupMs = Date.now() - start;
                if (runnerLoad) stopLoad = loadRunner();
                await provide(benchmark);
            } finally {
                stopLoad?.();
                runnerDelay.disable();
                failures = benchmark.checks?.failures() ?? [];
                loadResult = await load.stop();
            }
            const { cpuLoad, cpuLoadErrors } = loadResult;
            const arrivalFailures = checkDocumentArrivals(benchmark.serverReceivedMs, budgetMs);
            failures.push(...arrivalFailures);
            const invalid = failures.length > 0 || cpuLoadErrors.length > 0;
            const report = {
                startedAt, status: invalid && testInfo.status === 'passed' ? 'failed' : testInfo.status,
                failures, browser: browser.version(), bundled, runnerLoad,
                viewport, ...mobile, cpuSlowdown: webkit ? 1 : cpuSlowdown,
                maxRunnerDelayMs: Math.round(runnerDelay.max / 1e6),
                loadStartupMs, cpuLoad, cpuLoadErrors, serverReceivedMs: benchmark.serverReceivedMs,
                ...await skiMapTimings(pages, globe, start),
            };
            console.log('Mobile ski map startup', report);
            await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
            if (report.status !== 'passed') {
                await Promise.all(pages.map(async (page, index) => {
                    const body = await page.screenshot({ caret: 'initial', timeout: budgetMs }).catch(() => null);
                    if (body) await testInfo.attach(`page-${index + 1}`, { body, contentType: 'image/png' });
                }));
            }
            // Keep the evidence even when the stress run itself was invalid.
            expect({ arrivalFailures, cpuLoadErrors }).toEqual({ arrivalFailures: [], cpuLoadErrors: [] });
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
    // Automatic failure screenshots run before fixture cleanup. Ten captures
    // can exhaust teardown while the busy runner is still spinning. Collect
    // them after stopping the load and saving the timing attachment instead.
    screenshot: 'off',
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

async function instrument(page: Page, throttle: boolean, globe: boolean) {
    await prepareBenchmark(page);
    if (throttle) {
        const session = await page.context().newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
    }
    // Timestamp the change in the page. Locator polling can miss an entire busy frame.
    await page.addInitScript(trackLayers => {
        // The development module graph can fill the default buffer before the worker starts.
        performance.setResourceTimingBufferSize(512);
        let routeMounted = false;
        let mounted = false;
        let canvasAttached = false;
        let ready = false;
        const observer = new MutationObserver(() => {
            if (!routeMounted && document.querySelector('[data-route-path]')) {
                performance.mark('ski-route-mounted');
                routeMounted = true;
            }
            const map = document.querySelector('[data-testid="ski-status-map"]');
            if (!mounted && map) {
                performance.mark('ski-map-mounted');
                mounted = true;
            }
            if (!canvasAttached && map?.querySelector('.maplibregl-canvas')) {
                performance.mark('ski-map-canvas');
                canvasAttached = true;
            }
            if (!ready && map?.getAttribute('data-map-state') === 'ready') {
                performance.mark('ski-map-ready');
                ready = true;
                if (!trackLayers) observer.disconnect();
            }
            if (trackLayers && document.getElementById('ski-map-layers')?.getClientRects().length) {
                performance.mark('ski-map-layers');
                observer.disconnect();
            }
        });
        observer.observe(document, { subtree: true, childList: true, attributeFilter: ['data-map-state'] });
    }, globe);
}

test('mobile ski maps render within five seconds under contention', async ({ benchmark }) => {
    const { pages, globe } = benchmark;
    benchmark.checks = checkMapPages(pages, async (page, index) => {
        const url = `${path}?status=all&view=map${globe ? '' : '&area=the-summit-at-snoqualmie'}`;
        await navigateBenchmark(page, url, benchmark.start, ms => { benchmark.serverReceivedMs[index] = ms; });
        if (globe) {
            // A ready frame can still be followed by enough work to starve polling and input.
            await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
            await page.getByRole('button', { name: 'Layers', exact: true }).click();
            await expect(page.getByRole('dialog', { name: 'Map layers' })).toBeVisible();
            expect(await page.evaluate(() => performance.getEntriesByName('ski-map-layers', 'mark').length)).toBe(1);
        }
        const mark = await page.waitForFunction(() => performance.getEntriesByName('ski-map-ready', 'mark')[0]);
        expect(await mark.evaluate(entry => entry.startTime)).toBeLessThanOrEqual(budgetMs);
    });
    await benchmark.checks.done;
    expect(benchmark.checks.failures()).toEqual([]);
});
