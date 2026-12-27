import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import { measureJavaScriptGzip } from '../../scripts/trip-browser-budget';
import { scrollbarTest } from './scrollbars';
import { expectSuitableImageSource } from '../responsive-images';

async function assets(page: Page) {
    // Reading checks must not switch to a map fallback because an external
    // basemap rejects the test key while a disclosure is being clicked.
    const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#999' } }).png().toBuffer();
    await page.route('https://basemaps.cartocdn.com/**', route => route.fulfill({ contentType: 'image/png', body: tile }));
    await page.route('https://demotiles.maplibre.org/**', route => route.fulfill({ body: '' }));
    await page.route('**/test-trip/**', async route => {
        if (route.request().url().endsWith('.geojson')) return route.fulfill({
            json: {
                type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-122, 47], [-122.5, 46.7], [-123, 46]] },
            }
        });
        const width = Number(route.request().url().match(/-(\d+)\.svg/)?.[1] ?? 1600);
        const height = width * (route.request().url().includes('/photo-4-') ? .175 : .625);
        await route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#405b6b"/><path d="M0 ${height * .8} L${width} ${height * .4}" stroke="#d1d5db" stroke-width="20"/></svg>` });
    });
}
test.beforeEach(async ({ page }) => assets(page));

for (const width of [320, 390]) {
    for (const font of ['', 'DejaVu Sans']) {
        test(`trip prose and metadata reflow at 200% text (${width}px, ${font || 'default font'})`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            let releasePost!: () => void;
            const postReady = new Promise<void>(resolve => { releasePost = resolve; });
            page.once('close', releasePost);
            await page.route(/\/assets\/BlogPost-[^/]+\.js$/, async route => {
                await postReady;
                await route.continue();
            });
            await page.goto('/trips/coastal-test');
            await page.addStyleTag({ content: `html { font-size: 32px; ${font ? `font-family: '${font}', sans-serif;` : ''} }` });
            try {
                await expect(page.getByRole('status').filter({ hasText: 'Loading page…' })).toBeVisible();
                await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
            } finally {
                releasePost();
            }
            const facts = page.locator('dl[aria-label="Trip details"]');
            await expect(page.getByRole('link', { name: 'Motorcycle', exact: true })).toBeAttached();

            const header = page.locator('.trip-story > header');
            const indented = page.locator('#trip-story-body p').filter({ hasText: 'A paragraph with an authored first-line indent' });
            await expect(indented).toHaveCSS('text-indent', '48px');
            for (const elements of [header.locator('time'), header.getByRole('link', { name: /Back to posts/ }), facts.locator('dt, dd'), indented]) {
                // Text ranges catch long words that overflow an otherwise
                // correctly sized block, as well as overflowing metadata rows.
                const linesFit = () => elements.evaluateAll(nodes => nodes.every(node => {
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    return Array.from(range.getClientRects()).every(rect => rect.left >= 0 && rect.right <= innerWidth);
                }));
                await expect.poll(linesFit).toBe(true);
            }
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

            const contents = page.getByRole('navigation', { name: 'Table of contents' });
            await contents.getByRole('button', { name: 'Collapse', exact: true }).click();
            await expect(contents.locator('ul')).toBeHidden();
            await contents.getByRole('button', { name: 'Expand', exact: true }).click();
            await expect(contents.getByRole('link', { name: 'First day', exact: true })).toBeVisible();
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        });
    }
}

test('emphasis and code inherit the article link color', async ({ page, isMobile }) => {
    await page.goto('/blog/reading-test');
    const link = page.getByRole('link', { name: 'bold, emphasized, and code link text' });
    const initialColor = await link.evaluate(element => getComputedStyle(element).color);
    for (const tag of ['strong', 'em', 'code']) {
        await expect(link.locator(tag)).toHaveCSS('color', initialColor);
    }
    if (!isMobile) {
        await link.hover();
        await expect(link).not.toHaveCSS('color', initialColor);
        for (const tag of ['strong', 'em', 'code']) {
            await expect.poll(async () => link.locator(tag).evaluate(element => {
                const anchor = element.closest('a')!;
                return getComputedStyle(element).color === getComputedStyle(anchor).color;
            })).toBe(true);
        }
    }
});

