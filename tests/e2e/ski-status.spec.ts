import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type JSHandle, type Locator, type Page, type Response } from '@playwright/test';
import type { GeoJSONSource, Map as MapLibreMap, MapGeoJSONFeature, MapSourceDataEvent } from 'maplibre-gl';
import sharp from 'sharp';
import packageMetadata from '../../package.json' with { type: 'json' };
import areas from '../../projects/ski-status/data/areas.json' with { type: 'json' };
import locations from '../../projects/ski-status/data/locations.json' with { type: 'json' };
import resortBases from '../../projects/ski-status/data/resort-bases.json' with { type: 'json' };
import resortLodges from '../../projects/ski-status/data/resort-lodges.json' with { type: 'json' };
import resortPeaks from '../../projects/ski-status/data/resort-peaks.json' with { type: 'json' };
import runtimeIcons from '../../projects/ski-status/data/runtime-icons.json' with { type: 'json' };
import snowHistory from '../../projects/ski-status/data/snow-history.json' with { type: 'json' };
import { SKI_TERRAIN_ROUTE, skiTerrainArchivePath, verifyRenderedSkiTerrain, verifySkiTerrainResponse } from '../../scripts/release-ski-terrain.ts';
import { hasSkiAsset, readSkiAsset, skiAssetsRoot, skiTerrainAsset } from '../../scripts/ski-asset-files.ts';
import { baseStyle, receivedHeader, skiStylePath } from '../../scripts/ski-map-fixtures.ts';
import { skiArchiveAssetUrl, skiArchiveIndexUrl, type SkiArchiveAsset } from '../../shared/skiArchive.ts';
import { skiAssetUrl, skiRuntimeIconFile } from '../../shared/skiAssets.ts';
import type { ResortReport } from '../../src/features/ski-status/conditions.ts';
import { passIconUrls } from '../../src/features/ski-status/passIcons.ts';
import { readSkiMapCamera } from '../../src/features/ski-status/skiMapArea.ts';
import { snowDepthTileEndpoint } from '../../src/features/ski-status/skiMapOverlays.ts';
import { highwayShieldLayer, regionalRoadLayer, skiBrowseProjection } from '../../src/features/ski-status/skiMapStyle.ts';
import { naipEndpoint, usgsTiles } from '../../src/features/ski-status/usgsImagery.ts';
import { skiCatalogInputs } from '../fixtures/ski-status/catalog-inputs.ts';
import { checkDocumentArrivals, checkMapPages, navigateBenchmark, path, prepare, prepareBenchmark, skiMapTimings, styleUrlGlob } from './fixtures/ski-map.ts';

const hasTerrain = hasSkiAsset(skiTerrainAsset);
const trailMapPeakLayer = 'ski-trail-map-peaks';
const nearbyPeakLayer = 'ski-nearby-peaks';

type ReviewWindow = Window & {
    skiStatusMap?: MapLibreMap;
    firstResortFrame?: { state?: string; loading: boolean };
    resortIconRequests?: { url: string; state: string }[];
};

async function serveReports(page: Page, generatedAt: string, reports: ResortReport[], overview?: ResortReport[]) {
    const headers = { 'access-control-allow-origin': '*' };
    const base = 'https://data.rsmb.tv/ski-status/';
    async function snapshot(reports: ResortReport[]) {
        const body = JSON.stringify({ version: 1, generatedAt, reports });
        const file = `reports-${createHash('sha256').update(body).digest('hex')}.json`;
        await page.route(base + file, route => route.fulfill({ body, headers, contentType: 'application/json' }));
        return file;
    }
    const file = await snapshot(reports);
    if (overview) {
        const index = { reports: file, file: await snapshot(overview) };
        await page.route(base + file.replace('.json', '.overview.json'), route => route.fulfill({ json: index, headers }));
    }
    await page.route(base + 'manifest.json', route => route.fulfill({
        json: { version: 1, updatedAt: generatedAt, catalogRevision: 'a'.repeat(64), reports: file }, headers,
    }));
    return base + file;
}

const mapModule = '/src/maps/maplibre.ts';

async function captureNextMap(page: Page, watchArea?: string) {
    // Capture the renderer by its public method. Restore the method after one call.
    await page.evaluate(async ({ modulePath, watchArea }) => {
        const { Map } = await import(modulePath) as typeof import('maplibre-gl');
        const original = Map.prototype.addSource;
        Map.prototype.addSource = function (id, source) {
            if (id === 'ski-areas') {
                Map.prototype.addSource = original;
                (window as ReviewWindow).skiStatusMap = this;
                if (watchArea) {
                    const capture = () => {
                        if (!this.isSourceLoaded(id) || !this.getLayer('ski-area-points')) return;
                        const points = this.queryRenderedFeatures({ layers: ['ski-area-points'] });
                        if (!points.some(point => point.properties.areaId === watchArea)) return;
                        this.off('render', capture);
                        queueMicrotask(() => {
                            (window as ReviewWindow).firstResortFrame = {
                                state: this.getContainer().dataset.mapState,
                                loading: document.body.textContent.includes('Loading map…'),
                            };
                        });
                    };
                    this.on('render', capture);
                }
            }
            return original.call(this, id, source);
        };
    }, { modulePath: mapModule, watchArea });
}

function expectMapReady(page: Page) {
    return expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready', { timeout: 15_000 });
}

async function captureMap(page: Page, { state = 'ready' }: { state?: 'ready' | 'degraded' } = {}) {
    await page.goto('/projects');
    await captureNextMap(page);
    await page.getByRole('link', { name: 'Open map: ski-status', exact: true }).click();
    await expect(page.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', state, { timeout: 10_000 });
    const renderer = await page.evaluateHandle(() => (window as ReviewWindow).skiStatusMap!);
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    return renderer;
}

async function inDialog(page: Page, name: 'Filters' | 'Layers' | 'Columns', act: (dialog: Locator) => Promise<unknown>) {
    await page.getByRole('button', { name, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: name === 'Layers' ? 'Map layers' : name, exact: true });
    await act(dialog);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
}

function setFilter(page: Page, name: string, value: string | { label: string }) {
    return inDialog(page, 'Filters', dialog => dialog.getByLabel(name, { exact: true }).selectOption(value));
}

function addLocationFilter(page: Page, name: string, action: 'Include' | 'Exclude' = 'Include') {
    return inDialog(page, 'Filters', async dialog => {
        await dialog.getByRole('button', { name: action, exact: true }).click();
        await dialog.getByRole('searchbox', { name: 'Search locations' }).fill(name);
        await dialog.getByRole('listbox').getByText(name, { exact: true }).click();
    });
}

function setPass(page: Page, name: string, checked = true) {
    return inDialog(page, 'Filters', dialog => dialog.getByRole('checkbox', { name, exact: true }).setChecked(checked));
}

function setColor(page: Page, value: string) {
    return inDialog(page, 'Layers', dialog => dialog.getByLabel('Map markers', { exact: true }).selectOption(value));
}

function setLayer(page: Page, name: string, checked: boolean) {
    return inDialog(page, 'Layers', dialog => dialog.getByRole('checkbox', { name, exact: true }).setChecked(checked));
}

const results = (page: Page) => page.getByRole('region', { name: 'Ski area list', exact: true });
const comparison = (page: Page) => page.getByRole('region', { name: 'Ski area comparison table', exact: true });
const resort = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const result = (page: Page, name: string) => results(page).getByRole('button', { name, exact: true });
const resultRow = (page: Page, name: string) => result(page, name).locator('..');
const searchArea = (page: Page) => page.getByRole('button', { name: /^(Search this area|Update area)$/ });
const selectView = (page: Page, name: 'Map' | 'Results' | 'Compare') => page.getByRole('button', { name, exact: true }).click();
const mapCamera = (page: Page) => readSkiMapCamera(new URL(page.url()).searchParams.get('camera'));
const terrainPoints = new Map(locations.locations.map(({ id, coordinates }) => [id, coordinates]));
const basePoints = new Map(Object.entries(resortBases.bases));
const lodgePoints = new Map(Object.entries(resortLodges.lodges));
const terrainPoint = (id: string) => terrainPoints.get(id) as [number, number];
const resortPoint = (id: string) => (lodgePoints.get(id)?.coordinates ?? basePoints.get(id)?.coordinates ?? terrainPoint(id)) as [number, number];

async function showResortIcon(renderer: JSHandle<MapLibreMap>, id: string) {
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 8.6 }); }, resortPoint(id));
    await expect.poll(() => renderer.evaluate((map, id) => map.hasImage(`ski-resort-image-${id}`)
        && map.queryRenderedFeatures({ layers: ['ski-area-icons'] }).some(feature => feature.properties.areaId === id), id)).toBe(true);
}

async function expectMountain(page: Page, renderer: JSHandle<MapLibreMap>, id: string, top: [number, number]) {
    await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect.poll(() => renderer.evaluate((map, points) => {
        const { clientWidth, clientHeight } = map.getContainer();
        return !map.isMoving() && map.getPitch() === 0 && !map.getTerrain() && points.every(point => {
            const { x, y } = map.project(point);
            return x > 10 && x < clientWidth - 10 && y > 55 && y < clientHeight - 10;
        });
    }, [resortPoint(id), top])).toBe(true);
    await expect.poll(() => mapCamera(page)?.pitch).toBe(0);
}

test('combines top-bar passes while retaining the selected product and search', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.goto(`${path}?view=table&q=snowbird&product=ikon-base&skiDate=2026-12-31&status=all`);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    const heading = page.getByRole('heading', { name: 'ski-status', exact: true });
    const passes = page.getByRole('group', { name: 'Pass filters' });
    const ikon = passes.getByRole('button', { name: 'Ikon', exact: true });
    const epic = passes.getByRole('button', { name: 'Epic', exact: true });
    const clear = page.getByRole('button', { name: 'Clear search', exact: true });
    await expect(ikon).toHaveAttribute('aria-pressed', 'true');
    await expect(comparison(page).getByRole('button', { name: 'Snowbird', exact: true })).toBeVisible();
    for (const label of ['Ikon', 'Epic', 'Indy', 'Mountain Collective']) {
        await expect(passes.getByRole('button', { name: label, exact: true }).locator('img')).toBeVisible();
    }
    const headingRectangle = (await heading.boundingBox())!;
    const searchRectangle = (await search.boundingBox())!;
    expect(headingRectangle.y + headingRectangle.height / 2).toBeCloseTo(searchRectangle.y + searchRectangle.height / 2);
    expect((await ikon.boundingBox())!.x).toBeGreaterThan(searchRectangle.x + searchRectangle.width);

    await epic.click();
    await expect(page).toHaveURL(/pass=ikon&pass=epic/);
    await expect(page).toHaveURL(/product=ikon-base&skiDate=2026-12-31/);
    await expect(ikon).toHaveAttribute('aria-pressed', 'true');
    await expect(epic).toHaveAttribute('aria-pressed', 'true');
    await expect(comparison(page).getByRole('button', { name: 'Snowbird', exact: true })).toBeVisible();
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await filters.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Filters' });
    await expect(dialog.getByRole('checkbox', { name: 'Ikon', exact: true })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: 'Epic', exact: true })).toBeChecked();
    const product = dialog.getByLabel('Pass product', { exact: true });
    await expect(product).toHaveValue('ikon-base');
    await expect(product).toHaveAccessibleDescription('Product rules apply to Ikon.');
    await dialog.getByRole('button', { name: 'Show 1 result', exact: true }).press('Enter');
    await expect(filters).toBeFocused();
    await search.fill('vail mountain');
    await search.press('Enter');
    await expect(page).toHaveURL(/q=vail\+mountain/);
    await expect(comparison(page).getByRole('button', { name: 'Vail Mountain', exact: true })).toBeVisible();
    await clear.click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('');
    await expect(clear).toHaveCount(0);
    await expect(page).not.toHaveURL(/q=/);
    await expect(page).toHaveURL(/pass=ikon&pass=epic/);
    await ikon.click();
    await expect(page).toHaveURL(/pass=epic/);
    await expect(page).not.toHaveURL(/pass=ikon|product=|skiDate=/);
    await epic.click();
    await expect(page).not.toHaveURL(/pass=/);

    await page.setViewportSize({ width: 320, height: 780 });
    const narrowHeading = (await heading.boundingBox())!;
    const narrowSearch = (await search.boundingBox())!;
    expect(narrowHeading.y).toBeLessThan(narrowSearch.y + narrowSearch.height);
    await expect(page.getByRole('button', { name: 'Share current view' })).toBeVisible();
    for (const label of ['Ikon', 'Epic', 'Indy', 'Mountain Collective']) {
        const pass = passes.getByRole('button', { name: label, exact: true });
        await expect(pass).toBeInViewport({ ratio: 1 });
        await expect(pass.locator('img')).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('opens About and the public data overview without losing the comparison', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await prepare(page);
    await page.goto(`${path}?view=table&status=all&q=whaleback`);
    const aboutButton = page.getByRole('button', { name: 'About', exact: true });
    await expect(page.getByRole('link', { name: 'rsmb.tv', exact: true })).toHaveAttribute('href', 'https://www.rsmb.tv');
    await expect(page.getByRole('link', { name: 'Projects', exact: true })).toHaveCount(0);
    await aboutButton.press('Enter');

    const about = page.getByRole('dialog', { name: 'About ski-status' });
    const aboutTitle = about.getByRole('heading', { name: 'About ski-status' });
    await expect(aboutTitle).toBeFocused();
    await expect(about.getByText('Created by Robert Bryson')).toBeVisible();
    await expect(about.getByRole('link', { name: 'hello@rsmb.tv' })).toHaveAttribute('href', 'mailto:hello@rsmb.tv');
    await expect(about.getByRole('link', { name: 'Visit rsmb.tv' })).toHaveAttribute('href', 'https://www.rsmb.tv');
    await expect(about.getByText('Version', { exact: true }).locator('..').locator('dd')).toHaveText(packageMetadata.version);
    await expect(about.getByText('Last build date').locator('..').locator('dd')).toHaveText(/^\w+ \d{1,2}, \d{4}$/);
    await about.getByRole('button', { name: 'Open admin panel' }).click();

    const admin = page.getByRole('dialog', { name: 'Data quality and status' });
    await expect(admin.getByRole('heading', { name: 'Data quality and status' })).toBeFocused();
    await expect(admin.getByText(new RegExp(`^${locations.locations.length} ski areas across \\d+ countries\\.$`))).toBeVisible();
    await expect(admin.getByRole('status')).toHaveText('Feed unavailable');
    await expect(admin.getByText('Bundled', { exact: true })).toHaveCount(2);
    await expect(admin.getByRole('listitem').filter({ hasText: 'All six comparison fields' })).toHaveText(/\d+ \/ \d+/);
    expect(await admin.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(Math.ceil((await admin.boundingBox())!.width));
    const accessibility = await new AxeBuilder({ page }).include('#ski-about').analyze();
    expect(accessibility.violations).toEqual([]);

    await admin.getByRole('button', { name: 'Back to About' }).click();
    await expect(aboutTitle).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(about).toBeHidden();
    await expect(aboutButton).toBeFocused();
    await expect(page).toHaveURL(`${path}?view=table&status=all&q=whaleback`);
    await expect(comparison(page).getByRole('button', { name: 'Whaleback Mountain', exact: true })).toBeVisible();
});

test('reports partial conditions and retains the last verified snapshot through a stale manifest and an outage', async ({ page }) => {
    await prepare(page);
    const generatedAt = '2026-12-25T17:45:00Z';
    const body = JSON.stringify({ version: 1, generatedAt, reports: [{
        areaId: 'whaleback', status: 'limited', retrievedAt: generatedAt, reportedAt: generatedAt,
        source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
    }] });
    const reportsFile = `reports-${createHash('sha256').update(body).digest('hex')}.json`;
    const forecastsFile = `forecasts-${'b'.repeat(64)}.json`;
    let feedAvailable = true;
    let updatedAt = generatedAt;
    await page.route('https://data.rsmb.tv/ski-status/**', route => {
        const headers = { 'access-control-allow-origin': '*' };
        const filename = new URL(route.request().url()).pathname.split('/').at(-1);
        if (!feedAvailable || filename === forecastsFile) return route.fulfill({ status: 503, headers });
        if (filename === reportsFile) return route.fulfill({ body, headers });
        return route.fulfill({ json: {
            version: 1, updatedAt, catalogRevision: 'a'.repeat(64), reports: reportsFile, forecasts: forecastsFile,
        }, headers });
    });
    await page.clock.install({ time: new Date('2026-12-25T18:00:00Z') });
    await page.goto(`${path}?view=table&status=all&q=snowbird`);
    await page.getByRole('button', { name: 'About', exact: true }).click();
    await page.getByRole('button', { name: 'Open admin panel' }).click();

    const admin = page.getByRole('dialog', { name: 'Data quality and status' });
    const reportSnapshot = admin.getByText('Reports snapshot', { exact: true }).locator('..');
    await expect(admin.getByRole('status')).toHaveText('Snapshot unavailable');
    await expect(reportSnapshot.getByText('Published')).toBeVisible();
    await expect(reportSnapshot.locator('time')).toHaveAttribute('datetime', generatedAt);
    await expect(admin.getByText('Forecasts snapshot').locator('..')).toContainText('Bundled');
    const reportCount = admin.getByText('Current operating reports').locator('..').locator('strong');
    await expect(reportCount).toHaveText('1');

    updatedAt = '2026-12-25T17:30:00Z';
    await page.clock.fastForward(300_001);
    await expect(admin.getByRole('status')).toHaveText('Feed unavailable');
    await expect(reportSnapshot.getByText('Last verified')).toBeVisible();
    await expect(reportCount).toHaveText('1');

    updatedAt = generatedAt;
    await page.clock.fastForward(300_001);
    await expect(admin.getByRole('status')).toHaveText('Snapshot unavailable');
    await expect(reportSnapshot.getByText('Published')).toBeVisible();

    feedAvailable = false;
    await page.clock.fastForward(300_001);
    await expect(admin.getByRole('status')).toHaveText('Feed unavailable');
    await expect(reportSnapshot.getByText('Last verified')).toBeVisible();
    await expect(reportCount).toHaveText('1');
});

const skiMapModule = /\/SkiStatusMap(?:\.tsx|-[\w-]+\.js)(?:\?|$)/;

test('retains startup timings for each page when a peer closes or stalls', { tag: '@ski-webkit' }, async ({ page, context }) => {
    const closed = await context.newPage();
    await closed.close();
    const stalled = await context.newPage();
    const startedAt = Date.now();
    await stalled.goto('data:text/html,loading');
    await stalled.evaluate(() => {
        // A committed document still has a zero responseEnd while the body is streaming.
        const [navigation] = performance.getEntriesByType('navigation');
        Object.defineProperty(navigation, 'responseEnd', { value: 0 });
        Object.defineProperty(navigation, 'requestStart', { value: 0 });
        performance.mark('ski-map-canvas');
    });
    await page.route('**/ski-worker-fixture/**', route => route.fulfill({ contentType: 'text/html', body: 'ready' }));
    await page.goto('/ski-worker-fixture/index.html');
    const { ready, workerEnd, catalogEnd, libraryEnd, pageEnd, rendererEnd, route } = await page.evaluate(async () => {
        async function download(name: string) {
            const resource = new URL(name, location.href);
            await fetch(resource).then(response => response.text());
            const [entry] = performance.getEntriesByName(resource.href, 'resource') as PerformanceResourceTiming[];
            return entry.responseEnd;
        }
        await fetch('maplibre-gl-worker.mjs?worker&url').then(response => response.text());
        const catalogEnd = await download('ski-catalog-a_b-c.js');
        const libraryEnd = await download('maplibre-gl-1_a-b.js');
        await download('SkiStatus-abc.css');
        const rendererEnd = await download('SkiStatusMap-a_b-c.js');
        const pageEnd = await download('SkiStatus-a-b_c.js');
        const route = performance.mark('ski-route-mounted').startTime;
        performance.mark('ski-map-mounted');
        performance.mark('ski-map-canvas');
        await fetch('maplibre-gl-worker-notes.txt').then(response => response.text());
        const workerEnd = await download('maplibre-gl-worker.mjs?worker_file&type=module');
        const mark = performance.mark('ski-map-ready');
        performance.mark('ski-map-layers');
        return { ready: mark.startTime, workerEnd, catalogEnd, libraryEnd, pageEnd, rendererEnd, route };
    });
    const timings = await skiMapTimings([stalled, closed, page], true, startedAt);
    expect(timings.navigationDelayMs).toEqual([expect.any(Number), null, expect.any(Number)]);
    expect(timings.firstRequestMs).toEqual([timings.navigationDelayMs[0], null, expect.any(Number)]);
    expect(timings.responseStartMs[1]).toBeNull();
    expect(timings.responseEndMs[0]).toBeNull();
    expect(timings.domInteractiveMs[1]).toBeNull();
    expect(timings.canvasAttachedMs).toEqual([expect.any(Number), null, expect.any(Number)]);
    expect(timings.mapMountedMs).toEqual([null, null, expect.any(Number)]);
    expect(timings.catalogScriptEndMs).toEqual([null, null, catalogEnd]);
    expect(timings.mapLibreScriptEndMs).toEqual([null, null, libraryEnd]);
    expect(timings.pageScriptEndMs).toEqual([null, null, pageEnd]);
    expect(timings.rendererScriptEndMs).toEqual([null, null, rendererEnd]);
    expect(timings.routeMountedMs).toEqual([null, null, route]);
    expect(workerEnd).toBeGreaterThan(0);
    expect(timings.workerScriptEndMs).toEqual([null, null, workerEnd]);
    expect(timings.readyMs).toEqual([null, null, ready]);
    expect(timings.layersVisibleMs).toEqual([null, null, expect.any(Number)]);
    expect(timings.navigationSpreadMs).toBeGreaterThanOrEqual(0);
    expect((await skiMapTimings([closed], false, startedAt)).navigationSpreadMs).toBeNull();
});

test('retains partial startup failures while another page is still waiting', { tag: '@ski-webkit' }, async ({ page, context }) => {
    const peer = await context.newPage();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const checks = checkMapPages([page, peer], async current => {
        if (current === page) throw new Error('Navigation failed');
        await pending;
    });
    const failure = { page: 1, error: 'Error: Navigation failed' };
    try {
        await expect.poll(() => checks.failures()).toEqual([failure, { page: 2, error: 'Page check did not finish' }]);
    } finally {
        release();
        await checks.done;
    }
    expect(checks.failures()).toEqual([failure]);
});

test('finishes the other startup checks after a page fails', { tag: '@ski-webkit' }, async ({ page, context }) => {
    const peer = await context.newPage();
    const startedAt = Date.now();
    const checks = checkMapPages([page, peer], async current => {
        if (current === page) throw new Error('Layers unavailable');
        await current.goto('data:text/html,ready');
        await current.evaluate(() => performance.mark('ski-map-layers'));
    });
    await checks.done;
    expect(checks.failures()).toEqual([{ page: 1, error: 'Error: Layers unavailable' }]);
    expect((await skiMapTimings([page, peer], true, startedAt)).layersVisibleMs).toEqual([null, expect.any(Number)]);
});

test('records document arrival while a startup script is stalled', { tag: '@ski-webkit' }, async ({ page }) => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const received = Date.now();
    await page.route('**/startup.html', route => route.fulfill({
        contentType: 'text/html', headers: { [receivedHeader]: String(received) },
        body: '<script src="/pending.js"></script>',
    }));
    await page.route('**/pending.js', async route => {
        await pending;
        await route.fulfill({ contentType: 'text/javascript', body: 'document.title = "loaded";' });
    });
    const arrivals: number[] = [];
    let loaded = false;
    const navigation = navigateBenchmark(page, '/startup.html', received - 12_000, ms => arrivals.push(ms))
        .then(() => { loaded = true; });
    try {
        await expect.poll(() => arrivals).toEqual([12_000]);
        expect(loaded).toBe(false);
        expect(checkDocumentArrivals([0, 5000, ...arrivals, null, -1], 5000).map(failure => failure.page)).toEqual([3, 4, 5]);
    } finally {
        release();
        await navigation;
    }
    expect(await page.title()).toBe('loaded');
});

test('serves the startup benchmark fixtures on loopback without Playwright routing', { tag: '@ski-webkit' }, async ({ page, request }) => {
    await prepareBenchmark(page);
    const styles: Response[] = [];
    page.on('response', response => {
        if (new URL(response.url()).pathname === skiStylePath) styles.push(response);
    });
    const startedAt = Date.now();
    const navigation = await page.goto(`${path}?status=all&view=map`);
    const received = Number(navigation?.headers()[receivedHeader]);
    expect(received).toBeGreaterThanOrEqual(startedAt);
    expect(received).toBeLessThanOrEqual(Date.now());
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const timings = await skiMapTimings([page], true, startedAt);
    const navigationTiming = await page.evaluate(() => {
        const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
        return { origin: performance.timeOrigin, request: entry.requestStart, first: entry.responseStart,
            last: entry.responseEnd, interactive: entry.domInteractive, loaded: entry.domContentLoadedEventEnd };
    });
    expect(timings).toMatchObject({
        navigationDelayMs: [Math.round(navigationTiming.origin - startedAt)],
        firstRequestMs: [Math.round(navigationTiming.origin - startedAt + navigationTiming.request)],
        requestStartMs: [navigationTiming.request],
        responseStartMs: [navigationTiming.first],
        responseEndMs: [navigationTiming.last],
        domInteractiveMs: [navigationTiming.interactive],
        domContentLoadedMs: [navigationTiming.loaded],
    });
    expect(timings.catalogScriptEndMs[0]).toBeGreaterThan(0);
    expect(timings.mapLibreScriptEndMs[0]).toBeGreaterThan(0);
    expect(styles).toHaveLength(1);
    const url = new URL(styles[0].url());
    expect(url.origin).toBe(new URL(page.url()).origin);
    expect(url.searchParams.get('key')).toBe('browser-test-key');
    expect(await styles[0].json()).toEqual(baseStyle);
    expect(navigation?.headers()['content-security-policy']).toContain("connect-src 'self'");
    // Exercise script isolation without sending a request to a real external host.
    const blocked = await page.evaluate(() => new Promise<boolean>(resolve => {
        const script = document.createElement('script');
        script.onload = () => resolve(false);
        script.onerror = () => resolve(true);
        script.src = 'data:text/javascript,void(0)';
        document.head.append(script);
    }));
    expect(blocked).toBe(true);
    expect(await page.evaluate(async path => (await fetch(path)).json(), skiArchiveIndexUrl)).toEqual([]);
    const width = await page.evaluate(async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image.naturalWidth;
    }, passIconUrls.ikon);
    expect(width).toBeGreaterThan(0);
    if (!hasSkiAsset('runtime/pass-icons/ikon.png')) expect(width).toBe(40);
    // A request outside the benchmark page must not receive the test style.
    expect((await request.get(url.href)).headers()['content-type']).not.toContain('application/json');
    url.search = '';
    expect(await page.evaluate(async url => (await fetch(url)).status, url.href)).toBe(403);
});

test('starts the mobile renderer while the ski page is still downloading', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    let releasePage!: () => void;
    const pending = new Promise<void>(resolve => { releasePage = resolve; });
    let pageRequested = false;
    let mapRequested = false;
    const rawCatalog: string[] = [];
    const cameraModules: string[] = [];
    await page.route(/\/SkiStatus(?:\.tsx|-[\w-]+\.js)(?:\?|$)/, async route => {
        pageRequested = true;
        await pending;
        await route.continue();
    });
    page.on('request', request => {
        if (skiMapModule.test(request.url())) mapRequested = true;
        const { pathname, searchParams } = new URL(request.url());
        if (/\/(?:SkiCameraPins|SkiCameraViewer|skiCameraSources)(?:\.tsx?|-[\w-]+\.js)$/.test(pathname)) {
            cameraModules.push(pathname);
        }
        // The attribution control still needs links to the original downloads.
        if (!searchParams.has('url') && skiCatalogInputs.some(input => input.test(pathname))) {
            rawCatalog.push(pathname);
        }
    });
    try {
        await page.goto(`${path}?status=all&view=map`, { waitUntil: 'commit' });
        await expect.poll(() => ({ pageRequested, mapRequested })).toEqual({ pageRequested: true, mapRequested: true });
        // Wait for the real in-flight import before releasing the page. A
        // prepared renderer should mount in the same commit as the route.
        await page.evaluate(async modulePath => {
            const { loadSkiStatusMap } = await import(modulePath);
            await loadSkiStatusMap();
            const observer = new MutationObserver(() => {
                if (!document.querySelector('[data-route-path]')) return;
                observer.disconnect();
                if (document.querySelector('[data-testid="ski-status-map"]')) performance.mark('ski-map-first-commit');
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }, '/src/navigation/pageLoaders.ts');
        await expect(page.locator('[data-route-path]')).toHaveCount(0);
    } finally {
        releasePage();
    }
    await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', path);
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    expect(await page.evaluate(() => performance.getEntriesByName('ski-map-first-commit', 'mark').length)).toBe(1);
    expect(rawCatalog).toEqual([]);
    expect(cameraModules).toEqual([]);
});

test('dismisses the loading notice on the first usable resort frame', { tag: '@ski-webkit' }, async ({ page }) => {
    const resort = 'the-summit-at-snoqualmie';
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareBenchmark(page);
    await page.goto(`${path}?status=all&view=table&area=${resort}&details=0`);
    await expect(comparison(page)).toBeVisible();
    await captureNextMap(page, resort);
    // Count even short-lived canvases. Strict Mode can remove a map before
    // its first source finishes loading and leave the observer on a dead map.
    const canvasCount = await page.evaluateHandle(() => {
        const canvases = new Set<Element>();
        const observer = new MutationObserver(() => {
            const canvas = document.querySelector('[data-testid="ski-status-map"] .maplibregl-canvas');
            if (canvas) canvases.add(canvas);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        return () => {
            observer.disconnect();
            return canvases.size;
        };
    });
    await selectView(page, 'Map');
    await expectMapReady(page);
    expect(await canvasCount.evaluate(count => count())).toBe(1);
    await canvasCount.dispose();
    const frame = await page.waitForFunction(() => (window as ReviewWindow).firstResortFrame);
    expect(await frame.jsonValue()).toEqual({ state: 'ready', loading: false });
});

async function prepareMapWorkers(page: Page, width: number, query = '') {
    await page.setViewportSize({ width, height: 844 });
    await prepare(page);
    await page.goto(`${path}?status=all&view=table${query}`);
    await expect(comparison(page)).toBeVisible();
    // Exercise the same pool size even on runners that report fewer CPU cores.
    await page.evaluate(async modulePath => (await import(modulePath)).setWorkerCount(3), mapModule);
}

for (const { width, count, view, query, zoom } of [
    { width: 390, count: 1, view: 'globe', query: '' },
    { width: 1280, count: 3, view: 'globe', query: '' },
    { width: 390, count: 3, view: 'resort', query: '&area=the-summit-at-snoqualmie&details=0', zoom: 9 },
    { width: 390, count: 3, view: 'saved camera', query: '&camera=-120.1,39.1,7,0,0', zoom: 7 },
]) {
    test(`sizes the ${view} worker pool at ${width}px and preserves the default`, { tag: '@ski-webkit' }, async ({ page }) => {
        await prepareMapWorkers(page, width, query);
        await captureNextMap(page);
        const workers: string[] = [];
        page.on('worker', worker => workers.push(worker.url()));
        await selectView(page, 'Map');
        await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
        if (zoom !== undefined) expect(await page.evaluate(() => (window as ReviewWindow).skiStatusMap!.getZoom())).toBeCloseTo(zoom);
        if (count === 1) {
            const hasPeaks = () => page.evaluate(() => Boolean((window as ReviewWindow).skiStatusMap!.getSource('ski-resort-peaks')));
            expect(await hasPeaks()).toBe(false);
            await page.evaluate(() => { (window as ReviewWindow).skiStatusMap!.jumpTo({ zoom: 9 }); });
            await expect.poll(() => mapCamera(page)?.zoom).toBeCloseTo(9);
            await expect.poll(hasPeaks).toBe(true);
        }
        expect(workers.filter(url => url.includes('maplibre-gl-worker'))).toHaveLength(count);
        expect(await page.evaluate(async modulePath => (await import(modulePath)).getWorkerCount(), mapModule)).toBe(3);
    });
}

test('starts one phone canvas before the next animation frame', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.clock.install();
    await prepareMapWorkers(page, 390);
    const workers: string[] = [];
    page.on('worker', worker => workers.push(worker.url()));
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
    try {
        await selectView(page, 'Map');
        await expect(page.getByTestId('ski-status-map').locator('.maplibregl-canvas')).toHaveCount(1);
    } finally {
        await page.clock.resume();
    }
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    expect(workers.filter(url => url.includes('maplibre-gl-worker'))).toHaveLength(1);
});

test('restores the worker default when the phone cannot create a WebGL context', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepareMapWorkers(page, 390);
    await page.evaluate(() => {
        HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
            apply(target, canvas, args) {
                return args[0].includes('webgl') ? null : Reflect.apply(target, canvas, args);
            },
        });
    });
    await selectView(page, 'Map');
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'error');
    expect(await page.evaluate(async modulePath => (await import(modulePath)).getWorkerCount(), mapModule)).toBe(3);
});

test('keeps mobile results usable if the parallel map import fails', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.route(skiMapModule, route => route.abort());
    await page.goto(`${path}?status=all&q=whaleback`);
    await expect(page.getByRole('button', { name: 'Reload map' })).toBeVisible();
    await selectView(page, 'Results');
    await expect(result(page, 'Whaleback Mountain')).toBeVisible();
});

test('defers hidden results, place files and visitor data on a phone and preserves the expanded list', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    let placeRequests = 0;
    let visitorRequests = 0;
    page.on('request', request => {
        const pathname = new URL(request.url()).pathname;
        if (pathname.includes('/resort-places/')) placeRequests++;
        if (pathname.includes('virtual:ski-visitor-data')) visitorRequests++;
    });
    await page.goto(`${path}?view=map&status=all`);
    await expect(page.getByTestId('ski-status-map')).toBeAttached();
    expect(placeRequests).toBe(0);
    expect(visitorRequests).toBe(0);
    await expect(page.locator('#ski-columns')).toHaveCount(0);
    const rows = page.locator('#ski-results-pane .ski-result');
    await expect(rows).toHaveCount(0);

    await selectView(page, 'Results');
    await expect(results(page)).toBeVisible();
    const initial = await rows.count();
    await results(page).getByRole('button', { name: /Show \d+ more/ }).click();
    await expect(rows.nth(initial)).toBeVisible();
    const count = await rows.count();
    await selectView(page, 'Map');
    await expect(results(page)).toBeHidden();
    await selectView(page, 'Results');
    await expect(results(page)).toBeVisible();
    await expect(rows).toHaveCount(count);
});

test('opens the filtered results from the map on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.goto(`${path}?view=map&status=all&q=whaleback`);
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await filters.click();
    const dialog = page.getByRole('dialog', { name: 'Filters', exact: true });
    await dialog.getByRole('checkbox', { name: 'Indy', exact: true }).check();
    await dialog.getByRole('button', { name: 'Show 1 result', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/view=results/);
    await expect(page).toHaveURL(/pass=indy/);
    await expect(result(page, 'Whaleback Mountain')).toBeVisible();
    await expect(filters).toBeFocused();
    await results(page).getByRole('combobox', { name: 'Sort results' }).selectOption('liftCount');
    await expect(resultRow(page, 'Whaleback Mountain').locator('dd')).toHaveText('4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('shows a selectable share link when the browser cannot copy it', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('Clipboard denied')) } });
    });
    await page.goto(`${path}?status=all&view=results&pass=ikon&pass=indy`);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('whaleback');
    await search.press('Enter');
    await expect(page.getByRole('listbox', { name: 'Ski areas and features' })).toBeHidden();
    const share = page.getByRole('button', { name: 'Share current view', exact: true });
    await share.click();
    const dialog = page.getByRole('dialog', { name: 'Share current view', exact: true });
    const link = dialog.getByRole('textbox', { name: 'Copy this link' });
    await expect(link).toBeFocused();
    const url = new URL(await link.inputValue());
    expect(url.pathname).toBe('/ski-status');
    const params = url.searchParams;
    expect(Object.fromEntries(params)).toMatchObject({ view: 'results', q: 'whaleback' });
    expect(params.getAll('pass')).toEqual(['ikon', 'indy']);
    await link.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(share).toBeFocused();
});

test('opens map source credits and data downloads from the attribution button', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page, {
        ...baseStyle,
        sources: { basemap: {
            type: 'geojson', data: { type: 'FeatureCollection', features: [] },
            attribution: '<a href="https://carto.com/attribution/">CARTO</a>',
        } },
        layers: [...baseStyle.layers, { id: 'basemap', type: 'circle', source: 'basemap' }],
    });
    await page.goto(`${path}?status=all&area=whaleback&q=whaleback`);
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'ready', { timeout: 10_000 });
    const details = resort(page, 'Whaleback Mountain');
    const attribution = map.getByLabel('Map sources and data', { exact: true });
    const catalog = map.getByRole('link', { name: 'Catalog points', exact: true });
    await expect(attribution).toBeVisible();
    await expect(catalog).toBeHidden();
    await expect(page.getByText('Map sources and data', { exact: true })).toHaveCount(0);
    await attribution.press('Enter');
    const credits = {
        MapLibre: 'https://maplibre.org/', CARTO: 'https://carto.com/attribution/',
        ...locations.attribution, ...resortLodges.attribution, ODbL: locations.license,
    };
    for (const [label, url] of Object.entries(credits)) {
        const link = map.getByRole('link', { name: label, exact: true });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', url);
    }
    for (const [label, filename] of [
        ['Catalog points', 'ski-status-locations.json'],
        ['Base points', 'ski-status-resort-bases.json'],
        ['Lodge points', 'ski-status-resort-lodges.json'],
        ['Mountain views', 'ski-status-resort-mountains.json'],
        ['Terrain data', 'ski-status-resort-terrain.pmtiles'],
    ]) {
        const link = map.getByRole('link', { name: label, exact: true });
        await expect(link).toHaveAttribute('download', filename);
        if (label === 'Terrain data') {
            await expect(link).toHaveAttribute('href', skiAssetUrl(skiTerrainAsset));
        }
        const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
        expect(download.suggestedFilename()).toBe(filename);
        expect(await download.failure(), `${filename} download`).toBeNull();
        if (label === 'Lodge points') {
            expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(resortLodges);
        }
        if (label === 'Terrain data') {
            const expected = hasTerrain
                ? await readSkiAsset(skiAssetsRoot(), skiTerrainAsset)
                : await readFile(new URL('../fixtures/ski-status/terrain.pmtiles', import.meta.url));
            const archive = await readFile(await download.path());
            expect(expected?.equals(archive), 'Downloaded PMTiles bytes match the archive').toBe(true);
        }
    }
    await catalog.press('Escape');
    await expect(catalog).toBeHidden();
    await expect(attribution).toBeFocused();
    await expect(details).toBeVisible();

    await attribution.press('Space');
    await expect(catalog).toBeVisible();
    const canvas = await map.locator('.maplibregl-canvas').boundingBox();
    expect(canvas).not.toBeNull();
    const { x, y } = canvas!;
    await page.mouse.move(x + 115, y + 180);
    await page.mouse.down();
    await page.mouse.move(x + 200, y + 180, { steps: 8 });
    await page.mouse.up();
    await expect(attribution.locator('..')).toHaveJSProperty('open', false);
    await expect(catalog).toBeHidden();
});

test('shows the union of selected passes in the map, results, and Compare', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Utah');
    const passes = page.getByRole('group', { name: 'Pass filters' });
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeHidden();
    const ikon = passes.getByRole('button', { name: 'Ikon', exact: true });
    await ikon.press('Space');
    await expect(ikon).toHaveAttribute('aria-pressed', 'true');
    const epic = passes.getByRole('button', { name: 'Epic', exact: true });
    await epic.press('Enter');
    await expect(epic).toHaveAttribute('aria-pressed', 'true');
    await passes.getByRole('button', { name: 'Mountain Collective', exact: true }).click();
    const alta = resultRow(page, 'Alta Ski Area');
    const parkCity = resultRow(page, 'Park City Mountain');
    await expect(alta.getByText('Ikon', { exact: true })).toBeVisible();
    await expect(alta.getByText('Mountain Collective', { exact: true })).toBeVisible();
    await expect(parkCity.getByText('Epic', { exact: true })).toBeVisible();
    await expect(parkCity.getByText('Ikon', { exact: true })).toHaveCount(0);
    await expect(result(page, 'Beaver Mountain')).toHaveCount(0);
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' ? data.features.map(feature => feature.id) : [];
    })).toEqual(expect.arrayContaining(['alta', 'park-city-mountain']));

    await selectView(page, 'Compare');
    await page.reload();
    await expect(comparison(page).getByRole('button', { name: 'Alta Ski Area', exact: true })).toHaveCount(1);
    await expect(comparison(page).getByRole('button', { name: 'Park City Mountain', exact: true })).toBeVisible();
    await setPass(page, 'Epic', false);
    await expect(comparison(page).getByRole('button', { name: 'Park City Mountain', exact: true })).toHaveCount(0);
    await expect(comparison(page).getByRole('button', { name: 'Alta Ski Area', exact: true })).toBeVisible();
    await page.goBack();
    await expect(passes.getByRole('button', { name: 'Epic', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(comparison(page).getByRole('button', { name: 'Park City Mountain', exact: true })).toBeVisible();
    await renderer.dispose();
});

test('keeps the local map camera when pass filters change', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    const renderer = await captureMap(page);
    const camera = { center: [-111.72, 40.7] as [number, number], zoom: 9.5, bearing: -12, pitch: 20 };
    const liveCamera = () => renderer.evaluate(map => ({
        center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(),
    }));
    const memberships = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        const ids = data?.type === 'FeatureCollection' ? new Set(data.features.map(feature => feature.id)) : new Set();
        return { alta: ids.has('alta'), parkCity: ids.has('park-city-mountain') };
    });
    await renderer.evaluate((map, camera) => { map.jumpTo(camera); }, camera);
    await expect.poll(() => mapCamera(page)).toEqual(camera);
    const start = await liveCamera();
    const passes = page.getByRole('group', { name: 'Pass filters' });
    for (const [pass, alta, parkCity] of [['Ikon', true, false], ['Epic', true, true], ['Ikon', false, true], ['Epic', true, true]] as const) {
        await passes.getByRole('button', { name: pass, exact: true }).click();
        await expect.poll(memberships).toEqual({ alta, parkCity });
        expect(await liveCamera()).toEqual(start);
        await expect.poll(() => mapCamera(page)).toEqual(camera);
    }

    await setPass(page, 'Epic');
    await expect.poll(memberships).toEqual({ alta: false, parkCity: true });
    expect(await liveCamera()).toEqual(start);
    await page.getByRole('button', { name: 'Fit results', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.zoom ?? camera.zoom).toBeLessThan(camera.zoom);
    await renderer.dispose();
});

test('keeps map controls within the phone viewport and gives the landscape map room', { tag: '@ski-webkit' }, async ({ page, browserName }) => {
    const sizes = [{ width: 320, height: 700 }, { width: 390, height: 844 }, { width: 640, height: 360 }];
    await page.setViewportSize(sizes[0]);
    await prepare(page);
    await page.goto(`${path}?status=all&region=country%3AUS`);
    await expectMapReady(page);
    const map = page.getByTestId('ski-status-map');
    await page.getByRole('searchbox', { name: 'Search areas' }).focus();
    const nextControl = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(nextControl);
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await expect(filters).toBeFocused();
    await expect(filters).toHaveAccessibleDescription('1 additional filter active');
    const focusHint = () => filters.evaluate(button => getComputedStyle(button, '::after').content);
    await expect.poll(focusHint).toBe('"Filters"');
    await page.keyboard.press('Escape');
    await expect.poll(focusHint).toBe('none');
    await page.keyboard.press(nextControl);
    await expect(page.getByRole('button', { name: 'Ikon', exact: true })).toBeFocused();

    // Linux WebKit's wider fallback font previously pushed the view controls to a second row.
    const segments = page.locator('.ski-toolbar .ski-segments button');
    const wideText = await page.addStyleTag({ content: '.ski-segments button { letter-spacing: 0.08em; }' });
    for (const size of sizes) {
        await page.setViewportSize(size);
        const controls = await segments.evaluateAll(buttons => buttons.map(button => {
            const { top, width, height } = button.getBoundingClientRect();
            return { label: button.textContent, top, width, height, fits: button.scrollWidth <= button.clientWidth };
        }));
        expect(controls).toHaveLength(5);
        for (const { label, top, width, height, fits } of controls) {
            const context = `${label} at ${size.width}px`;
            expect(Math.abs(top - controls[0].top), context).toBeLessThan(4);
            expect(Math.min(width, height), context).toBeGreaterThanOrEqual(44);
            expect(fits, context).toBe(true);
        }
    }
    await wideText.evaluate(style => { style.parentNode?.removeChild(style); });

    for (const size of sizes) {
        await page.setViewportSize(size);
        const status = (await page.getByRole('button', { name: 'All resorts', exact: true }).boundingBox())!;
        const view = (await page.getByRole('button', { name: 'Map', exact: true }).boundingBox())!;
        expect(Math.abs(status.y - view.y)).toBeLessThan(4);
        expect(status.x + status.width).toBeLessThanOrEqual(view.x);
        const canvas = (await map.boundingBox())!;
        expect(canvas.height).toBeGreaterThan(size.height - 220);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
        for (const name of ['Filters', 'Share current view', 'Search this area', 'Fit results', 'Layers']) {
            const button = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
            expect(button.height).toBeGreaterThanOrEqual(44);
            expect(button.width).toBeGreaterThanOrEqual(44);
            expect(button.x + button.width).toBeLessThanOrEqual(size.width);
        }
        const fitLabel = page.getByRole('button', { name: 'Fit results', exact: true }).getByText('Fit results');
        await expect(fitLabel).toBeVisible({ visible: size.width > 352 });
        const area = (await page.getByRole('group', { name: 'Map area', exact: true }).boundingBox())!;
        const fit = (await page.getByRole('button', { name: 'Fit results', exact: true }).boundingBox())!;
        expect(area.x - canvas.x).toBeLessThan(20);
        expect(area.x + area.width).toBeLessThan(fit.x);
        for (const name of ['Zoom in', 'Zoom out']) {
            const zoom = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
            expect(zoom.y).toBeGreaterThanOrEqual(canvas.y);
            expect(zoom.y + zoom.height).toBeLessThanOrEqual(canvas.y + canvas.height);
        }
    }
});

test('dismisses Layers from the sibling Resort details button', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?view=map&area=heavenly&details=0`);
    const layers = page.getByRole('button', { name: 'Layers', exact: true });
    await layers.click();
    const panel = page.getByRole('dialog', { name: 'Map layers' });
    await expect(panel.getByLabel('Map markers')).toBeFocused();
    const details = page.getByRole('button', { name: 'Resort details', exact: true });
    await details.focus();
    await expect(panel).toBeVisible();
    await details.press('Escape');
    await expect(panel).toBeHidden();
    await expect(layers).toBeFocused();
    await expect(details).toBeVisible();
});

test('applies a map layer by pointer without dismissing the panel', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.goto(`${path}?status=all&view=map`);
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');

    const layers = page.getByRole('button', { name: 'Layers', exact: true });
    await layers.click();
    const panel = page.getByRole('dialog', { name: 'Map layers', exact: true });
    await expect(panel.getByLabel('Map markers')).toBeFocused();
    const snowDepth = panel.getByRole('checkbox', { name: 'Snow depth', exact: true });
    await snowDepth.click();
    await expect(snowDepth).toBeChecked();
    await expect(page).toHaveURL(/snowDepth=1/);

    await panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(layers).toBeFocused();
    await layers.press('Enter');
    await page.getByRole('region', { name: 'Map of ski areas' }).focus();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(layers).toBeFocused();
    await layers.press('Enter');
    await page.getByRole('region', { name: 'Map of ski areas' }).focus();
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.focus();
    await expect(panel).toBeHidden();
    await expect(search).toBeFocused();
});

test('anchors Map layers to the map and keeps panning, zooming, and keyboard focus usable', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await page.route(`${snowDepthTileEndpoint}**`, route => route.fulfill({
        contentType: 'image/png', body: tile, headers: { 'access-control-allow-origin': '*' },
    }));
    const renderer = await captureMap(page);
    await findWhaleback(page, renderer);
    await result(page, 'Whaleback Mountain').click();
    await expect.poll(() => mapCamera(page)?.zoom).toBeCloseTo(9);

    const mapRegion = page.getByRole('region', { name: 'Map of ski areas' });
    const button = mapRegion.getByRole('button', { name: 'Layers', exact: true });
    const panel = mapRegion.getByRole('dialog', { name: 'Map layers', exact: true });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByLabel('Map markers')).toBeFocused();
    await expect(panel).not.toHaveAttribute('aria-modal', 'true');
    const panelBounds = (await panel.boundingBox())!;
    const buttonBounds = (await button.boundingBox())!;
    const mapBounds = (await mapRegion.boundingBox())!;
    expect(panelBounds.y - (buttonBounds.y + buttonBounds.height)).toBeLessThan(12);
    expect(panelBounds.y).toBeGreaterThanOrEqual(buttonBounds.y + buttonBounds.height);
    expect(buttonBounds.x - (panelBounds.x + panelBounds.width)).toBeLessThan(12);
    expect(panelBounds.x).toBeGreaterThan(mapBounds.x + mapBounds.width / 2);

    const camera = mapCamera(page);
    await panel.getByRole('checkbox', { name: 'Snow depth', exact: true }).check();
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getLayer('ski-snow-depth')))).toBe(true);
    await expect(panel.getByRole('region', { name: 'Estimated snow depth (in)' })).toBeVisible();
    expect(mapCamera(page)).toEqual(camera);
    const { violations } = await new AxeBuilder({ page }).include('#ski-map-layers')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations).toEqual([]);

    const start = camera!.center;
    await page.mouse.move(mapBounds.x + 60, mapBounds.y + 180);
    await page.mouse.down();
    await page.mouse.move(mapBounds.x + 160, mapBounds.y + 200, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => mapCamera(page)?.center).not.toEqual(start);
    await expect(panel).toBeVisible();
    await mapRegion.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThan(9);
    await expect(panel).toBeVisible();

    await panel.getByRole('checkbox', { name: 'Snow depth', exact: true }).press('Escape');
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(resort(page, 'Whaleback Mountain')).toBeVisible();
    await button.click();
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.click();
    await expect(panel).toBeHidden();
    await expect(search).toBeFocused();
    await renderer.dispose();
});

test('keeps Map layers scrollable beside zoom on a phone with resort details open', async ({ page }) => {
    const sizes = [{ width: 320, height: 700 }, { width: 640, height: 360 }];
    await page.setViewportSize(sizes[0]);
    await prepare(page);
    await page.goto(`${path}?status=all&view=map&area=whaleback&skiTerrain=0&snowDepth=1`);
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const mapRegion = page.getByRole('region', { name: 'Map of ski areas' });
    const button = mapRegion.getByRole('button', { name: 'Layers', exact: true });
    const panel = mapRegion.getByRole('dialog', { name: 'Map layers', exact: true });
    for (const size of sizes) {
        await page.setViewportSize(size);
        await button.click();
        await expect(panel).toBeInViewport({ ratio: 1 });
        await expect(panel.getByLabel('Map markers')).toBeInViewport({ ratio: 1 });
        const map = (await mapRegion.boundingBox())!;
        const bounds = (await panel.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(map.x);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(map.x + map.width);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(map.y + map.height);
        expect(await panel.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(Math.ceil(bounds.width));
        for (const name of ['Zoom in', 'Zoom out']) {
            await mapRegion.getByRole('button', { name, exact: true }).click({ trial: true });
        }
        const source = panel.getByRole('link', { name: 'NOAA source', exact: true });
        await source.scrollIntoViewIfNeeded();
        await expect(source).toBeInViewport({ ratio: 1 });
        await panel.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(button).toBeFocused();
        await expect(resort(page, 'Whaleback Mountain')).toBeVisible();
    }
    await button.click();
    await selectView(page, 'Compare');
    await expect(panel).toBeHidden();
    await selectView(page, 'Map');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('pages through the catalog with the keyboard without loading the map renderer', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    const mapRequests: string[] = [];
    page.on('request', request => {
        if (new URL(request.url()).pathname.includes('maplibre')) mapRequests.push(request.url());
    });
    await page.goto(`${path}?view=table`);

    const pages = page.getByRole('navigation', { name: 'Comparison pages' });
    const rows = comparison(page).locator('tbody tr');
    const firstResort = rows.first().getByRole('rowheader').getByRole('button');
    await expect(rows).toHaveCount(50);
    await expect(pages.getByRole('status')).toHaveText(/^1–50 of \d+ areas$/);
    await expect(pages.getByRole('button', { name: 'Previous' })).toBeDisabled();
    const first = await firstResort.innerText();

    const next = pages.getByRole('button', { name: 'Next' });
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(next).toBeFocused();
    await expect(pages.getByRole('status')).toHaveText(/^51–100 of \d+ areas$/);
    await expect(firstResort).not.toHaveText(first);
    await comparison(page).getByRole('button', { name: 'Vertical', exact: true }).click();
    await expect(pages.getByRole('status')).toHaveText(/^1–50 of \d+ areas$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(mapRequests).toEqual([]);
});

test('filters by pass and local date, keeps column choices, and exports the comparison', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.goto(`${path}?view=table&q=snowbird&product=ikon-base&skiDate=2026-12-26`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    await expect(page.getByText('No ski areas match these filters.')).toBeVisible();
    await inDialog(page, 'Filters', dialog => dialog.getByLabel('Ski date (local)', { exact: true }).fill('2026-12-31'));
    await expect(table.getByRole('button', { name: 'Snowbird', exact: true })).toBeVisible();
    await table.getByRole('button', { name: 'Snowbird', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Pass product terms' })).toContainText('5 days');
    await expect(table.getByRole('columnheader', { name: 'Mapped lifts', exact: true })).toHaveCount(0);
    await inDialog(page, 'Columns', dialog => dialog.getByRole('checkbox', { name: 'Show Mapped lifts column', exact: true }).check());
    await page.reload();
    await expect(table.getByRole('columnheader', { name: 'Mapped lifts', exact: true })).toBeVisible();

    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain('Snowbird');
    expect(csv).toContain('OpenSkiData');
    expect(csv).toContain('Mapped lifts');
    expect(csv).not.toContain('Alta Ski Area');
});

test('finds current ski operations, shows reported terrain by name, and expires the daily reports', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-11-20T18:00:00Z'));
    await page.goto(`${path}?view=table&status=open`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    await expect(table.locator('tbody tr')).toHaveCount(5);
    await expect(table.getByRole('row', { name: /Mt\. Norquay/ }).getByRole('cell', { name: '2 / 80' })).toBeVisible();
    const lakeLouise = table.getByRole('row', { name: /Lake Louise/ });
    await expect(lakeLouise.getByRole('cell', { name: '4 / Unknown' })).toBeVisible();
    await lakeLouise.getByRole('button', { name: 'Lake Louise Ski Resort', exact: true }).click();
    await page.getByText('Reported lifts and trails (6)', { exact: true }).click();
    const terrain = page.getByRole('table', { name: 'Reported lift and trail status' });
    await expect(terrain.getByRole('row', { name: 'Grizzly Gondola Lift Open' })).toBeVisible();
    await expect(terrain.getByRole('row', { name: 'Deer Run Trail Open' })).toBeVisible();

    await setFilter(page, 'Operating status', 'closed');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.getByRole('button', { name: 'Telluride Ski Resort', exact: true })).toBeVisible();

    await page.clock.setFixedTime(new Date('2026-11-21T08:00:00Z'));
    await page.reload();
    await expect(page.getByText('No ski areas match these filters.')).toBeVisible();
    await expect(page.getByText(`0 of ${locations.locations.length} areas have current operating reports`)).toBeVisible();
});

test('opens the resort catalog with markers during an outage and offers a way out of an empty Ski today search',
    { tag: '@ski-webkit' }, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await prepare(page);
        await page.clock.setFixedTime(new Date('2026-12-25T20:00:00Z'));
        const renderer = await captureMap(page);
        expect(new URL(page.url()).searchParams.has('status')).toBe(false);
        await expect(page.getByText('Latest report check failed')).toBeVisible();
        await expect(page.getByText(`${locations.locations.length} ski areas`, { exact: true })).toBeVisible();
        await expect.poll(() => renderer.evaluate(async map => {
            const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
            return data?.type === 'FeatureCollection' && data.features.length;
        })).toBe(locations.locations.length);
        await renderer.dispose();
        await selectView(page, 'Results');
        await expect(results(page).getByRole('listitem').first()).toBeVisible();
        await addLocationFilter(page, 'California');
        await page.getByRole('button', { name: 'Ski today' }).click();
        await expect(page.getByText('0 of 20 areas have current operating reports')).toBeVisible();
        await page.getByRole('button', { name: 'Browse all 20 resorts' }).click();
        await expect(page.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
        await expect(results(page).getByRole('listitem')).toHaveCount(20);
        await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
        await result(page, 'Heavenly Mountain Resort').click();
        await expect(resort(page, 'Heavenly Mountain Resort').getByRole('link', { name: 'Official conditions' }))
            .toHaveAttribute('href', /^https:\/\//);
    });

test('distinguishes report coverage from skiing and retains the selected mode in history', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const now = '2026-07-22T01:00:00Z';
    await page.clock.setFixedTime(new Date(now));
    const observation = { retrievedAt: now, reportedAt: now, source: {
        name: 'Test operator', url: 'https://example.test/conditions', exportable: false,
    } };
    await serveReports(page, now, [
        { ...observation, areaId: 'falls-creek', status: 'open' },
        { ...observation, areaId: 'hotham', status: 'limited' },
        { ...observation, areaId: 'mt-buller', status: 'temporarily-closed' },
        { ...observation, areaId: 'perisher', status: 'open', reportedAt: '2026-07-21T01:00:00Z' },
    ]);
    await page.goto(`${path}?view=results&region=country:AU`);
    await expect(page.getByText('3 current reports', { exact: true })).toBeVisible();
    await expect(results(page).getByRole('listitem')).toHaveCount(5);
    for (const [name, status] of [['Falls Creek', 'Open today'], ['Hotham Alpine Resort', 'Limited today'],
        ['Mt Buller', 'Temporarily closed'], ['Perisher', 'Stale report'], ['Thredbo', 'Skiing status unknown']]) {
        await expect(resultRow(page, name)).toContainText(status);
    }
    await page.getByRole('button', { name: 'Ski today' }).click();
    await expect(page.getByText('2 reporting skiing today', { exact: true })).toBeVisible();
    await expect(page.getByText('3 of 5 areas have current operating reports')).toBeVisible();
    await expect(results(page).getByRole('listitem')).toHaveCount(2);
    await page.goBack();
    await expect(page.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    await page.goForward();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Ski today', pressed: true })).toBeVisible();
    await expect(results(page).getByRole('listitem')).toHaveCount(2);
});

test('honors seasonal suspensions when a fresh report claims skiing', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const now = '2026-12-17T16:30:00Z';
    await page.clock.setFixedTime(new Date(now));
    const areas = [['eagle-point', 'Eagle Point', 'UT'], ['snowstar', 'Snowstar', 'IL']];
    await serveReports(page, now, areas.map(([areaId]) => ({
        areaId, status: 'limited', reportedAt: now, retrievedAt: now, lifts: { open: 3 }, trails: { open: 12 },
        source: { name: 'Ski Utah', url: 'https://example.test/conditions', exportable: false },
    })));
    for (const [, name, region] of areas) {
        await page.goto(`${path}?view=results&status=today&region=region:US:${region}`);
        await expect(page.getByText('No current operating reports are available for this search.')).toBeVisible();
        await expect(page.getByText('0 reporting skiing today', { exact: true })).toBeVisible();
        await expect(result(page, name)).toHaveCount(0);
        await page.goto(`${path}?view=results&q=${encodeURIComponent(name)}`);
        await expect(resultRow(page, name)).toContainText('2026/27');
        await expect(resultRow(page, name)).not.toContainText('Limited today');
    }
});

test('keeps the official Red Lodge link without displaying observations from an older feed', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const now = '2026-12-15T19:00:00Z';
    const url = 'https://www.redlodgemountain.com/mountain/snow-report/';
    await page.clock.setFixedTime(new Date(now));
    await serveReports(page, now, [{
        areaId: 'red-lodge-mountain', status: 'open', reportedAt: now, retrievedAt: now,
        source: { name: 'Red Lodge Mountain', url, exportable: false },
    }]);
    await page.goto(`${path}?view=results&q=red+lodge`);
    await expect(page.getByText('0 current reports', { exact: true })).toBeVisible();
    await expect(resultRow(page, 'Red Lodge Mountain')).toContainText('Skiing status unknown');
    await result(page, 'Red Lodge Mountain').click();
    await expect(resort(page, 'Red Lodge Mountain').getByRole('link', { name: 'Official conditions' })).toHaveAttribute('href', url);
});

test('keeps unverified Indy access, home areas and seasonal closures out of verified matches', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-12-15T19:00:00Z'));
    await page.goto(`${path}?view=results&q=white+pass&product=indy-base&skiDate=2026-12-25`);
    const partner = page.getByRole('link', { name: 'Check White Pass Ski Area' });
    await expect(partner).toHaveAttribute('href', 'https://www.indyskipass.com/our-resorts/white-pass');
    await expect(page.getByText('0 ski areas', { exact: true })).toBeVisible();
    await setFilter(page, 'Pass product', 'indy-base-addon');
    await setFilter(page, 'Home ski area', 'white-pass-ski-area');
    await expect(partner).toHaveCount(0);
    await expect(page.getByText('0 ski areas', { exact: true })).toBeVisible();
    for (const name of ['Eagle Point', 'Snowstar']) {
        await page.goto(`${path}?view=results&skiing=downhill&q=${encodeURIComponent(name)}`);
        await expect(page.getByText('No ski areas match these filters.')).toBeVisible();
    }
});

test('keeps a known Ski today result and its focus when the report check fails', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-11-22T18:00:00Z'));
    let finishRequest!: () => void;
    const requestReady = new Promise<void>(resolve => { finishRequest = resolve; });
    await page.route('https://data.rsmb.tv/ski-status/manifest.json', async route => {
        await requestReady;
        await route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(`${path}?view=table&status=today&q=lake+louise`);
    await expect(page.getByText('Checking resort reports…', { exact: true })).toBeVisible();
    const table = comparison(page);
    await expect(table.getByRole('cell', { name: /^Stale report Last reported/ })).toBeVisible();
    const row = table.getByRole('button', { name: 'Lake Louise Ski Resort', exact: true });
    await row.focus();
    finishRequest();
    await expect(page.getByText('Latest report check failed', { exact: true })).toBeVisible();
    await expect(row).toBeFocused();
    await expect(table.getByRole('link', { name: 'Check official conditions' })).toHaveAttribute('href', /^https:\/\//);
    await row.press('Enter');
    const details = resort(page, 'Lake Louise Ski Resort');
    await expect(details.getByRole('heading', { name: 'Today', exact: true })).toBeInViewport();
    await expect(details.getByRole('link', { name: 'Official conditions', exact: true })).toBeInViewport();
    await expect(details.getByRole('heading', { name: 'Last reported conditions' })).toBeVisible();
    await expect(details.getByText(/0 in · 24 h total · Last reported Nov 20/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ski today', pressed: true })).toBeVisible();
});

test('opens the known resort from the phone map without changing Ski today', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-12-09T20:00:00Z'));
    await page.goto(`${path}?status=today`);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await page.getByRole('button', { name: 'View Heavenly Mountain Resort in Results' }).press('Enter');
    await expect(page.getByLabel('Resort results')).toBeFocused();
    await expect(results(page).getByRole('heading', { name: 'No current operating report' })).toBeVisible();
    await result(page, 'Heavenly Mountain Resort').press('Enter');
    const details = resort(page, 'Heavenly Mountain Resort');
    await expect(details.getByText('Skiing status unknown')).toBeInViewport();
    await expect(details.getByRole('link', { name: 'Official conditions' })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Ski today', pressed: true })).toBeVisible();
});

test('compares continental pass coverage on two dates and opens the corresponding regional map', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 1380, height: 890 });
    await prepare(page);
    const renderer = await captureMap(page);
    await page.getByRole('button', { name: 'Compare regions', exact: true }).click();
    const comparison = page.getByRole('complementary', { name: 'Compare regions' });
    const date = comparison.getByLabel('Ski date', { exact: true });
    await date.fill('2027-01-09');
    const colorado = comparison.getByRole('button', { name: /Ikon Base Pass in Colorado/ });
    await expect(colorado).toContainText('6 / 9 included');
    const group = page.getByRole('button', { name: /Zoom to 6 included of 9 partners/ });
    await expect(group).toBeVisible();
    await group.hover();
    await expect(page.locator('.ski-preview')).toContainText('6 included of 9 partners');
    await expect(page.locator('.ski-preview')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.ski-preview')).toBeHidden();
    await expect(page.getByRole('button', { name: /Zoom to 7 included of 10 partners/ })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 740 });
    await page.getByRole('button', { name: 'Pass map', exact: true }).click();
    await expect(group).toBeInViewport();
    await expect(page.getByRole('button', { name: /Zoom to 7 included of 10 partners/ })).toBeInViewport();
    await page.setViewportSize({ width: 1380, height: 890 });
    await expect(comparison).toBeVisible();
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(3);
    const initial = mapCamera(page)!;
    await group.click();
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(initial.zoom);
    const regional = mapCamera(page);
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'regions' && !url.searchParams.has('area'));
    await date.fill('2027-01-16');
    await expect(colorado).toContainText('6 blackouts');
    await expect(comparison.getByRole('button', { name: /Ikon Base Pass in New England/ })).toContainText('7 blackouts');
    await comparison.getByRole('button', { name: /Ikon Pass in Colorado/ }).click();
    await comparison.getByRole('button', { name: /View Colorado partner rules/ }).click();
    const partners = comparison.getByRole('region', { name: 'Partner access' });
    await expect(partners).toBeFocused();
    await expect(partners).toContainText('7 shared days across 4 included resorts here');
    expect(mapCamera(page)).toEqual(regional);
    await partners.getByRole('button', { name: 'Map 9 pass matches' }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'map' && url.searchParams.get('product') === 'ikon-pass'
        && url.searchParams.get('region') === 'region:US:CO' && url.searchParams.get('tripDate') === '2027-01-16');
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(initial.zoom);
    await page.goBack();
    await expect(comparison.getByRole('button', { name: /Ikon Pass in Colorado/, pressed: true })).toBeVisible();
    await expect.poll(() => mapCamera(page)).toEqual(regional);
    await renderer.dispose();
});

test('keeps the continental choices and pinned partners on a narrow phone', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await prepare(page);
    await page.goto(`${path}?view=regions&tripDate=2027-01-16&q=alta`);
    const comparison = page.getByRole('complementary', { name: 'Compare regions' });
    await comparison.getByLabel('Second region').selectOption('region:US:UT');
    await comparison.getByLabel('Second pass').selectOption('epic-pass');
    await comparison.getByRole('button', { name: /View Colorado partner rules/ }).click();
    await comparison.getByLabel('Filter partner access').selectOption('blackout');
    const partners = comparison.getByRole('region', { name: 'Partner access' });
    await expect(partners.getByRole('listitem')).toHaveCount(6);
    await partners.getByRole('button', { name: /^Add .* to comparison$/ }).first().click();
    await page.reload();
    await expect(comparison.getByLabel('Second region')).toHaveValue('region:US:UT');
    await expect(comparison.getByLabel('Second pass')).toHaveValue('epic-pass');
    await expect(page.getByRole('button', { name: 'Shortlist (1)' })).toBeVisible();
    expect(await comparison.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Pass map', exact: true }).click();
    await expect(comparison).toBeHidden();
    await expect(page.getByRole('button', { name: /Zoom to .*partners/ }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(comparison).toBeFocused();
    await page.getByRole('button', { name: 'Shortlist (1)' }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'shortlist' && url.searchParams.get('product') === 'ikon-base');
    await expect(page.getByRole('region', { name: 'Selected resorts' })).toContainText('Blackout date');
    await page.getByRole('button', { name: 'Compare regions', exact: true }).click();
    await comparison.getByRole('button', { name: /Explore Colorado on map/ }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'map' && !url.searchParams.has('q')
        && url.searchParams.has('shortlist') && url.searchParams.get('region') === 'region:US:CO');
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(4);
});

test('splits continental counts into regional pins and merges them without resetting the camera angles', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    const camera = { center: [-111.65, 40.6] as [number, number], zoom: 6, bearing: 24, pitch: 15 };
    await renderer.evaluate((map, camera) => { map.jumpTo(camera); }, camera);
    const counts = page.locator('.ski-area-group:not([hidden]):not([inert])');
    await expect(counts.first()).toBeVisible();
    const count = await counts.count();
    await renderer.evaluate(map => { map.setZoom(6.75); });
    await expect.poll(() => counts.evaluateAll(buttons => buttons.some(b => {
        const opacity = Number(getComputedStyle(b).opacity);
        return opacity > 0 && opacity < 1;
    }))).toBe(true);
    await renderer.evaluate(map => { map.setZoom(7); });
    await expect(counts).toHaveCount(0);
    await expect.poll(() => mapCamera(page)).toEqual({ ...camera, zoom: 7 });
    await renderer.evaluate(map => { map.setZoom(6); });
    await expect(counts).toHaveCount(count);
    await expect.poll(() => mapCamera(page)).toEqual(camera);
    await renderer.dispose();
});

test('compares a dated phone shortlist across searches, layout changes and reloads', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-12-18T18:00:00Z'));
    await page.goto(`${path}?view=results&status=all&q=alta+ski+area`);
    await results(page).getByRole('button', { name: 'Add Alta Ski Area to comparison', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Snowbird');
    await results(page).getByRole('button', { name: 'Add Snowbird to comparison', exact: true }).click();
    await page.getByRole('button', { name: /^Compare/ }).click();
    const shortlist = page.getByRole('region', { name: 'Selected resorts' });
    const matrix = shortlist.getByRole('table');
    await expect(matrix.getByRole('columnheader', { name: /^Alta Ski Area/ })).toBeVisible();
    await expect(matrix.getByRole('columnheader', { name: /^Snowbird/ })).toBeVisible();
    await expect(matrix.getByRole('rowheader', { name: 'Vertical' })).toBeVisible();
    expect(await matrix.evaluate(table => table.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(shortlist.getByText('Outside current results')).toHaveCount(1);
    await shortlist.getByRole('button', { name: 'This weekend' }).click();
    await expect(shortlist.getByRole('button', { name: 'Sat, Dec 19' })).toHaveAttribute('aria-pressed', 'true');
    await shortlist.getByRole('button', { name: 'Sun, Dec 20' }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('tripDate') === '2026-12-20');
    await page.reload();
    await expect(shortlist.getByRole('button', { name: 'Sun, Dec 20' })).toHaveAttribute('aria-pressed', 'true');
    await expect(matrix.getByRole('rowheader', { name: 'Lifts open / total' })).toHaveCount(0);
    await expect(matrix.getByRole('link', { name: 'Official conditions' })).toHaveCount(2);
    await expect(matrix.getByRole('link', { name: 'UDOT road information' })).toHaveCount(2);
    expect(await shortlist.evaluate(list => list.scrollWidth)).toBeLessThanOrEqual(320);
    await shortlist.getByRole('button', { name: 'Full table' }).click();
    await expect(comparison(page).getByRole('button', { name: 'Snowbird', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    await page.getByRole('button', { name: 'Shortlist (2)' }).press('Enter');
    await shortlist.getByRole('button', { name: 'Browse resorts' }).click();
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Brighton Resort');
    await results(page).getByRole('button', { name: 'Add Brighton Resort to comparison', exact: true }).click();
    await page.getByRole('button', { name: /^Compare/ }).click();
    await expect(shortlist.getByRole('region', { name: 'Brighton Resort' })).toBeVisible();
    await expect(matrix).toHaveCount(0);
    expect(await shortlist.evaluate(list => list.scrollWidth)).toBeLessThanOrEqual(320);
    await shortlist.getByRole('button', { name: 'Remove Brighton Resort from comparison' }).press('Enter');
    await expect(matrix).toBeVisible();
    await expect(shortlist.getByRole('button', { name: 'Browse resorts' })).toBeFocused();
});

test('keeps the chosen approach between the shortlist and resort details during a road feed outage', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ status: 503 }));
    await page.goto(`${path}?view=shortlist&shortlist=the-summit-at-snoqualmie,stevens-pass`);
    const list = page.getByRole('region', { name: 'Selected resorts' });
    const approach = list.getByRole('combobox', { name: 'Approach to The Summit at Snoqualmie' });
    await approach.selectOption('summit-east-westbound');
    await expect(list.getByText('Road reports unavailable').first()).toBeVisible();
    await expect(list.getByRole('link', { name: 'WSDOT road information' }).first()).toBeVisible();
    await list.getByRole('button', { name: 'The Summit at Snoqualmie', exact: true }).click();
    const details = resort(page, 'The Summit at Snoqualmie');
    const route = details.getByLabel('Approach', { exact: true });
    await expect(route).toHaveValue('summit-east-westbound');
    await route.selectOption('summit-east-eastbound');
    await details.getByRole('button', { name: 'Close details' }).click();
    await expect(approach).toHaveValue('summit-east-eastbound');

    await page.goto(`${path}?view=shortlist&shortlist=the-summit-at-snoqualmie,stevens-pass&area=the-summit-at-snoqualmie&approach=summit-east-westbound`);
    await expect(route).toHaveValue('summit-east-westbound');
    await details.getByRole('button', { name: 'Close details' }).click();
    await expect(approach).toHaveValue('summit-east-westbound');
});

test('restores the phone shortlist link and focus after visiting a mountain', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const camera = '-120.1,39.1,8.2,-16,0';
    await page.goto(`${path}?view=shortlist&shortlist=heavenly,palisades-tahoe&status=all&camera=${camera}`);
    const opener = page.getByRole('button', { name: 'View Heavenly Mountain Resort on mountain map' });
    await opener.click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport();
    await expect(page).toHaveURL(url => url.searchParams.get('camera') === camera && !url.searchParams.has('mountain'));
    await selectView(page, 'Map');
    await expect.poll(() => mapCamera(page)).toEqual(readSkiMapCamera(camera));
});

test('returns from a mountain to the dated regional comparison with its camera and focus intact', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await prepare(page);
    await serveElevation(page);
    await page.clock.setFixedTime(new Date('2026-12-18T18:00:00Z'));
    const renderer = await captureMap(page);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('Heavenly');
    await results(page).getByRole('button', { name: 'Add Heavenly Mountain Resort to comparison' }).click();
    await search.fill('Palisades Tahoe');
    await result(page, 'Palisades Tahoe').click();
    await resort(page, 'Palisades Tahoe').getByRole('button', { name: 'Add Palisades Tahoe to comparison' }).click();
    await selectView(page, 'Compare');
    const shortlist = page.getByRole('region', { name: 'Selected resorts' });
    await shortlist.getByRole('button', { name: 'This weekend' }).click();
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' && data.features.map(f => [f.properties?.areaId, f.properties?.markerMode]);
    })).toEqual([['heavenly', 'dailySnow'], ['palisades-tahoe', 'dailySnow']]);
    await expect(page.getByRole('button', { name: 'Fit shortlist' })).toBeVisible();
    await renderer.evaluate(map => { map.jumpTo({ center: [-120.1, 39.1], zoom: 8.2, bearing: -16, pitch: 0 }); });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(8.2);
    const original = mapCamera(page);
    const opener = shortlist.getByRole('button', { name: 'View Heavenly Mountain Resort on mountain map' });
    await opener.click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => mapCamera(page)).toEqual(original);
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport();
    await expect(shortlist.getByRole('button', { name: 'Sat, Dec 19', pressed: true })).toBeVisible();
    await expect(search).toHaveValue('Palisades Tahoe');
    // Zooming out of 2D instead should show the region at the new location.
    await opener.click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10.25 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ bearing: 80, pitch: 0 });
    await renderer.evaluate(map => { map.jumpTo({ zoom: 9 }); });
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'map' && !url.searchParams.has('mountain')
        && url.searchParams.get('shortlist') === 'heavenly,palisades-tahoe' && url.searchParams.get('tripDate') === '2026-12-19');
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 9, bearing: 0, pitch: 0 });
    await expect(page.getByRole('button', { name: /Show nearby resorts/ })).toBeVisible();
    await renderer.dispose();
});

test('uses a fresh daily feed for named terrain and shows when the resort measured temperature', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    const generatedAt = '2026-11-20T17:45:00Z';
    const measuredAt = '2026-11-20T11:20:44-06:00';
    await serveReports(page, generatedAt, [{
        areaId: 'lake-louise', status: 'limited', retrievedAt: generatedAt, reportedOn: '2026-11-20',
        validThrough: '2026-11-20T23:59:59.999-06:00',
        source: { name: 'Lake Louise Ski Resort', url: 'https://www.skilouise.com/snow-conditions/', exportable: false },
        lifts: { open: 4, total: 13 }, trails: { open: 6, total: 171 },
        temperature: { valueC: -11, location: 'Paradise-Top', measuredAt },
        terrain: { items: [
            { id: 'lift:1', name: 'Summit Chair', kind: 'lift', status: 'closed' },
            { id: 'trail:1', name: 'Wiwaxy', kind: 'trail', status: 'open' },
        ] },
    }]);
    await page.clock.setFixedTime(new Date('2026-11-20T18:00:00Z'));
    await page.goto(`${path}?view=table&status=open&q=lake%20louise`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    await expect(table.getByRole('cell', { name: '6 / 171', exact: true })).toBeVisible();
    await table.getByRole('button', { name: 'Lake Louise Ski Resort', exact: true }).click();
    const details = page.getByRole('region', { name: 'Conditions summary' });
    const observation = details.getByText('Measured temperature', { exact: false });
    await expect(observation).toContainText('Paradise-Top');
    await expect(observation.locator('time')).toHaveAttribute('datetime', measuredAt);
    await details.getByText('Reported lifts and trails (2)', { exact: true }).click();
    const terrain = details.getByRole('table', { name: 'Reported lift and trail status' });
    await expect(terrain.locator('tbody tr').first()).toContainText('Wiwaxy');
});

test('shows historical season evidence and filters a typical season by month', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.goto(`${path}?view=table&q=killington&seasonMonth=11`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    const killington = table.getByRole('button', { name: 'Killington Resort', exact: true });
    await inDialog(page, 'Columns', async dialog => {
        await dialog.getByRole('checkbox', { name: 'Show Typical opening column', exact: true }).check();
        await dialog.getByRole('checkbox', { name: 'Show Typical season length column', exact: true }).check();
    });
    await expect(table.getByRole('cell', { name: 'Nov 12', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: '197 days', exact: true })).toBeVisible();
    await table.getByRole('button', { name: 'Typical season length', exact: true }).click();
    await expect(table.getByRole('columnheader', { name: 'Typical season length', exact: true })).toHaveAttribute('aria-sort', 'descending');
    await killington.click();
    const seasons = page.getByRole('region', { name: 'Season dates' });
    await expect(seasons).toContainText('Typical season length 197 days');
    await expect(seasons).toContainText('Median of 5 seasons through 2025/26');
    await seasons.getByText('Opening and closing history', { exact: true }).click();
    await expect(seasons.getByRole('row', { name: /2025\/26/ })).toContainText('2026-05-25');

    await setFilter(page, 'Typical season in', '8');
    await expect(page.getByText('No ski areas match these filters.')).toBeVisible();
    await expect(page).toHaveURL(/seasonMonth=8/);
});

test('labels past terrain counts and removes an elapsed opening date', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-12-06T07:00:00Z'));
    await page.goto(`${path}?view=table&q=telluride`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    await expect(table.getByRole('cell', { name: '0 / 149 (stale)', exact: true })).toBeVisible();
    await expect(table.getByText('2026-12-05', { exact: true })).toHaveCount(0);
    await table.getByRole('button', { name: 'Telluride Ski Resort', exact: true }).click();
    const seasons = page.getByRole('region', { name: 'Season dates' });
    await expect(seasons.getByText('Apr 4', { exact: true })).toHaveAttribute('datetime', '2027-04-04');
    await expect(seasons.locator('time[datetime="2026-12-05"]')).toHaveCount(0);
});

test.describe('snow chart on a phone', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 780 } });

    test('keeps the snow depth line and points behind the sticky resort heading', { tag: '@ski-webkit' }, async ({ page }) => {
        await prepare(page);
        await page.goto(`${path}?view=results&status=all&area=aspen-mountain`);
        const details = resort(page, 'Aspen Mountain');
        const point = details.getByRole('radio', { name: 'February' }).locator('..').locator('.ski-snow-depth-point');
        await expect(point).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const heading = (await details.locator('.ski-details-heading').boundingBox())!;
        await point.evaluate((node, center) => {
            const box = node.getBoundingClientRect();
            node.closest('.ski-sidebar')!.scrollBy(0, box.top + box.height / 2 - center);
        }, heading.y + heading.height / 2);
        const dot = (await point.boundingBox())!;
        expect(dot.y).toBeGreaterThan(heading.y);
        expect(dot.y + dot.height).toBeLessThan(heading.y + heading.height);

        // Hit testing misses the SVG line because it ignores pointer events.
        const visible = await page.screenshot({ clip: heading });
        const hidden = await page.screenshot({ clip: heading, style: '.ski-snow-plot { visibility: hidden }' });
        expect(visible.equals(hidden), 'The chart must not change any pixels in the heading').toBe(true);
    });

    test('marks the local day on the southern season strip and keeps the selected month independent',
        { tag: '@ski-webkit' }, async ({ page }) => {
            await prepare(page);
            // July 16 at Coronet Peak. The marker should bisect the July column.
            await page.clock.setFixedTime(new Date('2026-07-15T16:00:00Z'));
            await page.goto(`${path}?view=results&status=all&area=coronet-peak`);
            const season = resort(page, 'Coronet Peak').getByRole('region', { name: 'Season dates' });
            await expect(season.locator('.ski-snow-month')).toHaveText(['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']);
            const july = season.getByRole('radio', { name: 'July' });
            await expect(july).toBeChecked();
            const marker = season.locator('.ski-snow-today');
            await expect(marker).toHaveAttribute('datetime', '2026-07-16');
            const strip = july.locator('..').locator('.ski-snow-season-track');
            const [track, line] = await strip.or(marker).evaluateAll(nodes => nodes.map(node => {
                const { x, width, top, bottom } = node.getBoundingClientRect();
                return { center: x + width / 2, top, bottom };
            }));
            expect(Math.abs(line.center - track.center)).toBeLessThan(1);
            expect(line.top).toBeLessThan(track.top);
            expect(line.bottom).toBeGreaterThan(track.bottom);
            const august = season.getByRole('radio', { name: 'August' });
            await august.locator('..').tap();
            await expect(august).toBeChecked();
            await expect(july).toHaveAttribute('aria-current', 'date');
            await expect(marker).toBeVisible();

            // December 1 at the resort is outside the chart, even while UTC is in November.
            await page.clock.setFixedTime(new Date('2026-11-30T11:00:00Z'));
            await page.reload();
            await expect(july).toBeAttached();
            await expect(marker).toHaveCount(0);
            await expect(season.locator('[aria-current="date"]')).toHaveCount(0);
        });

    test('plots both snow measures and supports hover, touch, and keyboard month inspection', async ({ page }) => {
        await prepare(page);
        await page.clock.setFixedTime(new Date('2026-11-21T18:00:00Z'));
        await page.goto(`${path}?view=results&status=all&q=aspen+highlands`);
        await result(page, 'Aspen Highlands').click();
        const season = resort(page, 'Aspen Highlands').getByRole('region', { name: 'Season dates' });
        await expect(season.getByText('Dec 12', { exact: true })).toHaveAttribute('datetime', '2026-12-12');
        const month = (name: string) => season.getByRole('radio', { name, exact: true });
        const column = (name: string) => month(name).locator('..');
        const bar = (name: string) => column(name).locator('.ski-snow-bar');
        await expect(bar('November')).toBeVisible();
        await expect(month('November')).toBeChecked();
        await expect(column('November').locator('.ski-snow-today')).toHaveAttribute('datetime', '2026-11-21');
        await expect(column('November').locator('.ski-snow-depth-point')).toBeVisible();
        await expect(season.locator('.ski-snow-month')).toHaveText(['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May']);
        // Measure both bars in one layout. The details panel can scroll as it opens.
        const [novemberBar, decemberBar] = await bar('November').or(bar('December')).evaluateAll(bars =>
            bars.map(node => {
                const { x, bottom, height, width } = node.getBoundingClientRect();
                return { x, bottom, height, width };
            }));
        expect(decemberBar.x).toBeGreaterThan(novemberBar.x);
        expect(decemberBar.height).toBeGreaterThan(novemberBar.height);
        expect(novemberBar.height).toBeGreaterThan(novemberBar.width);
        expect(decemberBar.bottom).toBeCloseTo(novemberBar.bottom);
        expect((await column('November').boundingBox())!.width).toBeGreaterThanOrEqual(24);

        const readout = season.locator('.ski-snow-readout');
        const monthLabel = readout.locator('.ski-snow-readout-month');
        await expect(monthLabel).toHaveText('November');
        await expect(readout).toContainText('20.1 in');
        await expect(readout).toContainText('3 in');
        await month('November').focus();
        await page.keyboard.press('ArrowRight');
        await expect(month('December')).toBeFocused();
        await expect(month('December')).toBeChecked();
        await expect(monthLabel).toHaveText('December');
        await column('February').hover();
        await expect(monthLabel).toHaveText('February');
        await expect(month('December')).toBeChecked();
        await season.getByRole('heading', { name: 'Monthly snow and season (in)' }).hover();
        await expect(monthLabel).toHaveText('December');
        await column('May').tap();
        await expect(month('May')).toBeChecked();
        await expect(monthLabel).toHaveText('May');
        await expect(readout.getByText('Unavailable', { exact: true })).toHaveCount(3);

        const values = season.getByText('Monthly values', { exact: true });
        await month('May').focus();
        await page.keyboard.press('Tab');
        await expect(values).toBeFocused();
        await values.press('Enter');
        const november = season.getByRole('table', { name: 'Monthly snow and season (in)' }).getByRole('row', { name: /November/ });
        await expect(november.getByRole('cell', { name: '20.1 in', exact: true })).toBeVisible();
        await expect(november.getByRole('cell', { name: '3 in', exact: true })).toBeVisible();
        await season.getByText('Snow sources', { exact: true }).press('Enter');
        const sources = season.getByRole('list', { name: 'Historical snow sources' });
        await expect(sources.getByRole('link', { name: 'Annual snowfall' }))
            .toHaveAttribute('href', snowHistory['aspen-highlands'].snowfall.annualSource.source);
        await expect(sources.getByRole('listitem').filter({ hasText: 'Monthly snowfall totals' })).toContainText('Aspen 1SW, CO weather station');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        expect(await season.locator('.ski-season-chart').evaluate(chart => chart.scrollWidth <= chart.clientWidth)).toBe(true);
        const { violations } = await new AxeBuilder({ page }).include('.ski-season-chart')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations).toEqual([]);
    });
});

test('opens the Hunter ski resort links from its details panel', async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?area=hunter-mountain&status=all`);
    const links = resort(page, 'Hunter Mountain').getByRole('group', { name: 'Resort links' });
    const maps = links.getByRole('link', { name: 'Google Maps', exact: true });
    await expect(maps).toHaveAttribute('href',
        'https://www.google.com/maps/search/?api=1&query=Hunter+Mountain+Resort%2C+64+Klein+Ave%2C+Hunter%2C+NY+12442');
    await expect(links.getByRole('link', { name: 'Wikipedia', exact: true }))
        .toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Hunter_Mountain_(ski_area)');
});

test('opens Sunshine at Creekside Lodge and keeps the gondola directions and terrain view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-11-20T18:00:00Z'));
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('banff sunshine');
    await result(page, 'Banff Sunshine Village').click();
    const details = resort(page, 'Banff Sunshine Village');
    const lodge = [-115.764118, 51.115037];
    await expect.poll(() => mapCamera(page)?.center).toEqual(lodge);
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-area-selection')?.getData();
        const marker = data?.type === 'FeatureCollection' && data.features[0];
        return marker && marker.geometry.type === 'Point' && marker.geometry.coordinates;
    })).toEqual(lodge);
    await expect.poll(() => details.locator('.ski-resort-icon').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(details.getByRole('link', { name: 'Google Maps', exact: true })).toHaveAttribute('href', /51\.114965%2C-115\.763609/);
    await expect(details.getByRole('link', { name: 'Wikipedia', exact: true })).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Banff_Sunshine');
    const season = details.getByRole('region', { name: 'Season dates' });
    await expect(season.getByText('284.6 in', { exact: true })).toBeVisible();
    await expect(season.getByText('Nov 7', { exact: true })).toHaveAttribute('datetime', '2026-11-07');
    await expect(season.getByText('May 24', { exact: true })).toHaveAttribute('datetime', '2027-05-24');
    await expect(season.getByText('Scheduled', { exact: true })).toBeVisible();
    await season.getByText('Monthly values', { exact: true }).click();
    const snow = season.getByRole('table', { name: 'Monthly snow and season (in)' });
    await expect(snow.getByRole('row', { name: /November/ })).toContainText('53.9 in');
    const february = snow.getByRole('row', { name: /February/ });
    await expect(february.getByRole('cell', { name: '37.8 in', exact: true })).toBeVisible();
    await expect(february.getByRole('link', { name: '55.1 in', exact: true })).toBeVisible();
    await expect(february.getByRole('cell', { name: 'In season', exact: true })).toBeVisible();
    await expect(season.getByRole('radio', { name: 'February' }).locator('..').locator('.ski-snow-season-track'))
        .toHaveAttribute('data-typical', 'true');

    await details.getByRole('button', { name: 'Show runs and lifts', exact: true }).click();
    await expectMountain(page, renderer, 'banff-sunshine', [-115.754463, 51.073847]);
    await expect(details).toBeVisible();
    await expect(results(page)).toBeHidden();
    await renderer.dispose();
});

test('shows batch visitor records in resort details on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await prepare(page);
    await page.goto(`${path}?view=table&status=all&area=banff-sunshine`);
    const visitor = resort(page, 'Banff Sunshine Village').getByRole('region', { name: 'Visitor information', exact: true });
    await expect(visitor).toContainText('2026/27 season');
    await expect(visitor.locator('summary').filter({ hasText: 'Lift tickets' })).toContainText('CA$49');

    await visitor.getByText('Trail maps', { exact: true }).click();
    await expect(visitor.getByRole('link', { name: 'Goat’s Eye Mountain and the ski-out' })).toHaveAttribute('href', /25_TrailMap_GoatsEye_web\.pdf$/);
    await expect(visitor.getByRole('link', { name: 'Map source' }).first()).toHaveAttribute('href', /skibanff\.com\/the-mountain\/lifts-terrain\/trail-maps$/);
    await visitor.getByText('Lift tickets', { exact: true }).click();
    await expect(visitor.getByText('Adult full-day lift ticket', { exact: true })).toBeVisible();
    await expect(visitor.getByText(/early-season adult full day at the window/)).toBeVisible();
    await expect(visitor.getByRole('link', { name: 'Ticket prices and terms' })).toHaveAttribute('href', /skibanff\.com\/the-mountain\/mountain-report/);

    await visitor.getByText('Bases and parking', { exact: true }).click();
    await expect(visitor.getByRole('link', { name: 'Sunshine Gondola base', exact: true }))
        .toHaveAttribute('href', /51\.114965%2C-115\.763609/);
    const marker = visitor.getByRole('region', { name: 'Resort map point' });
    await expect(marker.getByRole('link', { name: 'Creekside Lodge', exact: true }))
        .toHaveAttribute('href', /51\.115037%2C-115\.764118/);
    await expect(visitor.getByRole('region', { name: 'Base lodges' }).getByRole('link', { name: 'Creekside Lodge', exact: true })).toBeVisible();
    const parking = visitor.getByRole('region', { name: 'Parking', exact: true });
    await expect(parking.getByText('Free', { exact: true })).toBeVisible();
    await expect(parking).toContainText('A valid Parks Canada pass is required.');

    await visitor.getByText('Webcams', { exact: true }).click();
    await expect(visitor.getByRole('link', { name: 'Village from Wardens Cabin' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=fiQYxVCs_1I');
    await expect(visitor.getByRole('link', { name: 'Aurora Cam', exact: true })).toHaveAttribute('href', 'https://cameras.skibanff.com/dynamic/10m');
    await expect(visitor.locator('iframe, video, img')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const { violations } = await new AxeBuilder({ page }).include('.ski-visitor-info')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations).toEqual([]);

    await page.goto(`${path}?view=table&status=all&area=pats-peak`);
    const patsPeak = resort(page, 'Pats Peak').getByRole('region', { name: 'Visitor information', exact: true });
    await patsPeak.getByText('Webcams', { exact: true }).click();
    await expect(patsPeak.getByRole('link', { name: 'Pats Peak Live', exact: true }))
        .toHaveAttribute('href', 'https://www.youtube.com/watch?v=1sZh5sKGcJg');
});

test('uses NAS icon previews in results and details and opens archived trail maps', async ({ page }) => {
    await prepare(page);
    const fields = {
        areaId: 'big-moose', checkedOn: '2026-11-21', sha256: 'a'.repeat(64), byteCount: 10,
        source: 'https://img1.wsimg.com/blobby/go/d9686d90-24b3-48b8-a200-b81ae5e14909/BigMooseMap_web%20(1).pdf',
    };
    const trailMap: SkiArchiveAsset = {
        ...fields, kind: 'trail map', edition: 'undated',
        relativePath: 'trail-maps/big-moose/undated/Big Moose (1).pdf',
        coverage: 'Lower lift-served mountain and labeled upper-mountain routes',
    };
    const iconDigest = 'b'.repeat(64);
    const [mapIcon, detailsIcon] = [40, 84].map((size): SkiArchiveAsset => ({
        ...fields, kind: 'icon variant', source: 'https://example.test/big-moose.png', sourceSha256: iconDigest,
        relativePath: `resort-icons/big-moose/${iconDigest}/${size === 40 ? 'map' : 'details'}-${size}.png`,
    }));
    for (const [asset, size] of [[mapIcon, 40], [detailsIcon, 84]] as const) {
        const { pathname } = new URL(skiArchiveAssetUrl(asset), 'http://example.test');
        const body = await sharp({ create: { width: size, height: size, channels: 4, background: '#55a0d0' } }).png().toBuffer();
        await page.route(url => url.pathname === pathname, route => route.fulfill({ body, contentType: 'image/png' }));
    }
    let sendArchive = () => {};
    const waitForArchive = new Promise<void>(resolve => { sendArchive = resolve; });
    let online = true;
    await page.route(url => url.pathname === skiArchiveIndexUrl, async route => {
        await waitForArchive;
        return online ? route.fulfill({ json: [trailMap, mapIcon, detailsIcon] }) : route.fulfill({ status: 503 });
    });

    const renderer = await captureMap(page);
    await showResortIcon(renderer, 'big-moose');
    sendArchive();
    await expect.poll(() => renderer.evaluate(map => {
        if (!map.hasImage('ski-resort-image-big-moose')) return [];
        const { data, width, height } = map.getImage('ski-resort-image-big-moose').data;
        const start = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
        return Array.from(data.slice(start, start + 4));
    })).toEqual([85, 160, 208, 255]);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Big Moose');
    const resultIcon = result(page, 'Big Moose').locator('img');
    await expect(resultIcon).toHaveAttribute('src', skiArchiveAssetUrl(mapIcon));
    await expect.poll(() => resultIcon.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(40);
    await resultIcon.click();
    const details = resort(page, 'Big Moose');
    const logo = details.locator('.ski-resort-icon');
    await expect(logo).toHaveAttribute('src', skiArchiveAssetUrl(detailsIcon));
    await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(84);

    const visitor = details.getByRole('region', { name: 'Visitor information', exact: true });
    await visitor.getByText('Trail maps', { exact: true }).click();
    const map = visitor.getByRole('link', { name: trailMap.coverage, exact: true });
    await expect(map).toHaveAttribute('href', skiArchiveAssetUrl(trailMap));
    await expect(visitor.getByText('PDF · Edition undated · NAS copy')).toBeVisible();
    await expect(visitor.getByRole('link', { name: 'Map source' }).first()).toHaveAttribute('href', 'https://skibigmoose.com/trail-map');

    await renderer.dispose();
    const detailsUrl = new URL(skiArchiveAssetUrl(detailsIcon), 'http://example.test');
    await page.route(url => url.pathname === detailsUrl.pathname, route => route.abort());
    await page.reload();
    await expect(logo).toHaveAttribute('src', skiArchiveAssetUrl(mapIcon));
    await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(40);
    const mapUrl = new URL(skiArchiveAssetUrl(mapIcon), 'http://example.test');
    await page.route(url => url.pathname === mapUrl.pathname, route => route.abort());
    await page.reload();
    const runtimeFile = 'resort-icons/big-moose.png';
    const bundledIcon = skiAssetUrl(skiRuntimeIconFile(runtimeFile, runtimeIcons[runtimeFile]));
    await expect(logo).toHaveAttribute('src', bundledIcon);

    online = false;
    await page.reload();
    await expect(logo).toHaveAttribute('src', bundledIcon);
    await visitor.getByText('Trail maps', { exact: true }).click();
    await expect(map).toHaveAttribute('href', trailMap.source);

    await page.route(url => url.pathname === bundledIcon, route => route.abort());
    await page.reload();
    await expect(details).toBeVisible();
    await expect(logo).toHaveCount(0);
});

test('applies the Indy Add-On home area across reloads and clears it when the product changes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    await page.goto(`${path}?view=table&product=indy-base-addon&skiDate=2026-12-18`);
    const table = page.getByRole('region', { name: 'Ski area comparison table' });
    const berkshire = table.getByRole('button', { name: 'Berkshire East Ski Resort', exact: true });
    const catamount = table.getByRole('button', { name: 'Catamount Mountain Resort', exact: true });
    const terms = page.getByRole('region', { name: 'Pass product terms' });
    await catamount.click();
    await expect(terms).toContainText('Select your home ski area');
    await setFilter(page, 'Home ski area', 'berkshire-east-ski-resort');
    await expect(berkshire).toHaveCount(0);
    await expect(terms).toContainText('Included access');
    await page.reload();
    await expect(berkshire).toHaveCount(0);
    await expect(terms).toContainText('Included access');
    await inDialog(page, 'Filters', async dialog => {
        await dialog.getByLabel('Pass product', { exact: true }).selectOption('indy-plus');
        await expect(dialog.getByLabel('Home ski area', { exact: true })).toHaveCount(0);
    });
    await expect(page).not.toHaveURL(/homeArea=/);
});

async function openSnowbirdBeforeMidnight(page: Page) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const generatedAt = '2026-12-25T06:55:00Z';
    await serveReports(page, generatedAt, [{
        areaId: 'snowbird', status: 'limited', retrievedAt: generatedAt, reportedAt: generatedAt,
        source: { name: 'Test operator', url: 'https://example.test/conditions', license: 'https://example.test/license', exportable: true },
    }]);
    await page.clock.install({ time: new Date('2026-12-25T06:59:15Z') });
    const renderer = await captureMap(page);
    const query = page.getByRole('searchbox', { name: 'Search areas' });
    await query.fill('Snowbird');
    await query.press('Enter');
    await expect(resultRow(page, 'Snowbird')).toContainText('Limited today');
    return renderer;
}

test('keeps the default resort source intact on a report refresh', { tag: '@ski-webkit' }, async ({ page }) => {
    const renderer = await openSnowbirdBeforeMidnight(page);
    const updates = await renderer.evaluateHandle(map => {
        const source = map.getSource<GeoJSONSource>('ski-areas')!;
        const original = source.setData;
        let count = 0;
        source.setData = function (...args) {
            count++;
            return original.apply(this, args);
        };
        return () => count;
    });
    await page.clock.fastForward(60_001);
    await expect(resultRow(page, 'Snowbird')).toContainText('Stale report');
    expect(await updates.evaluate(count => count())).toBe(0);
    await setColor(page, 'operatingStatus');
    await expect.poll(() => updates.evaluate(count => count())).toBe(1);
    await updates.dispose();
    await renderer.dispose();
});

test('ages a verified report without resetting the camera when local-date results stay the same', async ({ page }) => {
    const renderer = await openSnowbirdBeforeMidnight(page);
    await setFilter(page, 'Pass product', 'ikon-base');
    await setColor(page, 'operatingStatus');
    await expect(resultRow(page, 'Snowbird')).toContainText('Limited today');
    const color = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' && data.features.find(feature => feature.id === 'snowbird')?.properties?.color;
    });
    await expect.poll(color).toBe('#f0c478');
    await expect.poll(() => renderer.evaluate(map => !map.isMoving())).toBe(true);
    const camera = await renderer.evaluate(map => {
        map.jumpTo({ center: [-110, 42], zoom: 6 });
        return { center: map.getCenter().toArray(), zoom: map.getZoom() };
    });

    await page.clock.fastForward(60_001);
    await expect(resultRow(page, 'Snowbird')).toContainText('Stale report');
    await expect.poll(color).toBe('#abb9c6');
    expect(await renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() }))).toEqual(camera);
    await renderer.dispose();
});

test('draws a flat resort map and restores the globe when zooming out on a phone', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const renderer = await captureMap(page);
    const center = resortPoint('the-summit-at-snoqualmie');
    // At zero pitch and bearing, points on a parallel have the same screen Y in Mercator.
    const curvature = (zoom: number) => renderer.evaluate(async (map, { center, zoom }) => {
        map.jumpTo({ center, zoom, pitch: 0, bearing: 0 });
        await map.once('render');
        const east = map.project([center[0] + 2, center[1]]);
        return Math.abs(east.y - map.project(center).y);
    }, { center, zoom });
    expect(await curvature(9)).toBeCloseTo(0, 3);
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-points'] })
        .some(feature => feature.properties.areaId === 'the-summit-at-snoqualmie'))).toBe(true);
    expect(await curvature(6)).toBeGreaterThan(1);
    expect(await curvature(9)).toBeCloseTo(0, 3);
    await renderer.dispose();
});

test('opens on the phone globe with grouped status markers and a usable resort panel', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.clock.setFixedTime(new Date('2026-11-20T18:00:00Z'));
    const renderer = await captureMap(page);
    const statusIcons = () => renderer.evaluate(map => map.listImages().filter(id => id.startsWith('ski-status-mark-')));
    expect(await statusIcons()).toEqual([]);
    await page.getByRole('button', { name: 'Ski today', exact: true }).click();
    await expect.poll(statusIcons).toContain('ski-status-mark-limited');
    expect(await renderer.evaluate(map => map.getProjection())).toEqual(skiBrowseProjection);
    await expect(page.getByText('5 reporting skiing today', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /reporting skiing, .* current reports among/ }).first()).toBeVisible();
    await expect(page.getByText(`6 of ${locations.locations.length} areas have current operating reports`)).toBeVisible();
    await expect(results(page)).toBeHidden();
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-status'] })
        .map(feature => feature.properties.areaId))).toContain('lake-louise');
    const skipMap = page.getByRole('link', { name: 'Skip to map', exact: true });
    await skipMap.focus();
    await skipMap.press('Enter');
    await expect(page.getByRole('region', { name: 'Map of ski areas', exact: true })).toBeFocused();
    await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
    await expect(searchArea(page)).toBeFocused();
    const statusKey = page.getByText('Status key', { exact: true });
    await statusKey.press('Enter');
    const key = page.getByRole('list', { name: 'Operating status map key' });
    await expect(key.getByText('No current status')).toBeVisible();
    await statusKey.press('Escape');
    await expect(key).toBeHidden();
    await expect(statusKey).toBeFocused();
    await selectView(page, 'Results');
    const lakeLouise = result(page, 'Lake Louise Ski Resort');
    await expect(resultRow(page, 'Lake Louise Ski Resort')).toContainText('Limited today');
    await expect(resultRow(page, 'Lake Louise Ski Resort')).toContainText('4 lifts open');
    await lakeLouise.press('Enter');
    const details = resort(page, 'Lake Louise Ski Resort');
    await expect(details).toBeFocused();
    await expect(details.getByRole('link', { name: 'Official conditions', exact: true })).toBeVisible();
    await details.getByRole('button', { name: 'Close details' }).press('Enter');
    await expect(lakeLouise).toBeFocused();
    await renderer.dispose();
});

test('opens resort terrain while keeping the phone details docked', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.goto(`${path}?view=results&status=all&q=lake%20louise&skiTerrain=0`);
    await result(page, 'Lake Louise Ski Resort').click();
    const range = page.waitForResponse(response => skiTerrainArchivePath.test(new URL(response.url()).pathname) && response.status() === 206);
    const details = resort(page, 'Lake Louise Ski Resort');
    await details.getByRole('button', { name: 'Show runs and lifts' }).press('Enter');
    expect((await range).headers()['content-range']).toMatch(/^bytes \d+-\d+\/\d+$/);
    await expect(details).toBeVisible();
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'map' && url.searchParams.get('area') === 'lake-louise');
    const map = page.getByRole('region', { name: 'Map of ski areas' });
    await expect(map).toBeVisible();
    await expect(map.locator('canvas.maplibregl-canvas')).toBeFocused();
    await expect(page.locator('[data-landmark="lift"]')).toContainText('Summit');
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThan(10);
    const fitted = mapCamera(page);
    await inDialog(page, 'Layers', async dialog => {
        await expect(dialog.getByRole('region', { name: 'Mapped runs and lifts' })).toBeVisible();
        await expect(dialog.getByText('Green and blue convention', { exact: true })).toBeVisible();
    });
    await page.reload();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect(details).toBeVisible();
    await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible();
    await expect.poll(() => mapCamera(page)).toEqual(fitted);
});

async function serveElevation(page: Page, ridgeLatitude?: number) {
    // Terrarium red channels 137 and 141 give elevations of 2,304 and 3,328 meters.
    const flat = { width: 512, height: 512, channels: 3 as const, background: '#890000' };
    const tile = await sharp({ create: flat }).png().toBuffer();
    await page.route('https://tiles.mapterhorn.com/**', async route => {
        let body = tile;
        if (ridgeLatitude !== undefined) {
            const [, z, , y] = new URL(route.request().url()).pathname.split('/');
            const row = (lat: number) => Math.round(512 * (2 ** Number(z) *
                (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 - parseInt(y, 10)));
            const top = Math.max(0, row(ridgeLatitude));
            const height = Math.min(512, row(ridgeLatitude - 0.003)) - top;
            if (height > 0) {
                const ridge = { ...flat, height, background: '#8d0000' };
                body = await sharp(tile).composite([{ input: { create: ridge }, top, left: 0 }]).png().toBuffer();
            }
        }
        await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body });
    });
}

test('hides a lift top behind a 3D ridge and restores it overhead', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page, 38.912);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    const top = page.locator('[data-landmark="lift"]');
    await expect(top).toContainText('Sky Express');
    await page.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => renderer.evaluate(map => map.getCenterElevation())).toBeGreaterThan(2000);
    await renderer.evaluate(map => {
        map.jumpTo({ center: [-119.902416, 38.917384], zoom: 13, bearing: 0, pitch: 55 });
    });
    // Confirm the near face blocks the line of sight to the center of the map.
    await expect.poll(() => renderer.evaluate(map => map.unproject(map.project(map.getCenter())).lat)).toBeLessThan(38.913);
    await expect(top).toHaveCount(0);
    await page.getByRole('button', { name: '2D' }).click();
    await expect(top).toContainText('Sky Express');
    await renderer.dispose();
});

async function serveResortImagery(page: Page) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await serveElevation(page);
    const headers = { 'access-control-allow-origin': '*' };
    const body = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#677d5c' } }).png().toBuffer();
    const requests: URL[] = [];
    const scenes = ['2026-02-04', '2026-12-16'].map(day => ({
        id: 'S2B_MSIL2A_' + day.replaceAll('-', '') + 'T184801_R070_T11SKD_20261216T213317',
        properties: { datetime: day + 'T18:48:01.025000Z', 'eo:cloud_cover': 2.4 },
        bbox: [-120.49, 38.71, -119.19, 39.73],
    }));
    const tiles = { status: 200, failNext: false };
    await page.route(/^https:\/\/(ibasemaps-api\.arcgis\.com|planetarycomputer\.microsoft\.com)\//, route => {
        const url = new URL(route.request().url());
        requests.push(url);
        if (url.hostname === 'planetarycomputer.microsoft.com') {
            if (url.pathname === '/api/stac/v1/search') return route.fulfill({ headers, json: { features: scenes } });
            expect(url.pathname).toMatch(/^\/api\/data\/v1\/item\/tiles\/WebMercatorQuad\/\d+\/\d+\/\d+@2x\.png$/);
            expect(url.searchParams.get('collection')).toBe('sentinel-2-l2a');
            expect(scenes.map(scene => scene.id)).toContain(url.searchParams.get('item'));
            expect(url.searchParams.getAll('assets')).toEqual(['B04', 'B03', 'B02']);
            expect(url.searchParams.get('rescale')).toBe('1000,10000');
            expect(url.searchParams.get('color_formula')).toBe('Gamma RGB 2');
        }
        if (tiles.failNext) {
            tiles.failNext = false;
            return route.fulfill({ headers, status: 503 });
        }
        if (tiles.status !== 200) return route.fulfill({ headers, status: tiles.status });
        return route.fulfill({ headers, contentType: 'image/png', body });
    });
    return { requests, scenes, tiles };
}

test('previews mapped cameras on hover and opens the selected feed without leaving the mountain', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await serveElevation(page);
    await page.route('https://api.open-meteo.com/v1/forecast?**', route => route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { elevation: 1700, current_units: { time: 'unixtime', temperature_2m: '°C' },
            current: { time: Math.floor(Date.now() / 1000) - 5, temperature_2m: -5 } },
    }));
    const host = 'https://www.youtube-nocookie.com/embed/';
    const requests: string[] = [];
    await page.route(host + '**', route => {
        requests.push(route.request().url());
        return route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' });
    });
    await page.goto(path + '?area=fernie-alpine-resort&mountain=3d');
    const pins = page.getByRole('group', { name: 'Resort webcams' });
    const white = pins.getByRole('button', { name: /White Pass Chair.*Facing NW/ });
    await expect(white).toBeVisible({ timeout: 15000 });
    await expect(pins.getByRole('button')).toHaveCount(6);
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    const original = mapCamera(page);
    expect(requests).toHaveLength(0);
    const preview = page.locator('.ski-camera-preview');
    await white.hover();
    await expect(preview).toContainText(/[\d,]+ ft · ≈23 °F · Facing NW/);
    await expect(preview).not.toContainText('Lost Boys Café');
    await expect(preview.locator('iframe')).toHaveCount(0);
    expect(requests).toHaveLength(0);
    await preview.hover();
    await expect(preview).toBeVisible();
    await page.mouse.move(1, 1);
    await expect(preview).toHaveCount(0);
    await white.focus();
    await white.press('Enter');
    const dialog = page.getByRole('dialog', { name: /Fernie.*cameras/ });
    await expect(dialog.getByRole('heading', { name: 'White Pass Chair' })).toBeVisible();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', /\/rz6_8QU5iBA\?autoplay=1&mute=1/);
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(white).toBeFocused();
    expect(mapCamera(page)).toEqual(original);
    await setLayer(page, 'Resort cameras', false);
    await expect(pins).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await setLayer(page, 'Resort cameras', true);
    await expect(white).toBeVisible();
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect(pins).toHaveCount(0);
});

test('searches all ski areas for facilities, parking and terrain from the header', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?view=table&status=all&region=region:US:UT&skiTerrain=0');
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    const list = page.getByRole('listbox', { name: 'Ski areas and features' });
    await search.fill('cafe soleil sun peaks');
    await expect(list.getByRole('option', { name: /Café Soleil.*Village Day Lodge/ })).toBeVisible();
    await search.press('ArrowDown');
    await expect(list.getByRole('option', { selected: true })).toContainText('Café Soleil');
    await search.press('Enter');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card.getByRole('heading', { name: 'Café Soleil' })).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText('At Village Day Lodge');
    await expect(page).not.toHaveURL(/[?&]region=/);
    await expect(search).toHaveValue('');
    await search.fill('p2 cimone');
    await list.getByRole('option', { name: /P2 Cimone parking/ }).click();
    await expect(card).toContainText('Lot outline');
    await expect(card).toContainText('Bertoldi');
    await search.fill('heavenly sky express');
    await list.getByRole('option', { name: /^Sky Express.*Lift.*Heavenly/ }).first().click();
    const report = page.getByRole('region', { name: 'Selected map feature' });
    async function searchAfterSelection(name: string, query: string) {
        // Each selected feature takes focus. Wait for that handoff before starting the next search.
        const heading = report.getByRole('heading', { name });
        await expect(heading).toBeVisible();
        await expect(heading).toBeFocused();
        await search.click();
        await expect(search).toBeFocused();
        await search.fill(query);
        await expect(search).toHaveValue(query);
    }
    await searchAfterSelection('Sky Express', 'ridge run heavenly');
    await list.getByRole('option', { name: /^Ridge Run.*Run.*Heavenly/ }).first().click();
    await searchAfterSelection('Ridge Run', 'heavenly unnamed magic carpet 2');
    await list.getByRole('option', { name: /^Unnamed magic carpet 2.*Heavenly/ }).click();
    await searchAfterSelection('Unnamed magic carpet 2', 'zao unnamed downhill run 1');
    await list.getByRole('option', { name: /^Unnamed downhill run 1.*Zao/i }).click();
    await searchAfterSelection('Unnamed downhill run 1', 'upper powder bowl heavenly');
    await list.getByRole('option', { name: /Upper Powder Bowl.*No mapped position/ }).click();
    await expect(page.locator('.ski-listed-feature')).toContainText('Upper Powder Bowl');
    await expect(report).toHaveCount(0);
});

test('a late place search cannot recenter the map after a manual pan', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    const places = /\/resort-places\/sun-peaks-resort\.json/;
    await page.route(places, async route => {
        await gate;
        await route.continue();
    });
    const pending = page.waitForRequest(places);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('cafe soleil sun peaks');
    await page.getByRole('option', { name: /Café Soleil.*Village Day Lodge/ }).click();
    await pending;
    const menu = page.getByLabel('Go to a mountain feature');
    await expect(menu).toBeVisible();
    await expect.poll(() => renderer.evaluate(map => !map.isMoving())).toBe(true);
    const center = await renderer.evaluate(map => {
        map.panBy([60, 20], { duration: 0 }, { originalEvent: new MouseEvent('mousemove') });
        return map.getCenter().toArray();
    });
    resume();
    await expect(menu.locator('optgroup[label="Parking"] option')).toHaveCount(4);
    await renderer.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(page.getByRole('region', { name: 'Selected resort place' })).toHaveCount(0);
    expect(await renderer.evaluate(map => map.getCenter().toArray())).toEqual(center);
});

test('restores feature queries, scrolls past the first matches and marks a specific summit', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?status=all&view=table&q=cafe+soleil+sun+peaks');
    await expect(comparison(page).getByRole('button', { name: 'Sun Peaks Resort', exact: true })).toBeVisible();
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    const list = page.getByRole('listbox', { name: 'Ski areas and features' });
    await search.fill('parking');
    await expect(list.getByRole('option')).toHaveCount(30);
    await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(list.getByRole('option').nth(30)).toBeAttached();
    await search.fill('aiguille croche');
    await list.getByRole('option', { name: /Aiguille Croche.*Peak/ }).first().click();
    await expectMapReady(page);
    await expect(page.locator('.ski-search-landmark')).toHaveText('Aiguille Croche');
    const layers = page.getByRole('button', { name: 'Layers', exact: true });
    await layers.click();
    const panel = page.getByRole('dialog', { name: 'Map layers' });
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).not.toBeVisible();
    await expect(layers).toBeFocused();
    await expect(page.locator('.ski-search-landmark')).toHaveText('Aiguille Croche');
    await page.keyboard.press('Escape');
    await expect(page.locator('.ski-search-landmark')).toHaveCount(0);
});

test('searches for named cameras and resorts on a small screen', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.route('https://player.brownrice.com/embed/**', route => route.fulfill({ contentType: 'text/html', body: 'Camera' }));
    await page.goto(path + '?status=all');
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    const list = page.getByRole('listbox', { name: 'Ski areas and features' });
    await search.fill('stevens pass jupiter camera');
    await list.getByRole('option', { name: /Jupiter.*Camera.*Stevens Pass/ }).click();
    await expect(page.getByRole('dialog', { name: /Stevens Pass.*cameras/ })).toBeVisible({ timeout: 15000 });
    await page.keyboard.press('Escape');
    await search.fill('whaleback');
    await expect(list.getByRole('option', { name: /Whaleback.*Ski area/ })).toBeVisible();
    await search.press('Escape');
    await expect(search).toHaveValue('whaleback');
    await expect(list).toHaveCount(0);
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(page).toHaveURL(/area=whaleback/);
    await expect(search).toHaveValue('');
});

test('finds a café in its host lodge, inspects parking and clears the place before leaving the mountain', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=sun-peaks-resort&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    await expect(menu.locator('optgroup[label="Parking"] option')).toHaveCount(4);
    await setLayer(page, 'Resort places', false);
    await expect(page.getByRole('group', { name: 'Resort places' })).toHaveCount(0);
    await menu.selectOption({ label: 'Café Soleil · Village Day Lodge' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card.getByRole('heading', { name: 'Café Soleil' })).toBeFocused();
    await expect(card).toContainText('At Village Day Lodge');
    await expect(card.getByRole('link', { name: 'Places data' })).toHaveAttribute('download', 'sun-peaks-resort-places.json');
    await expect(card.getByRole('link', { name: /OSM/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/way/85736406');
    await expect(page.getByRole('button', { name: 'Village Day Lodge', pressed: true })).toBeVisible();
    await menu.selectOption({ label: 'Parking P5' });
    await expect(card).toContainText('Lot outline');
    await expect(card).toContainText('east entrance');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(menu).toBeFocused();
    const parking = page.getByRole('button', { name: 'Parking P5', exact: true });
    await parking.click();
    await expect(card).toContainText('Parking P5');
    await card.getByRole('button', { name: 'Close place' }).click();
    await expect(card).toHaveCount(0);
    await expect(parking).toBeFocused();
    await menu.selectOption({ label: 'Parking P1' });
    await expect(card).toContainText('Burfield base');
    await page.getByRole('button', { name: 'Refit mountain' }).click();
    await expect(card).toHaveCount(0);
});

test('checks aerial sources and base names for services at a shared gondola station', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=skiwelt&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await menu.selectOption({ label: 'Sport Fuchs ski rental · Hochbrixen gondola' });
    await expect(card.getByRole('heading', { name: 'Sport Fuchs ski rental' })).toBeFocused();
    await expect(card).toContainText('Brixen im Thale');
    await expect(card.getByRole('link', { name: /^Source/ })).toHaveAttribute('href', /sport-fuchs\.html/);
    await expect(page.getByRole('button', { name: 'Hochbrixen gondola', pressed: true })).toBeVisible();
    await menu.selectOption({ label: 'Hartkaiserbahn P3' });
    await expect(card).toContainText('Ellmau · Lot outline');
    await expect(card.getByRole('link', { name: /^Aerial/ })).toHaveAttribute('href', /center=12\.2935104,47\.5082637/);
});

test('checks aerial sources for Jupeer destinations separately from the nearby Sky Cable', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=zao-onsen-ski-resort&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await menu.selectOption({ label: 'Sky Cable Uwanodai Station' });
    await expect(card).toContainText('Uwanodai');
    const station = await card.getByRole('link', { name: /^Aerial/ }).getAttribute('href');
    await menu.selectOption({ label: 'Zao Ski School reception · Zao Base Center Jupeer' });
    await expect(card.getByRole('heading', { name: 'Zao Ski School reception' })).toBeFocused();
    await expect(card).toContainText('At Zao Base Center Jupeer');
    await expect(card.getByRole('link', { name: /^Source/ })).toHaveAttribute('href', /zaomountainresort\.com\/school\//);
    await expect(card.getByRole('link', { name: /^Building/ })).toHaveAttribute('href', /detail_12116\.html/);
    const aerial = card.getByRole('link', { name: /^Aerial/ });
    await expect(aerial).toHaveAttribute('href', /maps\.gsi\.go\.jp/);
    const jupeer = await aerial.getAttribute('href');
    expect(jupeer).not.toBe(station);
    await menu.selectOption({ label: 'Habu Soba · Zao Base Center Jupeer' });
    await expect(card.getByRole('link', { name: /^Source/ })).toHaveAttribute('href', /jupeer-zao\.com\/gourmet\//);
    await expect(aerial).toHaveAttribute('href', jupeer!);
    await expect(page.getByRole('button', { name: 'Zao Base Center Jupeer', pressed: true })).toBeVisible();
});

test('checks aerial sources when parking and the original lodge use different images', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=steamboat-ski-touring-center&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await menu.selectOption({ label: 'Steamboat Ski Touring Center parking' });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(16);
    await expect(card).toContainText('Parking section from aerial imagery');
    await expect(card).not.toContainText('Approximate parking area');
    const photo = card.getByRole('link', { name: /Aerial · USDA NAIP/ });
    await expect(photo).toHaveAttribute('href', /collection=naip/);
    const parkingView = await photo.getAttribute('href');
    await menu.selectOption({ label: 'Steamboat Ski Touring Center' });
    await expect(photo).toHaveAttribute('href', /collection=naip/);
    await expect(photo).not.toHaveAttribute('href', parkingView!);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Lionshead Parking Structure');
    await page.getByRole('listbox', { name: 'Ski areas and features' }).getByText('Lionshead Parking Structure', { exact: true }).first().click();
    await expect(card).toContainText('Parking garage');
    await expect(card.getByRole('heading', { name: 'Lionshead Parking Structure' })).toBeVisible();
});

test('links garage approaches to the separate road and building pins in search', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=disentis&status=all&mountain=2d&details=0');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await page.getByLabel('Go to a mountain feature').selectOption({ label: 'Mountain Railways parking garage' });
    await expect(card).toContainText('Parking garage');
    await expect(card).toContainText('Check posted restrictions');
    await card.getByRole('button', { name: 'Show Disentis valley station garage approach' }).click();
    await expect(card).toContainText('Road junction');
    await expect(card.getByRole('link', { name: 'OSM' })).toHaveAttribute('href', /node\/12131404223$/);
    await expect(card.getByRole('link', { name: /Aerial · Esri World Imagery/ })).toHaveAttribute('href', /center=/);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Matterhorn Terminal Tasch garage approach');
    await page.getByRole('listbox', { name: 'Ski areas and features' })
        .getByText('Matterhorn Terminal Täsch garage approach', { exact: true }).first().click();
    await expect(card).toContainText('Road junction');
    await card.getByRole('button', { name: 'Show Matterhorn Terminal Täsch garage' }).click();
    await expect(card).toContainText('Parking garage');
    await expect(card.getByRole('link', { name: /Aerial · swisstopo/ })).toBeVisible();
});

test('links garage approaches and alternate day parking from winter access notes', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=grandvalira&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    await menu.selectOption({ label: 'Avet parking' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card).toContainText('Parking garage');
    await card.getByRole('button', { name: 'Show Avet P5 parking approach' }).click();
    await expect(card).toContainText('Road junction');
    await expect(card.getByRole('link', { name: 'OSM' })).toHaveAttribute('href', /node\/3846275572$/);
    await card.getByRole('button', { name: 'Show Avet parking' }).click();
    await expect(card.getByRole('heading', { name: 'Avet parking' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Moonlight Lodge Big Sky');
    await page.getByRole('listbox', { name: 'Ski areas and features' }).getByText('Moonlight Lodge', { exact: true }).first().click();
    await expect(card).toContainText('Moonlight Lodge is private');
    await card.getByRole('button', { name: 'Show Madison Base Lot' }).click();
    await expect(card.getByRole('heading', { name: 'Madison Base Lot' })).toBeVisible();
});

test('uses separate visitor and building sources and selects a multi-way parking lot', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=stevens-pass&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    await expect(menu.locator('optgroup[label="Parking"] option')).toHaveCount(11);
    await menu.selectOption({ label: 'Fall Line Sports · Pacific Crest Lodge' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card).toContainText('At Pacific Crest Lodge');
    await expect(card.getByRole('link', { name: /Source/ })).toHaveAttribute('href', /winter-trail_map.*#page=2$/);
    await expect(card.getByRole('link', { name: /Building/ })).toHaveAttribute('href', /winter-parking_map/);
    await menu.selectOption({ label: 'Lot G' });
    await expect(card).toContainText('Lot outline');
    await expect(card).toContainText('2026/27 map');
    await expect(card.getByRole('link', { name: /OSM/ })).toHaveAttribute('href', /relation\/13659036$/);
    await expect(page.getByRole('button', { name: 'Lot G', exact: true, pressed: true })).toBeVisible();
});

test('checks aerial sources for separate skier services and keeps the winter entrance distinct', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?view=table&status=all&area=bjorkliden');
    const visitor = resort(page, 'Björkliden').getByRole('region', { name: 'Visitor information', exact: true });
    await visitor.getByText('Bases and parking', { exact: true }).click();
    const marker = visitor.getByRole('region', { name: 'Resort map point' });
    await expect(marker.getByRole('link', { name: 'Ski-pass centre by Rakkasliften' }))
        .toHaveAttribute('href', /68\.4041719%2C18\.6797231/);
    await expect(marker.getByRole('link', { name: 'Map point source' }))
        .toHaveAttribute('href', /minkarta\.lantmateriet\.se\/map\/ortofoto/);
    await expect(marker).not.toContainText('Approximate building location');
    await expect(visitor.getByRole('region', { name: 'Winter access point' })
        .getByRole('link', { name: 'Kåppasliften lower station' })).toHaveAttribute('href', /68\.4017317%2C18\.6784777/);

    await page.goto(path + '?view=table&status=all&area=lost-trail');
    const lost = resort(page, 'Lost Trail').getByRole('region', { name: 'Visitor information', exact: true });
    await lost.getByText('Bases and parking', { exact: true }).click();
    await expect(lost.getByRole('region', { name: 'Resort map point' })
        .getByRole('link', { name: 'Lost Trail base lodge' })).toHaveAttribute('href', /45\.6920266%2C-113\.9521645/);
});

test('checks aerial sources for the estimated storefronts and the separate lodging path', async ({ page }) => {
    await prepare(page);
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await page.goto(path + '?area=sun-peaks-resort&status=all&mountain=2d&details=0');
    for (const [label, center] of [
        ['The Magic Cattle Guard Diner', '-119.9077501,50.8784641'],
        ['Ohana Deli Market & Meals To-Go', '-119.9082382,50.8784116'],
    ]) {
        await menu.selectOption({ label });
        await expect(card).toContainText('Storefront estimated');
        await expect(card).toContainText('Checked 2026-12-19');
        await expect(card.getByRole('link', { name: /^Aerial ·/ }))
            .toHaveAttribute('href', new RegExp('center=' + center.replaceAll('.', '\\.') + '&'));
    }
    await page.goto(path + '?area=lutsen-mountains&status=all&mountain=2d&details=0');
    await menu.selectOption({ label: 'Eagle Ridge Resort' });
    await expect(card).toContainText('Approximate site');
    await expect(card).toContainText('between lodging buildings D and E');
    for (const label of ['B', 'C', 'D', 'E', 'F']) {
        const building = card.getByRole('button', { name: 'Building ' + label, exact: true });
        await building.click();
        await expect(building).toHaveAttribute('aria-pressed', 'true');
        await expect(card.getByRole('status')).toContainText('Building ' + label + ' is highlighted');
    }
    await expect(card.getByRole('link', { name: /^OSM/ })).toHaveAttribute('href', /way\/143938108$/);
    await card.getByRole('button', { name: 'Building F', exact: true }).click();
    await expect(card).toContainText('450 Ski Hill Road');
    await card.getByRole('button', { name: 'Building D', exact: true }).click();
    await card.getByRole('button', { name: 'Show check-in' }).click();
    await expect(card).toContainText('Eagle Ridge Registration');
    await expect(card.getByRole('button', { name: 'Building D' })).toHaveCount(0);
    await expect(card).not.toContainText('between lodging buildings D and E');
});

test('checks aerial sources for the selected building and reuses the confirmed ticket office host', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=sundance-mountain-resort&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    const photo = card.getByRole('link', { name: /^Aerial ·/ });
    await menu.selectOption({ label: 'Ticket Office · Mountain Camp Day Lodge' });
    await expect(card).toContainText('2025 aerial shows the completed white roof');
    await expect(card.getByRole('link', { name: /More evidence/ })).toHaveAttribute('href', /sundanceresort.com\/press-room/);
    await expect(card).toContainText('At Mountain Camp Day Lodge');
    await expect(photo).toHaveText(/Utah County/);
    await expect(photo).toHaveAttribute('href', /utahcounty\.gov.*2025_Pictometry/);
    const first = await photo.getAttribute('href');
    await menu.selectOption({ label: 'Art Studio' });
    await expect(card).toContainText('Art Studio');
    await expect(card).not.toContainText('At Mountain Camp Day Lodge');
    await expect(photo).toHaveAttribute('href', /collection=naip&item=ut_/);
    expect(await photo.getAttribute('href')).not.toBe(first);
});

test('checks aerial sources for a moved tenant and the winter shuttle pickup', async ({ page }) => {
    await prepare(page);
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await page.goto(path + '?area=park-city-mountain&status=all&mountain=2d&details=0');
    await menu.selectOption({ label: 'RockResorts Spa' });
    await expect(card).toContainText('Pin updated.');
    await expect(card).toContainText('Grand Summit Hotel');
    await expect(card.getByRole('link', { name: /Position source/ })).toHaveAttribute('href', /spa\.aspx/);
    const hotelPhoto = await card.getByRole('link', { name: /^Aerial ·/ }).getAttribute('href');
    await menu.selectOption({ label: 'Grand Summit Hotel' });
    await expect(card.getByRole('link', { name: /^Aerial ·/ })).toHaveAttribute('href', hotelPhoto!);
    await page.goto(path + '?area=snowbird&status=all&mountain=2d&details=0');
    await menu.selectOption({ label: 'Cliff Lodge portico (Alta Town Shuttle)' });
    await expect(card).toContainText('Pin updated.');
    await expect(card).toContainText('UTA route 994 does not list a stop here.');
    await expect(card.getByRole('link', { name: /Position source/ })).toHaveAttribute('href', /alta\.com\/getting-here\/alta-resort-shuttle/);
});

test('checks aerial sources for the restaurant beside the Catrina plaza', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=disentis&status=all&mountain=2d&details=0');
    await page.getByLabel('Go to a mountain feature').selectOption({ label: 'Pizzeria Stiva Ursus' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card).toContainText('Pin updated.');
    await expect(card).toContainText('west of reception and north of the sports shop');
    await expect(card.getByRole('link', { name: /Position source/ }))
        .toHaveAttribute('href', 'https://catrinaresort.ch/en/resort');
    await expect(card.getByRole('link', { name: /Aerial · swisstopo/ })).toBeVisible();
});

test('checks aerial sources for lodging directions and a winter parking approach', async ({ page }) => {
    await prepare(page);
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await page.goto(path + '?area=les-menuires&status=all&mountain=2d&details=0');
    await menu.selectOption({ label: 'Les Montagnettes' });
    await expect(card).toContainText('Pin updated.');
    await expect(card).toContainText('The pin marks the chalet complex.');
    await expect(card.getByRole('link', { name: /Position source/ })).toHaveAttribute('href', /inauvergnerhonealpes/);
    await page.goto(path + '?area=silverton-mountain&status=all&mountain=2d&details=0');
    await menu.selectOption({ label: 'Silverton Mountain base parking' });
    await expect(card).toContainText('Approximate location.');
    await expect(card).toContainText('parking attendant');
});

test('checks aerial sources against a second survey of a seasonal cabin', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=killington&status=all&mountain=2d&details=0');
    await page.getByLabel('Go to a mountain feature').selectOption({ label: 'Waffle Cabin' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card).toContainText('The pin matches the visible site');
    await expect(card).toContainText('Confirm seasonal service');
    await expect(card.getByRole('link', { name: /Aerial · USDA NAIP · 2023-06-22/ })).toBeVisible();
    await expect(card.getByRole('link', { name: /More evidence/ })).toHaveAttribute('href', /wafflecabin.com/);
});

test('checks aerial sources and a winter parking section at a base without mapped runs', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=snowstar&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    await menu.selectOption({ label: 'The Lodge at Snowstar' });
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await expect(card.getByRole('link', { name: /Overture/ })).toHaveAttribute('href', /feature=buildings\.building\./);
    await expect(card.getByRole('link', { name: /OSM/ })).toHaveCount(0);
    await menu.selectOption({ label: 'Main parking' });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(16);
    await expect(card).toContainText('Parking section from aerial imagery');
    await expect(card).toContainText('cleared strip');
    await expect(card).not.toContainText('Approximate parking area');
    await expect(card).not.toContainText('Lot outline');
    await expect(card.getByRole('link', { name: /Aerial · USDA NAIP · 2025-09-16/ })).toHaveAttribute('href', /collection=naip&item=il_/);
    await expect(card.getByRole('link', { name: /Overture/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Main parking', exact: true, pressed: true })).toBeVisible();
});

async function selectParkingPlace(page: Page, area: string, label: string) {
    await prepare(page);
    await page.goto(path + '?area=' + area + '&status=all&mountain=2d&details=0');
    await page.getByLabel('Go to a mountain feature').selectOption({ label });
    return page.getByRole('region', { name: 'Selected resort place' });
}

test('checks aerial sources and the Kartverket map for a partial winter parking section', { tag: '@ski-webkit' }, async ({ page }) => {
    const card = await selectParkingPlace(page, 'kvitfjell', 'Vestsiden Skitorget parking');
    await expect(card).toContainText('Parking section from map and aerial imagery');
    await expect(card.getByRole('link', { name: /Map · Kartverket/ })).toHaveAttribute('href', /wms\.geonorge\.no/);
    await expect(card.getByRole('link', { name: /Aerial · Esri World Imagery/ })).toHaveAttribute('href', /arcgis\.com/);
    await expect(card).toContainText('east parking bank');
});

test('checks aerial sources for the lower switchback at Shames', { tag: '@ski-webkit' }, async ({ page }) => {
    const card = await selectParkingPlace(page, 'shames-mountain', 'Lower parking lot');
    await expect(card).toContainText('Parking section from aerial imagery');
    await expect(card).toContainText('lower switchback');
    await expect(card.getByRole('link', { name: /Aerial · Province of British Columbia/ }))
        .toHaveAttribute('href', /openmaps\.gov\.bc\.ca/);
    await expect(card.getByRole('link', { name: /More evidence/ })).toHaveAttribute('href', /Backcountry-Access-MAP/);
});

test('checks aerial sources for the partial front lot at Whitecap', { tag: '@ski-webkit' }, async ({ page }) => {
    const card = await selectParkingPlace(page, 'whitecap-mountains-resort', 'Whitecap base parking');
    await expect(card).toContainText('Parking section from aerial imagery');
    await expect(card).toContainText('curved rental building');
    await expect(card.getByRole('link', { name: /Aerial · USDA NAIP/ })).toHaveAttribute('href', /collection=naip&item=wi_/);
});

test('checks aerial sources for the seasonal Meadow Loop field at Plain Valley', { tag: '@ski-webkit' }, async ({ page }) => {
    const card = await selectParkingPlace(page, 'plain-valley-ski-trails', 'Meadow Loop Trailhead parking');
    await expect(card).toContainText('Approximate parking area');
    await expect(card).toContainText('field north of the trees');
    await expect(card.getByRole('link', { name: /Aerial · USDA NAIP/ })).toHaveAttribute('href', /collection=naip&item=wa_/);
});

test('checks aerial sources for Zao parking sections and mapped lots', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=zao-onsen-ski-resort&status=all&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    const card = page.getByRole('region', { name: 'Selected resort place' });
    await menu.selectOption({ label: 'P5 Yokokura ropeway parking' });
    await expect(card).toContainText('Parking section from aerial imagery');
    await expect(card.getByRole('link', { name: /Aerial · GSI Japan/ })).toHaveAttribute('href', /maps\.gsi\.go\.jp/);
    await menu.selectOption({ label: 'P1 Ryuzan parking' });
    await expect(card).toContainText('Lot outline');
    await expect(card.getByRole('link', { name: /More evidence/ })).toHaveAttribute('href', /zao-parking\/public/);
});

test('finds a mapped camera from the mountain menu while the layer is hidden and preserves the view angles', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const host = 'https://player.brownrice.com/embed/';
    await page.route(host + '**', route => route.fulfill({ contentType: 'text/html', body: 'Camera' }));
    await page.goto(path + '?area=stevens-pass&mountain=3d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    // The feature picker renders before the separate camera catalog on a cold load.
    await expect(page.getByRole('button', { name: /Jupiter.*upper terminal.*Watch webcam/ })).toBeVisible({ timeout: 15000 });
    await expect(menu.locator('optgroup[label="Cameras"] option')).toHaveCount(5);
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    const previous = mapCamera(page)!;
    await setLayer(page, 'Resort cameras', false);
    await expect(page.locator('.ski-camera-pin')).toHaveCount(0);
    await menu.selectOption({ label: 'Jupiter' });
    const dialog = page.getByRole('dialog', { name: /Stevens Pass.*cameras/ });
    await expect(dialog.getByRole('heading', { name: 'Jupiter' })).toBeVisible();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', host + 'stevenspassjupiter');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Jupiter.*upper terminal/ })).toBeVisible();
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThanOrEqual(14.5);
    expect(mapCamera(page)).toMatchObject({ pitch: previous.pitch, bearing: previous.bearing });
});

test('keeps the mountain usable when the camera module fails to load', async ({ page }) => {
    await prepare(page);
    let requested = false;
    await page.route(/\/SkiCameraPins(?:\.tsx|-[\w-]+\.js)(?:\?|$)/, route => {
        requested = true;
        return route.abort();
    });
    await page.goto(path + '?area=mt-hood-meadows&mountain=2d&details=0');
    await expectMapReady(page);
    await expect(page.getByRole('button', { name: 'Refit mountain' })).toBeEnabled();
    expect(requested).toBe(true);
    const menu = page.getByLabel('Go to a mountain feature');
    await expect(menu).toBeVisible();
    await expect(menu.locator('optgroup[label="Cameras"]')).toHaveCount(0);
});

test('opens an approximate mapped camera without an arrow or an exact mount marker', async ({ page }) => {
    await prepare(page);
    const feed = 'https://b15.hdrelay.com/camera/63cadf1f426d0a9136dc81da/snapshot';
    const body = await sharp({ create: { width: 32, height: 18, channels: 3, background: '#eef' } }).jpeg().toBuffer();
    await page.route(feed + '**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await page.goto(path + '?area=mt-hood-meadows&mountain=2d&details=0');
    const menu = page.getByLabel('Go to a mountain feature');
    await expect(menu.locator('optgroup[label="Cameras"] option')).toHaveCount(8);
    await menu.selectOption({ label: 'Snowstake · Approximate area' });
    const dialog = page.locator('#ski-cameras');
    await expect(dialog).toContainText('Main base · snow stake · Approximate area');
    await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 32);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const pin = page.getByRole('button', { name: /Snowstake.*Approximate area/ });
    await expect(pin).toBeVisible();
    await expect(pin.locator('.ski-camera-ray')).toHaveCount(0);
});

test('turns mapped camera directions with the resort and opens the Brownrice player', async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const host = 'https://player.brownrice.com/embed/';
    await page.route(host + '**', route => route.fulfill({ contentType: 'text/html', body: 'Camera' }));
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    const tram = page.getByRole('button', { name: /Top of Tram.*Facing N/ });
    const direction = tram.locator('.ski-camera-ray g');
    const degrees = async () => parseFloat((await direction.getAttribute('transform'))!.slice(7));
    await expect.poll(degrees).toBeCloseTo(-160, 0);
    await renderer.evaluate(map => { map.jumpTo({ bearing: 45 }); });
    await expect.poll(degrees).toBeCloseTo(-45, 0);
    const dipper = page.getByRole('button', { name: /Top of Dipper.*Facing NW/ });
    await dipper.hover();
    await expect(dipper).toHaveAttribute('data-preview', 'true');
    // Even an unchanged MapLibre resize emits movestart and resize.
    await renderer.evaluate(map => { map.resize(); });
    await expect(page.locator('.ski-camera-preview')).toContainText('Top of Dipper');
    await expect(page.locator('iframe')).toHaveCount(0);
    await dipper.click();
    const dialog = page.getByRole('dialog', { name: /Heavenly.*cameras/ });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', host + 'heavenlydipper');
    await expect(dialog.getByRole('link', { name: /Open camera/ })).toHaveAttribute('href', host + 'heavenlydipper');
    await page.keyboard.press('Escape');
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(tram).toBeVisible();
    await renderer.dispose();
});

test('previews a mapped camera snapshot, recovers from a failed refresh and releases it on close', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const feed = 'https://secure.skircr.com/cams/fecam7/image.jpg';
    const requests: string[] = [];
    const body = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#aaccee' } }).jpeg().toBuffer();
    let fail = false;
    await page.route(feed + '**', route => {
        requests.push(route.request().url());
        return fail ? route.abort() : route.fulfill({ contentType: 'image/jpeg', body });
    });
    await page.goto(path + '?area=fernie-alpine-resort&mountain=2d');
    const pin = page.getByRole('button', { name: /Bears Den.*View snapshot/ });
    await expect(pin).toBeVisible();
    expect(requests).toHaveLength(0);
    await pin.hover();
    await expect(page.locator('.ski-camera-preview img')).toHaveJSProperty('naturalWidth', 64);
    await expect(page.locator('iframe')).toHaveCount(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /Fernie.*cameras/ });
    const refresh = dialog.getByRole('button', { name: 'Refresh snapshot' });
    await expect(dialog.getByRole('img', { name: /Bears Den/ })).toHaveJSProperty('naturalWidth', 64);
    fail = true;
    await refresh.click();
    await expect(dialog.getByRole('status')).toContainText('Snapshot unavailable');
    await expect(dialog.getByRole('link', { name: /Resort webcam page/ })).toHaveAttribute('href', /skifernie\.com/);
    fail = false;
    await refresh.click();
    await expect(dialog.getByRole('img', { name: /Bears Den/ })).toHaveJSProperty('naturalWidth', 64);
    expect(new Set(requests).size).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ski-camera-snapshot')).toHaveCount(0);
});

for (const panorama of [
    {
        name: 'Aspen Mountain', pin: /Aspen Mountain Roundshot.*View panorama/,
        area: 'aspen-mountain', viewer: 'https://aspen.roundshot.com/aspen/',
        still: 'https://backend.roundshot.com/cams/91/medium',
    },
    {
        name: 'Schattberg Ost', pin: /Schattberg Ost.*View panorama/,
        area: 'skicircus-saalbach&camera=12.638353,47.367918,14,0,0', viewer: 'https://saalbach.panomax.com/schattberg',
        still: 'https://live-image.panomax.com/cams/1306/recent_reduced.jpg',
    },
    {
        name: 'Palinkopf', pin: /Palinkopf panorama.*View panorama/,
        area: 'ischgl-samnaun&camera=10.3093,46.950315,14,0,0', viewer: 'https://palinkopf.panomax.com/',
        still: 'https://live-image.panomax.com/cams/101/recent_reduced.jpg',
    },
    {
        name: 'Seceda', pin: /Seceda panorama.*View panorama/,
        area: 'val-gardena-alpe-di-siusi&camera=11.724135,46.596719,14,0,0', viewer: 'https://valgardena.panomax.com/seceda',
        still: 'https://live-image.panomax.com/cams/1044/recent_reduced.jpg',
    },
    {
        name: 'Monte Vigo', pin: /Monte Vigo · panorama.*View panorama/,
        area: 'folgarida-marilleva&camera=10.82742,46.275479,14,0,0', viewer: 'https://folgarida.panomax.com/',
        still: 'https://live-image.panomax.com/cams/1654/recent_reduced.jpg',
    },
    {
        name: 'Hotham', pin: /Summit 360.*View panorama/,
        area: 'hotham&camera=147.141609,-36.979567,14,0,0', viewer: 'https://mthotham.roundshot.com/',
        still: 'https://mthotham.roundshot.com/cams/273',
    },
    {
        name: 'Rothorn', pin: /Rothorn.*View panorama/,
        area: 'zermatt-matterhorn&camera=7.797409,46.021509,14,0,0', viewer: 'https://zbag.roundshot.com/rothorn/',
        still: 'https://zbag.roundshot.com/cams/1045',
    },
]) test('previews a mapped camera panorama at ' + panorama.name + ' and opens the interactive viewer on selection', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const { viewer, still } = panorama;
    const body = await sharp({ create: { width: 160, height: 40, channels: 3, background: '#aaccee' } }).jpeg().toBuffer();
    await page.route(still + '**', route => route.fulfill({ contentType: 'image/jpeg', body }));
    await page.route(viewer, route => route.fulfill({ contentType: 'text/html', body: '<p>Panorama</p>' }));
    await page.goto(path + '?area=' + panorama.area + '&mountain=2d&details=0&status=all');
    const pin = page.getByRole('button', { name: panorama.pin });
    await pin.hover();
    await expect(page.locator('.ski-camera-preview img')).toHaveJSProperty('naturalWidth', 160);
    if (panorama.name === 'Rothorn') await expect(page.locator('.ski-camera-preview img')).toHaveAttribute('src', /1045\/thumbnail/);
    await expect(page.locator('iframe')).toHaveCount(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /cameras/i });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', viewer);
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 160);
    if (panorama.name === 'Rothorn') await expect(dialog.locator('img')).toHaveAttribute('src', /cams\/1045\?/);
    await dialog.getByRole('button', { name: 'Show panorama' }).click();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', viewer);
});

test('keeps the right preview when switching mapped cameras in the 3 Zinnen player', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const player = 'https://webtv.feratel.com/webtv/';
    const images = 'https://wtvpict.feratel.com/picture/42/';
    const body = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#aaccee' } }).jpeg().toBuffer();
    await page.route(images + '**', route => route.fulfill({ contentType: 'image/jpeg', body }));
    await page.route(player + '**', route => route.fulfill({ contentType: 'text/html', body: '<p>Camera player</p>' }));
    await page.goto(path + '?area=3-zinnen-dolomites&camera=12.38279,46.66975,14,0,0&mountain=2d&details=0&status=all');
    const pin = page.getByRole('button', { name: /Porzen.*Watch webcam/ });
    await pin.hover();
    await expect(page.locator('.ski-camera-preview img')).toHaveAttribute('src', /\/6208\.jpeg\?design=v5&dcsdesign=feratel4&t=/);
    await expect(page.locator('iframe')).toHaveCount(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /cameras/i });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', player + '?design=v5&cam=6208&c1=0&c45=1');
    await dialog.getByRole('button', { name: /Monte Elmo/ }).click();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', player + '?design=v5&cam=6200&c1=0&c45=1');
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('iframe')).toHaveCount(0);
    await expect(dialog.locator('img')).toHaveAttribute('src', /\/6200\.jpeg\?design=v5&dcsdesign=feratel4&t=/);
    await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 64);
});

test('previews Mammoth’s mapped camera at Unbound Main Park before loading the video', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1792, height: 1120 });
    await prepare(page);
    const player = 'https://www.youtube-nocookie.com/embed/gelXqzE1Xi0';
    const image = 'https://i.ytimg.com/vi/gelXqzE1Xi0/maxresdefault_live.jpg';
    const body = await sharp({ create: { width: 160, height: 90, channels: 3, background: '#aaccee' } }).jpeg().toBuffer();
    await page.route(image + '**', route => route.fulfill({ contentType: 'image/jpeg', body }));
    await page.route(player + '**', route => route.fulfill({ contentType: 'text/html', body: 'Unbound' }));
    await page.goto(path + '?area=mammoth-mountain&mountain=3d&camera=-119.00397,37.68661,11.2026,-147,40');
    const pin = page.getByRole('button', { name: /Unbound Main Park.*Watch webcam/ });
    await pin.hover();
    const preview = page.locator('.ski-camera-preview');
    await expect(preview).toContainText('Facing NW');
    await expect(preview.locator('img')).toBeVisible();
    await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 160);
    await expect(page.locator('iframe')).toHaveCount(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /Mammoth.*cameras/ });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', player + '?autoplay=1&mute=1&playsinline=1');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('link', { name: /Main Lodge.*Open webcam/ }).hover();
    await expect(preview).toContainText('maintenance');
    await expect(preview.locator('img')).toHaveCount(0);
});

test('previews a mapped camera with a still before opening the Mt. Rose video player', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const player = 'https://player.brownrice.com/embed/mtrosecam';
    const snapshot = 'https://player.brownrice.com/snapshot/mtrosecam';
    const body = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#aaccee' } }).jpeg().toBuffer();
    await page.route(snapshot + '**', route => route.fulfill({ contentType: 'image/jpeg', body }));
    await page.route(player, route => route.fulfill({ contentType: 'text/html', body: '<p>Live player</p>' }));
    await page.goto(path + '?area=mt-rose-ski-tahoe&mountain=2d&details=0');
    const pin = page.getByRole('button', { name: /Main Lodge.*Watch webcam/ });
    await pin.hover();
    const preview = page.locator('.ski-camera-preview');
    await expect(preview).toContainText('Facing S');
    await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 64);
    await expect(page.locator('iframe')).toHaveCount(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /Rose.*cameras/ });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', player);
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('iframe')).toHaveCount(0);
    await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 64);
});

test('keeps external camera links for unmapped players and hides unknown bearings', async ({ page }) => {
    await prepare(page);
    await page.goto(path + '?area=crystal-mountain&mountain=2d');
    const chair = page.getByRole('link', { name: /Chair 6.*Open webcam/ });
    await expect(chair).toHaveAttribute('target', '_blank');
    await expect(chair).toHaveAttribute('href', /crystalmountainresort\.com/);
    await expect(chair.locator('.ski-camera-ray g')).toHaveCount(0);
    await chair.hover();
    await expect(page.locator('.ski-camera-preview')).toContainText('Open operator viewer');
    await expect(page.locator('iframe')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ski-camera-preview')).toHaveCount(0);
});

test('opens resort camera players only on request and releases them on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await prepare(page);
    const players: string[] = [];
    const host = 'https://www.youtube-nocookie.com/embed/';
    await page.route(host + '**', route => {
        players.push(route.request().url());
        return route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' });
    });
    await page.goto(path + '?area=fernie-alpine-resort&view=results');
    const open = page.getByRole('button', { name: /^Cameras \(/ });
    await expect(open).toBeVisible();
    expect(players).toHaveLength(0);
    await open.click();
    const dialog = page.getByRole('dialog', { name: /Fernie.*cameras/ });
    await expect(dialog.locator('iframe')).toHaveAttribute('src', host + 'MGKJlITiEZA');
    await expect.poll(() => players.length).toBe(1);
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('iframe')).toHaveCount(0);
    await expect(dialog.getByRole('link', { name: /Open image/ })).toHaveAttribute('href', /fecam6\/image\.jpg$/);
    await expect(dialog.getByRole('button', { name: 'Show video' })).toBeVisible();
    await dialog.getByRole('button', { name: /Bears Den/ }).click();
    await expect(dialog.locator('iframe')).toHaveCount(0);
    await expect(dialog.getByRole('link', { name: /Open image/ })).toHaveAttribute('href', /fecam7\/image\.jpg$/);
    await dialog.getByRole('button', { name: /White Pass Chair/ }).click();
    await expect.poll(() => players.at(-1)).toBe(host + 'rz6_8QU5iBA');
    await dialog.getByRole('button', { name: 'Reload player' }).click();
    await expect.poll(() => players.length).toBe(3);
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await expect(page.locator('#ski-cameras iframe')).toHaveCount(0);
    await page.goto(path + '?area=crystal-mountain&view=results');
    await open.click();
    const crystal = page.getByRole('dialog', { name: /Crystal Mountain.*cameras/ });
    await expect(crystal.locator('iframe')).toHaveAttribute('src', 'https://crystalmountainresort.roundshot.com/summit/');
    await crystal.getByRole('button', { name: /Chair 6/ }).click();
    await expect(crystal.locator('iframe')).toHaveCount(0);
    await expect(crystal.getByRole('link', { name: /Resort webcam page/ })).toHaveAttribute('href', /crystalmountainresort\.com/);
    const dreamcatcher = 'https://cams.seejh.ai/embed/gtrdream';
    await page.route(dreamcatcher, route => route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' }));
    await page.goto(path + '?area=grand-targhee-resort&view=results');
    await open.click();
    await expect(page.locator('#ski-cameras iframe')).toHaveAttribute('src', dreamcatcher);
    await page.keyboard.press('Escape');
    const jay = 'https://b15.hdrelay.com/camera/';
    const body = await sharp({ create: { width: 32, height: 18, channels: 3, background: '#eef' } }).jpeg().toBuffer();
    await page.route(jay + '**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await page.goto(path + '?area=jay-peak-resort&view=results');
    await open.click();
    const still = page.locator('#ski-cameras .ski-camera-snapshot img');
    await expect(still).toHaveAttribute('src', /6526fd5a071b19b5189bb07b\/snapshot/);
    await page.getByRole('button', { name: /Live From Stateside/ }).click();
    await expect(still).toHaveAttribute('src', /6526ffaa1c3bd6b512d2585d\/snapshot/);
    await expect(page.locator('#ski-cameras iframe')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto(path + '?area=waterville-valley-resort&view=results');
    await page.route('https://b16.hdrelay.com/camera/**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await open.click();
    await expect(still).toHaveAttribute('src', /63d44ef27803e58fc2e6d8cd\/snapshot/);
    await page.getByRole('button', { name: /Base Area.*Snapshot/ }).click();
    await expect(still).toHaveAttribute('src', /e8f5d990-aca1-4d50-9002-8028bcab466c\/snapshot/);
    await expect(still).toHaveJSProperty('naturalWidth', 32);
    await page.keyboard.press('Escape');
    const burke = 'https://rtsp.me/embed/RQyhZSN2/';
    await page.route(burke, route => route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' }));
    await page.goto(path + '?area=burke-mountain-resort&view=results');
    await open.click();
    await expect(page.locator('#ski-cameras iframe')).toHaveAttribute('src', burke);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ski-cameras iframe')).toHaveCount(0);
    await page.goto(path + '?area=telemark-nordic-center&view=results');
    await open.click();
    const external = page.getByRole('group', { name: 'Camera viewpoints' });
    await expect(external.getByRole('link').first()).toHaveAttribute('target', '_blank');
    await expect(page.locator('#ski-cameras iframe')).toHaveCount(0);
    expect(players).toHaveLength(3);
});

test('fits fixed-size resort camera controls on a narrow phone and after resizing', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await prepare(page);
    await page.route('https://api.wetmet.net/client-content/PlayerFrame.php**', route =>
        route.fulfill({ contentType: 'text/html', body: '<button style="width:640px;height:480px">Play</button>' }));
    await page.goto(path + '?area=gunstock-mountain-resort&view=results');
    await page.getByRole('button', { name: /^Cameras \(/ }).click();
    const dialog = page.locator('#ski-cameras');
    const frame = dialog.locator('iframe');
    await expect(frame).toHaveAttribute('src', /CAMERA=196-01-01/);
    for (const width of [320, 1024]) {
        await page.setViewportSize({ width, height: 740 });
        const size = await frame.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const bounds = node.parentElement!.getBoundingClientRect();
            return { width: rect.width, height: rect.height, container: bounds.width };
        });
        expect(size.width).toBeGreaterThan(250);
        expect(size.width).toBeLessThanOrEqual(width);
        expect(size.width).toBeCloseTo(size.container, 0);
        expect(size.height).toBeCloseTo(size.width * 496 / 656, 0);
        expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
});

test('opens a resort camera close-up at the matching angle in the interactive panorama', async ({ page }) => {
    await prepare(page);
    const jpeg = await sharp({ create: { width: 90, height: 50, channels: 3, background: '#def' } }).jpeg().toBuffer();
    await page.route('https://vrealcam.com/c/**', route => route.fulfill({ body: jpeg, contentType: 'image/jpeg' }));
    await page.route('https://vrealcam.com/webcam/**', route => route.fulfill({ body: '<canvas></canvas>', contentType: 'text/html' }));
    await page.route('https://webtv.feratel.com/**', route => route.abort());
    await page.goto(path + '?area=alpe-lusia-san-pellegrino&view=results');
    await page.getByRole('button', { name: /^Cameras \(/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: /Catinaccio/ }).click();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', 'https://vrealcam.com/webcam/alpe-lusia#b=338.2&t=3.8&fov=26.7');
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('.ski-camera-snapshot img')).toHaveAttribute('src', /alpe-lusia\/h\/catinaccio\/latest\.jpg/);
});

test('pairs a resort camera preview at Fondo Grande with the matching Skyline broadcast', async ({ page }) => {
    await prepare(page);
    const body = await sharp({ create: { width: 80, height: 45, channels: 3, background: '#fef' } }).jpeg().toBuffer();
    await page.route('https://embed.skylinewebcams.com/img/**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await page.route('https://folgaria.panomax.com/**', route => route.abort());
    await page.goto(path + '?area=alpe-cimbra&view=results');
    await page.getByRole('button', { name: /^Cameras \(/ }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: /Fondo Grande/ }).click();
    const preview = dialog.getByRole('link', { name: /Watch Fondo Grande/ });
    await expect(preview).toHaveAttribute('href', /\/folgaria-fondo-grande\.html$/);
    await expect(preview.locator('img')).toHaveAttribute('src', /\/img\/402\.jpg\?t=/);
    await expect(preview.locator('img')).toHaveJSProperty('naturalWidth', 80);
    await expect(dialog.locator('iframe')).toHaveCount(0);
});

test('resolves the Rusutsu winter resort camera on demand and handles a missing frame', async ({ page }) => {
    await prepare(page);
    const headers = { 'access-control-allow-origin': '*' };
    const body = await sharp({ create: { width: 80, height: 45, channels: 3, background: '#def' } }).jpeg().toBuffer();
    const images: string[] = [];
    await page.route('https://powdercam.net/app/**', route => {
        images.push(route.request().url());
        return route.fulfill({ body, contentType: 'image/jpeg' });
    });
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, providers: {}, updatedAt: new Date().toISOString(), rusutsuFrames: { '00000000ba88488c': 'ExampleFrame1234&20261222121' },
    } }));
    await page.goto(path + '?area=rusutsu-resort&view=results');
    await page.getByRole('button', { name: /^Cameras \(/ }).click();
    const dialog = page.locator('dialog[open]');
    expect(images).toEqual([]);
    await dialog.getByRole('button', { name: 'West Mountain Snapshot', exact: true }).click();
    await expect(dialog.locator('.ski-camera-snapshot img')).toHaveJSProperty('naturalWidth', 80);
    expect(images).toEqual(['https://powdercam.net/app/show.php?serial_number=00000000ba88488c&force=ExampleFrame1234&20261222121']);
    await expect(dialog.locator('a[href*="powdercam.net"]')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'East Mountain Snapshot', exact: true }).click();
    await expect(dialog.getByText('Current image unavailable. Open the resort page.')).toBeVisible();
    expect(images).toHaveLength(1);
});

test('resolves only the current Big White camera frame and keeps Copper’s external fallback', async ({ page }) => {
    await prepare(page);
    const headers = { 'access-control-allow-origin': '*' };
    const body = await sharp({ create: { width: 80, height: 45, channels: 3, background: '#eef' } }).jpeg().toBuffer();
    const base = 'https://www.bigwhite.com/sites/default/files/';
    const images: string[] = [];
    await page.route(base + '**', route => {
        images.push(new URL(route.request().url()).pathname.split('/').at(-1)!);
        return route.fulfill({ body, contentType: 'image/jpeg' });
    });
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, providers: {}, updatedAt: new Date().toISOString(), bigWhiteFrames: { village: '803', bullet: '814' },
    } }));
    await page.goto(path + '?area=big-white-ski-resort&view=results');
    const open = page.getByRole('button', { name: /^Cameras \(/ });
    await expect(open).toBeVisible();
    expect(images).toEqual([]);
    await open.click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('.ski-camera-snapshot img')).toHaveJSProperty('naturalWidth', 80);
    await dialog.getByRole('button', { name: /Bullet/ }).click();
    await expect.poll(() => images).toEqual(['village_803.jpg', 'bullet_814.jpg']);
    await dialog.getByRole('button', { name: /Pow Cam/ }).click();
    await expect(dialog).toContainText('Current image unavailable');
    await expect(dialog.locator('.ski-camera-snapshot img')).toHaveCount(0);
    await page.goto(path + '?area=copper-mountain&view=results');
    await open.click();
    await dialog.getByRole('button', { name: /Woodward Terrain Park/ }).click();
    await expect(dialog.getByRole('link', { name: /Resort webcam page/ })).toHaveAttribute('href', /coppercolorado\.com/);
    await expect(dialog.locator('.ski-camera-snapshot')).toHaveCount(0);
});

test('shows the two directed Caledonia resort cameras on a Nordic map', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await prepare(page);
    const body = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#cde' } }).jpeg().toBuffer();
    await page.route('https://caledonianordic.com/webcams/**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await page.goto(path + '?area=caledonia-nordic-ski-club&mountain=2d&status=all');
    const west = page.getByRole('button', { name: /Main Lodge west-facing.*Facing W.*View snapshot/ });
    const east = page.getByRole('button', { name: /Technical Building east-facing.*Facing E.*View snapshot/ });
    await expect(west).toBeVisible({ timeout: 15000 });
    await expect(east).toBeVisible();
    await west.hover();
    await expect(page.locator('.ski-camera-preview img')).toHaveAttribute('src', /SG01_000\.jpg/);
    await east.click();
    await expect(page.locator('#ski-cameras .ski-camera-snapshot img')).toHaveAttribute('src', /OtwayCam1_000\.jpg/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ski-cameras')).toHaveCount(0);
});

test('previews a Snowriver resort camera without video traffic and falls back when the stream fails', async ({ page }) => {
    const root = 'https://wms.apt9stream.com/snowriver/blackriver-top_output/';
    const body = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#cde' } }).jpeg().toBuffer();
    let streams = 0;
    await page.route(root + '**', route => {
        if (route.request().url().startsWith(root + 'thumbnail.jpg')) return route.fulfill({ body, contentType: 'image/jpeg' });
        streams++;
        return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.goto(path + '?area=snowriver-mountain-resort-black-river-basin&camera=-90.005589,46.500976,14,0,0&mountain=2d&details=0&status=all');
    const pin = page.getByRole('button', { name: /Black River Basin · top.*Watch webcam/ });
    await pin.hover();
    await expect(page.locator('.ski-camera-preview img')).toHaveJSProperty('naturalWidth', 320);
    expect(streams).toBe(0);
    await pin.click();
    const dialog = page.getByRole('dialog', { name: /cameras/i });
    await expect(dialog.getByRole('status')).toContainText('Showing the latest snapshot');
    await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 320);
    expect(streams).toBeGreaterThan(0);
    await dialog.getByRole('button', { name: 'Show snapshot' }).click();
    await expect(dialog.locator('video')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Show video' }).click();
    await expect(dialog.locator('video')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ski-camera-stage video')).toHaveCount(0);
});

test('skips the live camera when only its caption fits', async ({ page }) => {
    await prepare(page);
    let requests = 0;
    await page.route('https://webcam.whitecapresort.com/**', route => {
        requests++;
        return route.abort();
    });
    await page.goto(path + '?area=whitecap-mountains-resort&mountain=2d&status=all');
    await page.addStyleTag({ content: '.ski-preview .ski-camera-snapshot { min-height: 200vh !important }' });
    await page.getByRole('button', { name: /Whitecap Mountains camera.*Watch webcam/ }).hover();
    const caption = page.locator('.ski-preview[data-text-only] .ski-camera-preview');
    await expect(caption).toBeVisible();
    await expect(caption.locator('img, video')).toHaveCount(0);
    expect(requests).toBe(0);
});

test('opens the Yongpyong resort camera muted after hover and releases its source on exit', async ({ page }) => {
    await prepare(page);
    await page.route('https://live.yongpyong.co.kr/**', route => route.abort());
    await page.goto(path + '?area=mona-yongpyong&camera=128.68163,37.64451,14,0,0&mountain=2d&details=0&status=all');
    const pin = page.getByRole('button', { name: /Base and Red Slope.*Watch webcam/ });
    await expect(pin).toBeVisible();
    await expect(page.locator('.ski-camera-preview video')).toHaveCount(0);
    await pin.hover();
    const preview = page.locator('.ski-camera-preview video');
    await expect(preview).toHaveJSProperty('muted', true);
    await expect(preview).toHaveJSProperty('controls', false);
    await page.mouse.move(2, 2);
    await expect(preview).toHaveCount(0);
});

test('opens the Whitecap resort camera only on hover and selection and disconnects after closing', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const image = 'https://webcam.whitecapresort.com/';
    const body = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#abc' } }).jpeg().toBuffer();
    let requests = 0;
    await page.route(image, route => {
        requests++;
        return route.fulfill({ body, contentType: 'image/jpeg' });
    });
    await page.goto(path + '?area=whitecap-mountains-resort&mountain=2d&status=all');
    const pin = page.getByRole('button', { name: /Whitecap Mountains camera.*Watch webcam/ });
    await expect(pin).toBeVisible({ timeout: 15000 });
    expect(requests).toBe(0);
    await pin.hover();
    const preview = page.locator('.ski-camera-preview img');
    await expect(preview).toHaveJSProperty('naturalWidth', 320);
    await expect(page.locator('.ski-camera-preview')).toContainText('· Live');
    await pin.click();
    const stream = page.locator('#ski-cameras .ski-camera-snapshot img');
    await expect(stream).toHaveJSProperty('naturalWidth', 320);
    await expect(preview).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reconnect' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(stream).toHaveCount(0);
});

test('keeps a resort camera photo visible around the crowded Jackson Hole base', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await prepare(page);
    await serveElevation(page);
    const image = 'https://cams.jacksonhole.com/webcam/SouthHoback.jpg';
    const body = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#abc' } }).jpeg().toBuffer();
    await page.route(image + '**', route => route.fulfill({ body, contentType: 'image/jpeg' }));
    await page.goto(path + '?area=jackson-hole-mountain-resort&mountain=3d&status=all');
    // Allow the terrain project's startup time even when running in default Chromium.
    await expect.poll(() => mapCamera(page)?.pitch, { timeout: 20_000 }).toBe(40);
    const pin = page.getByRole('button', { name: /^Mountain View .*Approximate area.*View snapshot/ });
    await expect(pin).toBeVisible({ timeout: 15000 });
    await pin.hover();
    const photo = page.locator('.ski-camera-preview img');
    await expect(photo).toBeVisible();
    await expect(photo).toHaveJSProperty('naturalWidth', 320);
    await pin.click();
    await expect(page.locator('#ski-cameras .ski-camera-snapshot img')).toHaveJSProperty('naturalWidth', 320);
});

test('previews the Big Bear resort cameras and keeps Snow Valley’s restricted player external', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const player = 'https://camstreamer.com/embed/r7wclUUoi5yQNSU1UOaqLOLBsFoIHq6r9cRj216e';
    await page.route(player, route => route.fulfill({ contentType: 'text/html', body: '<button>Play</button>' }));
    await page.goto(path + '?area=bear-mountain&mountain=2d&status=all');
    const base = page.getByRole('button', { name: /Base Area.*Facing S.*Watch webcam/ });
    await base.hover();
    const preview = page.locator('.ski-camera-preview');
    await expect(preview).toContainText('7,140 ft');
    await expect(preview.locator('iframe')).toHaveCount(0);
    await base.click();
    await expect(page.locator('#ski-cameras iframe')).toHaveAttribute('src', player);
    await page.keyboard.press('Escape');
    await page.goto(path + '?area=snow-valley-mountain-resort&mountain=2d&status=all');
    const pins = page.getByRole('group', { name: 'Resort webcams' });
    await expect(pins.getByRole('link', { name: /^Peak .*Open webcam/ })).toHaveAttribute('href', /webcams\/snow-valley/);
    await expect(pins.getByRole('button', { name: /360.*View panorama/ })).toBeVisible();
});

test('gives the 3D map room on phones and keeps cameras beside the resort name', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await serveElevation(page);
    await page.goto(path + '?area=fernie-alpine-resort&view=results');
    await page.getByRole('button', { name: 'Explore 3D' }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('details') === '0' && url.searchParams.get('mountain') === '3d');
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const features = page.getByLabel('Go to a mountain feature');
    await expect(features).toBeVisible();
    await expect(page.getByRole('button', { name: /^Cameras \(/ })).toBeVisible();
    const shared = page.getByRole('group', { name: 'Resort webcams' });
    for (const name of ['Cedar Bowl', 'Lizard Cam']) {
        await shared.getByRole('button', { name: new RegExp('^' + name) }).click();
        const dialog = page.getByRole('dialog', { name: /Fernie.*cameras/ });
        await expect(dialog.getByRole('heading', { name })).toBeVisible();
        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(dialog).toHaveCount(0);
    }
    await inDialog(page, 'Layers', async dialog => {
        const imagery = dialog.getByLabel('Resort imagery');
        await expect(imagery.locator('option[value="naip"]')).toHaveCount(0);
        await imagery.selectOption('mapterhorn');
    });
    await expect(page.locator('.ski-map-notices')).toContainText('Mapterhorn imagery');
    await features.selectOption('0-0');
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThanOrEqual(14.5);
    const chosen = mapCamera(page);
    await page.getByRole('button', { name: 'Resort details', exact: true }).click();
    await expect(page.locator('#ski-area-details')).toBeVisible();
    await expect.poll(() => mapCamera(page)).toEqual(chosen);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect(page).toHaveURL(url => !url.searchParams.has('mountain') && !url.searchParams.has('details'));
    await expect(page.locator('#ski-area-details')).toBeVisible();
});

test('explores a resort in 3D with aerial detail, adjustable relief and manual orientation', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const requests: URL[] = [];
    for (const endpoint of [usgsTiles, naipEndpoint]) {
        const width = endpoint === usgsTiles ? 256 : 512;
        const body = await sharp({ create: { width, height: width, channels: 3, background: '#697752' } }).jpeg().toBuffer();
        await page.route(endpoint + '**', route => {
            requests.push(new URL(route.request().url()));
            return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/jpeg', body });
        });
    }
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await expect.poll(() => mapCamera(page)?.zoom).toBe(9);
    const previous = mapCamera(page);
    await resort(page, 'Heavenly Mountain Resort').getByRole('button', { name: 'Explore 3D' }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await expect.poll(() => renderer.evaluate(map => map.getTerrain()?.exaggeration)).toBe(1);
    expect(requests).toHaveLength(0);
    const aerial = page.getByRole('button', { name: 'Aerial', exact: true });
    await aerial.click();
    await expect(page.locator('.ski-map-notices')).toContainText('USDA NAIP');
    expect(requests.some(url => url.href.startsWith(usgsTiles))).toBe(true);
    const original = mapCamera(page);
    await inDialog(page, 'Layers', async dialog => {
        await dialog.getByLabel('Vertical exaggeration').selectOption('1.5');
        await dialog.getByLabel('Photo opacity').selectOption('0.5');
    });
    await expect.poll(() => renderer.evaluate(map => map.getTerrain()?.exaggeration)).toBe(1.5);
    await expect(page).toHaveURL(url => url.searchParams.get('photoOpacity') === '0.5' && url.searchParams.get('terrainScale') === '1.5');
    expect(mapCamera(page)).toEqual(original);
    await renderer.evaluate(map => { map.jumpTo({ bearing: 29, pitch: 42 }); });
    const features = page.getByLabel('Go to a mountain feature');
    await features.selectOption({ label: 'Base · California Lodge' });
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThanOrEqual(14.5);
    expect(mapCamera(page)).toMatchObject({ bearing: 29, pitch: 42 });
    const detail = () => requests.find(url => url.href.startsWith(naipEndpoint));
    await expect.poll(() => detail()?.searchParams.get('size')).toBe('512,512');
    expect(detail()?.searchParams.get('bboxSR')).toBe('3857');
    await features.selectOption({ label: 'Sky Express' });
    const clear = page.getByRole('button', { name: 'Close feature details' });
    await expect(clear).toBeVisible();
    const highlighted = () => renderer.evaluate(map => Boolean(map.getLayer('ski-highlighted-line')));
    await expect.poll(highlighted).toBe(true);
    expect(mapCamera(page)).toMatchObject({ bearing: 29, pitch: 42 });
    await clear.click();
    await expect.poll(highlighted).toBe(false);
    await aerial.click();
    await expect(page).toHaveURL(url => !url.searchParams.has('photoOpacity') && !url.searchParams.has('imagery'));
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-naip-detail')))).toBe(false);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => mapCamera(page)).toEqual(previous);
    await expect(page).toHaveURL(url => !url.searchParams.has('terrainScale'));
    await renderer.dispose();
});

test('switches resort imagery and Sentinel-2 capture dates without moving the mountain', { tag: '@ski-terrain' }, async ({ page }) => {
    const { requests, scenes, tiles } = await serveResortImagery(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await resort(page, 'Heavenly Mountain Resort').getByRole('button', { name: 'Show runs and lifts' }).click();
    await expectMountain(page, renderer, 'heavenly', [-119.902416, 38.917384]);
    const original = mapCamera(page);
    const imagery = page.getByLabel('Resort imagery');
    const date = page.locator('.ski-map-notices time');
    const select = (value: string) => inDialog(page, 'Layers', () => imagery.selectOption(value));
    await inDialog(page, 'Layers', async () => {
        await expect(imagery).toHaveValue('terrain');
        expect(requests).toHaveLength(0);
        await imagery.selectOption('esri');
    });
    await expect.poll(() => requests[0]?.searchParams.get('token')).toBe('browser-test-key');
    expect(requests[0].pathname).toMatch(/World_Imagery\/MapServer\/tile\/\d+\/\d+\/\d+$/);
    await expect(page.locator('.ski-map-notices')).toContainText('Powered by Esri');
    await expect(page.locator('.ski-map-notices')).toContainText('© CARTO');
    // One failed tile must not remove all of the useful imagery.
    tiles.failNext = true;
    await select('sentinel-2');
    await expect(date).toHaveText('Dec 16, 2026');
    expect(tiles.failNext).toBe(false);
    await expect(page.locator('.ski-map-notices')).toContainText('Copernicus');
    await expect.poll(() => requests.some(url => url.searchParams.get('item') === scenes[1].id)).toBe(true);
    await inDialog(page, 'Layers', dialog => dialog.getByLabel('Capture date').selectOption(scenes[0].id));
    await expect(page).toHaveURL(url => url.searchParams.get('capture') === scenes[0].id);
    await expect(date).toHaveText('Feb 4, 2026');
    await expect.poll(() => requests.some(url => url.searchParams.get('item') === scenes[0].id)).toBe(true);
    expect(mapCamera(page)).toEqual(original);
    await page.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => renderer.evaluate(map => map.getTerrain()?.source)).toBe('ski-surface-dem');
    await expect(date).toHaveText('Feb 4, 2026');
    await expect(page.locator('.ski-mountain-labels')).toContainText('Sky Express');
    expect(requests.filter(url => url.pathname.endsWith('/search'))).toHaveLength(1);
    await select('terrain');
    await expect(page).toHaveURL(url => !url.searchParams.has('imagery') && !url.searchParams.has('capture'));
    await expect(date).toHaveCount(0);
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-resort-imagery')))).toBe(false);
    tiles.status = 503;
    await select('esri');
    await expect(page.getByText('Image tiles unavailable.', { exact: false })).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    expect(await renderer.evaluate(map => Boolean(map.getLayer('ski-mountain-elevation')))).toBe(true);
    tiles.status = 200;
    await page.getByRole('button', { name: 'Retry imagery' }).click();
    await expect(page.locator('.ski-map-notices')).toContainText('Powered by Esri');
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect(page).toHaveURL(url => !url.searchParams.has('imagery'));
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-resort-imagery')))).toBe(false);
    await inDialog(page, 'Layers', () => expect(imagery).toHaveCount(0));
    await renderer.dispose();
});

test('shares a selected capture and shows its date only where the image loads', { tag: '@ski-terrain' }, async ({ page }) => {
    const { scenes, tiles } = await serveResortImagery(page);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: undefined });
    });
    await page.goto(`${path}?view=map&status=all&area=heavenly&mountain=2d&imagery=sentinel-2`);
    const date = page.locator('.ski-map-notices time');
    await expect(date).toHaveText('Dec 16, 2026');
    await inDialog(page, 'Layers', dialog => dialog.getByLabel('Capture date').selectOption(scenes[0].id));
    await expect(date).toHaveText('Feb 4, 2026');
    await page.getByRole('button', { name: 'Share current view' }).click();
    const link = new URL(await page.getByRole('textbox', { name: 'Copy this link' }).inputValue());
    expect(link.searchParams.get('capture')).toBe(scenes[0].id);
    await page.goto(link.href);
    await expect(date).toHaveText('Feb 4, 2026');
    link.searchParams.set('camera', '-122.9,40.1,12,0,0');
    await page.goto(link.href);
    await expect(page.getByText('Outside the selected image.')).toBeVisible();
    await expect(date).toHaveCount(0);
    tiles.status = 404;
    link.searchParams.delete('camera');
    await page.goto(link.href);
    await expect(page.getByText('Image tiles unavailable.')).toBeVisible();
    await expect(date).toHaveCount(0);
    tiles.status = 200;
    await page.getByRole('button', { name: 'Retry imagery' }).click();
    await expect(date).toHaveText('Feb 4, 2026');
});

test('frames Heavenly overhead, renders the terrain surface in 3D and returns to the browsing layers', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await expect.poll(() => mapCamera(page)?.zoom).toBe(9);
    const original = mapCamera(page);
    await resort(page, 'Heavenly Mountain Resort').getByRole('button', { name: 'Show runs and lifts' }).click();
    await expectMountain(page, renderer, 'heavenly', [-119.902416, 38.917384]);
    const labels = page.locator('.ski-mountain-labels');
    for (const name of ['Monument Peak', 'Sky Express', 'California Lodge', 'Village Gondola']) {
        await expect(labels.locator('text').filter({ hasText: name })).toBeVisible();
    }
    await expect.poll(() => evaluatedPaint(renderer, 'ski-mountain-elevation', 'color-relief-opacity')).toBe(1);
    await page.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => renderer.evaluate(map => map.getTerrain()?.source)).toBe('ski-surface-dem');
    await expect.poll(() => renderer.evaluate(map => map.getCenterElevation())).toBeCloseTo(2304, 0);
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.getByRole('button', { name: '2D' }).click();
    await expectMountain(page, renderer, 'heavenly', [-119.902416, 38.917384]);
    await page.getByRole('button', { name: 'North up' }).click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(0);
    await page.getByRole('button', { name: 'Refit mountain' }).click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await setLayer(page, 'Mountain peaks', false);
    await expect(labels.locator('[data-landmark="peak"]')).toHaveCount(0);
    await page.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => mapCamera(page)).toEqual(original);
    await expect(labels).toHaveCount(0);
    expect(await renderer.evaluate(map => [map.getTerrain(), map.getProjection(), Boolean(map.getLayer('ski-mountain-elevation'))]))
        .toEqual([null, skiBrowseProjection, false]);
    await renderer.dispose();
});

function heavenlyReport(at: string, skyStatus: 'open' | 'scheduled' = 'open'): ResortReport {
    return {
        areaId: 'heavenly', status: 'limited', reportedAt: at, retrievedAt: at,
        source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
        terrain: { items: [
            { id: '1', name: 'Sky', kind: 'lift', status: skyStatus, updatedAt: at },
            { id: '2', name: 'Canyon Express', kind: 'lift', status: 'closed', updatedAt: at },
            { id: '3', name: 'Tamarack Express', kind: 'lift', status: 'on-hold', updatedAt: at },
            { id: '4', name: 'Ridge Run', kind: 'trail', status: 'closed', updatedAt: at },
            { id: '5', name: 'California Trail', kind: 'trail', status: 'open', updatedAt: at },
            { id: '6', name: "Maggie's", kind: 'trail', status: 'open', updatedAt: at },
        ] },
    };
}

async function expectMountainMotion(page: Page) {
    const motion = page.locator('canvas.ski-mountain-motion');
    const positions = () => motion.evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        let chair = 0, skier = 0;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 180) continue;
            if (data[i] > 215 && data[i + 1] > 160 && data[i + 2] < 145) chair += i;
            if (data[i] < 120 && (data[i + 1] > 200 || data[i + 2] > 210)) skier += i;
        }
        return { chair, skier };
    });
    await expect.poll(async () => {
        const first = await positions();
        if (!first.chair || !first.skier) return false;
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const next = await positions();
        return !!next.chair && !!next.skier && first.chair !== next.chair && first.skier !== next.skier;
    }).toBe(true);
}

test('previews motion and tilts in place on the All resorts map without selecting an area', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    const modes = page.getByRole('group', { name: 'Mountain view' });
    const motion = page.locator('.ski-mountain-motion');
    const center: [number, number] = [-119.906, 38.933];
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 10.5 }); }, center);
    await expect(modes).toHaveCount(0);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 12.5, bearing: 15 }); });
    await expect(modes.getByRole('button', { name: '2D', pressed: true })).toBeVisible();
    await expect(motion).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.getByText(/Illustrative motion/)).toBeVisible();
    await expect(page.locator('.ski-mountain-note')).toContainText('Heavenly Mountain Resort');
    await expectMountainMotion(page);
    const camera = { center, zoom: 12.5, bearing: 15, pitch: 0 };
    expect(mapCamera(page)).toEqual(camera);
    await modes.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => mapCamera(page)).toEqual({ ...camera, pitch: 40 });
    await expect.poll(() => renderer.evaluate(map => map.getTerrain()?.source)).toBe('ski-surface-dem');
    await expect(page.locator('[data-landmark="lift"]')).toContainText('LIFT TOP');
    await expect(page.locator('[data-landmark="base"]').first()).toBeVisible();
    await expectMountainMotion(page);
    await expect(page.getByRole('button', { name: 'Fit results' })).toBeVisible();
    await expect(page).toHaveURL(url => !url.searchParams.has('area') && !url.searchParams.has('mountain'));
    await setLayer(page, 'Animate lifts and runs', false);
    await expect(motion).toHaveCount(0);
    await setLayer(page, 'Animate lifts and runs', true);
    await expect(motion).toBeVisible();
    await renderer.evaluate(map => { map.easeTo({ zoom: 10.25, duration: 250 }); });
    await expect.poll(() => mapCamera(page)?.pitch).toBeCloseTo(20, 0);
    await expect.poll(() => evaluatedPaint(renderer, 'ski-mountain-elevation', 'color-relief-opacity')).toBeCloseTo(0.5, 1);
    await expect(motion).toHaveCount(0);
    // Wheel input ends by releasing MapLibre's terrain elevation lock. That
    // last camera update must retain the pitch from the gesture.
    await page.locator('canvas.maplibregl-canvas').hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(() => mapCamera(page)?.pitch).toBeLessThan(20);
    await renderer.evaluate(map => { map.easeTo({ zoom: 9, duration: 250 }); });
    await expect.poll(() => mapCamera(page)?.pitch).toBe(0);
    await expect.poll(() => renderer.evaluate(map => map.getTerrain())).toBeNull();
    // Software rendering can skip every intermediate frame. Hold MapLibre at
    // the midpoint of a real zoom while React attaches the terrain source.
    const clock = await page.evaluateHandle(async modulePath => {
        const { now, setNow, restoreNow } = await import(modulePath) as typeof import('maplibre-gl');
        return { now, setNow, restoreNow };
    }, mapModule);
    try {
        const zoom = { clock, duration: 1200 };
        await renderer.evaluate((map, { clock, duration }) => {
            const start = clock.now();
            clock.setNow(start);
            map.easeTo({ zoom: 12.5, duration, easing: t => t });
            clock.setNow(start + duration / 2);
        }, zoom);
        await expect.poll(() => renderer.evaluate(map => ({
            zooming: map.isZooming(),
            zoom: map.getZoom(),
            tilting: map.getPitch() > 0 && map.getPitch() < 40,
            terrain: map.getTerrain()?.source,
        }))).toEqual({ zooming: true, zoom: expect.closeTo(10.75, 10), tilting: true, terrain: 'ski-surface-dem' });
        await renderer.evaluate(async (map, { clock, duration }) => {
            const end = map.once('moveend');
            clock.setNow(clock.now() + duration / 2);
            await end;
        }, zoom);
    } finally {
        await clock.evaluate(time => time.restoreNow());
        await clock.dispose();
    }
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 12.5, pitch: 40 });
    await expect(motion).toBeVisible();
    await modes.getByRole('button', { name: '2D' }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(0);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.99, 39.1] }); });
    await expect(motion).toHaveCount(0);
    await expect(modes).toHaveCount(0);
    await renderer.dispose();
});

test('keeps a 2D preview flat with keyboard input and restores the pitched surface through browser history', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.906, 38.933], zoom: 12.5 }); });
    const modes = page.getByRole('group', { name: 'Mountain view' });
    const overhead = modes.getByRole('button', { name: '2D', pressed: true });
    const terrain = () => renderer.evaluate(map => map.getTerrain()?.source);
    await expect(overhead).toBeVisible();
    const canvas = page.locator('canvas.maplibregl-canvas');
    await canvas.press('Shift+ArrowUp');
    await canvas.press('+');
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThan(12.5);
    expect(mapCamera(page)?.pitch).toBe(0);
    await modes.getByRole('button', { name: '3D' }).click();
    await expect.poll(terrain).toBe('ski-surface-dem');
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await setLayer(page, 'Mountain peaks', false);
    await modes.getByRole('button', { name: '2D' }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(0);
    await page.goBack();
    await expect(modes.getByRole('button', { name: '3D', pressed: true })).toBeVisible();
    await expect.poll(terrain).toBe('ski-surface-dem');
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.goForward();
    await expect(overhead).toBeVisible();
    await expect.poll(terrain).toBeUndefined();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(0);
    await renderer.dispose();
});

test('restores a shared preview partway through the 3D zoom transition', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    await page.goto(`${path}?status=all&camera=-119.906,38.933,10.25,15,20`);
    await expect(page.getByRole('button', { name: '3D', pressed: true })).toBeVisible();
    expect(mapCamera(page)?.pitch).toBe(20);
    await page.locator('canvas.maplibregl-canvas').press('+');
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect(page).toHaveURL(url => !url.searchParams.has('area') && !url.searchParams.has('mountain'));
});

test('retries an unavailable preview without opening its details or changing the camera', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    await page.route('**/ski-mountains-*/heavenly.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(`${path}?status=all&camera=-119.906,38.933,12.5,0,40`);
    const retry = page.getByRole('button', { name: 'Retry mountain' });
    await expect(retry).toBeVisible();
    const camera = mapCamera(page);
    await retry.click();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect(retry).toHaveCount(0);
    expect(mapCamera(page)).toEqual(camera);
    await inDialog(page, 'Layers', async dialog => {
        await expect(dialog.getByLabel('Map markers')).toBeVisible();
        await expect(dialog.getByRole('region', { name: 'Mountain landmarks' })).toContainText('Sky Express');
    });
});

test('loads the complete report on a close zoom and clears the resort status when panning away', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await serveElevation(page);
    const now = '2026-12-17T18:00:00Z';
    await page.clock.setFixedTime(new Date(now));
    const report = heavenlyReport(now);
    const full = await serveReports(page, now, [report], [{ ...report, terrain: { items: report.terrain!.items.filter(item => item.kind === 'lift') } }]);
    const renderer = await captureMap(page);
    let release = () => {};
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route(full, async route => { await waiting; await route.fallback(); });
    const requested = page.waitForRequest(full);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.906, 38.933], zoom: 12.25 }); });
    const colors = () => renderer.evaluate(map => JSON.stringify(['ski-resort-lifts', 'ski-resort-runs'].map(id =>
        map.getLayer(id) && map.getPaintProperty(id, 'line-color'))));
    try {
        await requested;
        await expect.poll(colors).toContain('Canyon Express');
        expect(await colors()).not.toContain('Ridge Run');
        await expect(page.getByText(/Moving means open/)).toBeVisible();
        await expect(page.getByText(/Illustrative motion/)).toHaveCount(0);
    } finally {
        release();
    }
    await expect.poll(colors).toContain('Ridge Run');
    const key = page.getByRole('group', { name: 'Reported lift and run status' });
    await expect(key).toContainText('Moving means open');
    await expect(key).toContainText('Closed');
    await expect(page.getByText(/Illustrative motion/)).toHaveCount(0);
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.99, 39.1] }); });
    await expect(key).toHaveCount(0);
    await expect.poll(colors).not.toContain('Ridge Run');
    await expect.poll(colors).not.toContain('Canyon Express');
    await renderer.dispose();
});

test('updates the preview while an unrelated snow tile is still pending', async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.906, 38.933], zoom: 12.25 }); });
    const modes = page.getByRole('group', { name: 'Mountain view' });
    await expect(modes).toBeVisible();
    let release = () => {};
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route(`${snowDepthTileEndpoint}**`, async route => {
        await waiting;
        await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body: tile });
    });
    try {
        const requested = page.waitForRequest(`${snowDepthTileEndpoint}**`);
        await setLayer(page, 'Snow depth', true);
        await requested;
        await renderer.evaluate(map => { map.jumpTo({ center: [-119.99, 39.1] }); });
        await expect(modes).toHaveCount(0);
        expect(await renderer.evaluate(map => map.isSourceLoaded('ski-snow-depth-tiles'))).toBe(false);
    } finally {
        release();
        await renderer.dispose();
    }
});

test('asks for a closer zoom when all visible routes are too short to animate', async ({ page }) => {
    test.skip(!hasTerrain, 'The small terrain fixture does not contain Whaleback');
    await prepare(page);
    await serveElevation(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`${path}?status=all&camera=-72.181083,43.601602,11,0,0`);
    await expect(page.getByText('Zoom in to see motion')).toBeVisible();
    await expect(page.getByText(/Illustrative motion/)).toHaveCount(0);
    await page.locator('canvas.maplibregl-canvas').press('+');
    await expect(page.getByText(/Illustrative motion/)).toBeVisible();
    await expect(page.getByText('Zoom in to see motion')).toHaveCount(0);
});

test('zooms away from a fitted 3D mountain to the surrounding map without restoring the old camera', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    const center: [number, number] = [-119.95, 38.96];
    await renderer.evaluate(map => { map.easeTo({ zoom: 10.25, duration: 200 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 10.25, bearing: 80, pitch: 20 });
    await expect.poll(() => evaluatedPaint(renderer, 'ski-mountain-elevation', 'color-relief-opacity')).toBeCloseTo(0.5, 1);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 11.5 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 11.5, bearing: 160, pitch: 40 });
    // A turn toward north should leave the point under the wheel in place.
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10.75 }); });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(10.75);
    const pivot = await renderer.evaluate(map => {
        const { clientWidth, clientHeight } = map.getContainer();
        const x = Math.floor(clientWidth / 2) + 90, y = Math.floor(clientHeight / 2) - 40;
        return { x, y, point: map.unproject([x, y]).toArray() };
    });
    await page.locator('canvas.maplibregl-canvas').hover({ position: { x: pivot.x, y: pivot.y } });
    await page.mouse.wheel(0, 300);
    await expect.poll(() => mapCamera(page)?.zoom).toBeLessThan(10.7);
    const drift = await renderer.evaluate((map, { point, x, y }) => {
        const projected = map.project(point);
        return Math.hypot(projected.x - x, projected.y - y);
    }, pivot);
    expect(drift).toBeLessThan(3);
    await renderer.evaluate((map, center) => { map.jumpTo({ zoom: 8.75, center }); }, center);
    await expect(page).toHaveURL(url => url.searchParams.get('area') === 'heavenly' && !url.searchParams.has('mountain'));
    await expect.poll(() => mapCamera(page)).toEqual({ center, zoom: 8.75, bearing: 0, pitch: 0 });
    await expect(page.getByRole('button', { name: 'Fit results' })).toBeVisible();
    await expect(page.locator('.ski-mountain-labels')).toHaveCount(0);
    await page.getByRole('button', { name: /Show nearby resorts/ }).click();
    await expect(page.getByRole('searchbox', { name: 'Search areas' })).toHaveValue('');
    await expect.poll(() => mapCamera(page)).toEqual({ center, zoom: 8.75, bearing: 0, pitch: 0 });
    await expect(page.getByRole('button', { name: 'Resort details' })).toBeVisible();
    await renderer.dispose();
});

test('keeps manual camera angles through zooms and lets Refit resume the automatic exit', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    await page.getByRole('slider', { name: 'Rotation' }).press('Home');
    await page.getByRole('slider', { name: 'Rotation' }).press('ArrowRight');
    await expect.poll(() => mapCamera(page)?.bearing).toBe(-179);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10.25 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ bearing: -179, pitch: 20 });
    await page.getByRole('slider', { name: 'Tilt' }).press('ArrowLeft');
    await expect.poll(() => mapCamera(page)?.pitch).toBe(19);
    await page.keyboard.press('Escape');
    await renderer.evaluate(map => { map.jumpTo({ zoom: 11.5 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 11.5, bearing: -179, pitch: 19 });
    const canvas = page.locator('canvas.maplibregl-canvas');
    await canvas.press('Shift+ArrowRight');
    await expect.poll(() => mapCamera(page)?.bearing).not.toBe(-179);
    await canvas.press('Shift+ArrowUp');
    await expect.poll(() => mapCamera(page)?.pitch).toBeGreaterThan(19);
    const manual = mapCamera(page)!;
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 10, bearing: manual.bearing, pitch: manual.pitch });
    await page.getByRole('button', { name: 'Refit mountain' }).click();
    await expect.poll(() => mapCamera(page)).toMatchObject({ bearing: 160, pitch: 40 });
    await renderer.evaluate(map => { map.jumpTo({ zoom: 9 }); });
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 9, bearing: 0, pitch: 0 });
    await renderer.dispose();
});

test('animates chairs and rated runs in 2D and 3D with motion and layer controls', { tag: '@ski-terrain' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const now = '2026-12-17T18:00:00Z';
    await page.clock.setFixedTime(new Date(now));
    await serveReports(page, now, [heavenlyReport(now)]);
    const mountainRequests: string[] = [];
    page.on('request', request => {
        const url = new URL(request.url());
        if (request.resourceType() === 'fetch' && url.pathname.includes('ski-mountains-')) mountainRequests.push(url.pathname);
    });
    await serveElevation(page);
    await page.goto(`${path}?status=all&area=heavenly&mountain=2d`);
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    expect(mountainRequests).toEqual([expect.stringMatching(/\/heavenly\.json$/)]);
    const motion = page.locator('canvas.ski-mountain-motion');
    await expect(motion).toHaveCount(0);
    const key = page.getByRole('group', { name: 'Reported lift and run status' });
    await expect(key).toHaveText('Closed');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(key).toContainText('Moving means open');
    for (const mode of ['2D', '3D']) {
        if (mode === '3D') {
            await page.getByRole('button', { name: '3D' }).click();
            await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
        }
        await expectMountainMotion(page);
    }
    await setLayer(page, 'Animate open lifts and runs', false);
    await expect(motion).toHaveCount(0);
    await expect(key).toHaveText('Closed');
    await setLayer(page, 'Animate open lifts and runs', true);
    await expect(motion).toBeVisible();
    await setLayer(page, 'Ski terrain', false);
    await expect(motion).toHaveCount(0);
    await expect(key).toHaveCount(0);
    await setLayer(page, 'Ski terrain', true);
    await expect(motion).toBeVisible();
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect(motion).toHaveCount(0);
});

async function previewHeavenly(page: Page, report: ResortReport) {
    await prepare(page);
    await serveElevation(page);
    const now = report.retrievedAt;
    await page.clock.setFixedTime(new Date(now));
    await serveReports(page, now, [report]);
    const renderer = await captureMap(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.906, 38.933], zoom: 12.5 }); });
    return renderer;
}

test('illustrates scheduled Heavenly chairs before opening while closed lifts stay gray', async ({ page }) => {
    const now = '2026-12-17T16:00:00Z';
    const report = heavenlyReport(now, 'scheduled');
    report.lifts = { open: 0, total: 3 };
    const renderer = await previewHeavenly(page, report);
    const key = page.getByRole('group', { name: 'Lift and run motion' });
    await expect(key).toContainText('Illustrative motion');
    await expect(key).toContainText('Closed');
    const colors = await renderer.evaluate(map => JSON.stringify(map.getPaintProperty('ski-resort-lifts', 'line-color')));
    expect(colors).toContain('Canyon Express');
    expect(colors).not.toMatch(/Sky Express|Tamarack Express/);
    await expectMountainMotion(page);
    await renderer.dispose();
});

test('illustrates undated Heavenly openings and retains gray closures only in All resorts', async ({ page }) => {
    const now = '2026-12-17T18:00:00Z';
    const report = heavenlyReport(now);
    report.terrain!.source = { ...report.source, url: 'https://example.test/terrain' };
    for (const item of report.terrain!.items) delete item.updatedAt;
    const renderer = await previewHeavenly(page, report);
    const colors = () => renderer.evaluate(map => ['ski-resort-lifts', 'ski-resort-runs'].map(id =>
        JSON.stringify(map.getPaintProperty(id, 'line-color'))));
    const key = page.getByRole('group', { name: 'Lift and run motion' });
    await expect(key).toContainText('Illustrative motion');
    await expect(key).toContainText('Last reported closed');
    await expect.poll(colors).toEqual([expect.stringContaining('Canyon Express'), expect.stringContaining('Ridge Run')]);
    await expectMountainMotion(page);
    await setLayer(page, 'Animate lifts and runs', false);
    await expect(page.locator('.ski-mountain-motion')).toHaveCount(0);
    await expect(page.locator('.ski-mountain-key')).toHaveText('Last reported closed');
    await setLayer(page, 'Animate lifts and runs', true);
    await expect(key).toContainText('Illustrative motion');
    await page.getByRole('button', { name: 'Ski today', exact: true }).click();
    await expect(page.locator('.ski-mountain-motion')).toHaveCount(0);
    await expect(page.locator('.ski-mountain-key')).toHaveCount(0);
    await renderer.dispose();
});

test('keeps last reported closures gray as lift and run observations expire in All resorts', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const now = '2026-12-17T18:00:00Z';
    await page.clock.install({ time: new Date(now) });
    await serveReports(page, now, [heavenlyReport(now)]);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await resort(page, 'Heavenly Mountain Resort').getByRole('button', { name: 'Show runs and lifts' }).click();
    await expectMountain(page, renderer, 'heavenly', [-119.902416, 38.917384]);
    const colors = () => renderer.evaluate(map => ['ski-resort-lifts', 'ski-resort-runs', 'ski-mountain-overview'].map(id =>
        JSON.stringify(map.getPaintProperty(id, 'line-color'))));
    await expect.poll(colors).toEqual([expect.stringContaining('Canyon Express'), expect.stringContaining('Ridge Run'),
        expect.stringContaining('Canyon Express')]);
    expect((await colors()).join()).not.toMatch(/Tamarack Express|Sky Express|California Trail/);
    await expect(page.locator('.ski-mountain-labels path[stroke="#9da7b0"]')).toHaveCount(1);
    const camera = mapCamera(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.ski-mountain-motion')).toBeVisible();
    await page.clock.fastForward(61 * 60_000);
    await expect(page.getByText(/Illustrative motion/)).toBeVisible();
    await expect.poll(colors).toEqual([expect.stringContaining('Canyon Express'), expect.stringContaining('Ridge Run'),
        expect.stringContaining('Canyon Express')]);
    await expect(page.locator('.ski-mountain-motion')).toBeVisible();
    await page.clock.fastForward(14 * 60 * 60_000);
    await expect.poll(async () => (await colors()).join()).toContain('Ridge Run');
    await expect(page.getByText(/Illustrative motion/)).toBeVisible();
    await expect(page.getByRole('group', { name: 'Reported lift and run status' })).toHaveCount(0);
    expect(mapCamera(page)).toEqual(camera);
    await page.getByRole('button', { name: 'Ski today', exact: true }).click();
    await expect(page.locator('.ski-mountain-motion')).toHaveCount(0);
    await renderer.dispose();
});

test('shows the lift report when selecting a line in the mountain overview', async ({ page }) => {
    await prepare(page);
    const now = '2026-12-17T18:00:00Z';
    await page.clock.install({ time: new Date(now) });
    await serveReports(page, now, [heavenlyReport(now)]);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10.75 }); });
    await expect.poll(() => renderer.evaluate(map => map.isSourceLoaded('ski-mountain-overview'))).toBe(true);
    await expect(page.getByRole('group', { name: 'Reported lift and run status' })).toContainText('Closed');
    const position = await renderer.evaluate(map => {
        const lift = map.queryRenderedFeatures({ layers: ['ski-mountain-overview'] })
            .find(feature => feature.properties.name === 'Sky Express');
        if (lift?.geometry.type !== 'LineString') throw new Error('Sky Express missing from overview');
        const [start, end] = lift.geometry.coordinates;
        const { x, y } = map.project([(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]);
        return { x, y };
    });
    // Dispatch real pointer input. The lift is inside the padding of the Sky Deck button.
    const canvas = page.locator('canvas.maplibregl-canvas');
    const box = (await canvas.boundingBox())!;
    const selectLine = () => page.mouse.click(box.x + position.x, box.y + position.y);
    const report = page.getByRole('region', { name: 'Selected map feature' });
    const skyDeck = page.getByRole('button', { name: 'Sky Deck', exact: true });
    await expect(skyDeck).toBeVisible();
    // A mouse drag can finish inside the button and still generate a native click.
    const deck = (await skyDeck.boundingBox())!;
    const y = deck.y + deck.height / 2;
    await page.mouse.move(deck.x + deck.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(deck.x + deck.width / 2 + 9, y, { steps: 3 });
    await page.mouse.up();
    await expect(page.getByRole('region', { name: 'Selected resort place' })).toHaveCount(0);
    await expect(report).toHaveCount(0);
    await selectLine();
    await expect(report.getByRole('heading', { name: 'Sky Express' })).toBeFocused();
    await expect(report).toContainText('4-seat chair');
    await expect(report).toContainText('Open');
    await expect(report).toContainText(/Test operator · Dec 17, 2026(?:,| at) 10:00 AM/);
    await page.mouse.move(100, 350);
    await expect(report).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('Escape');
    await expect(report).toBeHidden();
    await expect(canvas).toBeFocused();
    await expect(page).toHaveURL(/mountain=2d/);
    await setLayer(page, 'Resort places', false);
    await selectLine();
    await expect(report).toContainText('Sky Express');
    await renderer.evaluate(map => map.panBy([30, 20], { duration: 0 }));
    await expect(report).toContainText('Test operator');
    await report.getByRole('button', { name: 'Close feature details' }).click();
    const menu = page.getByLabel('Go to a mountain feature');
    await menu.selectOption({ label: 'Sky Express' });
    await expect(report).toContainText('Test operator');
    await expect(report.getByRole('link', { name: /Official conditions/ })).toHaveAttribute('href', 'https://example.test/conditions');
    const camera = await renderer.evaluate(map => [map.getCenter().toArray(), map.getZoom(), map.getBearing(), map.getPitch()]);
    await page.clock.fastForward(61 * 60_000);
    await expect(report).toContainText('Last reported open');
    expect(await renderer.evaluate(map => [map.getCenter().toArray(), map.getZoom(), map.getBearing(), map.getPitch()])).toEqual(camera);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await renderer.dispose();
});

test('offers both crossing features, holds the selection while previewing another and closes one level at a time', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Heavenly');
    await result(page, 'Heavenly Mountain Resort').click();
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await renderer.evaluate(map => { map.jumpTo({ zoom: 10.75 }); });
    await expect.poll(() => renderer.evaluate(map => map.isSourceLoaded('ski-mountain-overview'))).toBe(true);
    // Two controlled tracks away from the real pins, projected and picked by the renderer.
    await renderer.evaluate(map => {
        const source = map.getSource<GeoJSONSource>('ski-mountain-overview')!;
        source.setData({ type: 'FeatureCollection', features: [
            { type: 'Feature', id: 1, properties: { name: 'West Chair', liftType: 'chair_lift' },
                geometry: { type: 'LineString', coordinates: [[100, 240], [360, 240]].map(([x, y]) => map.unproject([x, y]).toArray()) } },
            { type: 'Feature', id: 2, properties: { name: 'South Ridge', use: 'downhill', difficulty: 'easy' },
                geometry: { type: 'LineString', coordinates: [[230, 106], [230, 386]].map(([x, y]) => map.unproject([x, y]).toArray()) } },
        ] });
    });
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures([[228, 238], [232, 242]],
        { layers: ['ski-mountain-overview'] }).map(hit => hit.properties.name))).toContain('West Chair');
    const canvas = page.locator('canvas.maplibregl-canvas');
    await canvas.click({ position: { x: 230, y: 240 } });
    const chooser = page.getByRole('region', { name: 'Overlapping map features' });
    await expect(chooser.getByRole('button', { name: 'South Ridge · Run' })).toBeVisible();
    await chooser.getByRole('button', { name: 'West Chair · Lift' }).click();
    const card = page.getByRole('region', { name: 'Selected map feature' });
    await expect(card).toContainText('Status unknown');
    await canvas.hover({ position: { x: 230, y: 350 } });
    const preview = page.locator('.ski-area-popup-hover');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('South Ridge · Ski run · easy');
    await expect(card).toContainText('West Chair');
    await page.keyboard.press('Escape');
    await expect(preview).toBeHidden();
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(page).toHaveURL(/mountain=2d/);
    await renderer.dispose();
});

for (const touch of [false, true]) {
    test.describe(touch ? 'Touch terrain selection' : 'Desktop terrain selection', () => {
        test.use({ hasTouch: touch, isMobile: touch, viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 } });

        test('selects a lift and a split run by archive ID', { tag: '@ski-webkit' }, async ({ page }) => {
            await prepare(page);
            const now = '2026-12-17T18:00:00Z';
            await page.clock.setFixedTime(new Date(now));
            await serveReports(page, now, [heavenlyReport(now)]);
            const renderer = await captureMap(page);
            const canvas = page.locator('canvas.maplibregl-canvas');
            const card = page.getByRole('region', { name: 'Selected map feature' });
            const preview = page.locator('.ski-area-popup-hover');
            const activate = (locator: Locator) => touch ? locator.tap() : locator.click();
            async function atZoom(zoom: number) {
                // Keep both targets in view so two taps cannot become a double-tap at the map center.
                await renderer.evaluate((map, zoom) => { map.jumpTo({ center: [-119.918339, 38.925587], zoom, bearing: 0, pitch: 0 }); }, zoom);
                await expect.poll(() => renderer.evaluate(map => map.loaded() && !!map.getLayer('ski-resort-lifts')
                    && map.isSourceLoaded('ski-resort-terrain'))).toBe(true);
                return renderer.evaluate(map => {
                    function target(name: string, layer: string, point: [number, number]) {
                        const { x, y } = map.project(point);
                        const hit = map.queryRenderedFeatures([x, y], { layers: [layer] }).find(feature => feature.properties.name === name);
                        if (!hit) throw new Error('Missing rendered terrain for ' + name);
                        return { name, position: { x, y }, id: hit.id, sourceId: hit.properties.sourceId as string };
                    }
                    return {
                        lift: target('Sky Express', 'ski-resort-lifts', [-119.914608, 38.922915]),
                        run: target("Maggie's", 'ski-resort-runs', [-119.922069, 38.928259]),
                    };
                });
            }

            async function select({ name, position }: { name: string; position: { x: number; y: number } }) {
                if (touch) {
                    await canvas.tap({ position });
                    await expect(preview).toBeHidden();
                } else {
                    await canvas.hover({ position });
                    await expect(preview).toContainText(name);
                    await canvas.click({ position });
                }
                await expect(card.getByRole('heading', { name, exact: true })).toBeVisible();
                await expect(card).toContainText('Test operator');
                await expect(card).toContainText('Open');
                await expect(card).toBeInViewport({ ratio: 0.99 });
            }

            const { lift, run } = await atZoom(13.05);
            expect(lift.sourceId).toMatch(/^lifts_linestring:.+/);
            expect(run.sourceId).toMatch(/^runs_linestring:.+/);
            expect(lift.id).toBe(lift.sourceId);
            expect(run.id).toBe(run.sourceId);
            await select(lift);
            await activate(card.getByRole('button', { name: 'Close feature details' }));
            await expect(card).toBeHidden();

            // Two easy downhill runs at Heavenly share this name. One crosses tile boundaries.
            await select(run);
            const paths = await renderer.evaluate(async (map, id) => {
                const runs = map.querySourceFeatures('ski-resort-terrain', { sourceLayer: 'runs' })
                    .filter(({ properties: p }) => p.name === "Maggie's" && p.use === 'downhill' && p.difficulty === 'easy');
                const parts = runs.filter(feature => feature.properties.sourceId === id);
                const expected = parts.flatMap(({ geometry }) => geometry.type === 'LineString' ? [geometry.coordinates]
                    : geometry.type === 'MultiLineString' ? geometry.coordinates : []);
                const selected = await map.getSource<GeoJSONSource>('ski-highlighted-line')?.getData();
                if (selected?.type !== 'Feature' || selected.geometry?.type !== 'MultiLineString') throw new Error('Missing run highlight');
                return { ids: new Set(runs.map(feature => feature.properties.sourceId)).size, fragments: parts.length,
                    expected: expected.map(path => JSON.stringify(path)).sort(),
                    actual: selected.geometry.coordinates.map(path => JSON.stringify(path)).sort() };
            }, run.sourceId);
            expect(paths.ids).toBeGreaterThan(1);
            expect(paths.fragments).toBeGreaterThan(1);
            expect(paths.actual).toEqual(paths.expected);
            const closer = await atZoom(14.05);
            expect(closer.lift.id).toBe(lift.id);
            expect(closer.run.id).toBe(run.id);
            await activate(card.getByRole('button', { name: 'Show run' }));
            await expect(card).toContainText("Maggie's");
            await activate(card.getByRole('button', { name: 'Close feature details' }));
            await expect.poll(() => renderer.evaluate(map => !!map.getSource('ski-highlighted-line'))).toBe(false);
            await renderer.dispose();
        });
    });
}

test.describe('touch lift inspection', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
    for (const [width, height] of [[320, 568], [844, 390]]) {
        test(`keeps Go to and the selected report reachable at ${width} × ${height}`, { tag: '@ski-webkit' }, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await prepare(page);
            const now = '2026-12-17T18:00:00Z';
            await page.clock.setFixedTime(new Date(now));
            await serveReports(page, now, [heavenlyReport(now)]);
            await page.goto(path + '?status=all&area=heavenly&mountain=2d');
            await expectMapReady(page);
            const menu = page.getByLabel('Go to a mountain feature');
            await expect(menu).toBeInViewport();
            await menu.selectOption({ label: 'Sky Express' });
            const card = page.getByRole('region', { name: 'Selected map feature' });
            await expect(card).toContainText('Test operator');
            await expect(card.getByRole('link', { name: /Official conditions/ })).toBeInViewport({ ratio: 0.99 });
            expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
            await card.getByRole('button', { name: 'Close feature details' }).tap();
            await expect(menu).toBeFocused();
            await expect(page).toHaveURL(/mountain=2d/);
        });
    }

    test('keeps a lift readable and both Sky Deck and Sky Express reachable', { tag: '@ski-webkit' }, async ({ page }) => {
        await prepare(page);
        const now = '2026-12-17T18:00:00Z';
        await page.clock.setFixedTime(new Date(now));
        await serveReports(page, now, [heavenlyReport(now)]);
        await page.goto(path + '?status=all&area=heavenly&mountain=2d&camera=-119.909693,38.937452,10.75,148.15,0');
        await expectMapReady(page);
        const place = page.getByRole('button', { name: 'Sky Deck', exact: true });
        await expect(place).toBeVisible();
        const box = (await place.boundingBox())!;
        await page.touchscreen.tap(box.x + 14, box.y + 4);
        const report = page.getByRole('region', { name: 'Selected map feature' });
        await expect(report).toContainText('Sky Express');
        await expect(report).toContainText('Test operator');
        await expect(report).toBeInViewport({ ratio: 0.99 });
        await expect(page.locator('.ski-area-popup-hover')).toHaveCount(0);
        await report.getByRole('button', { name: 'Collapse report' }).tap();
        await expect(report).toContainText('Open');
        await report.getByRole('button', { name: 'Expand report' }).tap();
        await expect(report).toContainText('Test operator');
        await place.tap();
        await expect(report).toHaveCount(0);
        await expect(page.getByRole('region', { name: 'Selected resort place' })).toContainText('Sky Deck');
        await page.getByRole('button', { name: 'Close place' }).tap();
        await expect(page).toHaveURL(/mountain=2d/);
    });
});

test('keeps the browsing camera through Back and Forward inside a mountain', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?status=all&area=heavenly&camera=-119.95,38.9,7.75,15,20&terrain=0&skiTerrain=0`);
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const original = mapCamera(page);
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await page.getByRole('button', { name: '3D' }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.goBack();
    await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('button', { name: '3D', pressed: true })).toBeVisible();
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => mapCamera(page)).toEqual(original);
    await expect(page).toHaveURL(url => url.searchParams.get('skiTerrain') === '0');
});

test('returns to a manually tilted regional camera in the middle of the terrain fade', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    const camera = '-119.906,38.933,10.25,-22,12';
    await page.goto(`${path}?status=all&area=heavenly&camera=${camera}`);
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await page.getByRole('button', { name: 'Show runs and lifts' }).click();
    await expect.poll(() => mapCamera(page)?.bearing).toBe(160);
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => mapCamera(page)).toEqual(readSkiMapCamera(camera));
});

test('keeps a wide resort visible below the run tile zoom and survives a failed relief source', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.goto(`${path}?area=whistler-blackcomb&status=all&mountain=2d`);
    await expect.poll(() => mapCamera(page)?.zoom).toBeLessThan(11);
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect(page.getByText('Terrain relief unavailable.')).toBeVisible();
    await setLayer(page, 'Terrain relief', false);
    await expect(page.getByText('Terrain relief unavailable.')).toBeHidden();
    await expect(page.getByText('Lift overview · Zoom in for runs')).toBeVisible();
    await page.getByRole('button', { name: 'Close details' }).click();
    await expect(page.getByRole('button', { name: 'Resort details' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Refit mountain' })).toBeVisible();
});

test('recovers the 3D surface independently of the disabled relief layer', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?area=heavenly&status=all&mountain=3d&terrain=0`);
    const warning = page.getByText(/(?:Terrain relief|3D surface) unavailable/);
    await expect(warning).toBeVisible();
    await page.getByRole('button', { name: '2D' }).click();
    await expect(warning).toBeHidden();
    await serveElevation(page);
    const retry = page.waitForResponse(response => response.url().startsWith('https://tiles.mapterhorn.com/') && response.ok());
    await page.getByRole('button', { name: '3D' }).click();
    await retry;
    await expect.poll(() => mapCamera(page)?.pitch).toBe(40);
    await expect(warning).toBeHidden();
});

test('keeps an overhead mountain flat even with a pitched link and keyboard controls', async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?area=heavenly&status=all&mountain=2d&terrain=0&camera=-119.9,38.94,12.25,120,40`);
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect.poll(() => mapCamera(page)).toMatchObject({ bearing: 120, pitch: 0 });
    const canvas = page.locator('canvas.maplibregl-canvas');
    await canvas.press('Shift+ArrowUp');
    await canvas.press('+');
    await expect.poll(() => mapCamera(page)?.zoom).toBeGreaterThan(12.25);
    expect(mapCamera(page)?.pitch).toBe(0);
});

test('restores a shared 3D camera and retries a missing mountain index without losing the map', { tag: '@ski-terrain' }, async ({ page }) => {
    await prepare(page);
    await serveElevation(page);
    await page.route('**/ski-mountains-*/heavenly.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(`${path}?status=all&area=heavenly&mountain=3d&camera=-119.9,38.94,12.25,120,40`);
    const mode = page.getByRole('button', { name: '3D', pressed: true });
    await expect(mode).toBeVisible();
    await expect(page.getByText('Landmarks unavailable · Refit to retry')).toBeVisible();
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 12.25, bearing: 120, pitch: 40 });
    await page.getByRole('button', { name: 'Refit mountain' }).click();
    await expect.poll(() => mapCamera(page)).toMatchObject({ bearing: 160, pitch: 40 });
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    const fitted = mapCamera(page);
    await page.reload();
    await expect(mode).toBeVisible();
    await expect(page.locator('[data-landmark="lift"]')).toBeVisible();
    await expect.poll(() => mapCamera(page)).toEqual(fitted);
    await inDialog(page, 'Layers', async dialog => {
        await expect(dialog.getByRole('region', { name: 'Mountain landmarks' })).toContainText('Sky Express');
    });
});

test('opens an arrival view for a ski area with no mapped trail network', async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?area=chapleau-ski-club-nordic&status=all&terrain=0`);
    await page.getByRole('button', { name: 'Show mountain view' }).click();
    await expect(page.getByText('No mapped runs or lifts')).toBeVisible();
    await expect(page.locator('[data-landmark="base"]')).toBeVisible();
    await expect(page.locator('[data-landmark="lift"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Fit results' })).toBeVisible();
});

test('fits filtered Ikon resorts in New Zealand from the phone globe', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'New Zealand');
    await setPass(page, 'Ikon');
    await setColor(page, 'pass');
    const membership = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' ? data.features.map(point => point.id).sort() : [];
    });
    await expect.poll(membership).toEqual(['coronet-peak', 'mt-hutt', 'the-remarkables']);
    await expect.poll(() => renderer.evaluate(map => map.getCenter().lng)).toBeGreaterThan(150);
    await selectView(page, 'Compare');
    await expect(comparison(page).locator('tbody tr')).toHaveCount(3);
    await comparison(page).getByRole('button', { name: 'Mt Hutt', exact: true }).click();
    await expect(resort(page, 'Mt Hutt').getByText('Methven, New Zealand', { exact: true })).toBeVisible();
    await renderer.dispose();
});

test('searches only the facing side of the globe across the antimeridian', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const sourceIds = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' ? data.features.map(feature => feature.id) : [];
    });
    await renderer.evaluate(map => { map.jumpTo({ center: [179, -43.49], zoom: 0.75 }); });
    await searchArea(page).click();
    await expect.poll(sourceIds).toContain('mt-hutt');
    expect(await sourceIds()).not.toContain('alta');
    const alta = resortPoint('alta');
    expect(await renderer.evaluate((map, coordinates) => {
        const { x, y } = map.project(coordinates);
        const { clientWidth, clientHeight } = map.getContainer();
        return x >= 0 && x <= clientWidth && y >= 0 && y <= clientHeight;
    }, alta)).toBe(true);
    await renderer.dispose();
});

test('shows confirmed Ikon access at Paznaun ski areas', async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?view=table&region=country%3AAT&area=kappl`);
    const details = page.getByRole('region', { name: 'Kappl', exact: true });
    await expect(details.getByRole('link', { name: 'Ikon', exact: true })).toBeVisible();
    const table = page.getByRole('region', { name: 'Ski area comparison table' });

    await setPass(page, 'Ikon');
    await expect(details).toBeVisible();
    await expect(table.getByRole('button', { name: 'See', exact: true })).toBeVisible();
    await expect(table.getByRole('button', { name: 'Ischgl / Samnaun', exact: true })).toBeVisible();
});

test('filters skiing types in the results and the map source', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const mapIds = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' ? data.features.map(feature => feature.id).sort() : [];
    });
    await setFilter(page, 'Skiing type', 'indoor');
    await expect(page).toHaveURL(/skiing=indoor/);
    await expect(results(page).locator('li')).toHaveCount(2);
    await expect(result(page, 'Big SNOW American Dream')).toBeVisible();
    await expect.poll(mapIds).toEqual(['big-snow-american-dream', 'stoke-mountain']);
    await inDialog(page, 'Filters', async dialog => {
        await dialog.getByLabel('Skiing type', { exact: true }).selectOption('specialty');
        await dialog.getByRole('checkbox', { name: 'Indy discounts', exact: true }).check();
    });
    await expect(result(page, 'North Cascade Heli')).toBeVisible();
    await expect.poll(mapIds).toEqual(['north-cascade-heli']);
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page).not.toHaveURL(/skiing=/);
    await expect.poll(async () => (await mapIds()).length).toBe(locations.locations.length);
    await renderer.dispose();
});

test('loads and removes a skiing-type chip in the phone comparison', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.goto(`${path}?view=table&skiing=cross-country&region=BC`);
    const table = comparison(page);
    await expect(table.getByRole('button', { name: 'Manning Park Nordic Centre', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await expect(table.getByRole('button', { name: 'Manning Park', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove Cross-country only', exact: true }).click();
    await expect(table.getByRole('button', { name: 'Manning Park', exact: true })).toBeVisible();
    await expect(page).not.toHaveURL(/skiing=/);
});

test('keeps separate Epic points and resort cards for Hakuba Valley resorts', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Japan');
    await setPass(page, 'Epic');
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Hakuba Valley');
    await setColor(page, 'pass');
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')!.getData();
        return data.type === 'FeatureCollection' ? data.features.filter(point => point.properties?.passBadge === 'epic').length : 0;
    })).toBe(10);
    await expect(results(page).locator('li')).toHaveCount(10);
    await result(page, 'Hakuba Happo-One').click();
    await expect(resort(page, 'Hakuba Happo-One').getByRole('link', { name: 'Epic', exact: true })).toHaveAttribute('href',
        'https://www.epicpass.com/regions/japan/hakuba-valley.aspx');
    await renderer.dispose();
});

test('filters worldwide Indy memberships and discounts on the map and in results', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Finland');
    await setPass(page, 'Indy');
    await setColor(page, 'pass');
    await expect(results(page).locator('li')).toHaveCount(3);
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')!.getData();
        return data.type === 'FeatureCollection' ? data.features.filter(point => point.properties?.passBadge === 'indy').map(point => point.id).sort() : [];
    })).toEqual(['levi-ski-resort', 'pyha-ski-resort', 'ruka-ski-resort']);
    await page.getByRole('button', { name: 'Remove Include Finland', exact: true }).click();
    await inDialog(page, 'Filters', async dialog => {
        await dialog.getByRole('checkbox', { name: 'Indy', exact: true }).uncheck();
        await dialog.getByRole('checkbox', { name: 'Indy discounts', exact: true }).check();
    });
    await expect(results(page).locator('li')).toHaveCount(5);
    await inDialog(page, 'Layers', dialog => expect(dialog.getByRole('list', { name: 'Resort map key' })).toHaveText('Indy discount'));
    await expect.poll(() => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')!.getData();
        return data.type === 'FeatureCollection' ? data.features.find(feature => feature.id === 'whiteface')?.properties?.color : undefined;
    })).toBe('#fb923c');
    await result(page, 'North Cascade Heli').click();
    const details = resort(page, 'North Cascade Heli');
    await expect(details.getByText('Heli-skiing', { exact: true })).toBeVisible();
    await expect(details.getByRole('link', { name: 'Indy (discount only)', exact: true }))
        .toHaveAttribute('href', 'https://www.indyskipass.com/our-resorts/north-cascade-heli');
    await renderer.dispose();
});

test('shows a single shared destination for either country', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Portes du Soleil');
    await setPass(page, 'Indy');
    for (const country of ['France', 'Switzerland']) {
        await addLocationFilter(page, country);
        await expect(results(page).locator('li')).toHaveCount(1);
        await expect(resultRow(page, 'Portes du Soleil')).toContainText('France / Switzerland');
        await expect.poll(() => renderer.evaluate(async map => {
            const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
            return data?.type === 'FeatureCollection' ? data.features.map(feature => feature.id) : [];
        })).toEqual(['portes-du-soleil']);
        await page.getByRole('button', { name: `Remove Include ${country}`, exact: true }).click();
    }
    await renderer.dispose();
});

test('browses locations by group or code and updates area counts with other filters', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await page.goto(`${path}?view=results&status=all&sort=acres:desc`);
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await filters.click();
    const dialog = page.getByRole('dialog', { name: 'Filters' });
    const search = dialog.getByRole('searchbox', { name: 'Search locations' });
    const list = dialog.getByRole('listbox', { name: 'Locations to include' });
    const california = list.getByRole('option', { name: /^California / });
    await dialog.getByRole('button', { name: 'States & provinces' }).click();
    await expect(california).toBeVisible();
    await search.fill('CA');
    await expect(list.getByRole('option')).toHaveCount(2);
    await search.press('ArrowDown');
    await expect(list.getByRole('option', { name: /^Canada / })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(california).toBeFocused();
    await page.keyboard.press('Space');
    await expect(california).toHaveAttribute('aria-selected', 'true');
    const count = async () => Number.parseInt(await california.locator('.ski-place-count').innerText(), 10);
    const all = await count();
    await expect(dialog.getByRole('button', { name: `Show ${all} results` })).toBeVisible();
    await dialog.getByRole('checkbox', { name: 'Ikon', exact: true }).check();
    await expect.poll(count).toBeLessThan(all);
    await expect(dialog.getByRole('button', { name: `Show ${await count()} results` })).toBeVisible();
    await expect(list.getByRole('option', { name: /^Canada CA [1-9]/ })).toBeVisible();
    await search.fill('not-a-place');
    await expect(dialog.getByRole('status')).toContainText('No matching locations');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(california).toBeVisible();
    await search.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(filters).toBeFocused();
    await expect(page).toHaveURL(/region=region%3AUS%3ACA/);
    await filters.click();
    await expect(dialog.getByRole('button', { name: 'Remove Include California' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Include', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: 'Reset filters' }).click();
    await expect(dialog.getByRole('button', { name: `Show ${areas.length} results` })).toBeVisible();
    await expect(page).toHaveURL(/sort=acres%3Adesc/);
    await expect(page).not.toHaveURL(/(?:[?&])(?:region|pass)=/);
});

test('keeps filter controls and location choices reachable on small screens', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.goto(`${path}?view=results&status=all&product=indy-base-addon`);
    await inDialog(page, 'Filters', async dialog => {
        const show = dialog.getByRole('button', { name: /^Show \d+ results?/ });
        const close = dialog.getByRole('button', { name: 'Close', exact: true });
        const search = dialog.getByRole('searchbox', { name: 'Search locations' });
        for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) {
            await page.setViewportSize({ width, height });
            await dialog.getByRole('button', { name: 'States & provinces' }).click();
            await search.fill('Québec');
            await expect(dialog.getByRole('option', { name: /^Quebec / })).toHaveCount(1);
            await dialog.getByRole('button', { name: 'Clear location search' }).click();
            await expect(search).toBeFocused();
            await dialog.getByRole('checkbox', { name: 'Night skiing' }).scrollIntoViewIfNeeded();
            await expect(show).toBeInViewport({ ratio: 1 });
            await expect(close).toBeInViewport({ ratio: 1 });
            expect(await dialog.evaluate(node => [node, ...node.querySelectorAll('.ski-dialog-content,.ski-place-options,.ski-place-categories,.ski-filter-settings,.ski-location-fields')]
                .every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
        }
    });
});

test('combines geographic filters and remembers exclusions on a fresh visit', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Europe', 'Exclude');
    const markerIds = () => renderer.evaluate(async map => {
        const data = await map.getSource<GeoJSONSource>('ski-areas')?.getData();
        return data?.type === 'FeatureCollection' ? data.features.map(feature => feature.id) : [];
    });
    await expect.poll(markerIds).toContain('hakuba-happo-one');
    await expect.poll(markerIds).not.toContain('portes-du-soleil');
    await addLocationFilter(page, 'California');
    await expect.poll(markerIds).toContain('mammoth-mountain');
    await expect.poll(markerIds).not.toContain('banff-sunshine');
    await addLocationFilter(page, 'Japan');
    await expect.poll(markerIds).toEqual(expect.arrayContaining(['mammoth-mountain', 'hakuba-happo-one']));
    expect(new URL(page.url()).searchParams.getAll('region')).toEqual(['region:US:CA', 'country:JP']);
    await page.getByRole('button', { name: 'Remove Include California', exact: true }).click();
    await expect.poll(markerIds).not.toContain('mammoth-mountain');
    await expect.poll(markerIds).toContain('hakuba-happo-one');
    await renderer.dispose();

    const europe = `${path}?status=all&view=table&q=portes+du+soleil`;
    await page.goto(`${europe}&area=portes-du-soleil`);
    await expect(page.getByText('No ski areas match these filters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Exclude Europe', exact: true })).toBeVisible();
    await expect(resort(page, 'Portes du Soleil')).toHaveCount(0);
    await page.goto(`${europe}&excludeRegion=`);
    await expect(comparison(page).getByRole('button', { name: 'Portes du Soleil', exact: true })).toBeVisible();
    await page.goto(europe);
    await inDialog(page, 'Filters', dialog => dialog.getByRole('button', { name: 'Remove Exclude Europe', exact: true }).click());
    await page.goto(europe);
    await expect(comparison(page).getByRole('button', { name: 'Portes du Soleil', exact: true })).toBeVisible();
    await addLocationFilter(page, 'Europe', 'Exclude');
    await addLocationFilter(page, 'Europe');
    await expect(page.getByRole('button', { name: 'Remove Exclude Europe', exact: true })).toHaveCount(0);
    await expect(comparison(page).getByRole('button', { name: 'Portes du Soleil', exact: true })).toBeVisible();
});

test('zooms from results and details to the selected province or country', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('Banff Sunshine');
    await search.press('Enter');
    const row = resultRow(page, 'Banff Sunshine Village');
    await expect(row).toContainText('Banff, AB, Canada');
    const alberta = row.getByRole('button', { name: 'Zoom to Alberta (AB)', exact: true });
    await alberta.press('Enter');
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(-115, 0);
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(4);
    await expect(page).not.toHaveURL(/[?&](area|region|mapArea)=/);
    await expect(result(page, 'Banff Sunshine Village')).toBeVisible();

    await result(page, 'Banff Sunshine Village').click();
    const details = resort(page, 'Banff Sunshine Village');
    await expect(details).toContainText('Banff, AB, Canada');
    await details.getByRole('button', { name: 'Zoom to Canada', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(-96.8, 0);
    await expect(details).toBeVisible();
    await expect(page).toHaveURL(/[?&]area=banff-sunshine/);
    await renderer.dispose();
});

test('opens a phone map at the country selected in Compare', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    await page.goto(`${path}?view=table&status=all&q=hakuba+happo&region=country%3AJP`);
    const table = comparison(page);
    await expect(table.getByRole('cell', { name: /Hakuba, Japan|Hakuba, Zoom to Japan/ })).toBeVisible();
    await table.getByRole('button', { name: 'Zoom to Japan', exact: true }).press('Enter');
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(134.75, 0);
    const params = new URL(page.url()).searchParams;
    expect(params.get('view')).toBe('map');
    expect(params.get('region')).toBe('country:JP');
    expect(params.has('area')).toBe(false);
    await expect(page.getByTestId('ski-status-map').locator('canvas')).toBeFocused();
    await inDialog(page, 'Filters', async dialog => {
        const chooser = dialog.getByRole('searchbox', { name: 'Search locations' });
        await expect(chooser).toBeInViewport({ ratio: 1 });
        await dialog.getByRole('button', { name: 'Exclude', exact: true }).press('Enter');
        await chooser.fill('Europe');
        await chooser.press('Enter');
        await expect(chooser).toBeFocused();
        await expect(dialog.getByRole('button', { name: 'Remove Exclude Europe' })).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).include('.ski-location-fields')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations).toEqual([]);
    });
});

test('finds June Mountain at the J1 entrance when its lodge and terrain center are outside the view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await prepare(page);
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.091, 37.7696], zoom: 16 }); });
    await expect(searchArea(page)).toHaveAccessibleDescription('1 match in view');
    await searchArea(page).click();
    await renderer.dispose();
    const count = page.getByText('1 ski area', { exact: true });
    await expect(count).toBeVisible();
    await expect(result(page, 'June Mountain')).toBeVisible();
    await page.reload();
    await expect(count).toBeVisible();
    await expect(result(page, 'June Mountain')).toBeVisible();
});

test('changes results only when someone searches the new area and restores each view from history', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.64, 40.6], zoom: 10 }); });
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(-111.64, 3);
    const preview = page.getByRole('group', { name: 'Map area' }).locator('.ski-area-search-detail');
    await expect(searchArea(page)).toHaveAccessibleDescription(/^\d+ matches? in view$/);
    const previewCount = Number.parseInt(await preview.innerText(), 10);
    await expect(page.getByText(`${locations.locations.length} ski areas`, { exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.has('mapArea')).toBe(false);
    await searchArea(page).press('Enter');
    const appliedArea = page.getByRole('button', { name: 'Area applied', exact: true });
    await expect(appliedArea).toBeDisabled();
    await expect(appliedArea).toBeFocused();
    await expect(result(page, 'Alta Ski Area')).toBeVisible();
    await expect(result(page, 'Snowbird')).toBeVisible();
    await expect(result(page, 'Whaleback Mountain')).toHaveCount(0);
    await expect(results(page).getByRole('listitem')).toHaveCount(previewCount);
    await expect(appliedArea).toHaveAccessibleDescription(`${previewCount} ${previewCount === 1 ? 'match' : 'matches'}`);
    const utah = new URL(page.url()).searchParams.get('mapArea');
    expect(utah).toBeTruthy();

    const vail = resortPoint('vail-mountain');
    await renderer.evaluate((map, center) => { map.panTo(center, { duration: 0 }); }, vail);
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(vail[0], 3);
    await expect(page.getByRole('button', { name: 'Update area', exact: true })).toBeEnabled();
    await expect(searchArea(page)).toHaveAccessibleDescription(/^\d+ matches? in view Applied area stays active$/);
    await expect(result(page, 'Alta Ski Area')).toBeVisible();
    await expect(result(page, 'Vail Mountain')).toHaveCount(0);
    await searchArea(page).click();
    await expect(result(page, 'Vail Mountain')).toBeVisible();
    await expect(result(page, 'Alta Ski Area')).toHaveCount(0);
    const colorado = new URL(page.url()).searchParams.get('mapArea');
    expect(colorado).not.toBe(utah);
    await page.getByRole('button', { name: 'Fit results', exact: true }).click();
    expect(new URL(page.url()).searchParams.get('mapArea')).toBe(colorado);
    await renderer.evaluate(map => { map.jumpTo({ center: [-105, 39], zoom: 8 }); });
    await expect.poll(() => mapCamera(page)?.center).toEqual([-105, 39]);
    await page.goBack();
    await expect(result(page, 'Snowbird')).toBeVisible();
    await expect.poll(() => renderer.evaluate(map => map.getCenter().lng)).toBeCloseTo(vail[0], 3);
    await page.goForward();
    await expect(result(page, 'Vail Mountain')).toBeVisible();
    await expect.poll(() => renderer.evaluate(map => map.getCenter().lng)).toBeCloseTo(-105, 3);
    const visibleCamera = mapCamera(page);
    await page.getByRole('group', { name: 'Map area' }).getByRole('button', { name: 'Clear map area' }).press('Enter');
    await expect(page).not.toHaveURL(/mapArea=/);
    await expect(searchArea(page)).toBeFocused();
    expect(mapCamera(page)).toEqual(visibleCamera);
    await renderer.dispose();
});

test('previews an empty area and clears the area from phone Results while keeping other filters', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.goto(`${path}?view=map&status=all&q=whaleback&pass=indy&camera=-150,0,9,0,0`);
    const area = page.getByRole('group', { name: 'Map area', exact: true });
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'ready');
    await expect(searchArea(page)).toHaveAccessibleDescription('No matches in view');
    await searchArea(page).click();
    await expect(area.getByRole('button', { name: 'Area applied' })).toHaveAccessibleDescription('No matches');
    await expect(area.getByRole('button', { name: 'Clear map area' })).toBeInViewport({ ratio: 1 });
    const actions = (await area.boundingBox())!;
    const fit = (await page.getByRole('button', { name: 'Fit results' }).boundingBox())!;
    expect(actions.x + actions.width).toBeLessThan(fit.x);
    const { violations } = await new AxeBuilder({ page }).include('.ski-map-area')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations).toEqual([]);

    await selectView(page, 'Results');
    const resultsPane = page.getByRole('complementary', { name: 'Resort results' });
    await expect(resultsPane).toContainText('No ski areas match your filters in this map area.');
    await resultsPane.getByRole('button', { name: 'Clear map area' }).press('Enter');
    await expect(result(page, 'Whaleback Mountain')).toBeVisible();
    await expect(resultsPane).toBeFocused();
    const params = new URL(page.url()).searchParams;
    expect(params.has('mapArea')).toBe(false);
    expect(params.get('q')).toBe('whaleback');
    expect(params.get('pass')).toBe('indy');
    expect(mapCamera(page)?.center).toEqual([-150, 0]);
});

test('holds the area confirmation through a landscape layout change and updates when the camera moves', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 360 });
    await prepare(page);
    await page.goto(`${path}?status=all&camera=-111.64,40.6,10,0,0&pass=mountain-collective`);
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'ready');
    await expect(searchArea(page)).toHaveAccessibleDescription(/^[1-9]\d* matches? in view$/);
    const preview = page.getByRole('group', { name: 'Map area' }).locator('.ski-area-search-detail');
    const matching = (await preview.innerText()).replace(' in view', '');
    await searchArea(page).press('Enter');
    const applied = page.getByRole('button', { name: 'Area applied', exact: true });
    await expect(applied).toBeFocused();
    await expect(applied).toHaveAccessibleDescription(matching);
    const area = new URL(page.url()).searchParams.get('mapArea');
    expect(area).toBeTruthy();

    await page.setViewportSize({ width: 640, height: 400 });
    await expect(applied).toBeFocused();
    expect(new URL(page.url()).searchParams.get('mapArea')).toBe(area);
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Update area', exact: true })).toBeEnabled();
    expect(new URL(page.url()).searchParams.get('mapArea')).toBe(area);
});

test('shares the visible map without changing the searched area', { tag: '@ski-webkit' }, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const stubClipboard = browserName === 'webkit';
    await page.addInitScript(useClipboardStub => {
        Object.defineProperty(navigator, 'share', { value: undefined });
        if (!useClipboardStub) return;
        let copied = '';
        Object.defineProperty(navigator, 'clipboard', { value: {
            writeText: (text: string) => { copied = text; return Promise.resolve(); },
            readText: () => Promise.resolve(copied),
        } });
    }, stubClipboard);
    // WebKit does not support Playwright's clipboard-write permission.
    if (!stubClipboard) await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Europe', 'Exclude');
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.64, 40.6], zoom: 10 }); });
    await searchArea(page).click();
    await expect(result(page, 'Alta Ski Area')).toBeVisible();
    const area = new URL(page.url()).searchParams.get('mapArea');
    const vail = resortPoint('vail-mountain');
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 10, bearing: -12, pitch: 20 }); }, vail);
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 10, bearing: -12, pitch: 20 });
    await expect(result(page, 'Alta Ski Area')).toBeVisible();
    await page.getByRole('button', { name: 'Share current view', exact: true }).click();
    await expect(page.getByText('Link copied', { exact: true })).toBeAttached();
    const sharedUrl = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(sharedUrl.searchParams.get('view')).toBe('map');
    expect(sharedUrl.searchParams.get('status')).toBe('all');
    expect(sharedUrl.searchParams.getAll('excludeRegion')).toEqual(['continent:Europe']);
    expect(sharedUrl.searchParams.get('mapArea')).toBe(area);
    expect(readSkiMapCamera(sharedUrl.searchParams.get('camera'))).toEqual(mapCamera(page));

    const phone = await page.context().newPage();
    try {
        await phone.setViewportSize({ width: 390, height: 844 });
        await prepare(phone);
        await phone.goto(sharedUrl.href);
        await expect(phone.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
        await selectView(phone, 'Results');
        await expect(result(phone, 'Alta Ski Area')).toBeVisible();
        await selectView(phone, 'Map');
        await searchArea(phone).click();
        await selectView(phone, 'Results');
        await expect(result(phone, 'Vail Mountain')).toBeVisible();
        await expect(result(phone, 'Alta Ski Area')).toHaveCount(0);
    } finally {
        await phone.close();
        await renderer.dispose();
    }
});

test('shares the committed geography across devices and keeps it when filtering in Compare', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await setPass(page, 'Mountain Collective');
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.63, 40.6], zoom: 10 }); });
    await searchArea(page).click();
    await expect(result(page, 'Alta Ski Area')).toBeVisible();
    await selectView(page, 'Compare');
    await expect(page.getByTestId('ski-status-map')).toBeHidden();
    const names = await comparison(page).locator('tbody th button').allTextContents();
    await page.setViewportSize({ width: 320, height: 780 });
    await page.reload();
    await expect(comparison(page).locator('tbody th button')).toHaveText(names);
    await expect(page.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveCount(0);
    await page.getByRole('group', { name: 'Pass filters' }).getByRole('button', { name: 'Mountain Collective', exact: true }).click();
    await expect(comparison(page).getByRole('button', { name: 'Brighton Resort', exact: true })).toBeVisible();
    await expect(comparison(page).getByRole('button', { name: 'Whaleback Mountain', exact: true })).toHaveCount(0);
    await renderer.dispose();
});

test('keeps legacy in-view links usable and commits their first map area', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.goto(`${path}?view=table&inView=1&q=whaleback`);
    await expect(page.getByText('Open Map to set the area for this link.')).toBeVisible();
    await expect(comparison(page).getByRole('button', { name: 'Whaleback Mountain', exact: true })).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveCount(0);
    await selectView(page, 'Map');
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect(page).toHaveURL(/mapArea=/);
    await expect(page).not.toHaveURL(/inView=/);
    await expect(page.getByRole('button', { name: 'Remove Map area' })).toBeVisible();
    await expect(page.getByText('1 ski area', { exact: true })).toBeVisible();
});

test('fits changes made in the phone table after the real map viewport returns', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    const renderer = await captureMap(page);
    await selectView(page, 'Compare');
    await expect(page.getByTestId('ski-status-map')).toBeHidden();
    await renderer.evaluate(map => { map.resize(); });
    await addLocationFilter(page, 'British Columbia');
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    const edges = ['mount-washington-alpine-resort', 'fernie-alpine-resort'].map(resortPoint);
    await expect.poll(() => renderer.evaluate((map, points) => {
        const { clientWidth } = map.getContainer();
        return Math.min(...points.flatMap(point => {
            const { x } = map.project(point);
            return [x, clientWidth - x];
        }));
    }, edges)).toBeGreaterThan(35);
    await renderer.dispose();
});

test('centers the resort selected while the background style is being retried', async ({ page }) => {
    await prepare(page, null);
    const renderer = await captureMap(page, { state: 'degraded' });
    expect(await renderer.evaluate(map => map.getProjection())).toEqual(skiBrowseProjection);
    await addLocationFilter(page, 'Washington');
    let release = () => {};
    const waiting = new Promise<void>(resolve => { release = resolve; });
    let requested = false;
    await page.route(styleUrlGlob, async route => {
        requested = true;
        await waiting;
        await route.fulfill({ json: baseStyle, headers: { 'access-control-allow-origin': '*' } });
    });
    try {
        await page.getByRole('button', { name: 'Retry background' }).click();
        await expect.poll(() => requested).toBe(true);
        await page.getByRole('button', { name: 'Remove Include Washington', exact: true }).click();
        await addLocationFilter(page, 'Utah');
        await page.getByRole('button', { name: 'Alta Ski Area', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Alta Ski Area', exact: true })).toBeVisible();
    } finally {
        release();
    }
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const alta = resortPoint('alta');
    await expect.poll(() => renderer.evaluate(map => map.getCenter().lng)).toBeCloseTo(alta[0], 3);
    // A globe camera round trip can return the adjacent float below zoom 9.
    const minimumZoom = 9;
    await expect.poll(() => renderer.evaluate(map => map.getZoom()))
        .toBeGreaterThanOrEqual(minimumZoom - minimumZoom * Number.EPSILON);
    await renderer.dispose();
});

async function findWhaleback(page: Page, renderer: Awaited<ReturnType<typeof captureMap>>) {
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('whaleback');
    await search.press('Enter');
    await expect.poll(() => renderer.evaluate(map => {
        // A marker accepts clicks once its source is ready, even while terrain tiles load.
        if (map.isMoving() || !map.isSourceLoaded('ski-areas')) return false;
        return map.queryRenderedFeatures({ layers: ['ski-area-points'] })
            .some(feature => feature.properties.areaId === 'whaleback');
    })).toBe(true);
    const coordinates = resortPoint('whaleback');
    return renderer.evaluate((map, point) => {
        const { x, y } = map.project(point);
        return { x, y };
    }, coordinates);
}

test('opens runs and lifts from a marker double-click and returns to the previous camera', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const renderer = await captureMap(page);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('Banff Sunshine');
    await search.press('Enter');
    await expect(result(page, 'Banff Sunshine Village')).toBeVisible();
    await setLayer(page, 'Ski terrain', false);
    const base = resortPoint('banff-sunshine');
    await renderer.evaluate((map, [lng, lat]) => {
        map.jumpTo({ center: [lng + 0.08, lat - 0.02], zoom: 7.75, bearing: -12, pitch: 20 });
    }, base);
    await expect.poll(() => mapCamera(page)).toMatchObject({ zoom: 7.75, bearing: -12, pitch: 20 });
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    const before = mapCamera(page)!;
    const position = await renderer.evaluate((map, point) => {
        const { x, y } = map.project(point);
        return { x, y };
    }, base);
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    const previous = page.getByRole('button', { name: 'Previous view', exact: true });
    const details = resort(page, 'Banff Sunshine Village');
    await expect(previous).toHaveCount(0);

    const repeated = await renderer.evaluateHandle(map => {
        const state = { clicked: false };
        const ease = map.easeTo.bind(map);
        // Give the test time to repeat the request while the actual map animation is running.
        map.easeTo = (options, data) => ease(data?.skiTerrainRequest ? { ...options, duration: 700 } : options, data);
        const repeat = () => {
            if (map.getZoom() <= 10 || map.getZoom() >= 13) return;
            const button = Array.from(document.querySelectorAll<HTMLButtonElement>('#ski-area-details button'))
                .find(button => button.textContent === 'Show runs and lifts');
            if (!button) return;
            map.off('move', repeat);
            state.clicked = true;
            button.click();
        };
        map.on('move', repeat);
        return state;
    });
    await canvas.dblclick({ position, delay: 75 });
    await expectMountain(page, renderer, 'banff-sunshine', [-115.754463, 51.073847]);
    expect(await repeated.evaluate(state => state.clicked)).toBe(true);
    await repeated.dispose();
    await expect(details).toBeVisible();
    await expect(page).not.toHaveURL(/skiTerrain=0/);
    await expect(previous).toBeVisible();
    await details.getByRole('button', { name: 'Show runs and lifts' }).click();
    await previous.press('Enter');
    await expect.poll(() => mapCamera(page)).toEqual(before);
    await expect(page).toHaveURL(/skiTerrain=0/);
    await expect(previous).toHaveCount(0);
    await expect(canvas).toBeFocused();
    await expect(details).toBeVisible();
    await expect(search).toHaveValue('Banff Sunshine');

    const emptyPosition = { x: 24, y: (await canvas.boundingBox())!.height / 2 };
    await canvas.dblclick({ position: emptyPosition });
    await expect.poll(() => mapCamera(page)?.zoom).toBeCloseTo(before.zoom + 1, 1);
    await expect(previous).toHaveCount(0);
    await renderer.dispose();
});

test('accepts both clicks on a narrow map before the resort details dock', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const renderer = await captureMap(page);
    await findWhaleback(page, renderer);
    const center = resortPoint('whaleback');
    await renderer.evaluate((map, center) => {
        map.jumpTo({ center, zoom: 8 });
        map.panBy([0, -Math.round(map.getContainer().clientHeight * 0.2)], { duration: 0 });
    }, center);
    await expect.poll(() => mapCamera(page)?.zoom).toBeCloseTo(8, 1);
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    const before = mapCamera(page);
    const position = await renderer.evaluate((map, point) => {
        const { x, y } = map.project(point);
        return { x, y };
    }, center);
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    expect(position.y).toBeGreaterThan((await canvas.boundingBox())!.height * 0.65);

    // The second press starts before the single-click timer, but its release comes later.
    await canvas.dblclick({ position, delay: 190 });
    await expectMountain(page, renderer, 'whaleback', [-72.183427, 43.595284]);
    await expect(resort(page, 'Whaleback Mountain')).toBeVisible();
    const previous = page.getByRole('button', { name: 'Previous view', exact: true });
    await expect(previous).toBeInViewport({ ratio: 1 });
    await previous.click();
    await expect.poll(() => mapCamera(page)).toEqual(before);
    await expect(resort(page, 'Whaleback Mountain')).toBeVisible();
    await renderer.dispose();
});

test('recenters a result after tapping its selected marker and panning away', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const position = await findWhaleback(page, renderer);
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    const details = resort(page, 'Whaleback Mountain');
    await canvas.click({ position });
    await expect(details).toBeVisible();
    await canvas.click({ position });
    await renderer.evaluate(map => { map.jumpTo({ center: [-71.5, 43.9], zoom: 9 }); });
    await expect.poll(() => mapCamera(page)?.center).toEqual([-71.5, 43.9]);
    await details.getByRole('button', { name: 'Close details' }).click();
    await result(page, 'Whaleback Mountain').click();
    const [longitude] = resortPoint('whaleback');
    await expect.poll(() => renderer.evaluate(map => map.getCenter().lng)).toBeCloseTo(longitude, 4);
    await renderer.dispose();
});

test('links result hover and keyboard focus to the right marker without selecting or moving', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('aspen');
    await search.press('Enter');
    const aspen = result(page, 'Aspen Mountain');
    const highlands = result(page, 'Aspen Highlands');
    const map = page.getByTestId('ski-status-map');
    const highlight = map.locator('.ski-marker-highlight');
    await expect(aspen).toBeVisible();
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    const position = await renderer.evaluate((map, point) => {
        const { x, y } = map.project(point);
        return { x, y };
    }, resortPoint('aspen-mountain'));
    const camera = await renderer.evaluate(map => [map.getCenter().toArray(), map.getZoom()]);
    await aspen.hover();
    await expect(highlight).toHaveAttribute('data-area-id', 'aspen-mountain');
    await expect(highlight).toBeInViewport();
    await expect(highlight).toHaveCSS('pointer-events', 'none');
    const bounds = (await map.boundingBox())!;
    const ring = (await highlight.boundingBox())!;
    expect(Math.abs(ring.x + ring.width / 2 - bounds.x - position.x)).toBeLessThan(2);
    expect(Math.abs(ring.y + ring.height / 2 - bounds.y - position.y)).toBeLessThan(2);
    await expect(page.getByRole('group', { name: /map preview/ })).toHaveCount(0);
    await highlands.hover();
    await expect(highlight).toHaveAttribute('data-area-id', 'aspen-highlands');
    await search.hover();
    await expect(highlight).toHaveCount(0);
    await highlands.focus();
    await expect(highlight).toHaveAttribute('data-area-id', 'aspen-highlands');
    await search.focus();
    await expect(highlight).toHaveCount(0);
    await expect(aspen).toHaveAttribute('aria-pressed', 'false');
    expect(new URL(page.url()).searchParams.has('area')).toBe(false);
    expect(await renderer.evaluate(map => [map.getCenter().toArray(), map.getZoom()])).toEqual(camera);
    await renderer.dispose();
});

test('reveals the matching result past the first page on marker hover without stealing focus', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.install();
    await prepare(page);
    const renderer = await captureMap(page);
    const snowmass = resultRow(page, 'Snowmass');
    await expect(snowmass).toHaveCount(0);
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 9 }); }, resortPoint('snowmass'));
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.focus();
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    const count = results(page).locator('.ski-result-select');
    await expect(count).toHaveCount(40);
    // Keep Playwright's pointer travel time out of the 180 ms preview delay.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
    await canvas.hover();
    await page.clock.runFor(75);
    await expect(canvas).toHaveCSS('cursor', 'pointer');
    await search.hover();
    await page.clock.runFor(200);
    await expect(count).toHaveCount(40);
    await page.clock.resume();
    await canvas.hover();
    await expect(snowmass).toHaveAttribute('data-highlighted', 'true');
    await expect(snowmass).toBeInViewport({ ratio: 0.95 });
    await expect(search).toBeFocused();
    await expect(result(page, 'Snowmass')).toHaveAttribute('aria-pressed', 'false');
    await snowmass.hover();
    await expect(page.getByRole('group', { name: 'Snowmass map preview' })).toHaveCount(0);
    await expect(snowmass).toHaveAttribute('data-highlighted', 'true');
    await search.hover();
    await expect(results(page).locator('[data-highlighted]')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('area')).toBe(false);
    await renderer.dispose();
});

test('keeps the official report accessible from Results beside a daily snow preview', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await setColor(page, 'dailySnow');
    const position = await findWhaleback(page, renderer);
    await page.getByTestId('ski-status-map').locator('canvas').hover({ position });
    const preview = page.getByRole('group', { name: 'Whaleback Mountain map preview' });
    await expect(preview).toContainText('No daily forecast');
    await expect(resultRow(page, 'Whaleback Mountain').getByRole('link', { name: 'Check official conditions' }))
        .toHaveAttribute('href', 'https://www.whaleback.com/trail-report');
    await renderer.dispose();
});

test('explains the active measure and keeps a slow crossing and Escape independent of focus', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await setColor(page, 'acres');
    const position = await findWhaleback(page, renderer);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.focus();
    const canvas = page.locator('canvas.maplibregl-canvas');
    await canvas.hover({ position });
    const card = page.getByRole('group', { name: 'Whaleback Mountain map preview' });
    await expect(card).toContainText('86 ac');
    const rect = (await canvas.boundingBox())!;
    const point = { x: rect.x + position.x, y: rect.y + position.y };
    const edge = (await card.boundingBox())!;
    await page.mouse.move(point.x, (point.y + edge.y + edge.height) / 2);
    await page.waitForTimeout(350);
    await expect(card).toBeVisible();
    await card.hover();
    await page.mouse.move(point.x, point.y);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(search).toHaveValue('whaleback');
    await page.mouse.move(point.x + 1, point.y);
    await page.waitForTimeout(250);
    await expect(card).toBeHidden();
    await expect(search).toBeFocused();
    await page.mouse.click(point.x, point.y);
    const details = resort(page, 'Whaleback Mountain');
    await expect(details.getByText('Skiable area · 86 ac')).toBeVisible();
    await expect(details.getByRole('link', { name: 'Official conditions' })).toHaveAttribute('href', 'https://www.whaleback.com/trail-report');
    await renderer.dispose();
});

test('previews a resort on hover and opens one docked details panel', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await setColor(page, 'pass');
    const position = await findWhaleback(page, renderer);
    await expect.poll(() => renderer.evaluate(map => map.getLayer('ski-status-pass-badges')
        && map.queryRenderedFeatures({ layers: ['ski-status-pass-badges'] }).some(feature => feature.properties.areaId === 'whaleback'))).toBe(true);
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    const background = { x: 24, y: (await canvas.boundingBox())!.height / 2 };
    const details = resort(page, 'Whaleback Mountain');
    const preview = page.getByRole('group', { name: 'Whaleback Mountain map preview' });
    await canvas.hover({ position });
    await expect(preview).toContainText('Enfield, NH, United States');
    await expect(preview).toContainText('Indy');
    await expect(preview.locator('button, a')).toHaveCount(0);
    await preview.hover();
    await expect(resultRow(page, 'Whaleback Mountain')).toHaveAttribute('data-highlighted', 'true');
    await expect(details).toHaveCount(0);
    await canvas.hover({ position: background });
    await expect(preview).toHaveCount(0);
    await expect(resultRow(page, 'Whaleback Mountain')).not.toHaveAttribute('data-highlighted');
    await canvas.click({ position });
    await expect(details).toBeFocused();
    await expect(details.getByText('86 ac', { exact: true })).toBeVisible();
    await expect(preview).toHaveCount(0);
    await renderer.evaluate(map => { map.panBy([40, 20], { duration: 0 }); });
    await expect(details).toBeVisible();
    const camera = await renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() }));
    await canvas.click({ position: background });
    await expect(details).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('area')).toBe(false);
    expect(await renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() }))).toEqual(camera);
    await page.goBack();
    await expect(details).toBeVisible();
    await canvas.press('Escape');
    await expect(details).toHaveCount(0);
    await expect(canvas).toBeFocused();
    const currentPoint = await findWhaleback(page, renderer);
    await canvas.hover({ position: currentPoint });
    await expect(preview).toBeVisible();
    await resultRow(page, 'Whaleback Mountain').getByRole('button', { name: 'Zoom to New Hampshire (NH)', exact: true }).click();
    await expect.poll(() => mapCamera(page)?.center[0]).toBeCloseTo(-71.6, 0);
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeLessThan(8);
    await expect(details).toHaveCount(0);
    await renderer.dispose();
});

test('contains scrolling at the end of resort details', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await page.goto(`${path}?status=all&area=snowbird`);
    const details = resort(page, 'Snowbird');
    const sidebar = page.locator('aside').filter({ has: details });
    const bounds = (await sidebar.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => sidebar.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
    await sidebar.evaluate(panel => { panel.scrollTop = panel.scrollHeight; });
    await page.mouse.wheel(0, 1_000);

    await expect(page.getByRole('heading', { name: 'ski-status' })).toBeInViewport();
    await expect(page.getByRole('main')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'none');
    await expect(sidebar).toHaveCSS('overscroll-behavior-y', 'contain');
});

test.describe('ski-status on touch screens', () => {
    test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });

    test('keeps a tapped resort details control outside the map attribution', async ({ page }) => {
        await prepare(page);
        const renderer = await captureMap(page);
        const position = await findWhaleback(page, renderer);
        const canvas = page.getByTestId('ski-status-map').locator('canvas');
        const details = resort(page, 'Whaleback Mountain');
        await canvas.tap({ position });
        await expect(details).toBeVisible();
        await expect(page).toHaveURL(/area=whaleback/);
        const mapBounds = (await canvas.boundingBox())!;
        const headingBounds = (await details.getByRole('heading', { name: 'Whaleback Mountain' }).boundingBox())!;
        expect(headingBounds.y).toBeGreaterThanOrEqual(mapBounds.y + mapBounds.height);
        const attribution = page.getByLabel('Map sources and data', { exact: true });
        await attribution.tap();
        const panel = page.locator('.ski-map-attribution-panel');
        await expect(panel.getByRole('link', { name: 'Terrain data', exact: true })).toBeVisible();
        const panelBounds = (await panel.boundingBox())!;
        expect(panelBounds.x).toBeGreaterThanOrEqual(mapBounds.x);
        expect(panelBounds.y).toBeGreaterThanOrEqual(mapBounds.y);
        expect(panelBounds.x + panelBounds.width).toBeLessThanOrEqual(mapBounds.x + mapBounds.width);
        expect(panelBounds.y + panelBounds.height).toBeLessThan(headingBounds.y);
        await attribution.tap();
        await expect(panel).toBeHidden();
        await details.getByRole('button', { name: 'Close details' }).tap();
        await expect(details).toHaveCount(0);
        await expect(page).not.toHaveURL(/area=whaleback/);
        await expect(canvas).toBeFocused();
        await renderer.dispose();
    });
});

test('selects the closest ski area where two markers overlap', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await addLocationFilter(page, 'Utah');
    await page.getByRole('button', { name: 'Alta Ski Area', exact: true }).click();
    const altaDetails = page.getByRole('region', { name: 'Alta Ski Area', exact: true });
    await expect(altaDetails).toBeVisible();
    expect(await altaDetails.evaluate(details => {
        const panel = details.parentElement!;
        panel.scrollTop = panel.scrollHeight;
        return panel.scrollTop;
    })).toBeGreaterThan(0);
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 7 }); });
    const point = resortPoint('snowbird');
    const position = await renderer.evaluate((map, coordinates) => map.project(coordinates), point);
    await page.locator('.maplibregl-canvas').click({ position: { x: position.x, y: position.y } });
    const snowbirdDetails = page.getByRole('region', { name: 'Snowbird', exact: true });
    await expect(snowbirdDetails).toBeVisible({ timeout: 3_000 });
    expect(await snowbirdDetails.evaluate(details => details.parentElement!.scrollTop)).toBe(0);
    await expect(page).toHaveURL(/area=snowbird/);
    await renderer.dispose();
});

test('draws individual resort icons and changes the marker mode without moving the camera', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
        const requests: NonNullable<ReviewWindow['resortIconRequests']> = [];
        (window as ReviewWindow).resortIconRequests = requests;
        const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
        Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(this: HTMLImageElement, url: string) {
            if (!this.isConnected && url.includes('/runtime/resort-icons/')) {
                const state = document.querySelector<HTMLElement>('[data-testid="ski-status-map"]')?.dataset.mapState ?? 'missing';
                requests.push({ url, state });
            }
            src.set!.call(this, url);
        } });
    });
    const renderer = await captureMap(page);
    await inDialog(page, 'Layers', async dialog => {
        await expect(dialog.getByRole('option', { name: 'Resort icons', exact: true })).toHaveJSProperty('selected', true);
    });
    await renderer.evaluate(map => { map.jumpTo({ center: [-100, 44], zoom: 1.5 }); });
    const resortIcons = () => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-icons'] })
        .map(feature => feature.properties.areaId));
    await expect.poll(resortIcons).toEqual(expect.arrayContaining(['alta', 'snowbird', 'beaver-mountain']));
    const iconRequests = () => page.evaluate(() => (window as ReviewWindow).resortIconRequests!);
    expect((await iconRequests()).some(({ url }) => url.endsWith('/alta.png'))).toBe(false);
    await showResortIcon(renderer, 'alta');
    expect(await renderer.evaluate(map => map.hasImage('ski-resort-image-heavenly'))).toBe(false);
    await showResortIcon(renderer, 'heavenly');
    await showResortIcon(renderer, 'alta');
    await expect.poll(() => renderer.evaluate(map => map.hasImage('ski-area-mountain') && map.hasImage('ski-resort-image-alta')
        && map.hasImage('ski-resort-image-heavenly'))).toBe(true);
    const requests = await iconRequests();
    expect(requests.filter(({ url }) => url.endsWith('/alta.png'))).toHaveLength(1);
    expect(new Set(requests.map(({ state }) => state))).toEqual(new Set(['ready']));
    await renderer.evaluate(map => { map.jumpTo({ center: [-100, 44], zoom: 1.5 }); });
    const start = await renderer.evaluate(map => {
        const source = map.getSource<GeoJSONSource>('ski-areas')!.serialize();
        if (typeof source.data === 'string' || source.data.type !== 'FeatureCollection') throw new Error('Missing resort points');
        const points = Object.fromEntries(source.data.features.map(feature => [
            feature.id, feature.geometry.type === 'Point' && feature.geometry.coordinates,
        ]));
        return { points, count: source.data.features.length, clustered: Boolean(source.cluster), center: map.getCenter().toArray(), zoom: map.getZoom() };
    });
    expect(start.count).toBe(locations.locations.length);
    expect(start.points).toEqual(Object.fromEntries(locations.locations.map(({ id }) => [id, resortPoint(id)])));
    expect(start.clustered).toBe(false);
    await setColor(page, 'pass');
    await expect.poll(resortIcons).toHaveLength(0);
    await inDialog(page, 'Layers', dialog => expect(dialog.getByRole('list', { name: 'Resort map key' })).toContainText('Multiple passes'));
    await expect.poll(() => renderer.evaluate(map => {
        const data = map.getSource<GeoJSONSource>('ski-areas')!.serialize().data;
        return typeof data === 'object' && data.type === 'FeatureCollection'
            ? new Set(data.features.map(feature => feature.properties?.color)).size : 0;
    })).toBeGreaterThan(1);
    expect(await renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() })))
        .toEqual({ center: start.center, zoom: start.zoom });
    await renderer.dispose();
});

test('uses contrasting logo backings and explains missing operating reports on hover', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await showResortIcon(renderer, 'alta');
    await showResortIcon(renderer, 'stowe');
    const backings = () => renderer.evaluate(map => ['stowe', 'alta'].map(id => {
        const image = map.hasImage(`ski-resort-image-${id}`) && map.getImage(`ski-resort-image-${id}`).data;
        if (!image) return null;
        const offset = (2 * image.width + Math.floor(image.width / 2)) * 4;
        return Array.from(image.data.slice(offset, offset + 4));
    }));
    const logos: (keyof typeof runtimeIcons)[] = ['resort-icons/stowe.ico', 'resort-icons/alta.png'];
    if (logos.every(file => hasSkiAsset(`runtime/${file}`))) {
        await expect.poll(backings).toEqual([[237, 245, 250, 255], [24, 41, 56, 255]]);
    }

    const center = resortPoint('stowe');
    const position = await renderer.evaluate((map, center) => map.project(center), center);
    await page.getByTestId('ski-status-map').locator('canvas').hover({ position: { x: position.x, y: position.y } });
    const preview = page.getByRole('group', { name: 'Stowe Mountain Resort map preview' });
    await expect(preview).toContainText('Skiing status unknown');
    const conditions = resultRow(page, 'Stowe Mountain Resort').getByRole('link', { name: 'Check official conditions' });
    const stoweConditions = areas.find(area => area.id === 'stowe')?.reportUrl;
    expect(stoweConditions).toMatch(/^https:\/\/www\.stowe\.com\//);
    await expect(conditions).toHaveAttribute('href', stoweConditions!);
    await conditions.hover();
    await expect(conditions).toBeVisible();
    await renderer.dispose();
});

test('keeps pass badge anchors behind the globe counts and highlights a selected resort', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    await setColor(page, 'pass');
    await inDialog(page, 'Layers', async dialog => {
        const legend = dialog.getByRole('list', { name: 'Resort map key' });
        await expect(legend.locator('img')).toHaveCount(4);
        await expect.poll(() => legend.locator('img').evaluateAll(images => images.every(image =>
            image instanceof HTMLImageElement && image.naturalWidth >= 32 && new URL(image.src).origin === location.origin))).toBe(true);
    });
    await expect.poll(() => renderer.evaluate(map => map.hasImage('ski-status-pass-badge-ikon-plus'))).toBe(true);
    expect(await renderer.evaluate(map => map.getLayoutProperty('ski-status-selected-pass-badge', 'visibility'))).toBe('none');
    const badgeIds = () => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-status-pass-badges'] })
        .map(feature => feature.properties.areaId));
    await renderer.evaluate(map => { map.jumpTo({ center: [-100, 44], zoom: 1.5 }); });
    await expect.poll(badgeIds).toEqual(expect.arrayContaining(['alta', 'snowbird']));
    const separation = await renderer.evaluate((map, [first, second]) => {
        const a = map.project(first);
        const b = map.project(second);
        return Math.hypot(a.x - b.x, a.y - b.y);
    }, [resortPoint('alta'), resortPoint('snowbird')]);
    expect(separation).toBeLessThan(4);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 3 }); });
    await expect.poll(badgeIds).toEqual(expect.arrayContaining(['alta', 'snowbird']));
    const center = resortPoint('alta');
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 4.5 }); }, center);
    await expect.poll(() => renderer.evaluate((map, center) => {
        const { x, y } = map.project(center);
        return map.queryRenderedFeatures([x + 8, y], { layers: ['ski-status-pass-badges'] })
            .some(feature => feature.properties.areaId === 'alta');
    }, center)).toBe(true);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('Alta Ski Area');
    await result(page, 'Alta Ski Area').click();
    await expect(resort(page, 'Alta Ski Area').getByRole('link', { name: 'Ikon', exact: true }).locator('img')).toBeVisible();
    await setPass(page, 'Mountain Collective');
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-status-selected-pass-badge'] })
        .some(feature => feature.properties.areaId === 'alta' && feature.properties.passBadge === 'mountain-collective-plus'))).toBe(true);
    await setColor(page, 'default');
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-status-selected-pass-badge'] }).length)).toBe(0);
    await renderer.dispose();
});

test('keeps globe icons compact and grows them at fractional zooms', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    const selectionVisible = () => renderer.evaluate(map => map.getStyle().layers.some(layer =>
        'source' in layer && layer.source === 'ski-area-selection' && layer.layout?.visibility !== 'none'));
    expect(await selectionVisible()).toBe(false);
    const id = 'bosques-de-monterreal';
    const center = resortPoint(id);
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 1.5 }); }, center);
    await expect.poll(() => renderer.evaluate(map => map.loaded() && !map.isMoving())).toBe(true);
    const hits = (offset: number) => renderer.evaluate((map, { center, offset }) => {
        const point = map.project(center);
        return map.queryRenderedFeatures([point.x + offset, point.y], { layers: ['ski-area-icons'] })
            .map(feature => feature.properties.areaId);
    }, { center, offset });
    const scale = () => evaluatedIconScale(renderer, 'ski-area-icons');
    const zoomTo = (zoom: number) => renderer.evaluate((map, zoom) => { map.jumpTo({ zoom }); }, zoom);
    await expect.poll(() => hits(0)).toContain(id);
    expect(await hits(4)).not.toContain(id);
    const point = await renderer.evaluate((map, center) => map.project(center), center);
    await page.locator('.maplibregl-canvas').click({ position: { x: point.x, y: point.y } });
    await expect(resort(page, 'Bosques de Monterreal')).toBeVisible();
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-selected-icon'] })
        .map(feature => feature.properties.areaId))).toContain(id);
    expect(await selectionVisible()).toBe(true);
    expect(await renderer.evaluate(map => map.getZoom())).toBe(1.5);
    await zoomTo(4.25);
    await expect.poll(scale).toBeCloseTo(0.6625, 3);
    await zoomTo(4.75);
    await expect.poll(scale).toBeCloseTo(0.7542, 3);
    await expect.poll(() => hits(6)).toContain(id);
    await zoomTo(9);
    await expect.poll(() => hits(10)).toContain(id);
    await page.getByRole('button', { name: 'Close details' }).click();
    await expect.poll(selectionVisible).toBe(false);
    await renderer.dispose();
});

test('shows a mountain when a resort icon fails and restores the icons after a background retry', async ({ page }) => {
    await prepare(page, null);
    let failedImage = false;
    let unavailable = true;
    await page.route(/\/runtime\/resort-icons\/[a-f0-9]{64}\/whaleback\.png$/, route => {
        if (!unavailable || route.request().resourceType() !== 'image') return route.fallback();
        failedImage = true;
        return route.abort();
    });
    const renderer = await captureMap(page, { state: 'degraded' });
    // Keep a second resort in the same viewport to check a successful load alongside the failure.
    await renderer.evaluate((map, center) => { map.jumpTo({ center, zoom: 8 }); }, resortPoint('whaleback'));
    const icons = () => renderer.evaluate(map => ({
        mountain: map.hasImage('ski-area-mountain'),
        available: map.hasImage('ski-resort-image-eastman-cross-country'),
        missing: map.hasImage('ski-resort-image-whaleback'),
        whaleback: map.queryRenderedFeatures({ layers: ['ski-area-icons'] }).some(feature => feature.properties.areaId === 'whaleback'),
    }));
    await expect.poll(icons).toEqual({ mountain: true, available: true, missing: false, whaleback: true });
    expect(failedImage).toBe(true);
    unavailable = false;
    await page.route(styleUrlGlob, route => route.fulfill({ json: baseStyle, headers: { 'access-control-allow-origin': '*' } }));
    await page.getByRole('button', { name: 'Retry background', exact: true }).click();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(icons).toEqual({ mountain: true, available: true, missing: true, whaleback: true });
    await renderer.dispose();
});

test('keeps a fallback dot if a pass image fails and restores the missing badge after a background retry', async ({ page }) => {
    await prepare(page, null);
    let unavailable = true;
    await page.route(url => url.pathname === passIconUrls.indy, route => unavailable ? route.abort() : route.fallback());
    const renderer = await captureMap(page, { state: 'degraded' });
    await setColor(page, 'pass');
    const anotherPassBadge = () => renderer.evaluate(map => map.hasImage('ski-status-pass-badge-ikon-plus'));
    await expect.poll(anotherPassBadge).toBe(true);
    expect(await renderer.evaluate(map => map.hasImage('ski-status-pass-badge-indy'))).toBe(false);
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('whaleback');
    await result(page, 'Whaleback Mountain').click();
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-points'] })
        .some(feature => feature.properties.areaId === 'whaleback'))).toBe(true);

    unavailable = false;
    await page.route(styleUrlGlob, route => route.fulfill({ json: baseStyle, headers: { 'access-control-allow-origin': '*' } }));
    await page.getByRole('button', { name: 'Retry background', exact: true }).click();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    expect(await renderer.evaluate(map => map.getProjection())).toEqual(skiBrowseProjection);
    await expect.poll(anotherPassBadge).toBe(true);
    await expect.poll(() => renderer.evaluate(map => map.hasImage('ski-status-pass-badge-indy'))).toBe(true);
    await renderer.dispose();
});

test('opens a full-width comparison and preserves the map, sort, filters, and selection across views', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const map = page.getByRole('region', { name: 'Map of ski areas' });
    await addLocationFilter(page, 'Utah');
    await results(page).getByRole('combobox', { name: 'Sort results' }).selectOption('verticalFt');
    await result(page, 'Alta Ski Area').click();
    await expect(resort(page, 'Alta Ski Area')).toBeVisible();
    const camera = await renderer.evaluate(map => {
        map.jumpTo({ center: [-111.72, 40.7], zoom: 9.5 });
        return { center: map.getCenter().toArray(), zoom: map.getZoom() };
    });
    await selectView(page, 'Compare');
    await expect(map).toBeHidden();
    await expect(comparison(page).getByRole('columnheader', { name: 'Vertical', exact: true })).toHaveAttribute('aria-sort', 'descending');
    await expect(resort(page, 'Alta Ski Area')).toBeVisible();
    await selectView(page, 'Map');
    await expect(map).toBeVisible();
    expect(await renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() }))).toEqual(camera);
    expect(await renderer.evaluate(map => map.getContainer() === document.querySelector('[data-testid="ski-status-map"]'))).toBe(true);
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ area: 'alta', region: 'region:US:UT', sort: 'verticalFt:desc', view: 'map' });
    await renderer.evaluate(map => { map.jumpTo({ center: [-106, 40], zoom: 8 }); });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(8);
    await page.goBack();
    await expect(map).toBeHidden();
    await selectView(page, 'Map');
    // Restoring the camera can wrap longitude through Mercator and change its last few bits.
    await expect.poll(() => renderer.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() }))).toEqual({
        center: [expect.closeTo(camera.center[0], 10), camera.center[1]], zoom: camera.zoom,
    });
    await selectView(page, 'Compare');
    await resort(page, 'Alta Ski Area').getByRole('button', { name: 'Close details' }).click();
    await expect.poll(async () => (await comparison(page).boundingBox())?.width ?? 0).toBe(1440);
    await renderer.dispose();
});

test('shows the sorted field with the map metric and carries sorting into Compare', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    await page.goto(`${path}?view=map&region=UT&sort=acres%3Adesc`);
    const list = results(page);
    await expect(list.getByRole('combobox', { name: 'Sort results' })).toHaveValue('acres');
    await setColor(page, 'summitFt');
    await expect(page.getByRole('button', { name: 'Layers', exact: true })).toHaveAccessibleDescription('Custom map layers');
    await expect(list.locator('li').first()).toContainText('Park City Mountain');
    await expect(list.locator('li').first().locator('dt')).toHaveText('Skiable area');
    await expect(list.locator('li').first()).toContainText('Summit elevation · 10,026 ft');
    await expect(list.locator('li').first()).toContainText('Skiing status unknown');
    await expect(page).toHaveURL(/sort=acres%3Adesc/);
    await page.reload();
    await list.getByRole('combobox', { name: 'Sort results' }).selectOption('liftCount');
    await expect(list.locator('li').first()).toContainText('Park City Mountain');
    await expect(list.locator('li').first().locator('dd')).toHaveText('42');
    await list.getByRole('combobox', { name: 'Sort results' }).selectOption('summitFt');
    await expect(list.locator('li').first()).toContainText('Alta Ski Area');
    await expect(list.locator('li').first().locator('dd')).toHaveText('11,068 ft');
    await expect(list.getByText(/^Summit elevation ·/)).toHaveCount(0);
    await expect(page).toHaveURL(/sort=summitFt%3Adesc/);
    await selectView(page, 'Compare');
    await expect(comparison(page).getByRole('columnheader', { name: 'Summit', exact: true })).toHaveAttribute('aria-sort', 'descending');
});

const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==', 'base64');

function evaluatedPaint(renderer: JSHandle<MapLibreMap>, layer: string, property: string) {
    return renderer.evaluate((map, { layer, property }) => {
        const paint = map.getLayer(layer)?.paint as {
            get: (key: string) => number | { value: { kind: string; value?: number } } | undefined;
        } | undefined;
        const value = paint?.get(property);
        return typeof value === 'number' ? value : value?.value.kind === 'constant' ? value.value.value : undefined;
    }, { layer, property });
}

function evaluatedIconScale(renderer: JSHandle<MapLibreMap>, layer: string) {
    return renderer.evaluate((map, layer) => {
        const layout = map.getLayer(layer)?.layout as { get: (key: string) => { constantOr: (fallback: number) => number } } | undefined;
        return layout?.get('icon-size').constantOr(0);
    }, layer);
}

test('fades state and province boundaries in at the western North America zoom', async ({ page }) => {
    const tileUrl = 'https://ski-boundaries.test/tiles/';
    const stateLayer = 'boundary_state';
    const countryLayer = 'boundary_country_inner';
    await prepare(page, {
        ...baseStyle,
        sources: { protomaps: { type: 'vector', tiles: [`${tileUrl}{z}/{x}/{y}.mvt`], minzoom: 3, maxzoom: 3 } },
        layers: [
            ...baseStyle.layers,
            { id: stateLayer, type: 'line', source: 'protomaps', 'source-layer': 'boundaries', minzoom: 4,
                filter: ['any',
                    ['all', ['==', ['get', 'kind_detail'], 4], ['>=', ['zoom'], 6]],
                    ['all', ['==', ['get', 'kind'], 'macroregion'], ['<', ['zoom'], 6]],
                ],
            },
            { id: countryLayer, type: 'line', source: 'protomaps', 'source-layer': 'boundaries',
                filter: ['==', ['get', 'kind_detail'], 2], paint: { 'line-opacity': 1 },
            },
        ],
    });
    // Tile 3/1/2 has parallel country, macroregion, region, and county lines.
    const boundaries = Buffer.from('GrYBCgpib3VuZGFyaWVzGgRraW5kGgtraW5kX2RldGFpbCIJCgdjb3VudHJ5IgIoAiINCgttYWNyb3JlZ2lvbiICKAMiCAoGcmVnaW9uIgIoBCII'
        + 'CgZjb3VudHkiAigGKIAgeAISExIEAAABARgCIgkJrBacOwrkDwASExIEAAIBAxgCIgkJrBaUPArkDwASExIEAAQBBRgCIgkJrBaMPQrkDwASExIE'
        + 'AAYBBxgCIgkJrBaEPgrkDwA=', 'base64');
    const headers = { 'access-control-allow-origin': '*' };
    await page.route(`${tileUrl}**`, route => route.fulfill({
        headers, body: new URL(route.request().url()).pathname === '/tiles/3/1/2.mvt' ? boundaries : Buffer.alloc(0),
    }));
    await page.route('https://tiles.mapterhorn.com/**', route => route.fulfill({ headers, contentType: 'image/png', body: tile }));
    await page.route(`${snowDepthTileEndpoint}**`, route => route.fulfill({ headers, contentType: 'image/png', body: tile }));
    const renderer = await captureMap(page);
    const zoomTo = (zoom: number) => renderer.evaluate((map, zoom) => { map.jumpTo({ center: [-115, 43], zoom }); }, zoom);
    const kindsIn = (layer: string) => renderer.evaluate((map, layer) => [...new Set(map.queryRenderedFeatures({ layers: [layer] })
        .map(feature => feature.properties.kind))].sort(), layer);
    const stateOpacity = () => evaluatedPaint(renderer, stateLayer, 'line-opacity');
    await zoomTo(4.5);
    await expect.poll(() => kindsIn(stateLayer)).toEqual(['macroregion', 'region']);
    await expect.poll(() => kindsIn(countryLayer)).toEqual(['country']);
    await setLayer(page, 'Terrain relief', true);
    await setLayer(page, 'Snow depth', true);
    const layerOrder = ['ski-terrain-relief', 'ski-snow-depth', stateLayer, countryLayer, 'ski-area-points'];
    expect(await renderer.evaluate((map, ids) => map.getStyle().layers.map(layer => layer.id)
        .filter(id => ids.includes(id)), layerOrder)).toEqual(layerOrder);

    for (const [zoom, expected] of [[4.5, 0.625], [6, 1], [5, 0.75], [4, 0.5], [3.5, 0.25], [2.75, 0]]) {
        await zoomTo(zoom);
        await expect.poll(stateOpacity).toBeCloseTo(expected, 3);
        expect(await evaluatedPaint(renderer, countryLayer, 'line-opacity')).toBe(1);
    }
    await expect.poll(() => kindsIn(stateLayer)).toEqual([]);
    await zoomTo(6);
    await expect.poll(() => kindsIn(stateLayer)).toEqual(['region']);
    await renderer.dispose();
});

test('fades in only major highways at regional zoom above the snow and relief layers', async ({ page }) => {
    const roadsUrl = 'https://tiles.example.test/roads/';
    await prepare(page, {
        ...baseStyle,
        sources: { protomaps: { type: 'vector', tiles: [`${roadsUrl}{z}/{x}/{y}.mvt`], minzoom: 6, maxzoom: 6 } },
        layers: [
            ...baseStyle.layers,
            { id: 'road_mot_case_noramp', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 5, paint: { 'line-color': '#1a1a1a' } },
            { id: 'road_minor_case', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 13 },
            { id: 'place_city_dot_z7', type: 'symbol', source: 'protomaps', 'source-layer': 'places' },
        ],
    });
    // One vector tile with parallel motorway, trunk, primary, residential, and ramp features.
    const roadsTile = Buffer.from('GrgBCgVyb2FkcxIREgIAABgCIgkJoAbkGQqAMgASERICAAEYAiIJCaAGuBwKgDIAEhESAgACGAIiCQmgBowfCoAy'
        + 'ABIREgIAAxgCIgkJoAbgIQqAMgASERICAAQYAiIJCaAGtCQKgDIAGgtraW5kX2RldGFpbCIKCghtb3RvcndheSIHCgV0cnVuayIJCgdwcmltYXJ5'
        + 'Ig0KC3Jlc2lkZW50aWFsIg8KDW1vdG9yd2F5X2xpbmsogCB4Ag==', 'base64');
    const headers = { 'access-control-allow-origin': '*' };
    await page.route(`${roadsUrl}**`, route => route.fulfill({ headers, contentType: 'application/vnd.mapbox-vector-tile', body: roadsTile }));
    await page.route('https://tiles.mapterhorn.com/**', route => route.fulfill({ headers, contentType: 'image/png', body: tile }));
    await page.route(`${snowDepthTileEndpoint}**`, route => route.fulfill({ headers, contentType: 'image/png', body: tile }));
    const renderer = await captureMap(page);
    await setLayer(page, 'Terrain relief', true);
    await setLayer(page, 'Snow depth', true);
    const layerOrder = ['ski-terrain-relief', 'ski-snow-depth', regionalRoadLayer, 'place_city_dot_z7', 'ski-area-points'];
    expect(await renderer.evaluate((map, layerOrder) => map.getStyle().layers.map(layer => layer.id)
        .filter(id => layerOrder.includes(id)), layerOrder)).toEqual(layerOrder);

    const center: [number, number] = [-120.77839, 47.25];
    const roadClasses = () => renderer.evaluate((map, layer) => [...new Set(map.queryRenderedFeatures({ layers: [layer] })
        .map(feature => feature.properties.kind_detail))].sort(), regionalRoadLayer);
    const opacity = () => evaluatedPaint(renderer, regionalRoadLayer, 'line-opacity');
    const setZoom = (zoom: number) => renderer.evaluate((map, camera) => { map.jumpTo(camera); }, { center, zoom });
    await setZoom(6.75);
    await expect.poll(roadClasses).toEqual(['motorway', 'trunk']);
    await expect.poll(opacity).toBeCloseTo(0.14, 3);

    await setZoom(9.6);
    await expect.poll(() => evaluatedPaint(renderer, regionalRoadLayer, 'line-width')).toBeCloseTo(2, 3);
    for (const [zoom, expected] of [[5.5, 0], [6.25, 0.06], [8.75, 0.38], [9.6, 0.68], [11, 0.4533], [12, 0]]) {
        await setZoom(zoom);
        await expect.poll(opacity).toBeCloseTo(expected, 3);
    }
    await expect.poll(roadClasses).toEqual([]);
    expect(await renderer.evaluate(map => map.getPaintProperty('road_mot_case_noramp', 'line-color'))).toBe('#1a1a1a');
    expect(await renderer.evaluate(map => map.getLayer('road_minor_case')?.minzoom)).toBe(13);
    await renderer.dispose();
});

test('shows route shields for numbered highways at the Tahoe zoom', async ({ page }) => {
    const tileUrl = 'https://ski-shields.test/roads/';
    const fontUrl = 'https://ski-shields.test/fonts/';
    await prepare(page, {
        ...baseStyle, glyphs: `${fontUrl}{fontstack}/{range}.pbf`,
        sources: { protomaps: { type: 'vector', tiles: [`${tileUrl}{z}/{x}/{y}.mvt`], minzoom: 9, maxzoom: 9 } },
        layers: [
            ...baseStyle.layers,
            { id: 'provider-roads', type: 'line', source: 'protomaps', 'source-layer': 'roads' },
            { id: 'provider-towns', type: 'symbol', source: 'protomaps', 'source-layer': 'places' },
        ],
    });
    // This tile has three numbered highways, a road without a reference, and a numbered ramp.
    const roads = Buffer.from('GrECCgVyb2FkcxIWEggAAAEBAgIDAxgCIggJQLQQCoA/ABIWEggABAEFAgYDBxgCIggJQJAXCoA/ABIWEggACAEJAgoDCxgCIggJQOwdC'
        + 'oA/ABIQEgIABBgCIggJQMgkCoA/ABIWEggADAENAgIDAxgCIggJQKQrCoA/ABoLa2luZF9kZXRhaWwaA3JlZhoHbmV0d29yaxoLc2hpZW'
        + 'xkX3RleHQiCgoIbW90b3J3YXkiDAoKSSA4MDtDQSA4OSIGCgRVUzpJIgQKAjgwIgcKBXRydW5rIgcKBVVTIDUwIgcKBVVTOlVTIgQKAjU'
        + 'wIgkKB3ByaW1hcnkiDQoLQ0EgODk7Q0EgMjgiBwoFVVM6Q0EiBAoCODkiDwoNbW90b3J3YXlfbGluayIGCgRJIDgwKIAgeAI=', 'base64');
    // Supply glyph metrics for 80, 50, and CA 89 so the renderer can place the shields offline.
    const glyphs = Buffer.from('CscDGj8IIBIxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgBIAEoADACOA4aPwgwEjEAAAAAA'
        + 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAEgASgAMAI4Dho/CDUSMQAAAAAAAAAAAAAAAAAAAAAAAA'
        + 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYASABKAAwAjgOGj8IOBIxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
        + 'AAAAAAAAAAAAAAAAAAAAAABgBIAEoADACOA4aPwg5EjEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
        + 'AAAAGAEgASgAMAI4Dho/CEMSMQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYASABKAAwAjgOG'
        + 'j8IQRIxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgBIAEoADACOA4=', 'base64');
    const headers = { 'access-control-allow-origin': '*' };
    await page.route(`${tileUrl}**`, route => route.fulfill({ headers, body: roads }));
    await page.route(`${fontUrl}**`, route => route.fulfill({ headers, body: glyphs }));
    const renderer = await captureMap(page);
    const center: [number, number] = [-120.07693, 39.10];
    const zoomTo = (zoom: number) => renderer.evaluate((map, camera) => { map.jumpTo(camera); }, { center, zoom });
    const visibleReferences = () => renderer.evaluate((map, layer) => [...new Set(map.queryRenderedFeatures({ layers: [layer] })
        .map(feature => feature.properties.ref))].sort(), highwayShieldLayer);
    await zoomTo(8.5);
    await expect.poll(visibleReferences).toEqual([]);
    await zoomTo(9.175);
    await expect.poll(() => evaluatedPaint(renderer, highwayShieldLayer, 'icon-opacity')).toBeCloseTo(0.5, 3);
    await zoomTo(9.6);
    await expect.poll(visibleReferences).toEqual(['CA 89;CA 28', 'I 80;CA 89', 'US 50']);
    await expect.poll(() => evaluatedPaint(renderer, highwayShieldLayer, 'text-opacity')).toBeCloseTo(1, 3);
    const layers = [regionalRoadLayer, highwayShieldLayer, 'provider-towns', 'ski-area-names'];
    expect(await renderer.evaluate((map, ids) => map.getStyle().layers.map(layer => layer.id)
        .filter(id => ids.includes(id)), layers)).toEqual(layers);
    expect(await renderer.evaluate(map => map.listImages().filter(id => id.startsWith('ski-shield-')).sort()))
        .toEqual(['ski-shield-interstate', 'ski-shield-route', 'ski-shield-us-highway']);
    await renderer.dispose();
});

test('fades hillshade in at regional zoom after the visible tiles finish loading', async ({ page }) => {
    await prepare(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    let terrainRequests = 0;
    let releaseTiles = () => {};
    const waitForTiles = new Promise<void>(resolve => { releaseTiles = resolve; });
    await page.route('https://tiles.mapterhorn.com/**', async route => {
        terrainRequests++;
        if (terrainRequests > 1) await waitForTiles;
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body: tile });
    });
    const renderer = await captureMap(page);
    const firstTile = await renderer.evaluateHandle(map => {
        const status = { loaded: false };
        const onTile = (event: MapSourceDataEvent) => {
            if (event.sourceId !== 'ski-terrain-dem' || !event.tile?.dem) return;
            status.loaded = true;
            map.off('sourcedata', onTile);
        };
        map.on('sourcedata', onTile);
        return status;
    });
    try {
        await setLayer(page, 'Terrain relief', true);
        await expect.poll(() => renderer.evaluate(map => map.getLayer('ski-terrain-relief')?.type)).toBe('hillshade');
        expect(terrainRequests).toBe(0);
        await renderer.evaluate(map => { map.jumpTo({ center: [-111.635515, 40.573361], zoom: 6 }); });
        await expect.poll(() => terrainRequests).toBeGreaterThan(1);
        await expect.poll(() => firstTile.evaluate(status => status.loaded)).toBe(true);
        expect(await renderer.evaluate(map => map.getPaintProperty('ski-terrain-relief', 'hillshade-exaggeration'))).toBe(0);
    } finally {
        releaseTiles();
    }

    const strength = () => evaluatedPaint(renderer, 'ski-terrain-relief', 'hillshade-exaggeration');
    await expect.poll(strength).toBeCloseTo(0.15, 3);
    expect(await renderer.evaluate(map => map.getPaintProperty('ski-terrain-relief', 'hillshade-exaggeration-transition')))
        .toEqual({ duration: 280 });
    for (const [zoom, expected] of [[4, 0], [4.5, 0.04], [5.5, 0.115], [8, 0.22], [10, 0.29], [13, 0.4]]) {
        await renderer.evaluate((map, zoom) => { map.jumpTo({ zoom }); }, zoom);
        await expect.poll(strength).toBeCloseTo(expected, 3);
    }
    expect(await renderer.evaluate(map => Boolean(map.getLayer('background')))).toBe(true);
    await setLayer(page, 'Terrain relief', false);
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-terrain-dem')))).toBe(false);
    await firstTile.dispose();
    await renderer.dispose();
});

test('fades optional snow depth tiles out as the resort terrain appears', async ({ page }) => {
    await prepare(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const requests: URL[] = [];
    let releaseTiles = () => {};
    const waitForTiles = new Promise<void>(resolve => { releaseTiles = resolve; });
    await page.route(`${snowDepthTileEndpoint}**`, async route => {
        requests.push(new URL(route.request().url()));
        await waitForTiles;
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body: tile });
    });
    const renderer = await captureMap(page);
    const opacity = () => evaluatedPaint(renderer, 'ski-snow-depth', 'raster-opacity');
    try {
        await inDialog(page, 'Layers', async dialog => {
            const toggle = dialog.getByRole('checkbox', { name: 'Snow depth', exact: true });
            await expect(toggle).not.toBeChecked();
            await expect(toggle).toHaveAccessibleDescription('Contiguous U.S.');
            await toggle.check();
            const key = dialog.getByRole('region', { name: 'Estimated snow depth (in)' });
            await expect(key.getByRole('listitem')).toHaveCount(11);
            await expect(key).toContainText('0.39–2');
            await expect(key.getByRole('link', { name: 'NOAA source' })).toHaveAttribute('href', 'https://www.nohrsc.noaa.gov/nsa/');
        });
        await expect(page).toHaveURL(/snowDepth=1/);
        await expect(page.getByRole('button', { name: 'Layers', exact: true })).toHaveAccessibleDescription('Custom map layers');
        expect(requests).toHaveLength(0);
        await renderer.evaluate(map => { map.jumpTo({ center: [138, 36], zoom: 7 }); });
        await expect.poll(() => renderer.evaluate(map => map.loaded())).toBe(true);
        expect(requests).toHaveLength(0);

        await renderer.evaluate(map => { map.jumpTo({ center: [-106, 39.5], zoom: 6 }); });
        await expect.poll(() => requests.length).toBeGreaterThan(0);
        expect(requests[0].searchParams.get('layers')).toBe('show:3');
        expect(requests[0].searchParams.get('transparent')).toBe('true');
        const bounds = requests[0].searchParams.get('bbox')?.split(',').map(Number);
        expect(bounds).toHaveLength(4);
        expect(bounds?.every(Number.isFinite)).toBe(true);
        expect(await opacity()).toBe(0);
    } finally {
        releaseTiles();
    }

    await expect.poll(opacity).toBeCloseTo(0.26, 3);
    await expect.poll(() => renderer.evaluate(map => map.getPaintProperty('ski-snow-depth', 'raster-opacity-transition')))
        .toEqual({ duration: 280 });
    for (const [zoom, expected] of [[4.5, 0.05], [7, 0.39], [9, 0.52], [10, 0.34], [11, 0.16], [13, 0.02], [14, 0], [8, 0.52]]) {
        await renderer.evaluate((map, zoom) => { map.jumpTo({ zoom }); }, zoom);
        await expect.poll(opacity).toBeCloseTo(expected, 3);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => renderer.evaluate(map => map.getPaintProperty('ski-snow-depth', 'raster-fade-duration'))).toBe(0);
    await setFilter(page, 'Units', 'metric');
    await inDialog(page, 'Layers', dialog => expect(dialog.getByRole('region', { name: 'Estimated snow depth (cm)' })).toContainText('1–5.1'));
    await setLayer(page, 'Snow depth', false);
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-snow-depth-tiles')))).toBe(false);
    await expect(page).not.toHaveURL(/snowDepth=1/);
    await renderer.dispose();
});

test('keeps the basemap available when snow depth fails and can load it again', async ({ page }) => {
    await prepare(page);
    let unavailable = true;
    await page.route(`${snowDepthTileEndpoint}**`, route => unavailable
        ? route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'Snow depth unavailable' })
        : route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', body: tile }));
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-106, 39.5], zoom: 6 }); });
    const error = page.getByText('Snow depth unavailable.', { exact: true });
    await setLayer(page, 'Snow depth', true);
    await expect(error).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await renderer.evaluate(map => { map.jumpTo({ zoom: 14 }); });
    await expect(error).toBeHidden();
    await renderer.evaluate(map => { map.jumpTo({ zoom: 6 }); });
    await expect(error).toBeVisible();
    await setLayer(page, 'Snow depth', false);
    await expect(error).toBeHidden();
    unavailable = false;
    await setLayer(page, 'Snow depth', true);
    await expect.poll(() => evaluatedPaint(renderer, 'ski-snow-depth', 'raster-opacity')).toBeCloseTo(0.26, 3);
    await expect(error).toBeHidden();
    await renderer.dispose();
});

test('fades collision-managed resort names in as users zoom closer', async ({ page }) => {
    await prepare(page, {
        ...baseStyle, glyphs: 'https://ski-map.test/font/{fontstack}/{range}.pbf',
        sources: { carto: { type: 'vector', tiles: ['https://ski-map.test/{z}/{x}/{y}.pbf'] } },
        layers: [...baseStyle.layers, { id: 'carto-labels', type: 'symbol', source: 'carto', 'source-layer': 'places', minzoom: 18 }],
    });
    await page.route('https://ski-map.test/**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: Buffer.alloc(0) }));
    const renderer = await captureMap(page);
    for (const [zoom, expected] of [[7, 0], [7.5, 0.26], [8, 0.52], [9.5, 1]]) {
        await renderer.evaluate((map, zoom) => { map.jumpTo({ center: [-111.635515, 40.573361], zoom }); }, zoom);
        await expect.poll(() => evaluatedPaint(renderer, 'ski-area-names', 'text-opacity')).toBeCloseTo(expected, 3);
    }
    expect(await renderer.evaluate(map => map.getLayoutProperty('ski-area-names', 'text-allow-overlap'))).toBeUndefined();
    await renderer.dispose();
});

test('fades peak icons in before their labels and prioritizes trail-map peaks', async ({ page }) => {
    const tileUrl = 'https://ski-peaks.test/tiles/';
    await prepare(page, {
        ...baseStyle,
        sources: { protomaps: { type: 'vector', tiles: [`${tileUrl}{z}/{x}/{y}.mvt`], minzoom: 8, maxzoom: 8 } },
        layers: [...baseStyle.layers, { id: 'provider-roads', type: 'line', source: 'protomaps', 'source-layer': 'roads' }],
    });
    // Nearby Peak has an elevation. Lower Peak has none. The other features test the spatial and name filters.
    const tile = Buffer.from('Gu0BeAIKBHBvaXMogCAaBGtpbmQaBG5hbWUaCWVsZXZhdGlvbiIGCgRwZWFrIg0KC05lYXJieSBQZWFrIgMoxBMiEgoQU2FyZ2VudCBNb3VudG'
        + 'FpbiIICgZzYWRkbGUiDwoNTmVhcmJ5IFNhZGRsZSIKCghGYXIgUGVhayIMCgpMb3dlciBQZWFrEhESBgAAAQECAhgBIgUJ+BnOAxIPEgQAAAED'
        + 'GAEiBQnwGqIEEg0SAgAAGAEiBQnIGr4FEg8SBAAEAQUYASIFCewbiAQSDxIEAAABBhgBIgUJriSUAxIPEgQAAAEHGAEiBQnQG9IE', 'base64');
    await page.route(`${tileUrl}**`, route => route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        body: new URL(route.request().url()).pathname === '/tiles/8/45/92.mvt' ? tile : Buffer.alloc(0),
    }));
    const renderer = await captureMap(page);
    const center = resortPeaks.find(({ id }) => id === 'sargents-brundage')!.coordinates as [number, number];
    const zoomTo = (zoom: number) => renderer.evaluate((map, camera) => { map.jumpTo(camera); }, { center, zoom });
    const peakNames = (layer: string) => renderer.evaluate((map, layer) => [...new Set(map.queryRenderedFeatures({ layers: [layer] })
        .map(feature => feature.properties.name))].sort(), layer);
    const peakHasLabel = (layer: string, coordinates: [number, number], name: string) => renderer.evaluate((map, { layer, coordinates, name }) => {
        const { x, y } = map.project(coordinates);
        // The label sits below the triangle. Query past the icon's hit area.
        return map.queryRenderedFeatures([[x - 18, y + 12], [x + 18, y + 32]], { layers: [layer] })
            .some(feature => feature.properties.name === name);
    }, { layer, coordinates, name });
    const peakText = (layer: string, name: string) => renderer.evaluate((map, { layer, name }) => {
        const feature = map.queryRenderedFeatures({ layers: [layer] }).find(feature => feature.properties.name === name);
        if (!feature) return;
        const layout = map.getLayer(layer)?.layout as {
            get: (property: 'text-field') => { evaluate: (feature: MapGeoJSONFeature, state: object) => { toString: () => string } };
        } | undefined;
        return layout?.get('text-field').evaluate(feature, {}).toString();
    }, { layer, name });

    await zoomTo(7.5);
    expect(await peakNames(trailMapPeakLayer)).toEqual([]);
    const nearbyCoordinates: [number, number] = [-116.148834, 45.033016];
    for (const peak of [
        { layer: trailMapPeakLayer, coordinates: center, name: 'Sargents', labelZoom: 10, size: 1 },
        { layer: nearbyPeakLayer, coordinates: nearbyCoordinates, name: 'Nearby Peak', labelZoom: 12, size: 0.78 },
    ]) {
        for (const [offset, scale, opacity] of [[-2, 0.55, 0.28], [-1, 0.78, 0.65], [0, 1, 0.85]]) {
            await zoomTo(peak.labelZoom + offset);
            await expect.poll(() => peakNames(peak.layer)).toContain(peak.name);
            await expect.poll(() => evaluatedIconScale(renderer, peak.layer)).toBeCloseTo(scale * peak.size, 3);
            await expect.poll(() => evaluatedPaint(renderer, peak.layer, 'icon-opacity')).toBeCloseTo(opacity, 3);
            await expect.poll(() => peakHasLabel(peak.layer, peak.coordinates, peak.name)).toBe(offset === 0);
            await expect.poll(() => peakText(peak.layer, peak.name)).toBe(offset === 0 ? peak.name : '');
        }
    }
    await zoomTo(13);
    await expect.poll(() => peakNames(nearbyPeakLayer)).toEqual(['Lower Peak', 'Nearby Peak']);
    expect(await peakText(nearbyPeakLayer, 'Lower Peak')).toBe('Lower Peak');
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    const tooltip = page.locator('.ski-area-popup-hover .maplibregl-popup-content');
    const hoverPeak = async (coordinates: [number, number], text: string) => {
        const position = await renderer.evaluate((map, point) => map.project(point), coordinates);
        await canvas.hover({ position });
        await expect(tooltip).toBeVisible();
        await expect.poll(() => tooltip.innerText()).toBe(text);
    };
    await hoverPeak(center, 'Sargents · Trail map\n7,803 ft');
    await tooltip.hover();
    await page.waitForTimeout(250);
    await expect(tooltip).toBeVisible();
    await hoverPeak(nearbyCoordinates, 'Nearby Peak\n8,202 ft');
    await hoverPeak([-116.111755, 45.017001], 'Lower Peak');
    const layersButton = page.getByRole('button', { name: 'Layers', exact: true });
    await layersButton.click();
    await page.getByLabel('Peaks and terrain in view').selectOption({ label: 'Sargents · Peak' });
    const selectedPeak = page.getByRole('region', { name: 'Selected map feature' });
    await expect(selectedPeak).toContainText('7,803 ft');
    await expect(selectedPeak).not.toContainText('Status');
    await page.keyboard.press('Escape');
    await expect(layersButton).toBeFocused();

    await setFilter(page, 'Units', 'metric');
    await expect.poll(() => peakText(trailMapPeakLayer, 'Sargents')).toBe('Sargents');
    await hoverPeak(center, 'Sargents · Trail map\n2,378 m');
    await hoverPeak(nearbyCoordinates, 'Nearby Peak\n2,500 m');

    await setLayer(page, 'Mountain peaks', false);
    await expect(page).toHaveURL(/(?:\?|&)peaks=0(?:&|$)/);
    expect(await renderer.evaluate(map => Boolean(map.getSource('ski-resort-peaks')))).toBe(false);
    await expect(tooltip).toBeHidden();
    await setLayer(page, 'Mountain peaks', true);
    await expect.poll(() => peakNames(trailMapPeakLayer)).toEqual(['Sargents']);
    await expect.poll(() => peakNames(nearbyPeakLayer)).toEqual(['Lower Peak', 'Nearby Peak']);
    await expect.poll(() => peakText(trailMapPeakLayer, 'Sargents')).toBe('Sargents');

    await renderer.evaluate(map => { map.jumpTo({ center: [-115.92, 45.04] }); });
    await expect.poll(() => renderer.evaluate(map => map.querySourceFeatures('protomaps', { sourceLayer: 'pois' })
        .some(feature => feature.properties.name === 'Far Peak') && map.loaded())).toBe(true);
    expect(await peakNames(nearbyPeakLayer)).toEqual([]);
    await renderer.dispose();
});

test('keeps trail-map peaks on the fallback background and after a retry', async ({ page }) => {
    await prepare(page, null);
    const renderer = await captureMap(page, { state: 'degraded' });
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.54, 40.613], zoom: 13 }); });
    const showsJupiter = () => renderer.evaluate((map, layer) => map.queryRenderedFeatures({ layers: [layer] })
        .some(feature => feature.properties.name === 'Jupiter Peak'), trailMapPeakLayer);
    await expect.poll(showsJupiter).toBe(true);
    expect(await renderer.evaluate(map => map.getGlyphs())).toBeNull();
    await page.route(styleUrlGlob, route => route.fulfill({ json: baseStyle, headers: { 'access-control-allow-origin': '*' } }));
    await page.getByRole('button', { name: 'Retry background', exact: true }).click();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(showsJupiter).toBe(true);
    await renderer.dispose();
});

test('keeps the basemap and trail-map peaks when the provider only supplies roads', async ({ page }) => {
    const tileUrl = 'https://ski-roads-only.test/';
    await prepare(page, {
        ...baseStyle,
        sources: { provider: { type: 'vector', url: `${tileUrl}tiles.json` } },
        layers: [...baseStyle.layers, { id: 'provider-roads', type: 'line', source: 'provider', 'source-layer': 'roads' }],
    });
    const headers = { 'access-control-allow-origin': '*' };
    await page.route(`${tileUrl}tiles/**`, route => route.fulfill({ headers, body: Buffer.alloc(0) }));
    await page.route(`${tileUrl}tiles.json`, route => route.fulfill({ headers, json: {
        tilejson: '3.0.0', tiles: [`${tileUrl}tiles/{z}/{x}/{y}.mvt`],
        vector_layers: [{ id: 'roads', fields: {} }],
    } }));
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.54, 40.613], zoom: 12 }); });
    await expect.poll(() => renderer.evaluate((map, layer) => map.queryRenderedFeatures({ layers: [layer] })
        .some(feature => feature.properties.name === 'Jupiter Peak'), trailMapPeakLayer)).toBe(true);
    expect(await renderer.evaluate((map, layer) => Boolean(map.getLayer(layer)), nearbyPeakLayer)).toBe(false);
    await renderer.dispose();
});

test('clears an old terrain relief error when a fresh source loads', async ({ page }) => {
    await prepare(page);
    let unavailable = true;
    let recoveredTiles = 0;
    await page.route('https://tiles.mapterhorn.com/**', route => {
        const headers = { 'access-control-allow-origin': '*' };
        if (unavailable) return route.fulfill({ status: 503, headers, body: 'Terrain unavailable' });
        recoveredTiles++;
        return route.fulfill({ headers, contentType: 'image/png', body: tile });
    });
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-111.635515, 40.573361], zoom: 10 }); });
    const error = page.getByText('Terrain relief unavailable.', { exact: true });
    await setLayer(page, 'Terrain relief', true);
    await expect(error).toBeVisible();
    await setLayer(page, 'Terrain relief', false);
    await expect.poll(() => renderer.evaluate(map => Boolean(map.getSource('ski-terrain-dem')))).toBe(false);

    unavailable = false;
    await setLayer(page, 'Terrain relief', true);
    await expect.poll(() => recoveredTiles).toBeGreaterThan(0);
    await expect.poll(() => renderer.evaluate(map => map.isSourceLoaded('ski-terrain-dem'))).toBe(true);
    await expect.poll(() => renderer.evaluate(map => map.getPaintProperty('ski-terrain-relief', 'hillshade-exaggeration-transition')))
        .toEqual({ duration: 0 });
    await expect(error).toBeHidden();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await renderer.dispose();
});

test('loads and filters resort terrain by zoom and pass using byte ranges', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const requests: string[] = [];
    page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname.endsWith('/resort-terrain.pmtiles') && !url.searchParams.has('import')) requests.push(request.headers().range ?? '');
    });
    const renderer = await captureMap(page);
    await inDialog(page, 'Layers', dialog => expect(dialog.getByRole('checkbox', { name: 'Ski terrain', exact: true })).toBeChecked());
    expect(requests).toEqual([]);

    const layers = ['ski-resort-footprints', 'ski-resort-lifts', 'ski-resort-runs', 'ski-resort-lift-stations'];
    const counts = () => renderer.evaluate((map, ids) => ids.map(id => map.getLayer(id)
        ? map.queryRenderedFeatures({ layers: [id] }).length : 0), layers);
    const rangeResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/resort-terrain.pmtiles')
        && Boolean(response.request().headers().range));
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.896153, 38.943699], zoom: 9 }); });
    const response = await rangeResponse;
    expect(response.status()).toBe(206);
    expect(response.headers()['content-range']).toMatch(/^bytes 0-\d+\/\d+$/);
    await expect.poll(async () => {
        const [footprints, ...details] = await counts();
        return footprints > 0 && details.every(count => count === 0);
    }).toBe(true);
    const footprintOpacity = () => evaluatedPaint(renderer, 'ski-resort-footprints', 'fill-opacity');
    await expect.poll(footprintOpacity).toBeCloseTo(0.04, 3);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 11.625 }); });
    await expect.poll(() => evaluatedPaint(renderer, 'ski-resort-lifts', 'line-opacity')).toBeCloseTo(0.59, 3);
    await expect.poll(footprintOpacity).toBeCloseTo(0.045, 3);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 12 }); });
    await expect.poll(footprintOpacity).toBe(0);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 13.05 }); });
    await expect.poll(footprintOpacity).toBe(0);
    await expect.poll(() => evaluatedPaint(renderer, 'ski-resort-footprint-outline', 'line-opacity')).toBeCloseTo(0.72, 3);
    await expect.poll(async () => (await counts()).every(count => count > 0)).toBe(true);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every(range => /^bytes=\d+-\d+$/.test(range))).toBe(true);

    const liftPosition = await renderer.evaluate(map => {
        const { clientWidth, clientHeight } = map.getContainer();
        const lifts = map.queryRenderedFeatures({ layers: ['ski-resort-lifts'] })
            .filter(feature => feature.properties.name === 'Heavenly Gondola');
        for (const { geometry } of lifts) {
            const paths = geometry.type === 'LineString' ? [geometry.coordinates]
                : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
            for (const points of paths) {
                for (const [index, first] of points.slice(0, -1).entries()) {
                    const second = points[index + 1];
                    const { x, y } = map.project([(first[0] + second[0]) / 2, (first[1] + second[1]) / 2]);
                    if (x >= 100 && x <= clientWidth - 100 && y >= 100 && y <= clientHeight - 100) return { x, y };
                }
            }
        }
    });
    expect(liftPosition).toBeDefined();
    await page.locator('.maplibregl-canvas').hover({ position: liftPosition });
    await expect(page.getByText('Heavenly Gondola · gondola', { exact: true })).toBeVisible();

    await searchArea(page).click();
    await setPass(page, 'Ikon');
    await expect.poll(counts).toEqual([0, 0, 0, 0]);
    await setPass(page, 'Epic');
    await expect.poll(async () => (await counts()).every(count => count > 0)).toBe(true);

    await setLayer(page, 'Ski terrain', false);
    await expect.poll(counts).toEqual([0, 0, 0, 0]);
    await expect(page).toHaveURL(/skiTerrain=0/);
    await setLayer(page, 'Ski terrain', true);
    await expect.poll(async () => (await counts()).every(count => count > 0)).toBe(true);
    await renderer.evaluate(map => { map.jumpTo({ zoom: 8 }); });
    await expect.poll(counts).toEqual([0, 0, 0, 0]);
    await renderer.dispose();
});

test('renders the reviewed Catamount, High Point and Nelson Nordic lines in the terrain archive', async ({ page }) => {
    test.skip(!hasTerrain, 'The small terrain fixture does not contain the Nordic networks');
    await prepare(page);
    const renderer = await captureMap(page);
    for (const [name, lon, lat] of [
        ['Night Trail', -73.04212, 44.44867],
        ['Cedar Swamp Trail', -74.65836, 41.3289],
        ['Scenic View Trail', -74.667118, 41.31027],
        ['Euphrates Rail Trail', -117.231, 49.384],
    ] as const) {
        await renderer.evaluate((map, [x, y]) => { map.jumpTo({ center: [x, y], zoom: 14 }); }, [lon, lat]);
        await expect.poll(() => renderer.evaluate((map, trail) => map.getLayer('ski-resort-runs')
            && map.queryRenderedFeatures({ layers: ['ski-resort-runs'] }).some(feature =>
                feature.properties.name === trail && feature.properties.use === 'nordic'
                && (feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString')), name)).toBe(true);
    }
    await renderer.dispose();
});

test('shades mapped polygons and keeps open Sunlight trails out of the fill layer', async ({ page }) => {
    test.skip(!hasTerrain, 'The small terrain fixture does not contain Sunlight');
    await page.setViewportSize({ width: 1562, height: 1062 });
    await prepare(page);
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-107.338364, 39.392714], zoom: 14.1798 }); });
    const geometry = () => renderer.evaluate(map => {
        const types = (id: string) => map.getLayer(id)
            ? map.queryRenderedFeatures({ layers: [id] }).map(feature => feature.geometry.type) : [];
        const fills = types('ski-resort-run-areas');
        return {
            lines: types('ski-resort-runs').some(type => type === 'LineString' || type === 'MultiLineString'),
            shaded: fills.length > 0,
            polygonsOnly: fills.every(type => type === 'Polygon' || type === 'MultiPolygon'),
        };
    });
    await expect.poll(geometry).toEqual({ lines: true, shaded: true, polygonsOnly: true });
    await renderer.dispose();
});

test('validates the hosted check against real Heavenly terrain', async ({ page }) => {
    test.skip(!hasTerrain, 'Requires the current ski terrain archive in SKI_ASSETS_ROOT');
    await page.setViewportSize({ width: 1280, height: 900 });
    await prepare(page);
    const archive = await readSkiAsset(skiAssetsRoot(), skiTerrainAsset);
    expect(archive).toBeDefined();
    const ranges: Response[] = [];
    page.on('response', response => {
        const url = new URL(response.url());
        if (skiTerrainArchivePath.test(url.pathname) && !url.searchParams.has('import')) ranges.push(response);
    });

    await page.goto(SKI_TERRAIN_ROUTE);
    await verifyRenderedSkiTerrain(page, 10_000);
    expect(ranges.length).toBeGreaterThan(1);
    await Promise.all(ranges.map(response => verifySkiTerrainResponse(response, archive!)));
});

test('keeps the basemap and resort dots available if the terrain archive fails', async ({ page }) => {
    await prepare(page);
    await page.route('**/resort-terrain.pmtiles', route => route.fulfill({ status: 503, body: 'Unavailable' }));
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.896153, 38.943699], zoom: 12 }); });
    await expect(page.getByText('Ski terrain unavailable.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-area-points'] })
        .some(feature => feature.properties.areaId === 'heavenly'))).toBe(true);
    await renderer.dispose();
});

test('reopens ski terrain after an archive outage when the overlay is toggled', async ({ page }) => {
    await prepare(page);
    let failArchive = true;
    await page.route('**/resort-terrain.pmtiles', route => failArchive
        ? route.fulfill({ status: 503, body: 'Unavailable' }) : route.fallback());
    const renderer = await captureMap(page);
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.896153, 38.943699], zoom: 13 }); });
    const error = page.getByText('Ski terrain unavailable.', { exact: true });
    await expect(error).toBeVisible();

    await setLayer(page, 'Ski terrain', false);
    await expect(error).toBeHidden();
    failArchive = false;
    await setLayer(page, 'Ski terrain', true);
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-resort-runs'] }).length)).toBeGreaterThan(0);
    await expect(error).toBeHidden();
    await renderer.dispose();
});

test('retries ski terrain on the fallback map and hides its error at overview zoom', async ({ page }) => {
    await prepare(page, null);
    let failArchive = true;
    await page.route('**/resort-terrain.pmtiles', route => failArchive
        ? route.fulfill({ status: 503, body: 'Unavailable' }) : route.fallback());
    const renderer = await captureMap(page, { state: 'degraded' });
    await renderer.evaluate(map => { map.jumpTo({ center: [-119.896153, 38.943699], zoom: 13 }); });
    const retrySkiTerrain = page.getByRole('button', { name: 'Retry ski terrain' });
    const retryBackground = page.getByRole('button', { name: 'Retry background' });
    await expect(retrySkiTerrain).toBeVisible();
    await expect(retryBackground).toBeVisible();

    await renderer.evaluate(map => { map.jumpTo({ zoom: 8 }); });
    await expect(retrySkiTerrain).toBeHidden();
    await expect(retryBackground).toBeVisible();
    await renderer.evaluate(map => { map.jumpTo({ zoom: 13 }); });
    await expect(retrySkiTerrain).toBeVisible();
    failArchive = false;
    await retrySkiTerrain.click();
    await expect(page.locator('.maplibregl-canvas')).toBeFocused();
    await expect.poll(() => renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-resort-runs'] }).length)).toBeGreaterThan(0);
    await expect(retrySkiTerrain).toBeHidden();
    await expect(retryBackground).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'degraded');
    expect(await renderer.evaluate(map => map.getZoom())).toBe(13);
    await renderer.dispose();
});

test('reports loading until the basemap tiles finish', async ({ page }) => {
    await prepare(page, {
        version: 8,
        sources: { fixture: { type: 'raster', tiles: ['https://basemaps.cartocdn.com/review/{z}/{x}/{y}.png'], tileSize: 256 } },
        layers: [{ id: 'fixture', type: 'raster', source: 'fixture' }],
    });
    let release = () => {};
    const waiting = new Promise<void>(resolve => { release = resolve; });
    let requested = 0;
    await page.route('https://basemaps.cartocdn.com/review/**', async route => {
        requested++;
        await waiting;
        await route.fulfill({
            headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png',
            body: tile,
        });
    });
    try {
        await page.goto(path);
        await expect.poll(() => requested).toBeGreaterThan(0);
        await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'loading', { timeout: 2_000 });
    } finally {
        release();
    }
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
});

test('offers a map retry when marker data fails and keeps the selected area', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    const map = page.getByTestId('ski-status-map');
    await page.getByRole('searchbox', { name: 'Search areas' }).fill('whaleback');
    await page.getByRole('button', { name: 'Whaleback Mountain', exact: true }).click();

    await renderer.evaluate(map => {
        map.fire('error', { sourceId: 'ski-areas', error: new Error('Resort point data unavailable') });
    });
    await expect(map).toHaveAttribute('data-map-state', 'error');
    await expect(page.getByRole('region', { name: 'Whaleback Mountain', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry background' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry map' }).press('Enter');
    await expect(map).toHaveAttribute('data-map-state', 'ready');
    await expect(map.locator('.maplibregl-canvas')).toBeFocused();
    await expect(resort(page, 'Whaleback Mountain')).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search areas' })).toHaveValue('whaleback');
    await renderer.dispose();
});

test('retries at the current map position after the terrain shortcut has run', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page);
    const renderer = await captureMap(page);
    await findWhaleback(page, renderer);
    await result(page, 'Whaleback Mountain').click();
    await resort(page, 'Whaleback Mountain').getByRole('button', { name: 'Show runs and lifts' }).click();
    await expectMountain(page, renderer, 'whaleback', [-72.183427, 43.595284]);
    await renderer.evaluate(map => { map.jumpTo({ center: [-71.5, 43.9], zoom: 10 }); });
    await expect.poll(() => mapCamera(page)?.zoom).toBe(10);
    await captureNextMap(page);
    await renderer.evaluate(map => { map.fire('error', { sourceId: 'ski-areas', error: new Error('Resort data unavailable') }); });
    await page.getByRole('button', { name: 'Retry map' }).click();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    const retried = await page.evaluateHandle(() => (window as ReviewWindow).skiStatusMap!);
    await expect.poll(() => retried.evaluate(map => ({ center: map.getCenter().toArray(), zoom: map.getZoom() })))
        .toEqual({ center: [-71.5, 43.9], zoom: 10 });
    await retried.dispose();
    await renderer.dispose();
});

test('keeps phone results and comparisons usable when the basemap fails', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await prepare(page, null);
    await page.goto('/projects/ski-status?pass=indy&q=whaleback');
    await expect(page).toHaveURL(url => url.pathname === path && url.searchParams.get('pass') === 'indy' && url.searchParams.get('q') === 'whaleback');
    await expect(page.getByText('1 ski area', { exact: true })).toBeVisible();
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'degraded', { timeout: 20_000 });
    const renderer = await map.elementHandle();
    await inDialog(page, 'Filters', dialog => expect(dialog.getByRole('checkbox', { name: 'Indy', exact: true })).toBeChecked());
    await selectView(page, 'Results');
    const row = result(page, 'Whaleback Mountain');
    await row.press('Enter');
    await expect(resort(page, 'Whaleback Mountain')).toBeFocused();
    await page.getByRole('button', { name: 'Close details' }).press('Enter');
    await expect(row).toBeFocused();
    await selectView(page, 'Compare');
    await expect(map).toBeHidden();
    await expect(comparison(page).getByRole('button', { name: 'Whaleback Mountain', exact: true })).toBeVisible();
    expect(await renderer!.evaluate(element => element.isConnected)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(await comparison(page).evaluate(region => region.scrollWidth)).toBeGreaterThan(320);
    await renderer!.dispose();
});

test('keeps Getting there under the pointer while the camera button loads', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 411, height: 796 });
    await prepare(page);
    let loadCameras!: () => void;
    const gate = new Promise<void>(resolve => { loadCameras = resolve; });
    await page.route('**/SkiResortCameras.tsx*', async route => {
        await gate;
        await route.continue();
    });
    await page.goto(`${path}?view=results&status=all&area=whistler-blackcomb`);
    const details = resort(page, 'Whistler Blackcomb');
    const directions = details.getByRole('button', { name: 'Getting there' });
    const cameras = details.getByRole('button', { name: /^Cameras \(/ });
    await expect(directions).toBeInViewport();
    await expect(cameras).toHaveCount(0);
    const target = (await directions.boundingBox())!;
    loadCameras();
    await expect(cameras).toBeVisible();
    await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    await expect(details.getByText('Driving access', { exact: true })).toBeFocused();
});

for (const [width, height] of [[320, 780], [390, 844], [1366, 900]]) {
    test(`Getting there scrolls only the details panel at ${width}px`, { tag: '@ski-webkit' }, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await prepare(page);
        await page.route('**/ski-status/driving/manifest.json', route =>
            route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } }));
        for (const view of ['map', 'results']) {
            await page.goto(`${path}?view=${view}&status=all&area=whistler-blackcomb`);
            const details = resort(page, 'Whistler Blackcomb');
            const disclosure = details.getByText('Driving access', { exact: true });
            await details.getByRole('button', { name: 'Getting there' }).click();
            await expect(details.getByText(/Live road reports unavailable/)).toBeVisible();
            await expect(details.getByRole('link', { name: 'DriveBC road information' })).toHaveAttribute('href', 'https://www.drivebc.ca/');
            await expect(disclosure).toBeFocused();
            expect(await page.evaluate(() => window.scrollY)).toBe(0);
            await expect(page.getByRole('searchbox', { name: 'Search areas' })).toBeInViewport();
            const close = details.getByRole('button', { name: 'Close details' });
            await expect(close).toBeInViewport();
            await expect(disclosure).toBeInViewport();
            expect((await disclosure.boundingBox())!.y).toBeGreaterThan((await close.boundingBox())!.y);
            await close.click();
            await expect(details).toBeHidden();
        }
    });
}

test('keeps Driving access below a wrapped sticky resort heading', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await prepare(page);
    await page.goto(`${path}?view=results&status=all&area=snowriver-mountain-resort-jackson-creek-summit`);
    const details = resort(page, 'Snowriver Mountain Resort – Jackson Creek Summit');
    await details.getByRole('button', { name: 'Getting there' }).click();
    const disclosure = details.getByText('Driving access', { exact: true });
    await expect(disclosure).toBeFocused();
    await expect(disclosure).toBeInViewport({ ratio: 1 });
    const heading = await details.locator('.ski-details-heading').boundingBox();
    expect((await disclosure.boundingBox())!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height - 1);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('retains the agency link if the driving module fails to load', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.route('**/SkiDrivingDetails.tsx*', route => route.abort());
    await page.goto(`${path}?view=results&status=all&area=whistler-blackcomb`);
    const details = resort(page, 'Whistler Blackcomb');
    await details.getByRole('button', { name: 'Getting there' }).click();
    await expect(details.getByText('Driving information unavailable.')).toBeVisible();
    await expect(details.getByRole('link', { name: 'DriveBC road information' })).toHaveAttribute('href', 'https://www.drivebc.ca/');
});

test('retains a reviewed route link without a live provider when the driving module fails', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    await page.route('**/SkiDrivingDetails.tsx*', route => route.abort());
    await page.goto(`${path}?view=results&status=all&area=white-pass-ski-area`);
    const details = resort(page, 'White Pass Ski Area');
    await details.getByRole('button', { name: 'Getting there' }).click();
    await expect(details.getByText('Driving information unavailable.')).toBeVisible();
    await expect(details.getByRole('link', { name: 'Official road source' }))
        .toHaveAttribute('href', 'https://wsdot.com/travel/real-time/mountainpasses/WhitePass');
});

test('selects a directional parking approach and opens a driving marker with the keyboard on mobile', { tag: '@ski-webkit' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    // Driving controls must work while the basemap is still loading.
    let releaseStyle!: () => void;
    const pendingStyle = new Promise<void>(resolve => { releaseStyle = resolve; });
    await page.route(styleUrlGlob, async route => {
        await pendingStyle;
        await route.fallback();
    }, { times: 1 });
    const requests: string[] = [];
    await page.route('**/ski-status/driving/manifest.json', route => {
        requests.push(route.request().url());
        return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(`${path}?status=all&view=map&area=the-summit-at-snoqualmie`);
    const details = resort(page, 'The Summit at Snoqualmie');
    const disclosure = details.getByText('Driving access', { exact: true });
    const gettingThere = details.getByRole('button', { name: 'Getting there', exact: true });
    await expect(gettingThere).toBeInViewport();
    expect(requests).toHaveLength(0);
    await gettingThere.press('Enter');
    await expect(disclosure).toBeFocused();
    await details.getByLabel('Arrival', { exact: true }).selectOption({ label: 'Summit East upper lot' });
    await details.getByLabel('Approach', { exact: true }).selectOption({ label: 'I-90 westbound Exit 54' });
    const reports = details.getByRole('region', { name: 'Road reports' });
    await expect(reports.getByRole('status')).toHaveText('Live road reports unavailable. Check the agency for current conditions.');
    await expect(reports.getByRole('link', { name: 'WSDOT road information' })).toBeVisible();
    await expect(reports.getByText(/No matching reports/)).toHaveCount(0);
    const directions = details.getByRole('link', { name: 'Get directions', exact: true });
    await expect(directions).toHaveAttribute('href', /destination=47\.390996%2C-121\.396572/);
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'loading');
    await details.getByRole('button', { name: 'Show approach on map', exact: true }).click();
    releaseStyle();
    await expect(map).toHaveAttribute('data-map-state', 'ready');
    await expect.poll(() => mapCamera(page)?.zoom ?? 0).toBeGreaterThan(11);
    expect(new URL(page.url()).searchParams.get('approach')).toBe('summit-east-westbound');
    expect(new URL(page.url()).searchParams.get('driving')).toBe('1');
    await expect(map.locator('canvas')).toBeFocused();
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    const layers = page.getByRole('dialog', { name: 'Map layers', exact: true });
    await layers.getByText('Driving features in view', { exact: true }).click();
    const entrance = layers.getByRole('button', { name: 'Parking entrance · Summit East upper lot', exact: true });
    await entrance.focus();
    await page.keyboard.press('Enter');
    const card = page.getByRole('dialog', { name: 'Summit East upper lot', exact: true });
    await expect(card.getByRole('link', { name: 'Get directions' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Parking terms' })).toHaveAttribute('href', 'https://www.summitatsnoqualmie.com/parking-guide');
    await expect(card.getByText(/all day on paid dates/)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Close driving information' })).toBeFocused();
    const layerButton = page.getByRole('button', { name: 'Layers', exact: true });
    await layerButton.click();
    await expect(layers).toBeVisible();
    const region = page.getByRole('region', { name: 'Map of ski areas' });
    await region.focus();
    await page.keyboard.press('Escape');
    await expect(layers).toBeHidden();
    await expect(card).toBeVisible();
    await expect(layerButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(layerButton).toBeFocused();
    const shared = page.url();
    await page.goto(shared);
    await expect(resort(page, 'The Summit at Snoqualmie').getByLabel('Approach', { exact: true })).toHaveValue('summit-east-westbound');
});

test('shows a stale mountain-pass observation without an active closure', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    const checkedAt = new Date(Date.now() - 25 * 60_000).toISOString();
    const snapshot = JSON.stringify({ version: 1, provider: 'wsdot', checkedAt, entries: [{
        id: 'pass-stevens-conditions', road: 'US 2', direction: 'both', kind: 'condition',
        title: 'Stevens Pass', description: 'Eastbound traction tires advised.', observedAt: checkedAt,
        point: [-121.093333, 47.745], source: 'https://wsdot.com/travel/real-time/mountainpasses/Stevens',
    }] });
    const file = `reports-${createHash('sha256').update(snapshot).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, updatedAt: checkedAt, providers: { wsdot: {
            reports: { file, status: 'available' }, cameras: { status: 'unconfigured' },
        } },
    } }));
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body: snapshot }));
    await page.goto(`${path}?status=all&view=table&area=stevens-pass&approach=stevens-pass-eastbound`);
    const details = resort(page, 'Stevens Pass');
    await expect(details.getByText('Eastbound traction tires advised.', { exact: true })).toBeVisible();
    await expect(details.getByRole('region', { name: 'Road reports' }).getByRole('status'))
        .toHaveText('Live road reports are out of date. Check the agency for current conditions.');
    await expect(details.getByText('Last reported', { exact: true })).toBeVisible();
    await expect(details.getByText('Closure', { exact: true })).toHaveCount(0);
    await expect(details.getByRole('link', { name: 'WSDOT', exact: true })).toHaveAttribute('href', /mountainpasses\/Stevens/);
});

test('rechecks the road feed on reopening driving access and labels an outage', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    const checkedAt = '2026-11-22T12:00:00.000Z';
    await page.clock.setFixedTime(new Date(checkedAt));
    const body = JSON.stringify({ version: 1, provider: 'drivebc', checkedAt, entries: [] });
    const file = `reports-${createHash('sha256').update(body).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    let finishCheck!: () => void;
    const pending = new Promise<void>(resolve => { finishCheck = resolve; });
    let checks = 0;
    await page.route('**/ski-status/driving/manifest.json', async route => {
        if (++checks === 1) return route.fulfill({ headers, json: { version: 1, updatedAt: checkedAt, providers: { drivebc: {
            reports: { file, status: 'available' }, cameras: { status: 'unconfigured' },
        } } } });
        await pending;
        return route.fulfill({ headers, status: 503 });
    });
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body }));
    await page.goto(`${path}?status=all&view=table&area=whistler-blackcomb&approach=whistler-village-northbound`);
    const details = resort(page, 'Whistler Blackcomb');
    const reports = details.getByRole('region', { name: 'Road reports' });
    const summary = details.getByText('Driving access', { exact: true });
    await expect(reports.getByText('No matching reports for the mapped section and direction.')).toBeVisible();
    await summary.click();
    await expect(reports).toBeHidden();
    await summary.click();
    try {
        await expect(reports.getByRole('status')).toHaveText('Checking road reports…');
        await expect.poll(() => checks).toBe(2);
    } finally {
        finishCheck();
    }
    await expect(reports.getByRole('status')).toHaveText('Live road reports unavailable. Check the agency for current conditions.');
    await expect(reports.getByText('Last successful check', { exact: false })).toBeVisible();
});

test('returns focus when an open driving report expires and keeps it closed after recovery', async ({ page }) => {
    const checkedAt = '2026-11-22T12:00:00.000Z';
    await page.clock.install({ time: new Date(checkedAt) });
    await prepare(page);
    const snapshot = JSON.stringify({ version: 1, provider: 'drivebc', checkedAt, entries: [{
        id: 'test-closure', road: 'BC 99', direction: 'north', kind: 'closure', title: 'Highway 99 test closure',
        point: [-122.959, 50.116], source: 'https://www.drivebc.ca/',
    }] });
    const file = `reports-${createHash('sha256').update(snapshot).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    let available = true;
    let checks = 0;
    await page.route('**/ski-status/driving/manifest.json', route => {
        checks++;
        return available ? route.fulfill({ headers, json: { version: 1, updatedAt: checkedAt, providers: { drivebc: {
            reports: { file, status: 'available' }, cameras: { status: 'unconfigured' },
        } } } }) : route.fulfill({ status: 503, headers });
    });
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body: snapshot }));
    await page.goto(`${path}?status=all&driving=1&camera=-122.959,50.116,12,0,0`);
    const map = page.getByTestId('ski-status-map');
    await expect(map).toHaveAttribute('data-map-state', 'ready');
    const layersButton = page.getByRole('button', { name: 'Layers', exact: true });
    await layersButton.click();
    const features = page.getByText('Driving features in view', { exact: true });
    await features.click();
    const marker = page.getByRole('button', { name: 'Closure · Highway 99 test closure' });
    await marker.press('Enter');
    const card = page.getByRole('dialog', { name: 'Highway 99 test closure' });
    await expect(card.getByRole('button', { name: 'Close driving information' })).toBeFocused();

    available = false;
    await page.clock.fastForward(300_001);
    await expect(card).toBeHidden();
    await expect(layersButton).toBeFocused();

    available = true;
    await page.clock.fastForward(300_001);
    await expect.poll(() => checks).toBe(3);
    await layersButton.click();
    await features.click();
    await expect(marker).toBeVisible();
    await expect(card).toBeHidden();
});

test('previews a road camera on hover and opens its image directly on selection', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    const checkedAt = new Date(Date.now() - 60_000).toISOString();
    const source = 'https://images.wsdot.wa.gov/sc/090VC05200.jpg';
    const name = 'I-90 at MP 52: Snoqualmie Summit';
    const snapshot = JSON.stringify({ version: 1, provider: 'wsdot', checkedAt, entries: [{
        id: '1100', road: 'I-90', name, point: [-121.419659, 47.428397], source, view: 'northeast',
    }] });
    const file = `cameras-${createHash('sha256').update(snapshot).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, updatedAt: checkedAt, providers: { wsdot: {
            reports: { status: 'unconfigured' }, cameras: { file, status: 'available' },
        } },
    } }));
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body: snapshot }));
    let requests = 0;
    await page.route(source + '*', async route => {
        requests++;
        const body = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#88aacc' } }).jpeg().toBuffer();
        await route.fulfill({ body, contentType: 'image/jpeg' });
    });
    await page.goto(`${path}?status=all&driving=1&camera=-121.419659,47.428397,14,0,0`);
    const canvas = page.getByTestId('ski-status-map').locator('canvas');
    await expect(canvas).toBeVisible();
    await expect(page.getByTestId('ski-status-map')).toHaveAttribute('data-map-state', 'ready');
    expect(requests).toBe(0);
    await expect(async () => {
        await canvas.hover();
        await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 500 });
    }).toPass({ timeout: 8_000 });
    const preview = page.getByRole('tooltip').filter({ hasText: name });
    await expect(preview.getByRole('img', { name })).toBeVisible();
    await expect(preview).toContainText('Camera image provided by WSDOT');
    await expect(preview).toContainText('Facing northeast');
    await preview.getByRole('img').hover();
    await page.waitForTimeout(250);
    await expect(preview).toBeVisible();
    await canvas.hover({ position: { x: 80, y: 120 } });
    await expect(preview).toBeHidden();
    await canvas.click();
    const card = page.getByRole('dialog', { name });
    await expect(card.getByRole('img', { name })).toBeVisible();
    await expect(card.getByRole('link', { name: 'View on WSDOT' })).toHaveAttribute('href', source);
    await expect(card).toContainText('Facing northeast');
    await expect(card.getByRole('button', { name: 'Close driving information' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
});

test('shows a White Pass road camera without advertising live approach reports', { tag: '@ski-webkit' }, async ({ page }) => {
    await prepare(page);
    const checkedAt = new Date(Date.now() - 60_000).toISOString();
    const source = 'https://images.wsdot.wa.gov/sc/012vc15095.jpg';
    const snapshot = JSON.stringify({ version: 1, provider: 'wsdot', checkedAt, entries: [{
        id: '9464', road: 'US 12', name: 'White Pass Summit', point: [-121.391, 46.639], source, view: 'east',
    }] });
    const file = `cameras-${createHash('sha256').update(snapshot).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, updatedAt: checkedAt, providers: { wsdot: {
            reports: { status: 'unconfigured' }, cameras: { file, status: 'available' },
        } },
    } }));
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body: snapshot }));
    await page.goto(`${path}?view=results&status=all&area=white-pass-ski-area`);
    const details = resort(page, 'White Pass Ski Area');
    await details.getByRole('button', { name: 'Getting there' }).click();
    await expect(details.getByText('No live road reports for this approach.')).toBeVisible();
    await details.getByText('Road cameras (1)', { exact: true }).click();
    await expect(details.getByText('US 12 · Facing east')).toBeVisible();
    await expect(details.getByRole('button', { name: 'Show image' })).toBeVisible();
    await expect(details.getByRole('link', { name: 'View on WSDOT' })).toHaveAttribute('href', source);
});

test('requests a DriveBC camera image only when a user opens it', async ({ page }) => {
    await prepare(page);
    const checkedAt = new Date(Date.now() - 60_000).toISOString();
    const photo = 'https://www.drivebc.ca/images/519.jpg?t=42';
    const snapshot = JSON.stringify({ version: 1, provider: 'drivebc', checkedAt, entries: [{
        id: '519', road: 'BC 99', name: 'Whistler Village Gate - N', view: 'north', point: [-122.959218, 50.116028],
        source: 'https://www.drivebc.ca/cameras/519', image: photo, imageUpdatedAt: checkedAt,
        credit: 'DriveBC, Province of British Columbia',
    }] });
    const file = `cameras-${createHash('sha256').update(snapshot).digest('hex')}.json`;
    const headers = { 'access-control-allow-origin': '*' };
    await page.route('**/ski-status/driving/manifest.json', route => route.fulfill({ headers, json: {
        version: 1, updatedAt: checkedAt, providers: { drivebc: {
            reports: { status: 'unconfigured' }, cameras: { file, status: 'available' },
        } },
    } }));
    await page.route(`**/ski-status/driving/${file}`, route => route.fulfill({ headers, contentType: 'application/json', body: snapshot }));
    const requested: string[] = [];
    await page.route(photo, route => {
        requested.push(route.request().url());
        return route.fulfill({ status: 503 });
    });
    await page.goto(`${path}?status=all&view=table&area=whistler-blackcomb&approach=whistler-village-northbound`);
    const details = resort(page, 'Whistler Blackcomb');
    await details.getByText('Road cameras (1)', { exact: true }).click();
    await expect(details.getByRole('link', { name: 'View on DriveBC' })).toHaveAttribute('href', 'https://www.drivebc.ca/cameras/519');
    expect(requested).toHaveLength(0);
    await details.getByRole('button', { name: 'Show image' }).click();
    await expect(details.getByText('Camera image unavailable.')).toBeVisible();
    expect(requested).toHaveLength(1);
});

test('renders the selected connector and makes its parking marker clickable on the map', async ({ page }) => {
    await prepare(page);
    const renderer = await captureMap(page);
    const search = page.getByRole('searchbox', { name: 'Search areas' });
    await search.fill('The Summit at Snoqualmie');
    await result(page, 'The Summit at Snoqualmie').click();
    const details = resort(page, 'The Summit at Snoqualmie');
    await details.getByText('Driving access', { exact: true }).click();
    await details.getByLabel('Arrival', { exact: true }).selectOption('summit-east');
    await details.getByRole('button', { name: 'Show approach on map', exact: true }).click();

    const entrance = [-121.396572, 47.390996] as [number, number];
    await expect.poll(() => renderer.evaluate((map, point) => {
        if (map.isMoving() || !map.getLayer('ski-driving-local') || !map.getLayer('ski-driving-connector')) return;
        const pixels = map.project(point);
        return map.queryRenderedFeatures(pixels, { layers: ['ski-driving-local'] })[0]?.properties.id;
    }, entrance)).toBe('parking:summit-east');
    expect(await renderer.evaluate(map => map.queryRenderedFeatures({ layers: ['ski-driving-connector'] }).length)).toBeGreaterThan(0);
    const pixels = await renderer.evaluate((map, point) => {
        const { x, y } = map.project(point);
        return { x, y };
    }, entrance);
    await page.getByTestId('ski-status-map').locator('canvas').click({ position: pixels });
    await expect(page.getByRole('dialog', { name: 'Summit East upper lot' })).toBeVisible();
});
