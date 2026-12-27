import { expect, type Page } from '@playwright/test';
import type { StyleSpecification } from 'maplibre-gl';
import { setTimeout as delay } from 'node:timers/promises';
import { baseStyle, benchmarkHeader, fixtureIcon, needsFixtureIcon, skiStyleUrl } from '../../../scripts/ski-map-fixtures.ts';
import { skiArchiveIndexUrl } from '../../../shared/skiArchive.ts';

export const path = '/projects/ski-status/map';
export const styleUrlGlob = skiStyleUrl + '*';

// WebKit pauses every request when any Playwright route is installed. Under
// contention, even unrelated module imports wait for the Node driver. Keep
// native fetch and the original request options, changing only the style host.
export async function prepareBenchmark(page: Pick<Page, 'addInitScript' | 'emulateMedia' | 'setExtraHTTPHeaders'>) {
    await page.setExtraHTTPHeaders({ [benchmarkHeader]: '1' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(style => {
        const fetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input, location.href);
            if (url.origin + url.pathname !== style) return fetch(input, init);
            const local = url.pathname + url.search;
            return fetch(input instanceof Request ? new Request(local, input) : local, init);
        };
    }, skiStyleUrl);
}

export type MapPageFailure = { page: number; error: string };

// An early rejection must not start fixture teardown while a peer is still
// navigating or clicking Layers. The test timeout still bounds the whole run.
export async function checkMapPages(pages: Page[], check: (page: Page) => Promise<void>): Promise<MapPageFailure[]> {
    const results = await Promise.allSettled(pages.map(check));
    return results.flatMap((result, index) => result.status === 'rejected'
        ? [{ page: index + 1, error: String(result.reason) }] : []);
}

function readPageTimings(page: Page) {
    return page.evaluate(() => {
        if (location.href === 'about:blank') return null;
        const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const mark = (name: string) => performance.getEntriesByName(name, 'mark')[0]?.startTime;
        return {
            start: performance.timeOrigin,
            requestStart: navigation?.requestStart,
            responseStart: navigation?.responseStart,
            responseEnd: navigation?.responseEnd,
            interactive: navigation?.domInteractive || null,
            dom: navigation?.domContentLoadedEventEnd || null,
            canvas: mark('ski-map-canvas'),
            ready: mark('ski-map-ready'),
            layers: mark('ski-map-layers'),
        };
    }).catch(() => null);
}

// Read the marks during teardown. Bound the wait for an unresponsive renderer
// so it cannot prevent the other pages' measurements from reaching the report.
export async function skiMapTimings(pages: Page[], globe: boolean, startedAt: number) {
    const deadline = delay(5_000, null, { ref: false });
    const samples = await Promise.all(pages.map(page => Promise.race([readPageTimings(page), deadline])));
    const starts = samples.flatMap(sample => sample ? [sample.start] : []);
    return {
        // All pages can wait together before navigation. The spread alone misses that wait.
        navigationDelayMs: samples.map(sample => sample ? Math.round(sample.start - startedAt) : null),
        navigationSpreadMs: starts.length ? Math.max(...starts) - Math.min(...starts) : null,
        requestStartMs: samples.map(sample => sample?.requestStart ?? null),
        responseStartMs: samples.map(sample => sample?.responseStart ?? null),
        responseEndMs: samples.map(sample => sample?.responseEnd ?? null),
        domInteractiveMs: samples.map(sample => sample?.interactive ?? null),
        domContentLoadedMs: samples.map(sample => sample?.dom ?? null),
        canvasAttachedMs: samples.map(sample => sample?.canvas ?? null),
        readyMs: samples.map(sample => sample?.ready ?? null),
        layersVisibleMs: globe ? samples.map(sample => sample?.layers ?? null) : undefined,
    };
}

export async function prepare(page: Page, style: StyleSpecification | null = baseStyle) {
    await page.route('https://**/*', route => route.abort());
    await page.route(url => url.pathname === skiArchiveIndexUrl, route => route.fulfill({ json: [] }));
    await page.route(url => needsFixtureIcon(url.pathname), async route => {
        await route.fulfill({ body: await fixtureIcon(), contentType: 'image/png' });
    });
    if (style) await page.route(styleUrlGlob, route => {
        expect(new URL(route.request().url()).searchParams.get('key')).toBe('browser-test-key');
        return route.fulfill({ json: style, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
}
