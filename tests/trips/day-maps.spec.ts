import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import sharp from 'sharp';

const routeData = {
    type: 'FeatureCollection', features: [
        { type: 'Feature', properties: { trackId: 'morning' }, geometry: { type: 'LineString', coordinates: [[-122, 47], [-123, 46.7]] } },
        { type: 'Feature', properties: { trackId: 'afternoon' }, geometry: { type: 'LineString', coordinates: [[-123, 46.7], [-124, 45]] } },
        { type: 'Feature', properties: { trackId: 'return' }, geometry: { type: 'LineString', coordinates: [[-124, 45], [-122.3, 45.7], [-122, 47]] } },
    ],
};

async function solidTile(background: string) {
    return sharp({ create: { width: 256, height: 256, channels: 3, background } }).png().toBuffer();
}

async function fixedAssets(page: Page) {
    const tile = await solidTile('#999');
    await page.route(/https:\/\/basemaps\.cartocdn\.com\//, route => route.fulfill({ contentType: 'image/png', body: tile }));
    await page.route('https://demotiles.maplibre.org/**', route => route.fulfill({ body: '' }));
    await page.route('**/test-trip/**', route => route.request().url().endsWith('.geojson')
        ? route.fulfill({ json: routeData })
        : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="100%" height="100%" fill="#405b6b"/></svg>' }));
}

test('a lost WebGL context shows a route preview and allows retry', async ({ page }) => {
    await page.goto('/trips/daily-test');
    const map = page.locator('[data-trip-map]').first();
    await map.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await routePixels(map)).blue).toBeGreaterThan(10);
    await map.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
        if (!extension) throw new Error('WebGL context loss simulation is unavailable.');
        extension.loseContext();
    });
    await expect(map.getByRole('status')).toContainText('The map could not load');
    await expect(map.locator('polyline').first()).toBeVisible();
    await expect(map.locator('canvas')).toHaveCount(0);
    await map.getByRole('button', { name: 'Retry route' }).click();
    // The replacement canvas can appear beneath the retry click and highlight
    // a route. Check recovery with the pointer outside the map.
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await routePixels(map)).blue).toBeGreaterThan(10);
    await expect(map.getByRole('status')).toHaveCount(0);
});

