import { expect, type Page } from '@playwright/test';
import type { StyleSpecification } from 'maplibre-gl';
import sharp from 'sharp';
import { hasSkiAsset } from '../../../scripts/ski-asset-files.ts';
import { skiArchiveIndexUrl } from '../../../shared/skiArchive.ts';

export const path = '/projects/ski-status/map';
export const styleUrl = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json*';
export const hasIcons = hasSkiAsset('runtime/pass-icons/ikon.png');
let fixtureIcon: Promise<Buffer> | undefined;
export const baseStyle: StyleSpecification = {
    version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#171b24' } }],
};

export async function prepare(page: Page, style: StyleSpecification | null = baseStyle) {
    await page.route('https://**/*', route => route.abort());
    await page.route(url => url.pathname === skiArchiveIndexUrl, route => route.fulfill({ json: [] }));
    if (!hasIcons) {
        // Keep the UI tests independent of the NAS in CI.
        await page.route(/\/data\/ski-status\/assets\/runtime\/(?:resort-icons|pass-icons)\//, async route => {
            fixtureIcon ??= sharp({ create: { width: 40, height: 40, channels: 4, background: '#88aacc' } }).png().toBuffer();
            await route.fulfill({ body: await fixtureIcon, contentType: 'image/png' });
        });
    }
    if (style) await page.route(styleUrl, route => {
        expect(new URL(route.request().url()).searchParams.get('key')).toBe('browser-test-key');
        return route.fulfill({ json: style, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
}
