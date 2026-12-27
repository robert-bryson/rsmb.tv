import type { StyleSpecification } from 'maplibre-gl';
import sharp from 'sharp';
import type { Connect } from 'vite';
import { skiArchiveIndexUrl } from '../shared/skiArchive.ts';
import { skiAssetsRoute } from '../shared/skiAssets.ts';
import { hasSkiAsset, skiRuntimeFiles } from './ski-asset-files.ts';

export const skiStyleUrl = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
export const skiStylePath = new URL(skiStyleUrl).pathname;
export const baseStyle: StyleSpecification = {
    version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#171b24' } }],
};
let icon: Promise<Buffer> | undefined;

// Use the catalog to resolve versioned URLs. A stale digest or a corrupt
// local file must still fail validation in the normal asset middleware.
export function needsFixtureIcon(path: string) {
    if (!path.startsWith(skiAssetsRoute)) return false;
    const file = skiRuntimeFiles.get(path.slice(skiAssetsRoute.length))?.localFile;
    return !!file && /^runtime\/(?:resort|pass)-icons\//.test(file) && !hasSkiAsset(file);
}

export function fixtureIcon() {
    return icon ??= sharp({ create: { width: 40, height: 40, channels: 4, background: '#88aacc' } })
        .png().toBuffer().catch(error => {
            icon = undefined;
            throw error;
        });
}

export const benchmarkHeader = 'x-ski-map-benchmark';
export const benchmarkPath = '/projects/ski-status/map';
export const receivedHeader = 'x-ski-map-received';
const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
// Vite injects inline code and opens a local WebSocket. MapLibre uses a blob worker.
const benchmarkPolicy = [
    "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' ws://127.0.0.1:*", "worker-src 'self' blob:", "img-src 'self' data: blob:",
    "frame-src 'none'", "object-src 'none'",
].join('; ');

// Only benchmark pages opt in. Other browser tests need their own network
// failures, styles and archive responses. Never install this on the site.
export const serveSkiMapBenchmark: Connect.NextHandleFunction = (request, response, next) => {
    if (request.headers[benchmarkHeader] !== '1') return next();
    if (request.method !== 'GET' && request.method !== 'HEAD') return next();
    const url = request.url ?? '';
    const [path] = url.split('?', 1);
    // Stamp the document before Vite runs. A delayed Playwright response
    // callback does not tell us when the browser actually reached the server.
    if (path === benchmarkPath) response.setHeader(receivedHeader, String(Date.now()));
    if (path === skiStylePath) {
        const keys = new URLSearchParams(url.slice(path.length)).getAll('key');
        if (keys.length !== 1 || keys[0] !== 'browser-test-key') {
            response.writeHead(403).end();
            return;
        }
        response.writeHead(200, jsonHeaders).end(JSON.stringify(baseStyle));
    } else if (path === skiArchiveIndexUrl) {
        response.writeHead(200, jsonHeaders).end('[]');
    } else if (needsFixtureIcon(path)) {
        void fixtureIcon().then(body => response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }).end(body)).catch(next);
    } else {
        // Keep the page offline without pausing its requests in Playwright.
        response.setHeader('Content-Security-Policy', benchmarkPolicy);
        next();
    }
};