async function mapCanvasPixels(map: Locator) {
    const screenshot = await map.locator('canvas').screenshot({
        // Sticky chapter titles can cover the route while the navigation bar
        // slides away. Measure the map, independent of those page overlays.
        style: `
            .site-header,
            .trip-chapter > :is(h1, h2):first-child,
            .maplibregl-control-container,
            .maplibregl-popup { visibility: hidden !important; }
        `,
    });
    return sharp(screenshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
}

type CanvasPixels = Awaited<ReturnType<typeof mapCanvasPixels>>;

async function routePixels(map: Locator) {
    return inspectRoutePixels(await mapCanvasPixels(map));
}

function inspectRoutePixels({ data, info }: CanvasPixels) {
    let amber = 0;
    let blue = 0;
    const bounds = [info.width, info.height, 0, 0];
    let stopPixels = 0;
    let blackRoute = 0;
    let bluePoint: { x: number; y: number } | undefined;
    let nearestBlue = Infinity;
    const isBluePixel = (index: number) => index >= 0 && index + 2 < data.length
        && Math.abs(data[index] - 56) < 12 && Math.abs(data[index + 1] - 189) < 12 && Math.abs(data[index + 2] - 248) < 12;
    for (let index = 0; index < data.length; index += info.channels) {
        const isAmber = Math.abs(data[index] - 251) < 12 && Math.abs(data[index + 1] - 191) < 12 && Math.abs(data[index + 2] - 36) < 12;
        const isBlue = isBluePixel(index);
        if (isAmber) amber++;
        if (isBlue) blue++;
        // Aim inside the stroke. Antialiased edge pixels can fall outside its hit area after rounding.
        if (isBlue && [index - info.channels, index + info.channels,
            index - info.width * info.channels, index + info.width * info.channels].every(isBluePixel)) {
            const pixel = index / info.channels;
            const x = pixel % info.width;
            const y = Math.floor(pixel / info.width);
            const distance = (x - info.width / 2) ** 2 + (y - info.height / 2) ** 2;
            if (distance < nearestBlue) {
                nearestBlue = distance;
                bluePoint = { x: x / info.width, y: y / info.height };
            }
        }
        if (data[index] > 245 && data[index + 1] > 245 && data[index + 2] > 245) stopPixels++;
        if (Math.max(data[index], data[index + 1], data[index + 2]) < 65) blackRoute++;
        if (isAmber || isBlue) {
            const pixel = index / info.channels;
            const x = pixel % info.width;
            const y = Math.floor(pixel / info.width);
            bounds[0] = Math.min(bounds[0], x);
            bounds[1] = Math.min(bounds[1], y);
            bounds[2] = Math.max(bounds[2], x);
            bounds[3] = Math.max(bounds[3], y);
        }
    }
    return { amber, blue, bounds, stopPixels, bluePoint, blackRoute };
}

test.beforeEach(async ({ page }) => fixedAssets(page));

test('loading and suspending day maps does not add horizontal scrolling', async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1748, height: 1000 });
    await page.goto('/trips/daily-test');
    const maps = page.locator('[data-trip-map]');
    await expect(maps).toHaveCount(3);
    // User input ends navigation's scroll restoration before programmatic scrolling.
    await page.keyboard.press('ArrowDown');

    // Paint each interactive map, then revisit maps that have been suspended.
    // Firefox can retain the pre-transform bounds only after a map is painted.
    for (const index of [0, 1, 2, 0, 2]) {
        const map = maps.nth(index);
        await map.scrollIntoViewIfNeeded();
        await expect(map.locator('canvas')).toBeVisible();
        await expect.poll(async () => {
            const pixels = await routePixels(map);
            return pixels.amber + pixels.blue;
        }).toBeGreaterThan(10);

        const layout = await page.evaluate(() => {
            window.scrollTo(10000, window.scrollY);
            const scrollX = window.scrollX;
            window.scrollTo(0, window.scrollY);
            return {
                pageWidth: document.documentElement.clientWidth,
                scrollWidth: document.documentElement.scrollWidth,
                scrollX,
            };
        });
        expect(layout.scrollWidth, `after painting map ${index + 1}`).toBe(layout.pageWidth);
        expect(layout.scrollX).toBe(0);
    }
});

async function settledRoutePixels(map: Locator) {
    let previous = '';
    let pixels: Awaited<ReturnType<typeof routePixels>>;
    await expect.poll(async () => {
        pixels = await routePixels(map);
        const current = JSON.stringify(pixels);
        const stable = current === previous;
        previous = current;
        return stable;
    }).toBe(true);
    return pixels!;
}

test('hovering a route highlights its bottom label and shows the matching day popup', async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 1100 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/trips/daily-test');
    const overview = page.locator('[data-trip-map]').first();
    await overview.scrollIntoViewIfNeeded();
    const canvas = overview.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
    const initial = await settledRoutePixels(overview);
    if (!isMobile) {
        const point = initial.bluePoint!;
        const box = (await canvas.boundingBox())!;
        await page.mouse.move(box.x + point.x * box.width, box.y + point.y * box.height);
        const homebound = overview.getByRole('button', { name: '2. Homebound' });
        await expect(homebound).toHaveAttribute('data-highlighted', 'true');
        await expect(homebound).toHaveAttribute('aria-pressed', 'false');
        await expect(homebound).toHaveCSS('background-color', 'rgb(56, 189, 248)');
        await expect(overview.getByRole('tooltip')).toHaveText('Homebound');
        await expect(canvas).toHaveCSS('cursor', 'pointer');
        await page.mouse.move(0, 0);
        await expect(overview.getByRole('tooltip')).toHaveCount(0);
        await expect(homebound).not.toHaveAttribute('data-highlighted', 'true');
    }
    const coastbound = overview.getByRole('button', { name: '1. Coastbound' });
    await coastbound.focus();
    const popup = overview.getByRole('tooltip');
    await expect(popup).toHaveText('Coastbound');
    await expect(coastbound).toHaveAttribute('data-highlighted', 'true');
    await expect(coastbound).toHaveAttribute('aria-pressed', 'false');
    await expect(coastbound).toHaveAttribute('aria-describedby', (await popup.getAttribute('id'))!);
    if (!isMobile) {
        await coastbound.hover();
        await page.mouse.move(0, 0);
        await expect(popup).toHaveText('Coastbound');
        const point = initial.bluePoint!;
        const box = (await canvas.boundingBox())!;
        await page.mouse.move(box.x + point.x * box.width, box.y + point.y * box.height);
        await expect(popup).toHaveText('Homebound');
        await page.mouse.move(0, 0);
        await expect(popup).toHaveText('Coastbound');
    }
    await coastbound.press('Escape');
    await expect(popup).toHaveCount(0);
    await expect(coastbound).not.toHaveAttribute('aria-describedby');
    await expect(coastbound).toBeFocused();
    await coastbound.blur();
    await expect(popup).toHaveCount(0);
});

