import { expect, type Page } from '@playwright/test';
import type { StyleSpecification } from 'maplibre-gl';
import { baseStyle, benchmarkHeader, fixtureIcon, hasIcons, iconPath, skiStyleUrl } from '../../../scripts/ski-map-fixtures.ts';
import { skiArchiveIndexUrl } from '../../../shared/skiArchive.ts';

export { baseStyle, hasIcons, skiStyleUrl };
export const path = '/projects/ski-status/map';
export const styleUrl = skiStyleUrl + '*';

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

export async function prepare(page: Page, style: StyleSpecification | null = baseStyle) {
    await page.route('https://**/*', route => route.abort());
    await page.route(url => url.pathname === skiArchiveIndexUrl, route => route.fulfill({ json: [] }));
    if (!hasIcons) {
        // Keep the UI tests independent of the NAS in CI.
        await page.route(iconPath, async route => {
            await route.fulfill({ body: await fixtureIcon(), contentType: 'image/png' });
        });
    }
    if (style) await page.route(styleUrl, route => {
        expect(new URL(route.request().url()).searchParams.get('key')).toBe('browser-test-key');
        return route.fulfill({ json: style, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
}
