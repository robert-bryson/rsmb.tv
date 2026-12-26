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

// WebKit starts several MapLibre workers per map. Vite would append the
// vendor source maps to every response, including each copy of the worker.
const omitDependencyMaps: Plugin = {
    name: 'playwright-omit-dependency-maps',
    enforce: 'post',
    transform: {
        filter: { id: /\/node_modules\/.*\.m?js(?:\?|$)/ },
        handler(code) {
            // Vite retains the original map if the transformed code is byte-identical.
            return { code: code + '\n', map: { mappings: '' } };
        },
    },
};

export default defineConfig(env => mergeConfig(siteConfig(env), {
    // Only this server may use the browser cache, even when Vitest inherits the override.
    cacheDir: process.env.PLAYWRIGHT_VITE_CACHE_DIR?.trim() || 'node_modules/.vite-playwright',
    plugins: [benchmarkFixtures, omitDependencyMaps, !hasSkiAsset(skiTerrainAsset) && terrainFixture],
}));