test('route clicks use the same day extent as bottom buttons and toggle back to the overview', async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 1100 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/trips/daily-test');
    await page.keyboard.press('ArrowDown');
    const overview = page.locator('[data-trip-map]').first();
    await overview.scrollIntoViewIfNeeded();
    const canvas = overview.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
    const originalBounds = (await settledRoutePixels(overview)).bounds;
    const homebound = overview.getByRole('button', { name: '2. Homebound' });
    const clickTrack = async () => {
        const point = (await settledRoutePixels(overview)).bluePoint!;
        const box = (await canvas.boundingBox())!;
        const x = box.x + point.x * box.width;
        const y = box.y + point.y * box.height;
        if (isMobile) await page.touchscreen.tap(x, y);
        else {
            await page.mouse.move(x, y);
            await expect(homebound).toHaveAttribute('data-highlighted', 'true');
            await page.mouse.click(x, y);
        }
        await page.mouse.move(0, 0);
    };
    await clickTrack();
    await expect(homebound).toHaveAttribute('aria-pressed', 'true');
    const trackBounds = (await settledRoutePixels(overview)).bounds;
    expect(trackBounds).not.toEqual(originalBounds);
    await page.getByRole('heading', { name: 'First day', exact: true }).click();
    // Heading navigation can move the route beneath the pointer while the camera resets.
    await page.mouse.move(0, 0);
    await expect(homebound).toHaveAttribute('aria-pressed', 'false');
    await expect(homebound).not.toHaveAttribute('data-highlighted', 'true');
    await expect.poll(async () => (await routePixels(overview)).bounds).toEqual(originalBounds);
    await homebound.click();
    await page.mouse.move(0, 0);
    await expect(homebound).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await routePixels(overview)).bounds).toEqual(trackBounds);
    await clickTrack();
    await expect(homebound).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await routePixels(overview)).bounds).toEqual(originalBounds);
});

test('bottom day controls match track colors, emphasize on hover, and restore the overview after clicking away', async ({ page, isMobile }) => {
    // Keep the canvas and its bottom controls visible together during mouse-hover captures.
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 1100 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/trips/daily-test');
    const overview = page.locator('[data-trip-map]').first();
    await overview.scrollIntoViewIfNeeded();
    const canvas = overview.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(async () => (await routePixels(overview)).amber).toBeGreaterThan(10);
    await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
    const originalBounds = (await settledRoutePixels(overview)).bounds;
    expect((await routePixels(overview)).stopPixels).toBe(0);
    expect(originalBounds[2]).toBeGreaterThan(originalBounds[0]);
    await canvas.evaluate(element => { element.dataset.retained = 'yes'; });
    const coastbound = overview.getByRole('button', { name: '1. Coastbound' });
    const daysBox = await overview.getByRole('group', { name: 'Map days' }).boundingBox();
    const canvasBox = await canvas.boundingBox();
    expect(daysBox!.y).toBeGreaterThanOrEqual(canvasBox!.y + canvasBox!.height);
    await expect(overview.getByRole('button', { name: 'All days' })).toHaveCount(0);
    await expect(overview.getByRole('button', { name: /Shared camp/ })).toHaveCount(0);
    await expect(coastbound).toHaveCSS('text-decoration-line', 'underline');
    await expect(coastbound).toHaveCSS('text-decoration-color', 'rgb(251, 191, 36)');
    if (!isMobile) {
        await coastbound.hover();
        await expect(coastbound).toHaveCSS('background-color', 'rgb(251, 191, 36)');
        await expect(coastbound).toHaveAttribute('aria-pressed', 'false');
        await expect.poll(async () => (await routePixels(overview)).blue).toBe(0);
        await page.mouse.move(0, 0);
        await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
    }
    await coastbound.focus();
    await page.keyboard.press('Enter');
    await expect(coastbound).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas).toHaveAttribute('data-retained', 'yes');
    await expect(overview.getByRole('button', { name: /^3\. Home/ })).toHaveCount(0);
    await expect.poll(async () => (await routePixels(overview)).blue).toBe(0);
    await expect.poll(async () => (await routePixels(overview)).amber).toBeGreaterThan(10);
    await expect(overview.getByRole('button', { name: 'Stops', exact: true })).toHaveCount(0);
    await expect(overview.getByRole('button', { name: /Shared camp/ })).toHaveCount(0);
    await expect(coastbound).toBeVisible();
    await page.getByRole('heading', { name: 'First day', exact: true }).click();
    // Scrolling to the heading can leave WebKit's mouse over a route. Compare
    // the restored camera without the intentional hover stroke enlargement.
    await page.mouse.move(0, 0);
    await expect(coastbound).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
    await expect.poll(async () => (await routePixels(overview)).bounds).toEqual(originalBounds);
    expect((await routePixels(overview)).stopPixels).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
});

