// @vitest-environment node
import { SourceMap } from 'node:module';
import { gzipSync } from 'node:zlib';
import fs from 'node:fs';
import { build, createLogger, createServer, normalizePath, type InlineConfig, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cameraFrameSources, cameraImageSources } from '../../shared/skiCameraSources';
import { skiCatalogInputs } from '../../tests/fixtures/ski-status/catalog-inputs';

async function checkedBuild(config: InlineConfig) {
    const warnings: unknown[] = [];
    const result = await build({
        ...config, logLevel: 'silent',
        build: {
            ...config.build,
            write: false,
            rolldownOptions: {
                ...config.build?.rolldownOptions,
                onwarn(warning) {
                    // Host-load timing hints vary when the coverage workers run concurrently.
                    if (warning.code !== 'PLUGIN_TIMINGS') warnings.push(warning);
                },
            },
        },
    });
    if (warnings.length) throw new Error(`Production build emitted unexpected warnings: ${JSON.stringify(warnings)}`);
    return result;
}

it('rejects actual source-map diagnostics, including their pluginCode field', async () => {
    await expect(checkedBuild({
        configFile: false,
        plugins: [{
            name: 'source-map-warning-fixture',
            resolveId(id) { if (id === 'virtual:warning') return '\0virtual:warning'; },
            load(id) { if (id === '\0virtual:warning') return 'export default 1;'; },
            transform(_code, id) {
                if (id === '\0virtual:warning') this.warn({ code: 'SOURCEMAP_BROKEN', message: 'Sourcemap is likely to be incorrect: fixture' });
            },
        }],
        build: { rolldownOptions: { input: 'virtual:warning' } },
    })).rejects.toThrow(/SOURCEMAP_BROKEN/);
});

