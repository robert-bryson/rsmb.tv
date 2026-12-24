// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateJsonFeed } from '../generate-json-feed.js';
import { generateRss } from '../generate-rss.js';
import { generateSitemap } from '../generate-sitemap.js';
import {
    buildGoogleDocHtmlUrl,
    buildMdx,
    buildSheetCsvUrl,
    convertHtmlToMarkdown,
    envFlag,
    expandTripShortcodes,
    loadLocalEnvFiles,
    mergePostMetadata,
    parseBlogSheet,
    parseBlogSheetWithSummary,
    syncBlogPosts,
    validateTripAssetUrls,
    validateTripManifestFiles,
    writeGithubOutput,
} from '../sync-blogs.js';

const tempDirs: string[] = [];
const today = new Date('2026-04-30T00:00:00Z');
type FetchInput = Parameters<typeof fetch>[0];

function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmbtv-sync-blogs-tests-'));
    tempDirs.push(dir);
    return dir;
}

function response(body: string, status = 200, statusText = 'OK') {
    return new Response(body, { status, statusText });
}

function createFetch(csv: string, docs: Record<string, string>) {
    return vi.fn(async (url: FetchInput) => {
        const requestUrl = String(url);
        if (requestUrl.includes('/spreadsheets/')) return response(csv);

        for (const [docId, html] of Object.entries(docs)) {
            if (requestUrl === buildGoogleDocHtmlUrl(docId)) return response(html);
        }

        return response('Not found', 404, 'Not Found');
    });
}

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    delete process.env.GOOGLE_BLOG_SHEET_ID;
    delete process.env.GOOGLE_BLOG_SHEET_NAME;
});


describe('parseBlogSheet', () => {
    it('normalizes published rows from the Google Sheet contract', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            ',"My First Post",4/30/2026,"A short, useful summary","projects, google",https://docs.google.com/document/d/doc_123/edit,true',
            'draft-post,Draft,2026-04-29,Draft summary,drafts,doc_456,false',
        ].join('\n');

        const entries = parseBlogSheet(csv, { today });

        expect(entries).toHaveLength(1);
        expect(entries[0].docId).toBe('doc_123');
        expect(entries[0].post).toEqual({
            slug: 'my-first-post',
            title: 'My First Post',
            date: '2026-04-30',
            description: 'A short, useful summary',
            tags: ['projects', 'google'],
        });
    });

    it('normalizes optional trip metadata and requires a trip ID', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            'coastal-loop,Coastal Loop,2026-04-30,A motorcycle trip,"travel, motorcycles",doc_123,true,trip,coastal-loop',
        ].join('\n');

        expect(parseBlogSheet(csv, { today })[0].post).toMatchObject({
            format: 'trip',
            tripId: 'coastal-loop',
        });

        expect(() => parseBlogSheet(csv.replace(/,coastal-loop$/, ','), { today }))
            .toThrow(/trip_id is required/);
    });

    it('accepts blog as an explicit regular-post format', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            'regular-post,Regular Post,2026-04-30,A regular post,meta,doc_123,true,blog,',
        ].join('\n');

        expect(parseBlogSheet(csv, { today })[0].post).not.toHaveProperty('format');
    });

    it('reports duplicate slugs before any files are written', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'dupe,First,2026-04-30,First summary,meta,doc_1,true',
            'dupe,Second,2026-04-30,Second summary,meta,doc_2,true',
        ].join('\n');

        expect(() => parseBlogSheet(csv, { today })).toThrow(/duplicate slug "dupe"/);
    });

    it('rejects invalid dates in published rows', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'bad-date,Bad Date,2026-02-30,Summary,meta,doc_1,true',
        ].join('\n');

        expect(() => parseBlogSheet(csv, { today })).toThrow(/Invalid calendar date/);
    });

    it('summarizes rows skipped because they are not published', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'draft-post,Draft Post,2026-04-30,Draft summary,draft,doc_1,false',
            'blank-status,Blank Status,2026-04-30,Blank summary,draft,doc_2,',
        ].join('\n');

        const summary = parseBlogSheetWithSummary(csv, { today });

        expect(summary.entries).toHaveLength(0);
        expect(summary.skippedRows).toEqual([
            {
                rowNumber: 2,
                slug: 'draft-post',
                title: 'Draft Post',
                published: 'false',
                reason: 'published is "false"',
            },
            {
                rowNumber: 3,
                slug: 'blank-status',
                title: 'Blank Status',
                published: '',
                reason: 'published is blank',
            },
        ]);
    });

    it('includes only the requested unpublished preview row', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'preview-post,Preview Post,,Preview summary,draft,doc_1,false',
            'other-draft,Other Draft,,,,,false',
        ].join('\n');

        const summary = parseBlogSheetWithSummary(csv, { today, previewSlug: 'preview-post' });

        expect(summary.entries.map((entry) => entry.post.slug)).toEqual(['preview-post']);
        expect(summary.entries[0].post.date).toBe('2026-04-30');
        expect(summary.skippedRows.map((row: { slug: string }) => row.slug)).toEqual(['other-draft']);
    });

    it('includes incomplete unpublished rows with development readiness metadata', () => {
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            'published-post,Published,2026-04-30,Ready,meta,doc_1,true,,',
            'future-trip,Future Trip,,,,,false,trip,',
        ].join('\n');

        const entries = parseBlogSheet(csv, { today, includeUnpublished: true });

        expect(entries).toHaveLength(2);
        expect(entries[1].post).toMatchObject({
            slug: 'future-trip',
            title: 'Future Trip',
            date: '2026-04-30',
            format: 'trip',
            development: {
                published: false,
                rowNumber: 3,
                contentAvailable: false,
                issues: ['description is missing', 'date is missing', 'google_doc_id is missing', 'trip_id is missing'],
            },
        });
    });
});

