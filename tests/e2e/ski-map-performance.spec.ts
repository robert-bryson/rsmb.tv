import { expect, test, type Page } from '@playwright/test';
import { path, prepare } from './fixtures/ski-map.ts';

const bundled = process.env.SKI_MAP_PERFORMANCE === 'bundle';
test.skip(!bundled && process.env.SKI_MAP_PERFORMANCE !== '1', 'Run explicitly with SKI_MAP_PERFORMANCE=1 or npm run test:ski-map-performance.');
test.skip(({ browserName }) => browserName === 'firefox', 'This benchmark covers Chromium and WebKit.');

const cpuSlowdown = 4;
const viewport = { width: 390, height: 844 };

async function instrument(page: Page, throttle: boolean) {
    await prepare(page);
    if (throttle) {
        const session = await page.context().newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
    }
    // Timestamp the change in the page. Locator polling can miss an entire busy frame.
    await page.addInitScript(() => {
        const observer = new MutationObserver(() => {
            const map = document.querySelector('[data-testid="ski-status-map"]');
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
    const count = webkit && !bundled ? 10 : 2;
    const pages = await Promise.all(Array.from({ length: count }, () => browser.newPage({ baseURL, viewport, ...mobile })));
    try {
        await Promise.all(pages.map(page => instrument(page, !webkit)));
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
            return { ready: await mark.jsonValue(), layers: globe ? await page.evaluate(() => performance.now()) : undefined };
        }));
        const readyMs = samples.map(sample => sample.ready);
        const report = { browser: browser.version(), bundled, viewport, ...mobile, cpuSlowdown: webkit ? 1 : cpuSlowdown, readyMs,
            layersVisibleMs: globe ? samples.map(sample => sample.layers) : undefined };
        console.log('Mobile ski map startup', report);
        await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
        expect(Math.max(...readyMs), JSON.stringify(report)).toBeLessThanOrEqual(5000);
    } finally {
        await Promise.all(pages.map(page => page.context().close()));
    }
});