test('imported paragraph indents affect only the first line', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const ordinary = page.getByText('The coast makes a good place to stop.', { exact: true });
    await expect(ordinary).toBeAttached();

    for (const [prefix, indent] of [
        ['A paragraph with an authored first-line indent', 48],
        ['A paragraph with an authored tab', null],
    ] as const) {
        const paragraph = page.locator('#trip-story-body p').filter({ hasText: prefix });
        const lines = await paragraph.evaluate(element => {
            const left = element.getBoundingClientRect().left;
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const positions = new Map<number, number>();
            const range = document.createRange();
            while (walker.nextNode()) {
                const node = walker.currentNode;
                for (let i = 0; i < node.textContent!.length; i++) {
                    if (/\s/.test(node.textContent![i])) continue;
                    range.setStart(node, i);
                    range.setEnd(node, i + 1);
                    const rect = range.getBoundingClientRect();
                    const y = Math.round(rect.top);
                    positions.set(y, Math.min(positions.get(y) ?? Infinity, rect.left - left));
                }
            }
            return [...positions.values()];
        });
        expect(lines.length).toBeGreaterThan(1);
        if (indent !== null) {
            await expect(paragraph).toHaveCSS('text-indent', `${indent}px`);
            expect(lines[0]).toBeCloseTo(indent, 0);
        } else {
            expect(lines[0]).toBeGreaterThan(24);
            expect(lines[0]).toBeLessThan(64);
        }
        for (const left of lines.slice(1)) expect(left).toBeCloseTo(0, 0);
        for (const property of ['color', 'line-height', 'margin-bottom']) {
            await expect(paragraph).toHaveCSS(property, await ordinary.evaluate(
                (element, name) => getComputedStyle(element).getPropertyValue(name), property));
        }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(await page.evaluate(() => document.documentElement.clientWidth));
});

for (const [path, budget] of [
    ['/', 125_000],
    ['/posts', 125_000],
    ['/blog/reading-test', 185_000],
    ['/trips/coastal-test', 190_000],
] as const) {
    test(`reading routes exclude visualization code and stay within the JavaScript budget: ${path}`, async ({ page }) => {
        const requests: Request[] = [];
        const collect = (request: Request) => requests.push(request);
        page.on('request', collect);
        try {
            await page.goto(path);
            await expect(page.locator('h1')).toBeVisible();
            await expect(page.getByRole('link', { name: 'Unfinished draft must stay private' })).toHaveCount(0);
            if (path === '/blog/reading-test') await expect(page.getByRole('link', { name: 'bold, emphasized, and code link text' })).toBeVisible();
            if (path === '/trips/coastal-test') await expect(page.getByText('Opening story paragraph.')).toBeVisible();
        } finally {
            page.off('request', collect);
        }
        expect(requests.map(request => request.url()).filter(url => /maplibre|FlightsMap|three-globe|three-/.test(url))).toEqual([]);
        const resources = await measureJavaScriptGzip(requests);
        const bytes = resources.reduce((sum, entry) => sum + entry.bytes, 0);
        const reportPath = test.info().outputPath('javascript-budget.json');
        await fs.writeFile(reportPath, JSON.stringify({ path, gzipBytes: bytes, budget, resources }, null, 2));
        await test.info().attach('reading-javascript-budget', { path: reportPath, contentType: 'application/json' });
        expect(bytes, `${path} gzip bytes: ${JSON.stringify(resources)}`).toBeLessThan(budget);
    });
}

