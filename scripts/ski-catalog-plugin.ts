import { fileURLToPath } from 'node:url';
import { normalizePath, type Plugin } from 'vite';

const catalogModule = normalizePath(fileURLToPath(new URL('../src/features/ski-status/catalogData.ts', import.meta.url)));

// Run the same validation and joins as development and the collectors.
// Only the checked-in catalog is static. Live reports still need validation.
export function skiCatalogPlugin(): Plugin {
    return {
        name: 'ski-status-catalog',
        apply: 'build',
        async load(id) {
            // Watch builds need the original JSON imports to track edits.
            if (id !== catalogModule || this.meta.watchMode) return;
            const { default: catalog } = await import('../src/features/ski-status/catalogData.ts');
            const data = JSON.stringify(catalog);
            return `export default JSON.parse(${JSON.stringify(data)});`;
        },
    };
}