describe('Google export helpers', () => {
    it('retains fragment links while rejecting fragment image sources', () => {
        const markdown = convertHtmlToMarkdown('<p><a href="#heading">Jump to heading</a><img src="#heading"></p>');
        expect(markdown).toBe('[Jump to heading](#heading)');
    });

    it('builds public export URLs for Sheets and Docs', () => {
        expect(buildSheetCsvUrl('sheet_123', 'Blog Posts'))
            .toBe('https://docs.google.com/spreadsheets/d/sheet_123/gviz/tq?tqx=out:csv&sheet=Blog%20Posts');
        expect(buildGoogleDocHtmlUrl('doc_123'))
            .toBe('https://docs.google.com/document/d/doc_123/export?format=html');
    });

    it('converts exported Google Docs HTML into markdown', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
              <head><title>Ignored</title><style>.c1 { color: red; }</style></head>
              <body>
                <h1>Hello</h1>
                <p>Read <a href="https://example.com">more</a>.</p>
                <ul><li>One</li><li>Two</li></ul>
                <pre><code>const x = 1;</code></pre>
              </body>
            </html>
        `);

        expect(markdown).toContain('# Hello');
        expect(markdown).toContain('[more](https://example.com)');
        expect(markdown).toContain('- One');
        expect(markdown).toContain('const x = 1;');
    });

    it('preserves subtitles as styled paragraphs instead of headings', () => {
        const markdown = convertHtmlToMarkdown(`
            <h2>Day 1: Seattle to Blue Mountains</h2>
            <p class="subtitle c1"><span>(339mi. / 545km.)</span></p>
            <p>Body text.</p>
            <p class="subtitle">Notes &amp; <em>details</em> {optional}
                <a href="https://example.com" onclick="alert(1)">route</a></p>
        `);

        expect(markdown).toContain('## Day 1: Seattle to Blue Mountains');
        expect(markdown).toContain('<p className="blog-subtitle">(339mi. / 545km.)</p>');
        expect(markdown).toContain('Notes &amp; <em>details</em> &#123;optional&#125;');
        expect(markdown).toContain('<a href="https://example.com">route</a>');
        expect(markdown).not.toContain('onclick');
        expect(markdown.match(/^#+ .+$/gm)).toEqual(['## Day 1: Seattle to Blue Mountains']);
        expect(markdown).toContain('\n\nBody text.\n\n');
    });

    it('normalizes Google Docs title, code block, typed fences, and table exports', () => {
        const markdown = convertHtmlToMarkdown(`
                        <html>
                            <body>
                                <p class="title"><span>Doc Title</span></p>
                                <p>Intro paragraph.</p>
                                <p>\`\`\`text</p>
                                <p>typed fence body</p>
                                <p>\`\`\`</p>
                                <p>\uec03const REQUIRED_HEADERS = ['title', 'google_doc_id'];</p>
                                <p>const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;</p>
                                <p>\uec02</p>
                                <table>
                                    <tbody>
                                        <tr><td><p>some</p></td><td><p>values</p></td></tr>
                                        <tr><td><p>in</p></td><td><p>a table</p></td></tr>
                                    </tbody>
                                </table>
                            </body>
                        </html>
                `);

        expect(markdown).toContain('# Doc Title');
        expect(markdown).toContain('```text\ntyped fence body\n```');
        expect(markdown).toContain("```js\nconst REQUIRED_HEADERS = ['title', 'google_doc_id'];");
        expect(markdown).toContain('const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;\n```');
        expect(markdown).not.toContain('\uec03');
        expect(markdown).not.toContain('\uec02');
        expect(markdown).toContain('<div className="blog-table-scroll">');
        expect(markdown).toContain('<table className="blog-table">');
        expect(markdown).toContain('<td className="blog-table-cell">some</td><td className="blog-table-cell">values</td>');
    });

    it('does not collapse wrapper elements around Google Docs code block markers', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <div>
                        <p>Before.</p>
                        <p>\uec03const x = 1;</p>
                        <p>\uec02</p>
                        <p>After.</p>
                    </div>
                </body>
            </html>
        `);

        expect(markdown).toContain('Before.\n\n```js\nconst x = 1;\n```\n\nAfter.');
    });

    it('keeps table cells from swallowing neighboring cells when they contain code markers', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <p>Before table.</p>
                    <table>
                        <tbody>
                            <tr>
                                <td>
                                    <p>\uec03const x = 1;</p>
                                    <p>\uec02</p>
                                </td>
                                <td><p>After cell.</p></td>
                            </tr>
                        </tbody>
                    </table>
                    <p>After table.</p>
                </body>
            </html>
        `);

        expect(markdown).toContain('Before table.');
        expect(markdown).toContain('<td className="blog-table-cell"><pre><code className="language-js">const x = 1;</code></pre></td>');
        expect(markdown).toContain('<td className="blog-table-cell">After cell.</td>');
        expect(markdown).toContain('After table.');
    });

    it('preserves simple inline table cell markup and unwraps Google redirect links', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <p>
                        <a href="https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fpath%3Fx%3D1%26y%3D2&sa=D">Normal link</a>
                    </p>
                    <table>
                        <tbody>
                            <tr>
                                <td>
                                    <p>A<br>B</p>
                                    <p><a href="https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fpath%3Fx%3D1%26y%3D2&sa=D">Table link</a></p>
                                </td>
                                <td><p><strong>Bold</strong> and <code>{x}</code></p></td>
                            </tr>
                        </tbody>
                    </table>
                </body>
            </html>
        `);

        expect(markdown).toContain('[Normal link](https://example.com/path?x=1&y=2)');
        expect(markdown).toContain('<td className="blog-table-cell">A<br />B<br /><a href="https://example.com/path?x=1&amp;y=2">Table link</a></td>');
        expect(markdown).toContain('<td className="blog-table-cell"><strong>Bold</strong> and <code>&#123;x&#125;</code></td>');
    });

    it('drops unsafe link protocols and active embedded elements from Google Docs HTML', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <p>
                        Safe <a href="https://example.com">link</a>,
                        bad <a href="javascript:alert(1)">link</a>,
                        redirect <a href="https://www.google.com/url?q=javascript%3Aalert(2)&sa=D">link</a>.
                    </p>
                    <script>alert('nope')</script>
                    <iframe src="https://example.com/embed">Frame text</iframe>
                    <object data="https://example.com/object">Object text</object>
                </body>
            </html>
        `);

        expect(markdown).toContain('[link](https://example.com)');
        expect(markdown).toContain('bad link');
        expect(markdown).toContain('redirect link');
        expect(markdown).not.toContain('javascript:');
        expect(markdown).not.toContain('iframe');
        expect(markdown).not.toContain('Frame text');
        expect(markdown).not.toContain('Object text');
    });

    it('preserves safe images inside table cells and drops unsafe image sources', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <table>
                        <tbody>
                            <tr>
                                <td><p>Logo</p><p><img src="https://example.com/logo.png" alt="Logo" title="Example logo"></p></td>
                                <td><p><img src="javascript:alert(1)" alt="Bad"></p></td>
                            </tr>
                        </tbody>
                    </table>
                </body>
            </html>
        `);

        expect(markdown).toContain('<td className="blog-table-cell">Logo<br /><img src="https://example.com/logo.png" alt="Logo" title="Example logo" /></td>');
        expect(markdown).toContain('<td className="blog-table-cell"></td>');
        expect(markdown).not.toContain('javascript:');
        expect(markdown).not.toContain('alt="Bad"');
    });

    it('preserves useful Google Docs inline formatting as semantic markup', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <head>
                    <style>
                        .bold { font-weight: 700; }
                        .italic { font-style: italic; }
                        .highlight { background-color: #ffff00; }
                        .underline { text-decoration: underline; }
                    </style>
                </head>
                <body>
                    <p>
                        Opening paragraph.
                        <span class="highlight">State the problem</span>,
                        <span class="bold">key decision</span>,
                        <span class="italic">second key decision</span>,
                        <span class="bold highlight">important bit</span>,
                        and <span class="underline">underlined text</span>.
                    </p>
                    <table>
                        <tbody>
                            <tr><td><p><span class="bold highlight">Header</span></p></td></tr>
                        </tbody>
                    </table>
                </body>
            </html>
        `);

        expect(markdown).toContain('<mark>State the problem</mark>');
        expect(markdown).toContain('**key decision**');
        expect(markdown).toContain('_second key decision_');
        expect(markdown).toContain('<mark><strong>important bit</strong></mark>');
        expect(markdown).toContain('<u>underlined text</u>');
        expect(markdown).toContain('<td className="blog-table-cell"><mark><strong>Header</strong></mark></td>');
    });

    it('removes orphan typed code fence markers from Google Docs exports', () => {
        const markdown = convertHtmlToMarkdown(`
            <html>
                <body>
                    <p>Before.</p>
                    <p>\`\`\`text</p>
                    <p>Between.</p>
                    <p>\uec03const value = new Set(['x']);</p>
                    <p>\uec02</p>
                </body>
            </html>
        `);

        expect(markdown).toContain('Before.');
        expect(markdown).toContain('Between.');
        expect(markdown).toContain("```js\nconst value = new Set(['x']);\n```");
        expect(markdown).not.toContain('```text');
    });

    it('builds MDX with JSON-safe frontmatter values', () => {
        const mdx = buildMdx({
            slug: 'quoted',
            title: 'A "quoted" title',
            date: '2026-04-30',
            description: 'A summary with: punctuation',
            tags: ['projects', 'google'],
        }, '# Body');

        expect(mdx).toContain('title: "A \\"quoted\\" title"');
        expect(mdx).toContain('tags: ["projects","google"]');
        expect(mdx).toContain('\n# Body\n');
    });

    it('expands the supported trip shortcodes into MDX components', () => {
        const markdown = [
            '{{trip-map}}',
            '{{trip-map:day-two}}',
            '{{trip-map:track:outbound}}',
            '{{trip-map:day:coastbound}}',
            '{{trip-photo:camp-at-dusk}}',
            '{{trip-photo-pano:mountain-view}}',
            '{{trip-animation:speeders}}',
            '{{trip-gallery:highlights}}',
        ].join('\n\n');

        expect(expandTripShortcodes(markdown, { format: 'trip' })).toBe([
            '<TripMap />',
            '<TripMap stopId="day-two" />',
            '<TripMap trackId="outbound" />',
            '<TripMap dayId="coastbound" />',
            '<TripPhoto photoId="camp-at-dusk" />',
            '<TripPhoto photoId="mountain-view" layout="pano" />',
            '<TripAnimation animationId="speeders" />',
            '<TripGallery galleryId="highlights" />',
        ].join('\n\n'));
    });

    it('rejects unknown trip shortcodes', () => {
        expect(() => expandTripShortcodes('{{trip-carousel:all}}', { format: 'trip' }))
            .toThrow(/Unsupported trip shortcode/);
    });

    it.each([
        ['{{trip-map:missing-stop}}', /unknown stop "missing-stop"/],
        ['{{trip-map:day:missing-day}}', /unknown day "missing-day"/],
        ['{{trip-photo:missing-photo}}', /unknown photo "missing-photo"/],
        ['{{trip-photo-pano:missing-photo}}', /unknown photo "missing-photo"/],
        ['{{trip-animation:missing-animation}}', /unknown animation "missing-animation"/],
        ['{{trip-gallery:missing-gallery}}', /unknown gallery "missing-gallery"/],
    ])('rejects a shortcode reference that is absent from the manifest', (shortcode, expectedError) => {
        const manifest = {
            id: 'coastal-loop',
            route: { tracks: [{ id: 'outbound' }] },
            stops: [{ id: 'camp' }],
            photos: [{ id: 'sunset' }],
            galleries: { highlights: ['sunset'] },
        };

        expect(() => expandTripShortcodes(shortcode, { format: 'trip', tripId: 'coastal-loop' }, manifest))
            .toThrow(expectedError);
    });

    it('rejects a track map absent from the manifest', () => {
        const manifest = { route: { tracks: [{ id: 'outbound' }] }, stops: [], photos: [] };
        expect(() => expandTripShortcodes(
            '{{trip-map:track:return}}',
            { format: 'trip', tripId: 'coastal-loop' },
            manifest,
        )).toThrow(/unknown track "return"/);
    });

    it('validates day map membership and rejects a day with no route', () => {
        const manifest = { route: { tracks: [{ id: 'outbound' }] }, days: [
            { id: 'coastbound', trackIds: ['outbound'] }, { id: 'rest-day' },
        ] };
        const post = { format: 'trip', tripId: 'coastal-loop' };
        expect(expandTripShortcodes('{{trip-map:day:coastbound}}', post, manifest)).toBe('<TripMap dayId="coastbound" />');
        expect(() => expandTripShortcodes('{{trip-map:day:rest-day}}', post, manifest)).toThrow(/has no route tracks/);
    });
});