test('the opening flows from the hero into prose, facts, map, and expanded contents', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const intro = page.getByText('Opening story paragraph.');
    const header = page.locator('.trip-story > header');
    const facts = page.locator('[data-trip-facts-slot] dl');
    const contents = page.getByRole('navigation', { name: 'Table of contents' });
    await expect(facts).toHaveCount(1);
    await expect(contents).toHaveCount(1);
    const headerBox = (await header.boundingBox())!;
    const introBox = (await intro.boundingBox())!;
    const factsBox = (await facts.boundingBox())!;
    expect(introBox.y - (headerBox.y + headerBox.height)).toBeGreaterThanOrEqual(0);
    expect(introBox.y - (headerBox.y + headerBox.height)).toBeLessThan(50);
    expect(factsBox.y).toBeGreaterThan(introBox.y + introBox.height);
    const mapBox = (await page.locator('[data-trip-map-viewport]').first().boundingBox())!;
    expect(mapBox.y).toBeGreaterThanOrEqual(factsBox.y + factsBox.height);
    expect((await contents.boundingBox())!.y).toBeGreaterThanOrEqual(mapBox.y + mapBox.height);
    await expect(contents.getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-expanded', 'true');
    await expect(contents.getByRole('link', { name: 'First day', exact: true })).toBeVisible();
    await contents.getByRole('button', { name: 'Collapse' }).click();
    await expect(contents.getByRole('link', { name: 'First day', exact: true })).toBeHidden();
    await expect(contents.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-expanded', 'false');
    await contents.getByRole('button', { name: 'Expand' }).click();
    await expect(contents.getByRole('link', { name: 'First day', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
});

test('post navigation waits for the lazy story body while its hero remains usable', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/assets\/coastal-test-[^/]+\.js$/, async route => {
        const response = await route.fetch();
        // The manifest and MDX body share a generated filename prefix.
        if ((await response.text()).includes('Opening story paragraph.')) await held;
        await route.fulfill({ response });
    });
    try {
        await page.goto('/trips/coastal-test', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('region', { name: 'Trip photos', exact: true })).toBeVisible();
        await expect(page.getByText('Loading story...', { exact: true })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Post navigation', exact: true })).toHaveCount(0);
        release();
        await expect(page.getByText('Opening story paragraph.', { exact: true })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Post navigation', exact: true })).toBeVisible();
    } finally { release(); }
});

scrollbarTest('the trip hero spans the page below the nav and contains its title and subtitle', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const hero = page.getByRole('region', { name: 'Trip photos', exact: true });
    const title = hero.getByRole('heading', { level: 1, name: 'Coastal test trip' });
    const subtitle = hero.getByText('A synthetic two-day trip.');
    await expect(title).toBeVisible();
    await expect(subtitle).toBeVisible();
    const heroBox = (await hero.boundingBox())!;
    const navBox = (await page.locator('.site-header').boundingBox())!;
    expect(heroBox.x).toBeCloseTo(0, 0);
    expect(heroBox.width).toBe(await page.evaluate(() => document.documentElement.clientWidth));
    expect(heroBox.y).toBeCloseTo(navBox.y + navBox.height, 0);
    await expect(hero.locator('time')).toHaveText('January 2024');
    await expect(hero.locator('time')).toHaveAttribute('datetime', '2024-01-02');
    const backBox = (await hero.getByRole('link', { name: '← Back to posts' }).boundingBox())!;
    const dateBox = (await hero.locator('time').boundingBox())!;
    const photosBox = (await hero.getByRole('button', { name: 'View all 6 photos' }).boundingBox())!;
    expect(backBox.x - heroBox.x).toBeCloseTo(24, 0);
    expect(backBox.y - heroBox.y).toBeCloseTo(16, 0);
    expect(heroBox.x + heroBox.width - dateBox.x - dateBox.width).toBeCloseTo(24, 0);
    expect(dateBox.y).toBeCloseTo(backBox.y, 0);
    expect(heroBox.y + heroBox.height - photosBox.y - photosBox.height).toBeCloseTo(24, 0);
    for (const text of [title, subtitle]) {
        const box = (await text.boundingBox())!;
        expect(box.y).toBeGreaterThan(heroBox.y);
        expect(box.y + box.height).toBeLessThan(heroBox.y + heroBox.height);
        expect(box.x).toBeGreaterThan(heroBox.x);
        expect(box.x + box.width).toBeLessThan(heroBox.x + heroBox.width);
        expect(box.x + box.width <= photosBox.x || box.y + box.height <= photosBox.y).toBe(true);
    }
    if (page.viewportSize()!.width >= 640) {
        const subtitleBox = (await subtitle.boundingBox())!;
        expect(subtitleBox.y + subtitleBox.height).toBeCloseTo(photosBox.y + photosBox.height, 0);
        if (page.viewportSize()!.width >= 1152) {
            const bodyBox = (await page.locator('#trip-story-body').boundingBox())!;
            expect(subtitleBox.x).toBeCloseTo(bodyBox.x, 0);
            expect(subtitleBox.width).toBeCloseTo(bodyBox.width, 0);
        }
    }
    await expect(hero.locator('img')).toHaveAttribute('sizes', '100vw');
    await expect(hero.locator('img')).toHaveAttribute('fetchpriority', 'high');
    await expect(hero.locator('figcaption')).toHaveClass('sr-only');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => document.documentElement.clientWidth));
    await hero.locator('.trip-hero a').focus();
    await expect(hero.locator('.image-caption-frame')).toHaveCSS('outline-offset', '-3px');
    await page.keyboard.press('Enter');
    await expect(page.locator('.pswp--open')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(hero.locator('.trip-hero a')).toBeFocused();
});

test('delivered HTML identifies the article without JavaScript', async ({ request }) => {
    const response = await request.get('/trips/coastal-test');
    const html = await response.text();
    expect(html).toContain('<title>Coastal test trip — rsmb</title>');
    expect(html).toContain('content="A synthetic two-day trip."');
    expect(html).toContain('href="https://www.rsmb.tv/trips/coastal-test"');
    expect(html).toContain('property="og:type" content="article"');
});

test('hero controls reveal on hover or focus, wrap photos, and expand the selected image', async ({ page, isMobile }) => {
    await page.goto('/trips/coastal-test');
    const hero = page.getByRole('region', { name: 'Trip photos' });
    const previous = hero.getByRole('button', { name: 'Previous photo', exact: true });
    const next = hero.getByRole('button', { name: 'Next photo', exact: true });
    const expand = hero.getByRole('button', { name: 'Expand photo', exact: true });
    if (!isMobile) {
        await page.mouse.move(0, 0);
        await expect(previous).toHaveCSS('opacity', '0');
        await previous.focus();
        await expect(previous).toHaveCSS('opacity', '1');
        await previous.blur();
        await expect(previous).toHaveCSS('opacity', '0');
        await hero.hover();
    }
    for (const control of [previous, next, expand]) {
        await expect(control).toHaveCSS('opacity', '1');
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
    }

    const originalHeight = (await hero.boundingBox())!.height;
    await previous.click();
    await expect(hero.getByRole('img', { name: 'Coast photograph 6', exact: true })).toBeVisible();
    await expect(hero.getByRole('status')).toHaveText('Photo 6 of 6: Coast photograph 6');
    await next.click();
    await expect(hero.getByRole('img', { name: 'Coast photograph 1', exact: true })).toBeVisible();
    await next.click();
    await expect(hero.getByRole('img', { name: 'Coast photograph 2', exact: true })).toBeVisible();
    expect((await hero.boundingBox())!.height).toBe(originalHeight);
    await expect(hero.locator('a[data-pswp-width]')).toHaveCount(6);
    await expect(hero.getByRole('heading', { name: 'Coastal test trip' })).toBeVisible();

    await expand.click();
    await expect(page.locator('.pswp--open')).toBeFocused();
    await expect(page.locator('.pswp__counter')).toHaveText('2 / 6');
    await expect(page.locator('.pswp__item[aria-hidden="false"] .pswp__dynamic-caption')).toHaveText('A view from stop 2.');
    await page.keyboard.press('Escape');
    await expect(expand).toBeFocused();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await next.focus();
    await expect(next).toHaveCSS('transition-duration', '0s');
    await page.keyboard.press('Enter');
    await expect(hero.getByRole('img', { name: 'Coast photograph 3', exact: true })).toBeVisible();
    const allPhotos = hero.getByRole('button', { name: 'View all 6 photos' });
    await allPhotos.click();
    await expect(page.locator('.pswp__counter')).toHaveText('3 / 6');
    await page.keyboard.press('Escape');
    await expect(allPhotos).toBeFocused();
});

test('hero navigation recovers from a failed image without shifting the page', async ({ page, isMobile }) => {
    await page.route('**/test-trip/photo-2-*', route => route.fulfill({ status: 404 }));
    await page.goto('/trips/coastal-test');
    const hero = page.getByRole('region', { name: 'Trip photos' });
    const originalBox = (await hero.boundingBox())!;
    if (!isMobile) await hero.hover();
    const next = hero.getByRole('button', { name: 'Next photo', exact: true });
    await next.click();
    await expect(hero.getByText('Photo unavailable', { exact: true })).toBeVisible();
    await expect(hero.getByRole('img', { name: 'Coast photograph 2', exact: true })).toBeVisible();
    expect((await hero.boundingBox())!.height).toBe(originalBox.height);
    await next.click();
    await expect.poll(() => hero.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(hero.getByRole('img', { name: 'Coast photograph 3', exact: true })).toBeVisible();
    await expect(hero.getByText('Photo unavailable', { exact: true })).toHaveCount(0);
});

test('trip country facts link to country filters and preserve regional filters', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const facts = page.locator('[data-trip-facts-slot] dl');
    await expect(facts.getByRole('link', { name: 'US', exact: true })).toHaveAttribute('href', '/posts?country=US');
    await expect(facts.getByRole('link', { name: 'British Columbia', exact: true }))
        .toHaveAttribute('href', '/posts?country=CA&region=british-columbia');
    const us = (await facts.getByRole('link', { name: 'US', exact: true }).locator('..').boundingBox())!;
    const ca = (await facts.getByRole('link', { name: 'CA', exact: true }).locator('..').boundingBox())!;
    expect(ca.x).toBeCloseTo(us.x, 0);
    expect(ca.y).toBeGreaterThanOrEqual(us.y + us.height);
    if (page.viewportSize()!.width >= 1024) {
        const region = (await facts.getByText('Region', { exact: true }).locator('..').boundingBox())!;
        const dates = (await facts.getByText('Dates', { exact: true }).locator('..').boundingBox())!;
        expect(region.y).toBeCloseTo(dates.y, 0);
        expect(region.x).toBeGreaterThan(dates.x + dates.width);
    }
    await facts.getByRole('link', { name: 'CA', exact: true }).click();
    await expect(page).toHaveURL(/\/posts\?country=CA$/);
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    await expect(filters).toHaveAccessibleDescription('1 active filter');
    await filters.click();
    const regions = page.getByRole('navigation', { name: 'Post regions' });
    await expect(regions.getByRole('link', { name: 'Canada', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Coastal test trip', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Daily map test trip', exact: true })).toHaveCount(0);
});

test('inline and gallery photos use the viewer and return keyboard focus', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    for (const alt of ['Coast photograph 2', 'Coast photograph 4']) {
        const trigger = page.getByRole('img', { name: alt }).locator('..');
        await trigger.click();
        await expect(page.locator('.pswp--open')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('.pswp--open')).toHaveCount(0);
        await expect(trigger).toBeFocused();
    }
    await page.getByRole('button', { name: 'View all 6 photos' }).click();
    await expect(page.locator('.pswp--open')).toBeFocused();
    await expect(page.locator('.pswp__counter')).toHaveText('1 / 6');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.pswp__counter')).toHaveText('2 / 6');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'View all 6 photos' })).toBeFocused();
    expect(page.context().pages()).toHaveLength(1);
});

async function panoramaLayout(photo: Locator) {
    return photo.evaluate(image => {
        const rect = image.getBoundingClientRect();
        return {
            left: rect.left, right: rect.right, width: rect.width, height: rect.height,
            // Unlike root clientWidth, this box excludes an empty reserved gutter.
            // It also remains independent of body and article width constraints.
            pageWidth: document.documentElement.getBoundingClientRect().width,
            viewportWidth: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            contentScrollWidth: document.body.scrollWidth,
        };
    });
}

type PageWidths = {
    pageWidth: number;
    viewportWidth: number;
    scrollWidth: number;
    contentScrollWidth: number;
};

function hasHorizontalOverflow(layout: PageWidths) {
    // Root clientWidth can include a reserved gutter. Content can overflow the
    // usable page while the root scroll extent still fits inside that gutter.
    return layout.scrollWidth > layout.viewportWidth
        || layout.contentScrollWidth > layout.pageWidth;
}

test('panorama overflow guard detects content inside a reserved gutter', () => {
    expect(hasHorizontalOverflow({
        pageWidth: 360, viewportWidth: 375, scrollWidth: 365, contentScrollWidth: 365,
    })).toBe(true);
});

for (const [scrollbars, panoramaTest] of [['default', test], ['classic', scrollbarTest]] as const) {
    panoramaTest(`panoramas fill the usable page width without cropping or horizontal scrolling (${scrollbars} scrollbars)`, async ({ page, browserName, isMobile }) => {
        await page.goto('/trips/coastal-test');
        await page.addStyleTag({ content: 'html { overflow-y: scroll; scrollbar-gutter: stable; }'
            + (scrollbars === 'classic' ? ' ::-webkit-scrollbar { width: 15px; }' : '') });
        const photo = page.getByRole('img', { name: 'Coast photograph 4' });
        for (const width of [375, 768, 1440, 2560]) {
            await page.setViewportSize({ width, height: 900 });
            await photo.scrollIntoViewIfNeeded();
            await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
            const layout = await panoramaLayout(photo);
            expect(Math.abs(layout.left)).toBeLessThan(1);
            expect(Math.abs(layout.right - layout.pageWidth)).toBeLessThan(1);
            expect(layout.width / layout.height).toBeCloseTo(3200 / 560, 1);
            expect(hasHorizontalOverflow(layout), `Page dimensions: ${JSON.stringify(layout)}`).toBe(false);
            if (scrollbars === 'classic' && browserName === 'chromium' && !isMobile) {
                expect(width - layout.pageWidth).toBe(15);
            }
            await expect(photo).toHaveAttribute('sizes', 'auto, 100vw');
            await expect(photo.locator('..')).toHaveAttribute('data-pswp-width', '3200');
        }
        // Browsers can retain a loaded candidate after resize. Check source
        // selection on a fresh wide-page load, where the inline hint undersizes it.
        await page.reload();
        await photo.scrollIntoViewIfNeeded();
        await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.currentSrc)).toContain('-3200.svg');
        const trigger = photo.locator('..');
        await trigger.focus();
        await expect(photo.locator('../..')).toHaveCSS('outline-offset', '-3px');
        await page.keyboard.press('Enter');
        await expect(page.locator('.pswp--open')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('.pswp--open')).toHaveCount(0);
        await expect(trigger).toBeFocused();
    });
}