it('maps generated utilities to the Tailwind and site stylesheets in development', async () => {
    const logger = createLogger('silent');
    const warn = vi.spyOn(logger, 'warn');
    const server = await createServer({
        mode: 'test',
        customLogger: logger,
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
        expect(warn.mock.calls.map(([message]) => message)).not.toContainEqual(expect.stringContaining('css.devSourcemap'));
        const result = await server.transformRequest('/src/index.css');
        const encoded = result?.code.match(/sourceMappingURL=data:application\/json;base64,([\w+/=]+)/)?.[1];
        if (!encoded) throw new Error('Missing inline CSS source map');
        const { sources } = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
        expect(sources).toContainEqual(expect.stringMatching(/tailwindcss[/\\]index\.css$/));
        expect(sources).toContainEqual(expect.stringMatching(/src[/\\]index\.css$/));
    } finally {
        warn.mockRestore();
        await server.close();
    }
});

it('serves the validated catalog once without duplicating its payload in a development source map', async () => {
    const server = await createServer({
        mode: 'development',
        logLevel: 'silent',
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
        const result = await server.transformRequest('/src/features/ski-status/catalogData.ts');
        if (!result) throw new Error('Missing ski catalog');
        expect(result.code.startsWith('export default JSON.parse(')).toBe(true);
        // A missing map lets Vite generate an inline map containing the entire catalog.
        expect(result.map?.mappings).toBe('');
        // These inputs must restart the server when edited, just like the schema.
        const watched = server.config.configFileDependencies.map(normalizePath);
        for (const input of [...skiCatalogInputs, /\/ski-status\/catalogSchema\.ts$/]) {
            expect(watched).toContainEqual(expect.stringMatching(input));
        }
    } finally {
        await server.close();
    }
});

function staticModules(chunks: Rolldown.OutputChunk[], entry: string) {
    const root = chunks.find(chunk => chunk.name === entry);
    if (!root) throw new Error(`Missing entry ${entry}`);
    const files = new Set([root.fileName]);
    const byFile = new Map(chunks.map(chunk => [chunk.fileName, chunk]));
    const modules: string[] = [];
    for (const file of files) {
        const chunk = byFile.get(file);
        if (!chunk) throw new Error(`Missing chunk ${file}`);
        modules.push(...chunk.moduleIds);
        for (const dependency of chunk.imports) files.add(dependency);
    }
    return modules;
}

describe('production bundle', () => {
    let bundle: Rolldown.RolldownOutput;
    let chunks: Rolldown.OutputChunk[];

    beforeAll(async () => {
        vi.stubEnv('NODE_ENV', 'production');
        const result = await checkedBuild({ mode: 'trip-test' });
        if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one application bundle');
        bundle = result;
        chunks = bundle.output.filter(item => item.type === 'chunk');
    }, 30_000);
    afterAll(() => vi.unstubAllEnvs());

    it('keeps each minified JavaScript chunk below the 1,400 kB warning threshold', () => {
        for (const chunk of chunks) {
            expect(Buffer.byteLength(chunk.code), chunk.fileName).toBeLessThan(1_400_000);
        }
    });

    it('enforces exact camera paths in every document before fetching any content', () => {
        const pages = bundle.output.filter(asset => asset.type === 'asset' && asset.fileName.endsWith('.html'));
        expect(pages.length).toBeGreaterThan(10);
        const policies = new Set(pages.map(asset => {
            const html = String(asset.type === 'asset' && asset.source);
            return html.match(/<head>\s*<meta charset="UTF-8"\s*\/>\s*<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
        }));
        expect(policies.size).toBe(1);
        const [policy] = policies;
        expect(policy).toBeDefined();
        expect(policy).not.toMatch(/apt9stream\.com\/snowriver|powdercam|webcams\.tirol|asfinag|snowgatecameras/);
        for (const [directive, paths] of [['frame-src', cameraFrameSources], ['img-src', cameraImageSources]] as const) {
            const sources = new Set(policy!.match(new RegExp(directive + ' ([^;]+)'))![1].replaceAll('&amp;', '&').split(' '));
            for (const path of paths) {
                expect(sources.has(path), path).toBe(true);
                if (new URL(path).pathname !== '/') expect(sources.has(new URL(path).origin), path).toBe(false);
            }
        }
    });

    it('ships feature search as a referenced, hashed JSON asset outside initial JavaScript', () => {
        const asset = bundle.output.find(item => /^assets\/ski-feature-directory-[\w-]+\.json$/.test(item.fileName));
        if (!asset || asset.type !== 'asset') throw new Error('Missing feature directory');
        const directory = JSON.parse(String(asset.source));
        expect(directory.heavenly).toContainEqual(['Lift', 'Sky Express']);
        expect(chunks.some(chunk => chunk.code.includes(asset.fileName))).toBe(true);
        expect(staticModules(chunks, 'SkiStatus')).not.toContainEqual(expect.stringContaining('virtual:ski-feature-directory'));
    });

    it('links to the original resort place files as separate hashed downloads', () => {
        const asset = bundle.output.find(item => /^assets\/sun-peaks-resort-[\w-]+\.json$/.test(item.fileName));
        if (!asset || asset.type !== 'asset') throw new Error('Missing Sun Peaks places download');
        const original = fs.readFileSync('projects/ski-status/data/resort-places/sun-peaks-resort.json', 'utf8');
        expect(Buffer.from(asset.source).toString('utf8')).toBe(original);
        expect(chunks.some(chunk => chunk.code.includes(asset.fileName))).toBe(true);
    });

    it('keeps recent posts off the ski map startup path without delaying the home hero', () => {
        const startup = ['index', 'prefetchDestination', 'SkiStatus', 'SkiStatusMap'].flatMap(entry => staticModules(chunks, entry));
        expect(staticModules(chunks, 'index')).toContainEqual(expect.stringContaining('/pages/Home.tsx'));
        const latest = staticModules(chunks, 'LatestPosts');
        for (const dependency of ['/pages/LatestPosts.tsx', '/content/posts.ts', 'virtual:trip-content', 'virtual:post-content']) {
            const id = expect.stringContaining(dependency);
            expect(startup).not.toContainEqual(id);
            expect(latest).toContainEqual(id);
        }
    });

    it('starts the ski page and shared data on direct visits without preloading the renderer', () => {
        const page = chunks.find(chunk => chunk.name === 'SkiStatus');
        const browse = chunks.find(chunk => chunk.moduleIds.some(id => id.endsWith('/ski-status/browse.ts')));
        const catalog = chunks.find(chunk => chunk.name === 'ski-catalog');
        const library = chunks.find(chunk => chunk.moduleIds.some(id => id.endsWith('/src/maps/maplibre.ts')));
        const renderer = chunks.find(chunk => chunk.name === 'SkiStatusMap');
        if (!page || !browse || !catalog || !library || !renderer) throw new Error('Missing ski map assets');
        const files = new Set([page.fileName, catalog.fileName, browse.fileName]);
        expect(renderer.imports[0]).toBe(library.fileName);
        expect(staticModules(chunks, 'SkiStatus')).not.toContainEqual(expect.stringMatching(/\/src\/maps\/maplibre\.ts$/));
        const pages = new Set(['projects/ski-status/map.html', 'projects/ski-status/map/index.html']);
        for (const asset of bundle.output) {
            if (asset.type !== 'asset' || !asset.fileName.endsWith('.html')) continue;
            const links = String(asset.source).match(/<link [^>]*rel="modulepreload"[^>]*>/g) ?? [];
            expect(links.some(link => link.includes(library.fileName) || link.includes(renderer.fileName)), asset.fileName).toBe(false);
            const direct = pages.delete(asset.fileName);
            for (const file of files) {
                const matches = links.filter(link => link.includes(`href="/${file}"`));
                expect(matches, `${asset.fileName} → ${file}`).toHaveLength(direct ? 1 : 0);
                if (direct) expect(matches[0]).toContain('crossorigin');
            }
        }
        expect(pages.size).toBe(0);
    });

    it('loads the compiled catalog with ski-status and defers snow history until it is needed', () => {
        const catalog = expect.stringMatching(/\/ski-status\/catalogData\.ts$/);
        const rawAreas = expect.stringMatching(/\/ski-status\/data\/areas\.json$/);
        const history = expect.stringMatching(/\/ski-status\/data\/snow-history\.json$/);
        expect(staticModules(chunks, 'index')).not.toContainEqual(catalog);
        expect(chunks.flatMap(chunk => chunk.moduleIds)).not.toContainEqual(rawAreas);
        const ski = staticModules(chunks, 'SkiStatus');
        expect(ski).toContainEqual(catalog);
        expect(ski).not.toContainEqual(history);
        expect(staticModules(chunks, 'SkiSeasonChart')).toContainEqual(history);
        expect(staticModules(chunks, 'SkiDataStatus')).toContainEqual(history);
    });

    it('keeps the WebGL build within its gzip budget and excludes unused renderers and controls', () => {
        const flights = chunks.find(chunk => chunk.name === 'FlightsMap');
        expect(flights).toBeDefined();
        expect(gzipSync(flights!.code, { level: 6 }).length).toBeLessThan(400_000);
        expect(chunks.flatMap(chunk => Object.keys(chunk.modules)).filter(id => /three\.(webgpu|tsl)\.js$/.test(id))).toEqual([]);
        expect(chunks.flatMap(chunk => Object.keys(chunk.modules)).filter(id => /\/(?:Trackball|Fly)Controls\.js$/.test(id))).toEqual([]);
        expect(Object.keys(flights!.modules).some(id => id.includes('/h3-js/'))).toBe(false);

        // globe.gl currently exposes only the WebGL renderer. An upstream change requires adapter review.
        const globeSource = fs.readFileSync('node_modules/globe.gl/dist/globe.gl.mjs', 'utf8');
        expect(globeSource).not.toContain('useWebGPU');
        expect(globeSource).toMatch(/controlType:\s*'orbit'/);
        expect(globeSource.match(/controlType:/g)).toHaveLength(1);
    });

    it('maps production errors to the original source', () => {
        const message = 'Route request timed out. Please try again.';
        const route = chunks.find(chunk => chunk.code.includes(message));
        expect(route).toBeDefined();
        const mapAsset = bundle.output.find(item => item.type === 'asset' && item.fileName === `${route!.fileName}.map`);
        if (!mapAsset || mapAsset.type !== 'asset') throw new Error('Missing production source map');
        const offset = route!.code.indexOf(message);
        const prefix = route!.code.slice(0, offset);
        const entry = new SourceMap(JSON.parse(String(mapAsset.source))).findEntry(prefix.split('\n').length - 1, offset - prefix.lastIndexOf('\n') - 1);
        if (!('originalSource' in entry)) throw new Error('No source location for the route timeout');
        expect(entry.originalSource).toMatch(/useTripRoute\.ts$/);
        const original = fs.readFileSync('src/features/trips/useTripRoute.ts', 'utf8').split('\n')[entry.originalLine];
        expect(original).toContain(message);
    });
});
