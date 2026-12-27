import { fileURLToPath } from 'node:url';
import { normalizePath, type Plugin } from 'vite';

const catalogModule = normalizePath(fileURLToPath(new URL('../src/features/ski-status/catalogData.ts', import.meta.url)));

// Run the same validation and joins as the collectors, once per Vite config.
// Only the checked-in catalog is static. Live reports still need validation.
export function skiCatalogPlugin(): Plugin {
    return {
        name: 'ski-status-catalog',
        // Vite restarts the dev server when the config's catalog inputs change.
        // Watch builds need the original imports. Keep them in Vitest, too.
        apply: (config, { command, mode }) => command === 'build' ? !config.build?.watch : mode !== 'test',
        // Replace the module after TypeScript processing. A source map for this
        // generated string would send a second copy of the catalog to each page.
        enforce: 'post',
        async transform(_code, id) {
            if (id !== catalogModule) return;
            const { default: catalog } = await import('../src/features/ski-status/catalogData.ts');
            const data = JSON.stringify(catalog);
            return { code: `export default JSON.parse(${JSON.stringify(data)});`, map: { mappings: '' } };
        },
        generateBundle: {
            order: 'post',
            handler(_options, bundle) {
                // The map and Compare use the same catalog. Leave the renderer
                // to navigation so Compare does not pay for MapLibre.
                const catalog = Object.values(bundle).find(item => item.type === 'chunk' && item.name === 'ski-catalog');
                if (!catalog) return;
                const hint = `<link rel="modulepreload" crossorigin href="/${catalog.fileName}">`;
                for (const name of ['projects/ski-status/map.html', 'projects/ski-status/map/index.html']) {
                    const page = bundle[name];
                    if (page?.type === 'asset') page.source = String(page.source).replace('</head>', `${hint}\n</head>`);
                }
            },
        },
    };
}