test('Escape clears a day selection while keeping the map and day controls', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/trips/daily-test');
    const overview = page.locator('[data-trip-map]').first();
    const day = overview.getByRole('button', { name: '2. Homebound' });
    await day.click();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(0, 0);
    await day.press('Escape');
    await expect(day).toHaveAttribute('aria-pressed', 'false');
    await expect(overview.locator('canvas')).toBeVisible();
    await expect.poll(async () => (await routePixels(overview)).amber).toBeGreaterThan(10);
    await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
});

for (const input of ['pointer', 'Space'] as const) {
    for (const timing of ['after click', 'during press', 'already loaded', 'after Explore', 'during Explore press'] as const) {
        test(`preview day activation retains ${input} input with the map module ${timing}`, async ({ page }) => {
            await page.addInitScript(() => {
                const Observer = window.IntersectionObserver;
                window.IntersectionObserver = class extends Observer {
                    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
                        super((entries, observer) => {
                            const overview = document.querySelector('[data-trip-map-viewport]');
                            if (options?.threshold === 0.1 && entries.some(entry => entry.target === overview)) {
                                if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.1)) {
                                    // Deliver the real visibility entry while the preview control is pressed.
                                    (window as Window & { activateOverview?: () => void }).activateOverview = () => callback(entries, observer);
                                }
                            } else callback(entries, observer);
                        }, options);
                    }
                };
            });
            let releaseMap!: () => void;
            const mapModule = new Promise<void>(resolve => { releaseMap = resolve; });
            const mapModuleUrl = /\/assets\/TripRouteMap-[^/]+\.js$/;
            let mapRequested = false;
            let mapResponse: Response | undefined;
            page.on('response', response => {
                if (mapModuleUrl.test(response.url())) mapResponse = response;
            });
            await page.route(mapModuleUrl, async route => {
                mapRequested = true;
                await mapModule;
                await route.continue();
            });
            try {
                await page.emulateMedia({ reducedMotion: 'reduce' });
                await page.goto('/trips/daily-test');
                await page.keyboard.press('ArrowDown');
                if (timing === 'already loaded') {
                    releaseMap();
                    const inlineMap = page.locator('[data-trip-map]').nth(1);
                    await inlineMap.scrollIntoViewIfNeeded();
                    await expect(inlineMap.locator('canvas')).toBeVisible();
                }
                const overview = page.locator('[data-trip-map]').first();
                const day = overview.getByRole('button', { name: '2. Homebound' });
                await day.scrollIntoViewIfNeeded();
                await expect.poll(() => page.evaluate(() => typeof (window as Window & { activateOverview?: () => void }).activateOverview)).toBe('function');
                if (timing === 'after Explore') {
                    await overview.getByRole('button', { name: 'Explore interactive map' }).click();
                    await expect.poll(() => mapRequested).toBe(true);
                }
                if (timing === 'during Explore press') {
                    const explore = overview.getByRole('button', { name: 'Explore interactive map' });
                    await explore.hover();
                    await page.mouse.down();
                    await page.evaluate(() => (window as Window & { activateOverview?: () => void }).activateOverview!());
                    await expect.poll(() => mapRequested).toBe(true);
                    await page.mouse.up();
                }
                if (input === 'pointer') {
                    await overview.getByRole('button', { name: '1. Coastbound' }).focus();
                    await day.hover();
                }
                else await day.focus();
                await day.evaluate(button => { button.setAttribute('data-pressed-preview', 'true'); });
                if (input === 'pointer') await page.mouse.down();
                else await page.keyboard.down('Space');
                await page.evaluate(() => (window as Window & { activateOverview?: () => void }).activateOverview!());
                if (timing !== 'after click' && timing !== 'already loaded') releaseMap();
                if (timing !== 'after click') {
                    await expect.poll(() => Boolean(mapResponse)).toBe(true);
                    await mapResponse!.finished();
                }
                // Allow a ready React transition to commit before releasing the control.
                await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
                await expect(day).toHaveAttribute('data-pressed-preview', 'true');
                if (input === 'pointer') await page.mouse.up();
                else await page.keyboard.up('Space');
                releaseMap();
                await expect(overview.locator('canvas')).toBeVisible();
                await expect(day).toHaveAttribute('aria-pressed', 'true');
                if (input === 'Space') await expect(day).toBeFocused();
            } finally {
                releaseMap();
            }
        });
    }
}

