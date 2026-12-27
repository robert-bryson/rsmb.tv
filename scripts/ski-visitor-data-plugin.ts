import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizePath, type Plugin } from 'vite';
import { readResortAccess } from '../shared/skiResortAccess.ts';
import { skiFeatureDirectory } from './ski-feature-directory.ts';

const directory = fileURLToPath(new URL('../projects/ski-status/research', import.meta.url));
const catalogPath = fileURLToPath(new URL('../projects/ski-status/data/areas.json', import.meta.url));
const filenamePattern = /^resort-access-\d{4}(?:-\d{2})?\.json$/;
const moduleId = 'virtual:ski-visitor-data';
const resolvedId = `\0${moduleId}`;
const featuresId = 'virtual:ski-feature-directory';
const featuresResolved = `\0${featuresId}`;
const placesId = 'virtual:ski-place-files';
const placesResolved = `\0${placesId}`;
const data = dirname(catalogPath);

export function skiVisitorDataPlugin(): Plugin {
    let building = false;
    return {
        name: 'ski-status-visitor-data',
        configResolved(config) { building = config.command === 'build'; },
        resolveId(id) {
            if (id === moduleId) return resolvedId;
            if (id === featuresId) return featuresResolved;
            if (id === placesId) return placesResolved;
        },
        async load(id) {
            if (id === placesResolved) {
                // In development the source paths are already valid URLs. Importing each
                // URL as a module would block map startup on hundreds of extra requests.
                const pattern = JSON.stringify('/projects/ski-status/data/resort-places/*.json');
                if (!building) return `export default Object.fromEntries(Object.keys(import.meta.glob(${pattern})).map(path => [path, path]));`;
                return `export default import.meta.glob(${pattern}, { eager: true, query: '?url&no-inline', import: 'default' });`;
            }
            if (id !== resolvedId && id !== featuresResolved) return;
            this.addWatchFile(catalogPath);
            const [names, catalog] = await Promise.all([readdir(directory), readFile(catalogPath, 'utf8')]);
            const areas: { id: string }[] = JSON.parse(catalog);
            const files: unknown[] = await Promise.all(names.filter(name => filenamePattern.test(name)).sort().map(async name => {
                const file = resolve(directory, name);
                this.addWatchFile(file);
                return JSON.parse(await readFile(file, 'utf8'));
            }));
            const records = readResortAccess(files, areas);
            if (id === resolvedId) {
                const code = `export default ${JSON.stringify([...records])};`;
                // The directory is generated on one line. Vite's fallback source
                // map would send the same records again when a resort opens.
                return building ? code : { code, map: { mappings: '' } };
            }
            const features = await skiFeatureDirectory(data, areas, records, file => this.addWatchFile(file));
            const source = JSON.stringify(features);
            // Vite serves watched modules directly in development. Publish the index as
            // cacheable data so the JS engine never has to compile the whole directory.
            if (!building) return `export default ${source};`;
            const asset = this.emitFile({ type: 'asset', name: 'ski-feature-directory.json', source });
            return `export default import.meta.ROLLUP_FILE_URL_${asset};`;
        },
        hotUpdate({ file, modules }) {
            const isVisitorFile = normalizePath(dirname(file)) === normalizePath(directory) && filenamePattern.test(basename(file));
            const both = isVisitorFile || normalizePath(file) === normalizePath(catalogPath);
            if (!both && !normalizePath(file).startsWith(normalizePath(data) + '/') &&
                normalizePath(file) !== normalizePath(resolve(directory, 'road-approaches.json'))) return;
            const updated = new Set(modules);
            for (const id of both ? [resolvedId, featuresResolved] : [featuresResolved]) {
                const mod = this.environment.moduleGraph.getModuleById(id);
                if (mod) updated.add(mod);
            }
            return [...updated];
        },
    };
}
