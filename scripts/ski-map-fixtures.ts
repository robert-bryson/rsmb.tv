import type { StyleSpecification } from 'maplibre-gl';
import sharp from 'sharp';
import type { Connect } from 'vite';
import { skiArchiveIndexUrl } from '../shared/skiArchive.ts';
import { hasSkiAsset } from './ski-asset-files.ts';

export const skiStyleUrl = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
export const baseStyle: StyleSpecification = {
    version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#171b24' } }],
};
export const hasIcons = hasSkiAsset('runtime/pass-icons/ikon.png');
export const iconPath = /\/data\/ski-status\/assets\/runtime\/(?:resort-icons|pass-icons)\//;
let icon: Promise<Buffer> | undefined;

export function fixtureIcon() {
    return icon ??= sharp({ create: { width: 40, height: 40, channels: 4, background: '#88aacc' } }).png().toBuffer();
}

export const benchmarkHeader = 'x-ski-map-benchmark';
const stylePath = new URL(skiStyleUrl).pathname;

// Only benchmark pages opt in. Other browser tests need their own network
// failures, styles and archive responses. Never install this on the site.
export const serveSkiMapBenchmark: Connect.NextHandleFunction = (request, response, next) => {
    if (request.headers[benchmarkHeader] !== '1') return next();
    const [path, query] = (request.url ?? '').split('?', 2);
    if (path === stylePath) {
        if (new URLSearchParams(query).get('key') !== 'browser-test-key') {
            response.writeHead(403).end();
            return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(baseStyle));
    } else if (path === skiArchiveIndexUrl) {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end('[]');
    } else if (!hasIcons && iconPath.test(path)) {
        void fixtureIcon().then(body => response.writeHead(200, { 'Content-Type': 'image/png' }).end(body)).catch(next);
    } else {
        // Keep the page offline without pausing its requests in Playwright.
        response.setHeader('Content-Security-Policy', "connect-src 'self' ws://127.0.0.1:*; img-src 'self' data: blob:; frame-src 'none'; media-src 'self'");
        next();
    }
};
