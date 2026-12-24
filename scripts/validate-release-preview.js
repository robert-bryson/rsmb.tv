/* global Image */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { JSDOM } from 'jsdom';
import { staticPageMetadata } from '../src/utils/pageMetadata.ts';
import { projectLinks, shortPathPattern } from '../src/utils/shortLinks.ts';
import { SITE_URL } from '../src/utils/siteMetadata.ts';
import terrain from '../projects/ski-status/data/resort-terrain.json' with { type: 'json' };
import { skiAssetUrl, skiTerrainFile } from '../shared/skiAssets.ts';
import { recentRecordsSchema, stateRecordsSchema, countyRecordsSchema } from '../shared/temperatureSchemas.ts';
import { parseTornadoAnnualSummary, parseTornadoTrendIndex } from '../shared/tornadoTrends.ts';
import { flightsSchema, visitedAirportsSchema } from '../shared/flightSchemas.ts';
import { assertDeploymentIdentity, assertReleaseURL, RELEASE_ROUTES } from './release-proof.js';
import { assertHostingHeaders } from './release-headers.js';
import { SKI_TERRAIN_ROUTE, skiTerrainArchivePath, verifyRenderedSkiTerrain, verifySkiTerrainResponse } from './release-ski-terrain.ts';
import { verifySkiAsset } from './ski-asset-files.ts';

export { assertDeploymentIdentity } from './release-proof.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const javascriptType = /^(?:text|application)\/(?:javascript|ecmascript)$/;
const jsonType = /^application\/(?:[\w.+-]+\+)?json$/;
const assetTypes = {
    '.js': javascriptType, '.mjs': javascriptType, '.css': /^text\/css$/,
    '.json': jsonType, '.geojson': jsonType,
    '.avif': /^image\/avif$/, '.webp': /^image\/webp$/, '.png': /^image\/png$/,
    '.jpg': /^image\/jpeg$/, '.jpeg': /^image\/jpeg$/, '.svg': /^image\/svg\+xml$/,
    '.ico': /^image\/(?:vnd\.microsoft\.icon|x-icon)$/,
    '.woff': /^(?:font\/woff|application\/font-woff)$/, '.woff2': /^font\/woff2$/,
    '.pmtiles': /^(?:application\/(?:octet-stream|(?:vnd\.|x-)pmtiles)|binary\/octet-stream)$/,
};

export function assertAssetType(url, contentType) {
    const pathname = new URL(url).pathname;
    const type = contentType.split(';')[0].trim().toLowerCase();
    const expected = assetTypes[path.extname(pathname)];
    if (expected && !expected.test(type)) throw new Error(`Wrong MIME type for ${pathname}: ${contentType || '(missing)'}`);
}

export function assertReleaseData(payloads) {
    for (const filename of ['recentRecords.json', 'stateRecords.json', 'countyRecords.json', 'annual-summary.json', 'trend-index.json', 'flights.geojson', 'visitedAirports.geojson']) {
        if (!payloads.has(filename)) throw new Error(`Preview did not load ${filename}.`);
    }
    const recent = payloads.get('recentRecords.json');
    recentRecordsSchema.parse(recent);
    if (recent.monthlyThresholdVersion !== 2) throw new Error('Published monthly temperature thresholds need regeneration (version 2 required).');
    stateRecordsSchema.parse(payloads.get('stateRecords.json'));
    countyRecordsSchema.parse(payloads.get('countyRecords.json'));
    const annual = parseTornadoAnnualSummary(payloads.get('annual-summary.json'));
    parseTornadoTrendIndex(payloads.get('trend-index.json'), annual);
    flightsSchema.parse(payloads.get('flights.geojson'));
    visitedAirportsSchema.parse(payloads.get('visitedAirports.geojson'));
}

const requiredPayload = /^(recentRecords|stateRecords|countyRecords|annual-summary|trend-index)\.json$|^(flights|visitedAirports)\.geojson$/;
const tornadoGeometry = /\/(tracks|track-points)\/\d{4}\.geojson$/;
const headings = new Map([['/', "Hi, I'm Robby"], ['/about', 'About'], ['/posts', 'Posts'], ['/projects', 'Projects']]);

