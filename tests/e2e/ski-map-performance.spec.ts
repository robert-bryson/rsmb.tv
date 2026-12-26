import { expect, test, type Page } from '@playwright/test';
import { path, prepare } from './fixtures/ski-map.ts';

test.skip(process.env.SKI_MAP_PERFORMANCE !== '1', 'Run explicitly with SKI_MAP_PERFORMANCE=1.');
test.skip(({ browserName }) => browserName !== 'chromium', 'CPU throttling requires Chromium CDP.');

const cpuSlowdown = 4;
const viewport = { width: 390, height: 844 };

async function instrument(page: Page) {
    await prepare(page);
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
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

test('two mobile resort maps sharing Chromium render within five seconds', async ({ browser, baseURL }, testInfo) => {
    // Separate contexts start with cold caches but share the browser's GPU process.
    const pages = await Promise.all([browser.newPage({ baseURL, viewport }), browser.newPage({ baseURL, viewport })]);
    try {
        await Promise.all(pages.map(instrument));
        const readyMs = await Promise.all(pages.map(async page => {
            await page.goto(`${path}?status=all&view=map&area=the-summit-at-snoqualmie`);
            const mark = await page.waitForFunction(() => performance.getEntriesByName('ski-map-ready')[0]?.startTime);
            return await mark.jsonValue();
        }));
        const report = { browser: browser.version(), viewport, cpuSlowdown, readyMs };
        console.log('Mobile ski map startup', report);
        await testInfo.attach('ski-map-startup', { body: JSON.stringify(report), contentType: 'application/json' });
        expect(Math.max(...readyMs), JSON.stringify(report)).toBeLessThanOrEqual(5000);
    } finally {
        await Promise.all(pages.map(page => page.context().close()));
    }
});