for (const timing of ['before', 'after'] as const) {
    test(`Escape resets the selected day ${timing} its focused preview becomes interactive`, async ({ page }) => {
        let releaseMap!: () => void;
        const mapModule = new Promise<void>(resolve => { releaseMap = resolve; });
        await page.route(/\/assets\/TripRouteMap-[^/]+\.js$/, async route => {
            await mapModule;
            await route.continue();
        });
        try {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.goto('/trips/daily-test');
            const overview = page.locator('[data-trip-map]').first();
            const day = overview.getByRole('button', { name: '2. Homebound' });
            await day.click();
            await expect(day).toHaveAttribute('aria-pressed', 'true');
            await day.focus();
            await expect(day).toBeFocused();
            if (timing === 'before') {
                await page.keyboard.press('Escape');
                await expect(day).toHaveAttribute('aria-pressed', 'false');
                await expect(day).not.toHaveAttribute('data-highlighted', 'true');
            }
            releaseMap();
            await expect(overview.locator('canvas')).toBeVisible();
            // Use the actual keyboard target; locator.press would refocus a replacement button.
            if (timing === 'after') await page.keyboard.press('Escape');
            await expect(day).toHaveAttribute('aria-pressed', 'false');
            await expect(day).toBeFocused();
            await expect(day).not.toHaveAttribute('data-highlighted', 'true');
            await expect(overview.getByRole('tooltip')).toHaveCount(0);
            await expect.poll(async () => (await routePixels(overview)).amber).toBeGreaterThan(10);
            await expect.poll(async () => (await routePixels(overview)).blue).toBeGreaterThan(10);
        } finally {
            releaseMap();
        }
    });
}

