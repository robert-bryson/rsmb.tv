import { defineConfig, mergeConfig, type Plugin } from 'vite';
import siteConfig from '../vite.config.ts';
import { skiAssetUrl } from '../shared/skiAssets.ts';
import { hasSkiAsset, skiTerrainAsset } from './ski-asset-files.ts';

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

export default defineConfig(env => mergeConfig(siteConfig(env), {
    plugins: hasSkiAsset(skiTerrainAsset) ? [] : [terrainFixture],
}));