export function assertTornadoGeometry(data, pathname) {
    const point = pathname.includes('/track-points/');
    const position = value => Array.isArray(value) && value.length >= 2
        && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 && Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || data.features.some(feature => {
        const geometry = feature?.geometry;
        const properties = feature?.properties;
        return feature?.type !== 'Feature' || !properties || typeof properties.id !== 'string' || !properties.id
            || !Number.isSafeInteger(properties.year) || String(properties.year) !== path.basename(pathname, '.geojson')
            || geometry?.type !== (point ? 'Point' : 'LineString')
            || (point ? !position(geometry.coordinates) : !Array.isArray(geometry.coordinates)
                || geometry.coordinates.length < 2 || !geometry.coordinates.every(position));
    })) throw new Error(`Invalid tornado geometry: ${pathname}`);
}

// Request the same HTML a link-preview bot sees. React can mask a homepage rewrite.
async function verifyHostedLinks(request, base, timeout, feed) {
    const get = path => request.get(new URL(path, base).href, { timeout, maxRedirects: 0 });
    for (const path of ['/flights?year=2025', '/bookend']) {
        const url = new URL(path, base);
        const expected = new URL(projectLinks.get(url.pathname), base);
        expected.search = url.search;
        const response = await get(path);
        const location = response.headers().location;
        if (response.status() !== 302 || !location || new URL(location, base).href !== expected.href) {
            throw new Error(`Wrong redirect for ${path}: HTTP ${response.status()} to ${location ?? '(missing)'}`);
        }
    }
    async function verifyMetadata(path, { title, ogUrl, ogImage, ogType }) {
        let response = await get(path);
        // Older releases may still have exact redirects. Check the file that will replace each one.
        const location = response.headers().location;
        if (ogType === 'article' && path !== new URL(ogUrl).pathname && response.status() === 302 && location
            && new URL(location, base).href === new URL(new URL(ogUrl).pathname, base).href) {
            response = await get(path + (path.endsWith('/') ? 'index.html' : '.html'));
        }
        const html = JSDOM.fragment(await response.text());
        const pageTitle = title === 'rsmb' ? title : `${title} — rsmb`;
        const og = key => html.querySelector(`meta[property="og:${key}"]`)?.getAttribute('content');
        if (response.status() !== 200 || html.querySelector('title')?.textContent !== pageTitle
            || html.querySelector('link[rel="canonical"]')?.getAttribute('href') !== ogUrl
            || og('title') !== pageTitle || og('url') !== ogUrl || og('type') !== (ogType ?? 'website')
            || !og('image') || (ogImage && og('image') !== ogImage)) {
            throw new Error(`Wrong initial HTML metadata for ${path} (HTTP ${response.status()})`);
        }
        return og('image');
    }
    for (const route of ['/projects/pins-of-inaccessibility', '/projects/pins-of-inaccessibility/map']) {
        for (const path of [route, route + '/']) await verifyMetadata(path, staticPageMetadata(route));
    }
    // The release runner has no private post registry. Sample the latest published item in each collection.
    for (const collection of ['blog', 'trips']) {
        const item = feed.items.find(item => new URL(item.url).pathname.startsWith(`/${collection}/`));
        if (!item) continue;
        const canonical = new URL(item.url).pathname;
        const shortcut = canonical.slice(collection.length + 1);
        if (!shortPathPattern.test(shortcut) || item.url !== SITE_URL + canonical) {
            throw new Error(`Unexpected article URL in feed: ${item.url}`);
        }
        const article = { title: item.title, ogUrl: item.url, ogType: 'article' };
        const ogImage = await verifyMetadata(canonical, article);
        for (const path of [shortcut, shortcut + '/']) await verifyMetadata(path, { ...article, ogImage });
    }
}

