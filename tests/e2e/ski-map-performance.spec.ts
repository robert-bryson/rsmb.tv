import { expect, test, type Page } from '@playwright/test';
import { path, prepare } from './fixtures/ski-map.ts';

test.skip(process.env.SKI_MAP_PERFORMANCE !== '1', 'Run explicitly with SKI_MAP_PERFORMANCE=1.');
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
    // WebKit has no CDP throttle. Start more cold contexts in the same browser instead.
    const webkit = browserName === 'webkit';
    const pages = await Promise.all(Array.from({ length: webkit ? 10 : 2 }, () => browser.newPage({ baseURL, viewport })));
    try {
        await Promise.all(pages.map(page => instrument(page, !webkit)));
        const samples = await Promise.all(pages.map(async page => {
            await page.goto(`${path}?status=all&view=map${webkit ? '' : '&area=the-summit-at-snoqualmie'}`);
            if (webkit) {
                // Also exercise the original locator and first interaction. A ready frame can
                // still be followed by enough work to starve polling and input.
                await expect.soft(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
                await page.getByRole('button', { name: 'Layers', exact: true }).click();
                await expect(page.getByRole('dialog', { name: 'Map layers' })).toBeVisible();
            }
            const mark = await page.waitForFunction(() => performance.getEntriesByName('ski-map-ready')[0]?.startTime);
            return { ready: await mark.jsonValue(), layers: webkit ? await page.evaluate(() => performance.now()) : undefined };
        }));
        const readyMs = samples.map(sample => sample.ready);
        const report = { browser: browser.version(), viewport, cpuSlowdown: webkit ? 1 : cpuSlowdown, readyMs,
            layersVisibleMs: webkit ? samples.map(sample => sample.layers) : undefined };
        console.log('Mobile ski map startup', report);
        await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
        expect(Math.max(...readyMs), JSON.stringify(report)).toBeLessThanOrEqual(5000);
    } finally {
        await Promise.all(pages.map(page => page.context().close()));
    }
});
