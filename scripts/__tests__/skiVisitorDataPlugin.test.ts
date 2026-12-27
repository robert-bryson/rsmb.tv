// @vitest-environment node
import { createServer } from 'vite';
import { expect, it } from 'vitest';
import { skiResortAccess } from '../../src/features/ski-status/resortAccessData';
import { skiVisitorDataPlugin } from '../ski-visitor-data-plugin.ts';

it('sends the visitor directory once without embedding it again in a development source map', async () => {
    const server = await createServer({
        configFile: false, plugins: [skiVisitorDataPlugin()], mode: 'development',
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
        const directory = await server.ssrLoadModule('virtual:ski-visitor-data');
        expect(directory.default).toEqual([...skiResortAccess]);
        const result = await server.transformRequest('virtual:ski-visitor-data');
        expect(result?.code).toContain('the-summit-at-snoqualmie');
        // Without an explicit empty mapping, Vite adds the source to its response.
        expect(result?.map?.mappings).toBe('');
    } finally {
        await server.close();
    }
});