for (const input of ['click', 'keyboard', 'touch'] as const) {
    for (const motion of ['no-preference', 'reduce'] as const) {
        test(`inline maps retain the full black route while fitting and resetting to their own day (${input}, ${motion})`, async ({ page, isMobile }) => {
            test.skip(input === 'touch' && !isMobile, 'Touch input requires a phone project.');
            await page.emulateMedia({ reducedMotion: motion });
            await page.goto('/trips/daily-test');
            const day = page.locator('[data-trip-map]').nth(2);
            await expect(day).toBeVisible();
            await page.keyboard.press('ArrowDown');
            await day.scrollIntoViewIfNeeded();
            await expect(day.getByRole('region', { name: 'Map of Homebound.' })).toBeVisible();
            await expect(day.getByText('Homebound', { exact: true })).toHaveCount(0);
            await expect(day.getByRole('button', { name: /Harbor/ })).toHaveCount(0);
            await expect(day.getByRole('button', { name: /Shared camp/ })).toBeVisible();
            const stops = day.getByRole('region').getByRole('button', { name: 'Stops', exact: true });
            const toggleStops = async () => {
                if (input === 'keyboard') await stops.press('Enter');
                else if (input === 'touch') await stops.tap();
                else await stops.click();
            };
            await expect(stops).toHaveAttribute('aria-pressed', 'true');
            await expect.poll(async () => (await routePixels(day)).stopPixels).toBeGreaterThan(10);
            await expect.poll(async () => (await routePixels(day)).blue).toBeGreaterThan(10);
            await expect.poll(async () => (await routePixels(day)).amber).toBe(0);
            await expect.poll(async () => (await routePixels(day)).blackRoute).toBeGreaterThan(100);
            const originalBounds = (await settledRoutePixels(day)).bounds;
            await expect(day.getByRole('button', { name: 'Show whole day' })).toBeHidden();
            await toggleStops();
            await expect(stops).toHaveAttribute('aria-pressed', 'false');
            await expect.poll(async () => (await routePixels(day)).stopPixels).toBe(0);
            await expect(day.getByRole('button', { name: /Shared camp/ })).toHaveCount(0);
            await expect(day.getByRole('button', { name: 'Show whole day' })).toBeHidden();
            await toggleStops();
            await expect(stops).toHaveAttribute('aria-pressed', 'true');
            await expect.poll(async () => (await routePixels(day)).stopPixels).toBeGreaterThan(10);
            await expect.poll(async () => (await routePixels(day)).bounds).toEqual(originalBounds);
            await day.getByRole('button', { name: 'Zoom in', exact: true }).click();
            await expect(day.getByRole('button', { name: 'Show whole day' })).toBeVisible();
            await day.getByRole('button', { name: 'Show whole day' }).click();
            await expect(day.getByRole('region', { name: 'Map of Homebound.', exact: true })).toBeVisible();
            await expect.poll(async () => (await routePixels(day)).amber).toBe(0);
            await expect.poll(async () => (await routePixels(day)).blackRoute).toBeGreaterThan(100);
            await expect.poll(async () => (await routePixels(day)).bounds).toEqual(originalBounds);
            await expect(day.getByRole('button', { name: 'Show whole day' })).toBeHidden();
        });
    }
}

test('stops repaint while replacement basemap tiles are still loading', async ({ page }) => {
    let releaseTiles!: () => void;
    const tilesReady = new Promise<void>(resolve => { releaseTiles = resolve; });
    let requestedTiles = 0;
    await page.route('https://basemaps.cartocdn.com/light_nolabels/**', async route => {
        requestedTiles += 1;
        await tilesReady;
        await route.fallback();
    });
    try {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/trips/daily-test');
        const day = page.locator('[data-trip-map]').nth(2);
        await page.keyboard.press('ArrowDown');
        await day.scrollIntoViewIfNeeded();
        await expect.poll(async () => (await routePixels(day)).stopPixels).toBeGreaterThan(10);
        await day.getByRole('button', { name: 'Change basemap (current: Muted)' }).click();
        await day.getByRole('button', { name: 'Change basemap (current: Street)' }).click();
        await expect.poll(() => requestedTiles).toBeGreaterThan(0);
        const stops = day.getByRole('region').getByRole('button', { name: 'Stops', exact: true });
        for (let cycle = 0; cycle < 2; cycle++) {
            await stops.click();
            await expect(stops).toHaveAttribute('aria-pressed', 'false');
            await expect.poll(async () => (await routePixels(day)).stopPixels).toBe(0);
            await stops.click();
            await expect(stops).toHaveAttribute('aria-pressed', 'true');
            await expect.poll(async () => (await routePixels(day)).stopPixels).toBeGreaterThan(10);
        }
    } finally {
        releaseTiles();
    }
});

type RGB = readonly [number, number, number];
const unselectedStop: RGB = [250, 250, 250];
const selectedStop: RGB = [245, 158, 11];
// Shared camp is southwest of Home in the fixed Homebound route.
const campArea = [0, 0.5, 0.5, 1] as const;
const homeArea = [0.5, 0, 1, 0.5] as const;