test('panorama measurements detect a narrowed page body on phones', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto('/trips/coastal-test');
    await page.addStyleTag({ content: 'body { max-width: 320px; }' });
    const photo = page.getByRole('img', { name: 'Coast photograph 4' });
    await photo.scrollIntoViewIfNeeded();
    const layout = await panoramaLayout(photo);
    expect(layout.right).toBeCloseTo(320, 0);
    expect(layout.right).toBeLessThan(layout.pageWidth - 30);
});

test('panorama measurements detect horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto('/trips/coastal-test');
    await page.addStyleTag({ content: 'body { min-width: 500px; }' });
    const layout = await panoramaLayout(page.getByRole('img', { name: 'Coast photograph 4' }));
    expect(layout.scrollWidth).toBeGreaterThan(layout.viewportWidth);
    expect(layout.contentScrollWidth).toBeGreaterThan(layout.pageWidth);
    expect(hasHorizontalOverflow(layout)).toBe(true);
});

test('failed panoramas preserve the reserved image height', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto('/trips/coastal-test');
    const photo = page.getByRole('img', { name: 'Coast photograph 4' });
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    const frame = page.locator('.trip-photo-pano .image-caption-frame');
    const before = (await frame.boundingBox())!;

    await photo.dispatchEvent('error');
    await expect(page.getByText('Photo unavailable')).toBeVisible();
    const after = (await frame.boundingBox())!;
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
    expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    await expect(page.getByRole('link', { name: 'Coast photograph 4' }))
        .toHaveAccessibleDescription('A view from stop 4.');
});