/** Validate an actual hosted preview, including its response policy and workers. */
export async function validateReleasePreview({ baseURL, revision, jobId, browser, outputPath, timeoutMs = 30_000,
    terrainChecksum = terrain.archiveSha256 }) {
    const base = assertReleaseURL(baseURL, { originOnly: true });
    const report = { baseURL: base.origin, revision, previewJobId: undefined, checkedAt: new Date().toISOString(),
        routes: [], images: 0, skiTerrainRanges: 0, errors: [] };
    const payloads = new Map();
    const inspections = [];
    let activeBrowser = browser;
    let context;
    let page;
    let failure;
    let annualURL;
    let tornadoTrackResponses = 0;
    let skiTerrainArchive;
    const terrainFile = skiTerrainFile(terrainChecksum);
    const terrainPath = skiAssetUrl(terrainFile);
    const failOnErrors = () => { if (report.errors.length) throw new Error(report.errors.join('\n')); };
    const relevantURL = url => url.origin === base.origin || requiredPayload.test(path.basename(url.pathname))
        || tornadoGeometry.test(url.pathname) || skiTerrainArchivePath.test(url.pathname);
    try {
        activeBrowser ??= await chromium.launch();
        context = await activeBrowser.newContext({ serviceWorkers: 'block' });
        page = await context.newPage();
        // Chromium omits HSTS on reused cached workers. Inspect network responses.
        // Fallback preserves any caller-provided fixture handlers.
        await context.route('**/*', route => route.fallback());
        page.setDefaultTimeout(timeoutMs);
        page.on('pageerror', error => report.errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error' && /MapLibre error:/i.test(message.text())) report.errors.push(message.text());
        });
        page.on('requestfailed', request => {
            if (relevantURL(new URL(request.url()))) report.errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText ?? 'unknown error'})`);
        });
        page.on('response', response => {
            const url = new URL(response.url());
            const filename = path.basename(url.pathname);
            if (!relevantURL(url)) return;
            const firstParty = url.origin === base.origin;
            const isDocument = response.request().resourceType() === 'document';
            if (!isDocument && !assetTypes[path.extname(url.pathname)]) return;
            inspections.push((async () => {
                if (!response.ok()) throw new Error(`HTTP ${response.status()} from ${url.href}`);
                if (firstParty) assertHostingHeaders(url.href, await response.allHeaders());
                assertAssetType(url.href, response.headers()['content-type'] ?? '');
                if (requiredPayload.test(filename)) {
                    payloads.set(filename, await response.json());
                    if (filename === 'annual-summary.json') annualURL = url.href;
                } else if (tornadoGeometry.test(url.pathname)) {
                    assertTornadoGeometry(await response.json(), url.pathname);
                    if (url.pathname.includes('/tracks/')) tornadoTrackResponses++;
                } else if (skiTerrainArchivePath.test(url.pathname)) {
                    if (!firstParty) throw new Error(`Ski terrain archive must use the preview origin: ${url.href}`);
                    if (url.pathname !== terrainPath) throw new Error(`Preview serves a ski terrain archive for a different checksum: ${url.pathname}`);
                    skiTerrainArchive ??= fetchTerrainArchive();
                    await verifySkiTerrainResponse(response, await skiTerrainArchive);
                    report.skiTerrainRanges++;
                }
            })().catch(error => report.errors.push(error.message)));
        });
        async function fetchTerrainArchive() {
            const url = new URL(terrainPath, base).href;
            const response = await context.request.get(url, { headers: { 'cache-control': 'no-cache' }, timeout: timeoutMs, maxRedirects: 0 });
            if (response.status() !== 200) throw new Error(`Ski terrain download returned HTTP ${response.status()} from ${url}`);
            assertHostingHeaders(url, response.headers());
            assertAssetType(url, response.headers()['content-type'] ?? '');
            return verifySkiAsset(terrainFile, await response.body(), terrainChecksum);
        }
        async function getJSON(url, { maxRedirects } = {}) {
            const response = await context.request.get(url, { headers: { 'cache-control': 'no-cache' }, timeout: timeoutMs, maxRedirects });
            if (!response.ok()) throw new Error(`HTTP ${response.status()} from ${url}`);
            assertAssetType(response.url(), response.headers()['content-type'] ?? '');
            if (new URL(response.url()).origin === base.origin) assertHostingHeaders(response.url(), response.headers());
            return response.json();
        }
        async function verifyRevision() {
            const url = new URL('/deployment.json', base);
            url.search = new URLSearchParams({ revision, t: String(Date.now()) }).toString();
            const deployment = await getJSON(url.href, { maxRedirects: 0 });
            report.previewJobId = assertDeploymentIdentity(deployment, revision, report.previewJobId ?? jobId);
        }
        await verifyRevision();
        const feed = await getJSON(new URL('/feed.json', base).href, { maxRedirects: 0 });
        await verifyHostedLinks(context.request, base, timeoutMs, feed);
        for (const route of RELEASE_ROUTES) {
            if (route === SKI_TERRAIN_ROUTE) {
                await page.setViewportSize({ width: 1280, height: 900 });
                await page.emulateMedia({ reducedMotion: 'reduce' });
            }
            const response = await page.goto(new URL(route, base).href, { waitUntil: 'networkidle', timeout: timeoutMs });
            if (!response?.ok()) throw new Error(`Route ${route}: HTTP ${response?.status()}`);
            await Promise.all(inspections);
            failOnErrors();
            if (await page.getByTestId('page-error').count()) throw new Error(`Route failed: ${route}`);
            try {
                if (headings.has(route)) await page.getByRole('heading', { name: headings.get(route), exact: true }).waitFor({ state: 'visible' });
                if (route.startsWith('/projects/flights/map')) await page.locator('.flight-map-label').first().waitFor({ state: 'visible' });
                if (route.startsWith('/projects/temperature-records/map')) await page.locator('[data-testid="temperature-map"][data-map-state="ready"]').waitFor({ state: 'visible' });
                if (route.startsWith('/projects/tornado-tracks/map')) await page.locator('[data-testid="tornado-map"][data-map-state="ready"]').waitFor({ state: 'visible' });
            } catch (cause) { throw new Error(`Route did not become ready: ${route}. ${report.errors.join('\n')}`, { cause }); }
            if (route === SKI_TERRAIN_ROUTE) {
                try {
                    await verifyRenderedSkiTerrain(page, timeoutMs);
                } finally {
                    await Promise.all(inspections);
                    failOnErrors();
                }
                if (!report.skiTerrainRanges) throw new Error('Preview did not serve any ski terrain byte ranges.');
            }
            report.routes.push(route);
        }
        await Promise.all(inspections);
        failOnErrors();
        if (!annualURL) throw new Error('Preview did not request the tornado annual summary.');
        if (!tornadoTrackResponses) throw new Error('Preview did not load any yearly tornado geometry.');
        // Capture the URL from the response, rather than the bounded performance buffer.
        payloads.set('trend-index.json', await getJSON(new URL('trend-index.json', annualURL).href));
        assertReleaseData(payloads);
        const previews = JSON.parse(await fs.readFile(path.join(root, 'src/content/project-previews.json'), 'utf8'));
        const images = [...new Set(Object.values(previews).flatMap(preview => [preview.src, ...[preview.srcSet, preview.avifSrcSet].filter(Boolean).flatMap(set => set.split(',').map(candidate => candidate.trim().split(/\s+/)[0]))]))];
        await page.goto(base.href, { waitUntil: 'networkidle', timeout: timeoutMs });
        for (let i = 0; i < images.length; i += 4) {
            await page.evaluate(async ({ sources, timeoutMs }) => {
                await Promise.all(sources.map(async src => {
                    const image = new Image();
                    image.src = src;
                    let timeout;
                    try {
                        await Promise.race([image.decode(), new Promise((_, reject) => {
                            timeout = setTimeout(() => reject(new Error(`Image decode timed out: ${src}`)), timeoutMs);
                        })]);
                    } catch (cause) { throw new Error(`Image cannot decode: ${src}`, { cause }); }
                    finally { clearTimeout(timeout); }
                    if (!image.naturalWidth) throw new Error(`Image cannot decode: ${src}`);
                }));
            }, { sources: images.slice(i, i + 4), timeoutMs: Math.min(timeoutMs, 15_000) });
        }
        report.images = images.length;
        await Promise.all(inspections);
        await verifyRevision();
        failOnErrors();
    } catch (error) {
        failure = error;
        report.errors.push(error.message);
    } finally {
        // Report persistence must not prevent browser cleanup or hide the original failure.
        page?.removeAllListeners();
        const cleanups = [() => context?.close(), () => !browser && activeBrowser?.close()];
        if (outputPath) cleanups.push(async () => {
            await fs.mkdir(path.dirname(outputPath), { recursive: true });
            await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
        });
        for (const cleanup of cleanups) {
            try { await cleanup(); }
            catch (error) { failure ??= error; report.errors.push(error.message); }
        }
    }
    if (failure) throw failure;
    return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const { values } = parseArgs({ options: { 'base-url': { type: 'string' }, revision: { type: 'string' }, out: { type: 'string' } } });
        if (!values['base-url'] || !values.revision) throw new Error('--base-url and --revision are required.');
        console.log(await validateReleasePreview({ baseURL: values['base-url'], revision: values.revision, outputPath: values.out }));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