function pixelsOfColor(
    { data, info: { width, height, channels } }: CanvasPixels,
    [red, green, blue]: RGB,
    [left, top, right, bottom]: readonly [number, number, number, number] = [0, 0, 1, 1],
) {
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = Math.floor(top * height); y < Math.floor(bottom * height); y++) {
        for (let x = Math.floor(left * width); x < Math.floor(right * width); x++) {
            const index = (y * width + x) * channels;
            if (Math.abs(data[index] - red) < 12 && Math.abs(data[index + 1] - green) < 12 && Math.abs(data[index + 2] - blue) < 12) {
                count++;
                sumX += x;
                sumY += y;
            }
        }
    }
    return { count, center: count ? { x: (sumX / count + 0.5) / width, y: (sumY / count + 0.5) / height } : undefined };
}

function bothStopsAreVisible(frame: CanvasPixels) {
    return pixelsOfColor(frame, unselectedStop, campArea).count > 10
        && pixelsOfColor(frame, unselectedStop, homeArea).count > 10;
}

async function openHomeboundMap(page: Page, reducedMotion: 'no-preference' | 'reduce') {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/trips/daily-test');
    await page.keyboard.press('ArrowDown');
    await page.getByRole('heading', { name: 'Second day', exact: true }).scrollIntoViewIfNeeded();
    const day = page.locator('[data-trip-map]').filter({ has: page.getByRole('region', { name: 'Map of Homebound.', exact: true }) });
    await day.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await routePixels(day)).blue).toBeGreaterThan(10);
    return day;
}

async function expectFocusedStop(day: Locator, stop: 'camp' | 'home') {
    await expect.poll(async () => {
        const frame = await mapCanvasPixels(day);
        const { count, center } = pixelsOfColor(frame, selectedStop);
        const { blue, bounds: [left, , right] } = inspectRoutePixels(frame);
        const { width } = frame.info;
        // The route leaves Camp to the right and enters Home from the left.
        // A frame from the other stop cannot satisfy the same assertion.
        const extendsLeft = left < width * 0.47;
        const extendsRight = right > width * 0.53;
        return {
            centered: count > 10 && center !== undefined && Math.abs(center.x - 0.5) < 0.02 && Math.abs(center.y - 0.5) < 0.02,
            route: blue > 10 && (stop === 'camp' ? extendsRight && !extendsLeft : extendsLeft && !extendsRight),
        };
    }, { message: `${stop} marker is selected and centered` }).toEqual({ centered: true, route: true });
}

for (const input of ['click', 'keyboard', 'touch'] as const) {
    for (const motion of ['no-preference', 'reduce'] as const) {
        test(`selecting a stop focuses its marker and updates the stop list (${input}, ${motion})`, async ({ page, isMobile }) => {
            test.skip(input === 'touch' && !isMobile, 'Touch input requires a phone project.');
            const day = await openHomeboundMap(page, motion);
            const canvas = day.locator('canvas');
            const camp = day.getByRole('button', { name: /Shared camp/ });
            const home = day.getByRole('button', { name: /^3\.\s*Home$/ });
            await expect(camp).toHaveAttribute('aria-pressed', 'false');
            await expect(home).toHaveAttribute('aria-pressed', 'false');
            const originalBounds = (await settledRoutePixels(day)).bounds;
            await expect.poll(async () => bothStopsAreVisible(await mapCanvasPixels(day))).toBe(true);

            if (input === 'keyboard') {
                await camp.press('Enter');
                await camp.blur();
            } else {
                const { center } = pixelsOfColor(await mapCanvasPixels(day), unselectedStop, campArea);
                const box = await canvas.boundingBox();
                if (!center || !box) throw new Error('Shared camp marker or map canvas is missing.');
                const position = { x: center.x * box.width, y: center.y * box.height };
                if (input === 'touch') await canvas.tap({ position });
                else await canvas.click({ position });
            }
            await page.mouse.move(0, 0);
            await expect(camp).toHaveAttribute('aria-pressed', 'true');
            await expect(home).toHaveAttribute('aria-pressed', 'false');
            await expectFocusedStop(day, 'camp');

            if (input === 'keyboard') {
                await home.press('Enter');
                await home.blur();
                await expect(home).toHaveAttribute('aria-pressed', 'true');
                await expect(camp).toHaveAttribute('aria-pressed', 'false');
                await expectFocusedStop(day, 'home');
            }

            const reset = day.getByRole('button', { name: 'Show whole day' });
            await reset.click();
            await page.mouse.move(0, 0);
            await expect(reset).toBeHidden();
            await expect(home).toHaveAttribute('aria-pressed', 'false');
            await expect(camp).toHaveAttribute('aria-pressed', 'false');
            await expect.poll(async () => {
                const frame = await mapCanvasPixels(day);
                return { bounds: inspectRoutePixels(frame).bounds, bothStops: bothStopsAreVisible(frame) };
            }).toEqual({ bounds: originalBounds, bothStops: true });
        });
    }
}