test('unlinked panoramas keep keyboard focus and single photos follow the text column', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/trips/daily-test');
    const body = page.locator('#trip-story-body');
    const ordinary = body.locator('figure.image-caption-figure:not(.trip-photo-pano):not(.trip-gallery-photo)');
    const panorama = page.locator('figure.trip-photo-pano');
    expect((await ordinary.boundingBox())!.width).toBeCloseTo((await body.boundingBox())!.width, 0);
    expect((await ordinary.boundingBox())!.x).toBeCloseTo((await body.boundingBox())!.x, 0);
    expect((await panorama.boundingBox())!.width).toBe(await page.evaluate(() => document.documentElement.clientWidth));

    await panorama.focus();
    await expect(panorama).toBeFocused();
    await expect(panorama.locator('.image-caption-frame')).toHaveCSS('outline-offset', '-3px');
    await expect(panorama.locator('a')).toHaveCount(0);
});

test('production trip chapters stick and subsection links clear the current title', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const contents = page.getByRole('navigation', { name: 'Table of contents' });
    await contents.getByRole('link', { name: 'First day', exact: true }).click();
    const title = page.getByRole('heading', { name: 'First day', exact: true });
    await expect(title.locator('..')).toHaveClass('trip-chapter');
    // Finish fragment navigation before scrolling. Keyboard input also ends
    // the page's temporary scroll restoration, as a reader's input would.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.keyboard.press('ArrowDown');
    await page.evaluate(() => window.scrollBy(0, 200));
    await expect.poll(async () => (await title.boundingBox())!.y).toBeCloseTo(0, 0);
    await expect(title).toHaveCSS('font-size', '17px');
    expect((await title.boundingBox())!.height).toBeLessThanOrEqual(44);
    const second = page.getByRole('heading', { name: 'Second day', exact: true });
    await page.evaluate(top => window.scrollTo(0, top + 150), await second.evaluate(node => node.getBoundingClientRect().top + window.scrollY));
    await page.evaluate(() => { window.location.hash = 'a-coastal-lookout'; });
    const subsection = page.getByRole('heading', { name: 'A coastal lookout', exact: true });
    await expect(subsection).toBeInViewport();
    await expect.poll(() => subsection.evaluate(node => node.getBoundingClientRect().top
        - node.closest('.trip-chapter')!.firstElementChild!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(8);
});

test('a late resize above a trip link keeps the header visible after an upward jump', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const layout = page.locator('.site-layout');
    const target = page.locator('#a-coastal-lookout');
    await target.waitFor();
    // End initial restoration, then navigate up from the end of the story.
    await page.evaluate(() => {
        window.dispatchEvent(new WheelEvent('wheel'));
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    });
    await expect(layout).toHaveAttribute('data-header-visible', 'false');
    await target.evaluate(node => { window.location.hash = node.id; });
    await expect(layout).toHaveAttribute('data-header-visible', 'true');
    await expect(target).toBeInViewport();
    const before = await target.evaluate(async node => {
        // Allow the contents list's four alignment frames to finish. Only the
        // router still observes body size when this late content arrives.
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
        const position = window.scrollY;
        const spacer = document.createElement('div');
        spacer.style.height = '100px';
        node.before(spacer);
        return position;
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50);
    await expect(page.getByRole('banner')).toBeInViewport({ ratio: 1 });
    await expect(layout).toHaveAttribute('data-header-visible', 'true');
});

test('the chapter subtitle stays fully below the floating heading banner', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const heading = page.getByRole('heading', { name: 'First day', exact: true });
    const subtitle = page.locator('.trip-chapter > .blog-subtitle').first();
    await expect(heading).toBeVisible();
    // Reader input ends temporary page-load scroll restoration before this
    // check scrolls to the chapter and tests the subtitle's hit target.
    await page.keyboard.press('ArrowDown');
    await heading.scrollIntoViewIfNeeded();
    await expect(subtitle).toBeInViewport();
    await expect(subtitle).toHaveText('(105 mi / 170 km)');
    expect(await subtitle.evaluate(element => element.getBoundingClientRect().top
        - element.previousElementSibling!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
    expect(await subtitle.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = range.getBoundingClientRect();
        return element.contains(document.elementFromPoint(text.left + 4, text.top + 2));
    })).toBe(true);
});