describe('local env loading', () => {
    it('loads blog sync variables from local env files while preserving shell env', () => {
        const repoRoot = createTempDir();
        fs.writeFileSync(path.join(repoRoot, '.env'), [
            'GOOGLE_BLOG_SHEET_ID=from-env',
            'GOOGLE_BLOG_SHEET_NAME=Ignored Sheet',
        ].join('\n'));
        fs.writeFileSync(path.join(repoRoot, '.env.local'), [
            'GOOGLE_BLOG_SHEET_NAME="Blog Posts"',
        ].join('\n'));

        process.env.GOOGLE_BLOG_SHEET_ID = 'already-set';
        loadLocalEnvFiles({ repoRoot });

        expect(process.env.GOOGLE_BLOG_SHEET_ID).toBe('already-set');
        expect(process.env.GOOGLE_BLOG_SHEET_NAME).toBe('Blog Posts');
    });
});

describe('mergePostMetadata', () => {
    it('preserves existing local posts by default and lets synced posts override by slug', () => {
        const merged = mergePostMetadata(
            [
                { slug: 'manual', title: 'Manual', date: '2026-03-01', description: 'Manual', tags: [] },
                { slug: 'synced', title: 'Old synced', date: '2026-03-01', description: 'Old', tags: [] },
            ],
            [
                { slug: 'synced', title: 'New synced', date: '2026-04-30', description: 'New', tags: ['google'] },
            ],
        );

        expect(merged.map((post) => post.slug)).toEqual(['synced', 'manual']);
        expect(merged[0].title).toBe('New synced');
    });

    it('can replace posts.json entirely when requested', () => {
        const merged = mergePostMetadata(
            [{ slug: 'manual', title: 'Manual', date: '2026-03-01', description: 'Manual', tags: [] }],
            [{ slug: 'synced', title: 'Synced', date: '2026-04-30', description: 'Synced', tags: [] }],
            { replaceAll: true },
        );

        expect(merged.map((post) => post.slug)).toEqual(['synced']);
    });
});