test('cycling through all three basemaps paints the matching tiles and keeps day overlays', async ({ page }) => {
    // Expected canvas colors include each basemap's raster paint settings.
    const styles = [
        { label: 'Muted', path: 'light_all', tile: '#d9b2e4', painted: [146, 146, 146] },
        { label: 'Street', path: 'rastertiles/voyager', tile: '#2cb448', painted: [44, 180, 72] },
        { label: 'Light', path: 'light_nolabels', tile: '#bb36a3', painted: [162, 43, 140] },
    ] as const;
    const tiles = new Map<string, Buffer>(await Promise.all(styles.map(async ({ path, tile }) => [path, await solidTile(tile)] as const)));
    const unexpectedPaths = new Set<string>();
    await page.route('https://basemaps.cartocdn.com/**', route => {
        const { pathname } = new URL(route.request().url());
        const path = /^\/(.+)\/\d+\/\d+\/\d+\.png$/.exec(pathname)?.[1];
        const tile = path && tiles.get(path);
        if (!tile) {
            unexpectedPaths.add(pathname);
            return route.abort();
        }
        return route.fulfill({ contentType: 'image/png', body: tile });
    });
    const day = await openHomeboundMap(page, 'reduce');
    const canvas = day.locator('canvas');
    const basemap = day.getByRole('button', { name: /^Change basemap/ });
    await canvas.evaluate(element => { element.dataset.retained = 'yes'; });
    const originalBounds = (await settledRoutePixels(day)).bounds;

    const expectBasemap = async ({ label, painted }: typeof styles[number]) => {
        await expect(basemap).toHaveAccessibleName(`Change basemap (current: ${label})`);
        await expect.poll(async () => {
            const frame = await mapCanvasPixels(day);
            const { width, height } = frame.info;
            const { blue, bounds } = inspectRoutePixels(frame);
            const { count } = pixelsOfColor(frame, painted);
            return {
                currentTiles: count / (width * height) > 0.9,
                previousTiles: styles.some(style => style.label !== label && pixelsOfColor(frame, style.painted).count > width * height * 0.01),
                // The background color can change the antialiased edges.
                route: blue > 10 && bounds.every((value, index) => Math.abs(value - originalBounds[index]) <= 2),
                bothStops: bothStopsAreVisible(frame),
            };
        }, { message: `${label} tiles and day overlays paint together` }).toEqual({
            currentTiles: true, previousTiles: false, route: true, bothStops: true,
        });
        await expect(canvas).toHaveAttribute('data-retained', 'yes');
    };

    for (const style of styles) {
        await expectBasemap(style);
        await basemap.click();
        await page.mouse.move(0, 0);
    }
    await expectBasemap(styles[0]);
    expect([...unexpectedPaths], 'CARTO tile paths').toEqual([]);
});

test('distant overview maps release their canvas and restore the selected day without stops', async ({ page }) => {
    await page.goto('/trips/daily-test');
    const overview = page.locator('[data-trip-map]').first();
    await overview.scrollIntoViewIfNeeded();
    const selected = overview.getByRole('button', { name: '2. Homebound' });
    await selected.click();
    await selected.blur();
    await page.getByRole('contentinfo').evaluate(element => { element.style.marginTop = '3000px'; });
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await expect(overview.locator('canvas')).toHaveCount(0);
    await overview.scrollIntoViewIfNeeded();
    await expect(overview.locator('canvas')).toHaveCount(1);
    await expect(overview.getByRole('button', { name: '2. Homebound' })).toHaveAttribute('aria-pressed', 'true');
    await expect(overview.getByRole('button', { name: 'Stops', exact: true })).toHaveCount(0);
    expect((await routePixels(overview)).stopPixels).toBe(0);
});