test('photo navigation includes inline panoramas between and after galleries in both directions', async ({ page, isMobile }) => {
    await page.goto('/trips/coastal-test');
    const caption = page.locator('.pswp__item[aria-hidden="false"] .pswp__dynamic-caption');
    const navigate = async (direction: 'Next' | 'Previous') => {
        // PhotoSwipe hides arrow buttons on touch devices.
        if (isMobile) await page.keyboard.press(direction === 'Next' ? 'ArrowRight' : 'ArrowLeft');
        else await page.locator('.pswp--open').getByRole('button', { name: direction, exact: true }).click();
    };
    const lastPhoto = page.getByRole('link', { name: 'Coast photograph 3' });
    await lastPhoto.click();
    await expect(page.locator('.pswp--open')).toBeFocused();
    await expect(page.locator('.pswp__counter')).toHaveText('2 / 5');
    await navigate('Next');
    await expect(caption).toHaveText('A view from stop 5.');
    await expect(page.locator('.pswp__counter')).toHaveText('3 / 5');
    await navigate('Previous');
    await expect(caption).toHaveText('A view of <harbor> & "coast".');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pswp--open')).toHaveCount(0);
    await expect(lastPhoto).toBeFocused();

    const firstPhoto = page.getByRole('link', { name: 'Coast photograph 5' });
    await firstPhoto.click();
    await expect(page.locator('.pswp--open')).toBeFocused();
    await navigate('Previous');
    await expect(caption).toHaveText('A view of <harbor> & "coast".');
    await page.keyboard.press('ArrowRight');
    await expect(caption).toHaveText('A view from stop 5.');
    await navigate('Next');
    await expect(caption).toHaveText('A view from stop 6.');
    await navigate('Next');
    await expect(caption).toHaveText('A view from stop 4.');
    await expect(page.locator('.pswp__counter')).toHaveText('5 / 5');
    await navigate('Previous');
    await expect(caption).toHaveText('A view from stop 6.');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pswp--open')).toHaveCount(0);
    await expect(firstPhoto).toBeFocused();
});

