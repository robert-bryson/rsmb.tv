import { expect, type Page } from '@playwright/test';
import type { StyleSpecification } from 'maplibre-gl';
import { setTimeout as delay } from 'node:timers/promises';
import { baseStyle, benchmarkHeader, fixtureIcon, needsFixtureIcon, receivedHeader, skiStyleUrl } from '../../../scripts/ski-map-fixtures.ts';
import { skiArchiveIndexUrl } from '../../../shared/skiArchive.ts';

export { benchmarkPath as path } from '../../../scripts/ski-map-fixtures.ts';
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

export async function navigateBenchmark(page: Page, url: string, start: number, record: (elapsedMs: number) => void) {
    // A script can stall after WebKit receives the document. Save its header
    // at commit, then keep the same load barrier before the input checks.
    const response = await page.goto(url, { waitUntil: 'commit' });
    const received = Number(response?.headers()[receivedHeader]);
    if (Number.isSafeInteger(received) && received > 0) record(received - start);
    await page.waitForLoadState('load');
}

// A late time origin can hide a long wait from the page's ready mark.
// Keep the arrival check separate so it cannot skip the input checks.
export function checkDocumentArrivals(arrivals: (number | null)[], limit: number): MapPageFailure[] {
    return arrivals.flatMap((ms, index) => {
        if (ms === null) return [{ page: index + 1, error: 'Missing document arrival time' }];
        if (ms >= 0 && ms <= limit) return [];
        return [{ page: index + 1, error: `Document arrival outside 0–${limit} ms: ${ms}` }];
    });
}

// A test timeout can start teardown before the last page finishes. Keep
// completed checks and identify the pages still waiting at that point.
export function checkMapPages(pages: Page[], check: (page: Page, index: number) => Promise<void>) {
    const errors: (string | undefined)[] = pages.map(() => 'Page check did not finish');
    const done = Promise.all(pages.map(async (page, index) => {
        try {
            await check(page, index);
            errors[index] = undefined;
        } catch (error) {
            errors[index] = String(error);
        }
    }));
    return {
        done,
        failures: (): MapPageFailure[] => errors.flatMap((error, index) =>
            error === undefined ? [] : [{ page: index + 1, error }]),
    };
}

function readPageTimings(page: Page) {
    return page.evaluate(() => {
        if (location.href === 'about:blank') return null;
        const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const mark = (name: string) => performance.getEntriesByName(name, 'mark')[0]?.startTime;
        const mounted = mark('ski-map-mounted');
        // Vite imports a URL wrapper with the same pathname before the map mounts.
        // Read the worker transfer at teardown without intercepting any requests.
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        function scriptEnd(path: RegExp, after = 0) {
            const resource = resources.find(entry => {
                if (entry.startTime < after || !entry.responseEnd || !path.test(entry.name.split('?', 1)[0])) return false;
                return !new URL(entry.name).searchParams.has('url');
            });
            return resource?.responseEnd ?? null;
        }
        return {
            start: performance.timeOrigin,
            requestStart: navigation?.requestStart,
            responseStart: navigation?.responseStart,
            responseEnd: navigation?.responseEnd || null,
            interactive: navigation?.domInteractive || null,
            dom: navigation?.domContentLoadedEventEnd || null,
            pageScriptEnd: scriptEnd(/\/SkiStatus(?:\.tsx|-[\w-]+\.js)$/),
            rendererScriptEnd: scriptEnd(/\/SkiStatusMap(?:\.tsx|-[\w-]+\.js)$/),
            route: mark('ski-route-mounted'),
            mounted,
            catalogScriptEnd: scriptEnd(/\/(?:catalogData\.ts|ski-catalog-[\w-]+\.js)$/),
            mapLibreScriptEnd: scriptEnd(/\/maplibre-gl(?:-(?!worker[.-])[\w-]+)?\.m?js$/),
            workerScriptEnd: mounted === undefined ? null : scriptEnd(/\/maplibre-gl-worker(?:-[\w-]+)?\.m?js$/, mounted),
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
        // WebKit can stall on either side of timeOrigin. Add before rounding.
        firstRequestMs: samples.map(sample => sample?.requestStart == null ? null
            : Math.round(sample.start - startedAt + sample.requestStart)),
        requestStartMs: samples.map(sample => sample?.requestStart ?? null),
        responseStartMs: samples.map(sample => sample?.responseStart ?? null),
        responseEndMs: samples.map(sample => sample?.responseEnd ?? null),
        domInteractiveMs: samples.map(sample => sample?.interactive ?? null),
        domContentLoadedMs: samples.map(sample => sample?.dom ?? null),
        pageScriptEndMs: samples.map(sample => sample?.pageScriptEnd ?? null),
        rendererScriptEndMs: samples.map(sample => sample?.rendererScriptEnd ?? null),
        catalogScriptEndMs: samples.map(sample => sample?.catalogScriptEnd ?? null),
        mapLibreScriptEndMs: samples.map(sample => sample?.mapLibreScriptEnd ?? null),
        routeMountedMs: samples.map(sample => sample?.route ?? null),
        mapMountedMs: samples.map(sample => sample?.mounted ?? null),
        canvasAttachedMs: samples.map(sample => sample?.canvas ?? null),
        workerScriptEndMs: samples.map(sample => sample?.workerScriptEnd ?? null),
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
