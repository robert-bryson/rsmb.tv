import { defineConfig, mergeConfig, type Plugin } from 'vite';
import siteConfig from '../vite.config.ts';
import { skiAssetUrl } from '../shared/skiAssets.ts';
import { hasSkiAsset, skiTerrainAsset } from './ski-asset-files.ts';
import { serveSkiMapBenchmark } from './ski-map-fixtures.ts';

const benchmarkFixtures: Plugin = {
    name: 'playwright-ski-map-benchmark',
    enforce: 'pre',
    configureServer(server) {
        server.middlewares.use(serveSkiMapBenchmark);
    },
};

const terrainUrl = skiAssetUrl(skiTerrainAsset);
const terrainFixture: Plugin = {
    name: 'playwright-ski-terrain-fixture',
    enforce: 'pre',
    configureServer(server) {
        server.middlewares.use((request, _response, next) => {
            // Chromium's native download goes directly to the server, bypassing page.route().
            if (request.url === terrainUrl) request.url = '/tests/fixtures/ski-status/terrain.pmtiles';
            next();
        });
    },
};

// Cold contexts download a copy of each inline map, including the app and
// MapLibre worker. Vite still generates fallback JS maps with dev.sourcemap off.
const omitScriptMaps: Plugin = {
    name: 'playwright-omit-script-maps',
    enforce: 'post',
    transform: {
        filter: { id: /\.[cm]?[jt]sx?(?:\?|$)|^\0virtual:/ },
        handler(code) {
            // Vite retains the original map if the transformed code is byte-identical.
            return { code: code + '\n', map: { mappings: '' } };
        },
    },
};

export default defineConfig(env => mergeConfig(siteConfig(env), {
    // Only this server may use the browser cache, even when Vitest inherits the override.
    cacheDir: process.env.PLAYWRIGHT_VITE_CACHE_DIR?.trim() || 'node_modules/.vite-playwright',
    // Browser tests open fresh pages and never apply React Fast Refresh updates.
    server: { hmr: false },
    // Each cold context downloads its own copy of React and the router.
    // Compact the dependency cache while keeping app modules in development mode.
    optimizeDeps: { rolldownOptions: { output: { minify: true } } },
    dev: { sourcemap: { css: false } },
    plugins: [benchmarkFixtures, omitScriptMaps, !hasSkiAsset(skiTerrainAsset) && terrainFixture],
}));