test('expanded photos use dedicated viewer sizes and upgrade resolution when zoomed', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    await page.getByRole('link', { name: 'Coast photograph 3', exact: true }).click();
    const image = page.locator('.pswp__item[aria-hidden="false"] .pswp__img:not(.pswp__img--placeholder)');
    await expect(image).toHaveAttribute('src', /photo-3-full-6000\.svg$/);
    await expect(image).toHaveAttribute('srcset', /photo-3-view-1600\.svg 1600w/);
    await expectSuitableImageSource(image);
    const initialWidth = await image.evaluate((element: HTMLImageElement) =>
        Number(element.currentSrc.match(/-(\d+)\.svg$/)?.[1]));
    expect(initialWidth).toBeLessThan(6000);
    await page.locator('.pswp__button--zoom').click();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) =>
        Number(element.currentSrc.match(/-(\d+)\.svg$/)?.[1]))).toBeGreaterThan(initialWidth);
    await expectSuitableImageSource(image);
});

test('chapter heading backgrounds span the usable page while their text follows the article column', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const heading = page.getByRole('heading', { name: 'First day', exact: true });
    await heading.scrollIntoViewIfNeeded();
    const paragraph = page.getByText('The coast makes a good place to stop.', { exact: true });
    const text = heading.locator('[data-heading-title]');
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    const banner = (await heading.boundingBox())!;
    expect(banner.x).toBeCloseTo(0, 0);
    expect(banner.width).toBeCloseTo(width, 0);
    expect((await text.boundingBox())!.x).toBeCloseTo((await paragraph.boundingBox())!.x, 0);
    const navigationSurface = await page.locator('.site-header').evaluate(element => {
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, blur: style.getPropertyValue('backdrop-filter') };
    });
    await expect(heading).toHaveCSS('background-color', navigationSurface.background);
    await expect(heading).toHaveCSS('backdrop-filter', navigationSurface.blur);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});

test('photo captions render as literal text in the gallery, inline, and hero viewers', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const caption = page.locator('.pswp__item[aria-hidden="false"] .pswp__dynamic-caption');
    for (const [alt, text] of [
        ['Coast photograph 2', 'A view from stop 2.'],
        ['Coast photograph 3', 'A view of <harbor> & "coast".'],
        ['Coast photograph 4', 'A view from stop 4.'],
    ]) {
        await page.getByRole('img', { name: alt }).locator('..').click();
        await expect(page.locator('.pswp--open')).toBeFocused();
        await expect(caption).toHaveText(text);
        await expect(caption).toBeVisible();
        await expect(caption.locator('harbor')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(page.locator('.pswp--open')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'View all 6 photos' }).click();
    await expect(page.locator('.pswp--open')).toBeFocused();
    await expect(caption).toHaveText('A view from stop 1.');
    await page.keyboard.press('ArrowRight');
    await expect(caption).toHaveText('A view from stop 2.');
    await expect(page.locator('.pswp__item[aria-hidden="false"] .pswp__img').last())
        .toHaveAttribute('alt', 'Coast photograph 2');
});