describe('envFlag', () => {
    it('supports explicit false values and caller-provided defaults', () => {
        expect(envFlag(undefined, true)).toBe(true);
        expect(envFlag('', true)).toBe(true);
        expect(envFlag('false', true)).toBe(false);
        expect(envFlag('off', true)).toBe(false);
        expect(envFlag('yes', false)).toBe(true);
    });
});

const validTripManifest = {
    id: 'coastal-loop', dates: { start: '2026-04-01', end: '2026-04-02' }, hero: 'hero',
    route: { geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson' }, stops: [],
    photos: [{ id: 'hero', src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero.webp', width: 1600, height: 1000, alt: 'A coast road.' }],
};

describe('syncBlogPosts', () => {
    it.each([
        '<form><img src="https://example.com/removed.jpg"></form>',
        '<button><img src="https://example.com/removed.jpg"></button>',
        '<object><img src="https://example.com/removed.jpg"></object>',
        '<pre><code>Example code<img src="https://example.com/removed.jpg"></code></pre>',
        '<img src="#heading">',
    ])('selects the first retained article image after %s', async prefix => {
        const repoRoot = createTempDir();
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'illustrated,Illustrated,2026-04-30,A post with photos,meta,doc_images,true',
        ].join('\n');
        await syncBlogPosts({ repoRoot, sheetId: 'test_sheet', today, fetchImpl: createFetch(csv, {
            doc_images: `${prefix}<p><img src="https://example.com/article.jpg" alt="Article photo"></p>`,
        }) });
        const posts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/content/posts.json'), 'utf8'));
        const mdx = fs.readFileSync(path.join(repoRoot, 'src/content/blog/illustrated.mdx'), 'utf8');
        expect(posts[0].image).toEqual({ src: 'https://example.com/article.jpg', alt: 'Article photo' });
        expect(mdx).toContain('https://example.com/article.jpg');
        expect(mdx).not.toMatch(/removed\.jpg|src="#heading"/);
    });

    it.each([
        ['<p>Text only</p>', undefined],
        ['<img src="data:image/png;base64,AAAA"><p>Text only</p>', undefined],
        ['<img src="/photo.jpg" width="0" height="-20" alt="  ">', { src: '/photo.jpg' }],
        ['<img src="/photo.jpg" width="1.5" height="Infinity">', { src: '/photo.jpg' }],
        ['<img src="/photo.jpg" width="1600" height="900">', { src: '/photo.jpg', width: 1600, height: 900 }],
    ])('stores only usable image metadata from %s', async (html, expected) => {
        const repoRoot = createTempDir();
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'illustrated,Illustrated,2026-04-30,A post,meta,doc_images,true',
        ].join('\n');
        await syncBlogPosts({ repoRoot, sheetId: 'test_sheet', today, fetchImpl: createFetch(csv, { doc_images: html }) });
        const posts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/content/posts.json'), 'utf8'));
        expect(posts[0].image).toEqual(expected);
    });

    it('keeps the first usable post image in the registry for crawler and browser metadata', async () => {
        const repoRoot = createTempDir();
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'illustrated,Illustrated,2026-04-30,A post with photos,meta,doc_images,true',
        ].join('\n');
        await syncBlogPosts({ repoRoot, sheetId: 'test_sheet', today, fetchImpl: createFetch(csv, {
            doc_images: '<html><body><img src="javascript:alert(1)"><img src="https://example.com/coast.jpg?size=large&amp;v=2" alt="Coast &amp; mountains" width="1600" height="900"><img src="https://example.com/later.jpg"></body></html>',
        }) });
        const posts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/content/posts.json'), 'utf8'));
        expect(posts[0].image).toEqual({ src: 'https://example.com/coast.jpg?size=large&v=2', alt: 'Coast & mountains', width: 1600, height: 900 });
    });

    it('imports ordinary posts with literal shortcode text as compilable MDX', async () => {
        const repoRoot = createTempDir();
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'syntax-notes,Syntax notes,2026-04-30,Shortcode examples,maps,doc_123,true',
        ].join('\n');
        await syncBlogPosts({ repoRoot, sheetId: 'test_sheet', today, fetchImpl: createFetch(csv, {
            doc_123: '<p>{{trip-gallery:2024-05-18_2}}</p><p>{{trip-photo-pano:scene}}</p>',
        }) });
        const mdx = fs.readFileSync(path.join(repoRoot, 'src/content/blog/syntax-notes.mdx'), 'utf8');
        const { compile } = await import('@mdx-js/mdx');
        await expect(compile(mdx)).resolves.toHaveProperty('value');
        expect(mdx).not.toContain('<TripPhoto');
    });

    it('rejects trip posts without a matching readable manifest', () => {
        const repoRoot = createTempDir();
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };

        expect(() => validateTripManifestFiles([post], { repoRoot })).toThrow(/requires manifest/);

        const manifestDir = path.join(repoRoot, 'src/content/trips');
        fs.mkdirSync(manifestDir, { recursive: true });
        fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), '{bad json');
        expect(() => validateTripManifestFiles([post], { repoRoot })).toThrow(/not valid JSON/);

        const readError = Object.assign(new Error('permission denied'), { code: 'EACCES' });
        expect(() => validateTripManifestFiles([post], {
            repoRoot,
            fsImpl: { readFileSync: vi.fn(() => { throw readError; }) },
        })).toThrow(/Could not read trip manifest.*permission denied/);

        fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), JSON.stringify({ id: 'wrong-trip' }));
        expect(() => validateTripManifestFiles([post], { repoRoot })).toThrow(/must contain id "coastal-loop"/);

        fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), JSON.stringify(validTripManifest));
        expect(() => validateTripManifestFiles([post], { repoRoot })).not.toThrow();
    });

    it('rejects published trip manifests with unavailable asset URLs', async () => {
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };
        const manifests = new Map([[
            'coastal-loop',
            {
                id: 'coastal-loop',
                route: {
                    geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
                    staticImage: 'https://data.rsmb.tv/trips/coastal-loop/geo/route-fallback.webp',
                },
                photos: [{
                    id: 'hero',
                    src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp',
                    srcSet: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-480.webp 480w, https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp 1600w',
                }],
            },
        ]]);
        const fetchImpl = vi.fn(async (url: FetchInput, init?: RequestInit) => {
            if (String(url).endsWith('route-fallback.webp')) {
                return init?.method === 'HEAD'
                    ? response('', 405, 'Method Not Allowed')
                    : response('missing', 404, 'Not Found');
            }
            return response('', 200, 'OK');
        });

        await expect(validateTripAssetUrls([post], manifests, { fetchImpl }))
            .rejects.toThrow(/asset URL is not available/);
        expect(fetchImpl).toHaveBeenCalledWith(
            'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
            expect.objectContaining({ method: 'HEAD' }),
        );
    });

    it('deduplicates shared trip assets and checks declared tracks against the route', async () => {
        const post = { slug: 'coastal-loop', format: 'trip', tripId: 'coastal-loop' };
        const url = 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson';
        const manifests = new Map([['coastal-loop', {
            id: 'coastal-loop', route: { geoJson: url, tracks: [{ id: 'outbound', name: 'Outbound' }] }, photos: [],
        }]]);
        const geometry = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
        let trackId = 'outbound';
        const fetchImpl = vi.fn(async (_url: FetchInput, init?: RequestInit) => response(
            init?.method === 'HEAD' ? '' : JSON.stringify({ type: 'Feature', geometry, properties: { trackId } }),
        ));
        await expect(validateTripAssetUrls([post, { ...post, slug: 'part-two' }], manifests, { fetchImpl })).resolves.toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        trackId = 'different';
        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).rejects.toThrow(/missing track "outbound"/);
    });

    it('checks full-resolution viewer files before accepting trip media', async () => {
        const post = { slug: 'coastal-loop', format: 'trip', tripId: 'coastal-loop' };
        const src = 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-full.jpg';
        const manifests = new Map([['coastal-loop', { photos: [{
            src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp',
            full: { src, width: 6000, height: 4000 },
        }] }]]);
        const fetchImpl = vi.fn(async (url: FetchInput) => String(url) === src
            ? response('', 404, 'Not Found') : response('', 200, 'OK'));
        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).rejects.toThrow(/asset URL is not available/);
        expect(fetchImpl).toHaveBeenCalledWith(src, expect.objectContaining({ method: 'HEAD' }));
    });

    it('checks responsive viewer candidates before accepting trip media', async () => {
        const post = { slug: 'coastal-loop', format: 'trip', tripId: 'coastal-loop' };
        const src = 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-view-1600.jpg';
        const manifests = new Map([['coastal-loop', { photos: [{
            src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp',
            full: { src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-full.jpg', width: 6000, height: 4000,
                srcSet: `${src} 1600w` },
        }] }]]);
        const fetchImpl = vi.fn(async (url: FetchInput) => String(url) === src
            ? response('', 404, 'Not Found') : response('', 200, 'OK'));
        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).rejects.toThrow(/asset URL is not available/);
        expect(fetchImpl).toHaveBeenCalledWith(src, expect.objectContaining({ method: 'HEAD' }));
    });

    it('checks CDN animation files and leaves bundled media to filesystem validation', async () => {
        const post = { slug: 'coastal-loop', format: 'trip', tripId: 'coastal-loop' };
        const src = 'https://data.rsmb.tv/trips/coastal-loop/animations/speeders.mp4';
        const poster = 'https://data.rsmb.tv/trips/coastal-loop/animations/speeders.webp';
        const manifests = new Map([['coastal-loop', {
            animations: [{ src, poster }, {
                src: '/media/trips/coastal-loop/speeders-012345abcdef.mp4',
                poster: '/media/trips/coastal-loop/speeders-012345abcdef.webp',
            }],
        }]]);
        const fetchImpl = vi.fn(async () => response('', 200, 'OK'));
        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).resolves.toBeUndefined();
        expect(fetchImpl.mock.calls.map(call => call[0])).toEqual([src, poster]);
    });

    it('falls back to GET when a host rejects the HEAD probe', async () => {
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };
        const manifests = new Map([[
            'coastal-loop',
            {
                id: 'coastal-loop',
                route: {
                    geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
                },
                photos: [{
                    id: 'hero',
                    src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp',
                }],
            },
        ]]);
        const fallbackResponse = response('', 200, 'OK');
        const cancel = vi.spyOn(fallbackResponse.body!, 'cancel');
        const fetchImpl = vi.fn(async (_url: FetchInput, init?: RequestInit) => {
            if (init?.method === 'HEAD') return response('', 405, 'Method Not Allowed');
            if (init?.headers) return fallbackResponse;
            return response(JSON.stringify({ type: 'Feature', properties: {}, geometry: {
                type: 'LineString', coordinates: [[0, 0], [1, 1]],
            } }));
        });

        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).resolves.toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledWith(
            'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
            expect.objectContaining({ method: 'GET' }),
        );
        expect(cancel).toHaveBeenCalled();
    });

    it('accepts assets when HEAD is forbidden but GET succeeds', async () => {
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };
        const manifests = new Map([[
            'coastal-loop',
            {
                id: 'coastal-loop',
                route: {
                    geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
                },
                photos: [],
            },
        ]]);
        const fetchImpl = vi.fn(async (_url: FetchInput, init?: RequestInit) => (
            init?.method === 'HEAD'
                ? response('', 403, 'Forbidden')
                : response(JSON.stringify({ type: 'Feature', properties: {}, geometry: {
                    type: 'LineString', coordinates: [[0, 0], [1, 1]],
                } }), 200, 'OK')
        ));

        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).resolves.toBeUndefined();
    });

    it.each([
        '<html>Not a route</html>',
        JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'LineString' } }),
    ])('rejects invalid route bodies even without declared tracks: %s', async body => {
        const post = { slug: 'coastal-loop', format: 'trip', tripId: 'coastal-loop' };
        const url = 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson';
        const manifests = new Map([['coastal-loop', { id: 'coastal-loop', route: { geoJson: url }, photos: [] }]]);
        const fetchImpl = vi.fn(async (_url: FetchInput, init?: RequestInit) => response(
            init?.method === 'HEAD' ? '' : body,
        ));
        await expect(validateTripAssetUrls([post], manifests, { fetchImpl })).rejects.toThrow(/could not be checked/);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it.each([
        'http://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
        'https://example.com/trips/coastal-loop/geo/route.geojson',
        'https://data.rsmb.tv/trips/another-trip/geo/route.geojson',
    ])('rejects trip assets outside the production trip path: %s', async (geoJson) => {
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };
        const manifests = new Map([[
            'coastal-loop',
            {
                id: 'coastal-loop',
                route: { geoJson },
                photos: [],
            },
        ]]);
        const fetchImpl = vi.fn();

        await expect(validateTripAssetUrls([post], manifests, { fetchImpl }))
            .rejects.toThrow(/must be hosted under https:\/\/data\.rsmb\.tv\/trips\/coastal-loop\//);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('times out stalled trip asset probes', async () => {
        const post = {
            slug: 'coastal-loop',
            format: 'trip',
            tripId: 'coastal-loop',
        };
        const manifests = new Map([[
            'coastal-loop',
            {
                id: 'coastal-loop',
                route: {
                    geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
                },
                photos: [],
            },
        ]]);
        const fetchImpl = vi.fn((_url: FetchInput, init?: RequestInit) => new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        }));

        await expect(validateTripAssetUrls([post], manifests, { fetchImpl, timeoutMs: 1 }))
            .rejects.toThrow(/asset URL could not be checked/);
        expect(fetchImpl).toHaveBeenCalledWith(
            'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
            expect.objectContaining({
                method: 'HEAD',
                signal: expect.any(AbortSignal),
            }),
        );
    });

    it('rejects trip content that references an unknown manifest item', async () => {
        const repoRoot = createTempDir();
        const manifestDir = path.join(repoRoot, 'src/content/trips');
        fs.mkdirSync(manifestDir, { recursive: true });
        fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), JSON.stringify({
            ...validTripManifest,
            id: 'coastal-loop',
            stops: [],
            galleries: {},
        }));
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            'coastal-loop,Coastal Loop,2026-04-30,A motorcycle trip,travel,doc_123,true,trip,coastal-loop',
        ].join('\n');
        const contentFetch = createFetch(csv, {
            doc_123: '<html><body><p>{{trip-photo:missing-photo}}</p></body></html>',
        });
        const fetchImpl = async (url: FetchInput, init?: RequestInit) => {
            if (init?.method === 'HEAD') return response('', 200, 'OK');
            if (String(url).endsWith('.geojson')) return response(JSON.stringify({
                type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] },
            }));
            return contentFetch(url);
        };

        await expect(syncBlogPosts({ sheetId: 'sheet_123', repoRoot, today, fetchImpl }))
            .rejects.toThrow(/unknown photo "missing-photo"/);
        expect(fs.existsSync(path.join(repoRoot, 'src/content/blog/coastal-loop.mdx'))).toBe(false);
    });

    it('rejects published trip posts when manifest asset URLs do not resolve', async () => {
        const repoRoot = createTempDir();
        const manifestDir = path.join(repoRoot, 'src/content/trips');
        fs.mkdirSync(manifestDir, { recursive: true });
        fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), JSON.stringify({
            ...validTripManifest,
            id: 'coastal-loop',
            route: {
                geoJson: 'https://data.rsmb.tv/trips/coastal-loop/geo/route.geojson',
            },
            stops: [],
            photos: [{
                id: 'hero',
                src: 'https://data.rsmb.tv/trips/coastal-loop/photos/hero-1600.webp',
                width: 1600,
                height: 1067,
                alt: 'A coast road.',
            }],
            hero: 'hero',
        }));
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            'coastal-loop,Coastal Loop,2026-04-30,A motorcycle trip,travel,doc_123,true,trip,coastal-loop',
        ].join('\n');
        const fetchImpl = vi.fn(async (url: FetchInput, init?: RequestInit) => {
            const requestUrl = String(url);
            if (requestUrl.includes('/spreadsheets/')) return response(csv);
            if (requestUrl === buildGoogleDocHtmlUrl('doc_123')) {
                return response('<html><body><p>Trip body.</p></body></html>');
            }
            if (init?.method === 'HEAD' && requestUrl.endsWith('/hero-1600.webp')) {
                return response('missing', 404, 'Not Found');
            }
            if (init?.method === 'HEAD') return response('', 200, 'OK');
            return response('Not found', 404, 'Not Found');
        });

        await expect(syncBlogPosts({ sheetId: 'sheet_123', repoRoot, today, fetchImpl }))
            .rejects.toThrow(/asset URL is not available/);
        expect(fs.existsSync(path.join(repoRoot, 'src/content/blog/coastal-loop.mdx'))).toBe(false);
    });

    it('defaults to Sheet-authoritative posts.json and MDX generation', async () => {
        const repoRoot = createTempDir();
        const postsPath = path.join(repoRoot, 'src/content/posts.json');
        fs.mkdirSync(path.dirname(postsPath), { recursive: true });
        fs.writeFileSync(postsPath, JSON.stringify([
            { slug: 'manual', title: 'Manual', date: '2026-03-01', description: 'Manual', tags: [] },
        ], null, 4) + '\n');

        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'synced-post,Synced Post,2026-04-30,Synced summary,"google, mdx",doc_123,true',
            'draft-post,Draft Post,2026-04-30,Draft summary,draft,doc_456,false',
        ].join('\n');
        const fetchImpl = createFetch(csv, {
            doc_123: '<html><body><h1>Synced Post</h1><p>Published body.</p></body></html>',
        });

        const firstRun = await syncBlogPosts({
            sheetId: 'sheet_123',
            repoRoot,
            today,
            fetchImpl,
        });

        expect(firstRun.changed).toBe(true);
        expect(firstRun.fetchedRows).toBe(2);
        expect(firstRun.syncedPosts).toBe(1);
        expect(firstRun.publishedRows).toEqual([
            {
                rowNumber: 2,
                slug: 'synced-post',
                title: 'Synced Post',
                date: '2026-04-30',
                docId: 'doc_123',
            },
        ]);
        expect(firstRun.skippedRows).toEqual([
            {
                rowNumber: 3,
                slug: 'draft-post',
                title: 'Draft Post',
                published: 'false',
                reason: 'published is "false"',
            },
        ]);
        expect(firstRun.changedFileLabels).toEqual([
            'src/content/posts.json',
            'src/content/blog/synced-post.mdx',
        ]);
        const posts = JSON.parse(fs.readFileSync(postsPath, 'utf-8'));
        expect(posts.map((post: { slug: string }) => post.slug)).toEqual(['synced-post']);
        expect(fs.readFileSync(path.join(repoRoot, 'src/content/blog/synced-post.mdx'), 'utf-8'))
            .toContain('Published body.');

        const secondRun = await syncBlogPosts({
            sheetId: 'sheet_123',
            repoRoot,
            today,
            fetchImpl,
        });
        expect(secondRun.changed).toBe(false);
    });

    it.each([
        { format: 'post', withPublished: false },
        { format: 'post', withPublished: true },
        { format: 'trip', withPublished: false },
        { format: 'trip', withPublished: true },
    ])('excludes requested draft previews from public artifacts ($format, published rows: $withPublished)', async ({ format, withPublished }) => {
        const repoRoot = createTempDir();
        const postsPath = path.join(repoRoot, 'src/content/posts.json');
        const outputDir = path.join(repoRoot, 'public');
        fs.mkdirSync(outputDir);
        if (format === 'trip') {
            const manifestDir = path.join(repoRoot, 'src/content/trips');
            fs.mkdirSync(manifestDir, { recursive: true });
            fs.writeFileSync(path.join(manifestDir, 'coastal-loop.json'), JSON.stringify(validTripManifest));
            for (const [directory, filename] of [['photos', 'hero.webp'], ['geo', 'route.geojson']]) {
                const assetsDir = path.join(outputDir, 'data/trips/coastal-loop', directory);
                fs.mkdirSync(assetsDir, { recursive: true });
                fs.writeFileSync(path.join(assetsDir, filename), 'fixture');
            }
        }
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id',
            ...(withPublished ? ['public-post,Public post,2026-04-30,Public summary,notes,doc_public,true,,'] : []),
            `private-preview,Private preview,,Do not publish this summary,notes,doc_preview,false,${format === 'trip' ? 'trip,coastal-loop' : ','}`,
            'other-draft,Other draft,2026-04-29,Other private summary,notes,doc_other,false,,',
        ].join('\n');
        const fetchContent = createFetch(csv, {
            doc_public: '<html><body><p>Public body.</p></body></html>',
            doc_preview: '<html><body><p>Local preview body.</p></body></html>',
        });
        const fetchImpl = vi.fn(async (url: FetchInput, init?: RequestInit) => {
            if (String(url).startsWith('https://data.rsmb.tv/')) {
                if (init?.method === 'HEAD') return response('');
                return response(JSON.stringify({
                    type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] },
                }));
            }
            return fetchContent(url);
        });

        await syncBlogPosts({
            sheetId: 'sheet_123', repoRoot, today, previewSlug: 'private-preview',
            fetchImpl,
        });

        const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
        expect(posts.map((post: { slug: string }) => post.slug).sort())
            .toEqual(withPublished ? ['private-preview', 'public-post'] : ['private-preview']);
        expect(fs.readFileSync(path.join(repoRoot, 'src/content/blog/private-preview.mdx'), 'utf8'))
            .toContain('Local preview body.');

        const outputs = [
            generateJsonFeed({ postsPath, outputPath: path.join(outputDir, 'feed.json') }),
            generateRss({ repoRoot, postsPath, outputPath: path.join(outputDir, 'rss.xml') }),
            generateSitemap({ repoRoot, postsPath, outputPath: path.join(outputDir, 'sitemap.xml'), routes: [] }),
        ];
        for (const { outPath, count } of outputs) {
            expect(count).toBe(withPublished ? 1 : 0);
            const content = fs.readFileSync(outPath, 'utf8');
            expect(content).not.toMatch(/private-preview|Private preview|Do not publish this summary|other-draft/);
            if (withPublished) expect(content).toContain('https://www.rsmb.tv/blog/public-post');
        }
        const preview = posts.find((post: { slug: string }) => post.slug === 'private-preview');
        expect(preview.development.published).toBe(false);
        if (format === 'trip') expect(preview.development).toMatchObject({
            manifestAvailable: true, assets: { webpFiles: 1, geoJsonFiles: 1 },
        });
        expect(preview.development).toMatchObject({
            contentAvailable: true, issues: [], sheetUrl: 'https://docs.google.com/spreadsheets/d/sheet_123/edit',
        });
        if (withPublished) expect(posts.find((post: { slug: string }) => post.slug === 'public-post')).not.toHaveProperty('development');
    });

    it('syncs all development rows while recording missing draft components', async () => {
        const repoRoot = createTempDir();
        const blogDir = path.join(repoRoot, 'src/content/blog');
        fs.mkdirSync(blogDir, { recursive: true });
        fs.writeFileSync(path.join(blogDir, 'future-trip.mdx'), '# Obsolete draft body\n');
        const csv = [
            'slug,title,date,description,tags,google_doc_id,published,format,trip_id,drive_folder_url',
            'ready-post,Ready Post,2026-04-30,Ready summary,meta,doc_123,true,,,https://drive.google.com/drive/u/0/folders/folder_123',
            'future-trip,Future Trip,,,,,false,trip,future-trip,',
        ].join('\n');
        const fetchImpl = createFetch(csv, {
            doc_123: '<html><body><p>Ready body.</p></body></html>',
        });

        const result = await syncBlogPosts({
            sheetId: 'sheet_123',
            repoRoot,
            today,
            fetchImpl,
            includeUnpublished: true,
        });

        expect(result.syncedPosts).toBe(2);
        const posts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/content/posts.json'), 'utf-8'));
        const readyPost = posts.find((post: { slug: string }) => post.slug === 'ready-post');
        expect(readyPost.development).toMatchObject({
            sheetUrl: 'https://docs.google.com/spreadsheets/d/sheet_123/edit',
            documentUrl: 'https://docs.google.com/document/d/doc_123/edit',
            driveFolderUrl: 'https://drive.google.com/drive/u/0/folders/folder_123',
        });
        const draft = posts.find((post: { slug: string }) => post.slug === 'future-trip');
        expect(draft.development).toMatchObject({
            published: false,
            contentAvailable: false,
            manifestAvailable: false,
            assets: { webpFiles: 0, geoJsonFiles: 0 },
        });
        expect(draft.development.issues).toEqual(expect.arrayContaining([
            'date is missing',
            'google_doc_id is missing',
            expect.stringContaining('requires manifest'),
        ]));
        expect(fs.existsSync(path.join(blogDir, 'future-trip.mdx'))).toBe(false);
        expect(fs.readFileSync(path.join(repoRoot, 'src/content/blog/ready-post.mdx'), 'utf-8'))
            .toContain('Ready body.');
    });

    it('can preserve local metadata when replaceAll is disabled', async () => {
        const repoRoot = createTempDir();
        const postsPath = path.join(repoRoot, 'src/content/posts.json');
        fs.mkdirSync(path.dirname(postsPath), { recursive: true });
        fs.writeFileSync(postsPath, JSON.stringify([
            { slug: 'manual', title: 'Manual', date: '2026-03-01', description: 'Manual', tags: [] },
        ]));

        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'synced-post,Synced Post,2026-04-30,Synced summary,google,doc_123,true',
        ].join('\n');
        const fetchImpl = createFetch(csv, {
            doc_123: '<html><body><p>Published body.</p></body></html>',
        });

        await syncBlogPosts({ sheetId: 'sheet_123', repoRoot, today, fetchImpl, replaceAll: false });

        const posts = JSON.parse(fs.readFileSync(postsPath, 'utf-8'));
        expect(posts.map((post: { slug: string }) => post.slug)).toEqual(['synced-post', 'manual']);
    });

    it('removes stale generated MDX files in Sheet-authoritative mode', async () => {
        const repoRoot = createTempDir();
        const blogDir = path.join(repoRoot, 'src/content/blog');
        fs.mkdirSync(blogDir, { recursive: true });
        fs.writeFileSync(path.join(blogDir, 'old-post.mdx'), '# Old post');

        const csv = [
            'slug,title,date,description,tags,google_doc_id,published',
            'synced-post,Synced Post,2026-04-30,Synced summary,google,doc_123,true',
        ].join('\n');
        const fetchImpl = createFetch(csv, {
            doc_123: '<html><body><p>Published body.</p></body></html>',
        });

        const result = await syncBlogPosts({ sheetId: 'sheet_123', repoRoot, today, fetchImpl });

        expect(fs.existsSync(path.join(blogDir, 'old-post.mdx'))).toBe(false);
        expect(fs.existsSync(path.join(blogDir, 'synced-post.mdx'))).toBe(true);
        expect(result.changedFileLabels).toContain('src/content/blog/old-post.mdx');
    });
});

describe('writeGithubOutput', () => {
    it('appends changed output for GitHub Actions', () => {
        const dir = createTempDir();
        const outputPath = path.join(dir, 'github-output.txt');

        writeGithubOutput(outputPath, true);
        writeGithubOutput(outputPath, false);

        expect(fs.readFileSync(outputPath, 'utf-8')).toBe('changed=true\nchanged=false\n');
    });
});
