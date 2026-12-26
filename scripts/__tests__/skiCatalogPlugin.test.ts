// @vitest-environment node
import { createServer, resolveConfig } from 'vite';
import { expect, it } from 'vitest';
import { skiCatalogPlugin } from '../ski-catalog-plugin';
import catalog from '../../src/features/ski-status/catalogData';

it.each([
    { command: 'serve', mode: 'test', watch: null, active: false },
    { command: 'build', mode: 'production', watch: {}, active: false },
    { command: 'build', mode: 'test', watch: null, active: true },
] as const)('selects the catalog transform for $command with mode=$mode and watch=$watch', async ({ command, mode, watch, active }) => {
    const plugin = skiCatalogPlugin();
    const config = await resolveConfig({ configFile: false, plugins: [plugin], mode, build: { watch } }, command);
    expect(config.plugins.some(p => p.name === plugin.name)).toBe(active);
});

it('serves the same catalog data as the raw imports and leaves the schema alone', async () => {
    const server = await createServer({
        configFile: false, plugins: [skiCatalogPlugin()], mode: 'development',
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
        const data = await server.ssrLoadModule('/src/features/ski-status/catalogData.ts');
        const schema = await server.transformRequest('/src/features/ski-status/catalogSchema.ts');
        expect(data.default).toEqual(catalog);
        expect(schema?.code).toContain('readSkiCatalog');
    } finally {
        await server.close();
    }
});