test('gallery sizes reflect the actual tile instead of the whole phone', async ({ page }) => {
    await page.goto('/trips/coastal-test');
    const photo = page.getByRole('img', { name: 'Coast photograph 2' });
    await photo.scrollIntoViewIfNeeded();
    await expectSuitableImageSource(photo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
});

test('gallery captions support hover, keyboard focus, touch, and reduced motion', async ({ page, isMobile }) => {
    await page.goto('/trips/coastal-test');
    const figure = page.locator('.trip-gallery-photo').filter({ has: page.getByRole('img', { name: 'Coast photograph 2' }) });
    const caption = figure.locator('figcaption');
    const image = figure.locator('img');
    const trigger = figure.locator('a');
    // User scrolling ends route restoration before positioning the gallery.
    if (!isMobile) await page.mouse.wheel(0, 100);
    await figure.scrollIntoViewIfNeeded();
    if (isMobile) {
        await expect(caption).toHaveCSS('position', 'static');
        await expect(caption).toBeVisible();
    } else {
        await page.mouse.move(0, 0);
        await expect(caption).toHaveCSS('opacity', '0');
        await trigger.hover();
        await expect(caption).toHaveCSS('opacity', '1');
        await expect(image).toHaveCSS('scale', 'none');
        await trigger.focus();
        await page.keyboard.press('Escape');
        await expect(caption).toHaveCSS('opacity', '0');
        await page.mouse.move(0, 0);
        await trigger.blur();
        await trigger.focus();
        await expect(caption).toHaveCSS('opacity', '1');
        await expect(figure.locator('.image-caption-frame')).toHaveCSS('outline-style', 'solid');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(image).toHaveCSS('scale', 'none');
        await expect(caption).toHaveCSS('transition-duration', '0s');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
});

test('unavailable WebGL leaves the story and static route usable', async ({ page }) => {
    await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext; });
    await page.goto('/trips/coastal-test');
    await page.locator('[data-trip-map]').first().scrollIntoViewIfNeeded();
    await expect(page.getByText('Interactive map unavailable.', { exact: false })).toBeVisible();
    await expect(page.getByText('Opening story paragraph.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download route (GeoJSON)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Coastal test trip' })).toBeVisible();
});

test('failed route and photo requests retain surrounding content', async ({ page }) => {
    await page.route('**/test-trip/route.geojson', route => route.fulfill({ status: 503 }));
    await page.route('**/test-trip/photo-4-*', route => route.fulfill({ status: 404 }));
    await page.goto('/trips/coastal-test');
    await page.locator('[data-trip-map]').first().scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Retry route', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download route (GeoJSON)' })).toBeVisible();
    await page.getByText('An inline photograph closes the story.').scrollIntoViewIfNeeded();
    await expect(page.getByText('Photo unavailable')).toBeVisible();
    await expect(page.getByText('A view from stop 4.')).toBeVisible();
});

test('return navigation preserves the list filter and header focus stays visible', async ({ page }) => {
    await page.goto('/posts?type=trips&tag=coast');
    await page.getByRole('link', { name: /Coastal test trip/ }).click();
    await expect(page.getByText('Opening story paragraph.')).toBeVisible();
    await page.getByRole('link', { name: '← Back to posts' }).first().click();
    await expect(page).toHaveURL(/\/posts\?type=trips&tag=coast$/);
    await page.getByRole('link', { name: /Coastal test trip/ }).click();
    await page.getByText('An inline photograph closes the story.').scrollIntoViewIfNeeded();
    const logo = page.getByRole('link', { name: 'rsmb', exact: true });
    await logo.focus();
    await expect.poll(async () => (await logo.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);
});


test('map actions appear on the map and CARTO attribution stays visible', async ({ page }) => {
    const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#999' } }).png().toBuffer();
    let releaseTiles!: () => void;
    let requestedTiles = 0;
    const tilesReady = new Promise<void>(resolve => { releaseTiles = resolve; });
    page.once('close', releaseTiles);
    await page.route('https://basemaps.cartocdn.com/**', async route => {
        requestedTiles += 1;
        await tilesReady;
        await route.fulfill({ contentType: 'image/png', body: tile });
    });
    await page.route('https://demotiles.maplibre.org/**', route => route.fulfill({ body: '' }));
    await page.goto('/trips/coastal-test');
    // End navigation restoration before automated scrolling approaches the lazy map.
    await page.keyboard.press('ArrowDown');
    await page.locator('[data-trip-map]').first().scrollIntoViewIfNeeded();
    const map = page.locator('.maplibregl-map').first();
    const download = map.getByRole('link', { name: 'Download route (GeoJSON)' });
    await expect(download).toBeVisible();
    await expect(download).toHaveAttribute('href', /route.geojson$/);
    await expect(page.getByRole('combobox', { name: 'Map style' })).toHaveCount(0);
    const reset = map.getByRole('button', { name: 'Show full route' });
    // The fixture starts at a stop, so the full-route action must be available.
    await expect(reset).toBeVisible();
    await expect.poll(() => requestedTiles).toBeGreaterThan(0);
    await reset.click();
    releaseTiles();
    await expect(reset).toBeHidden();
    const attribution = map.locator('.maplibregl-ctrl-attrib');
    await expect(attribution.getByRole('link', { name: 'CARTO', exact: true })).toBeVisible();
    await expect(attribution).not.toHaveClass(/maplibregl-compact/);
    await map.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(reset).toBeVisible();
    await reset.click();
    await expect(reset).toBeHidden();
});
