import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { normalizePath, type Plugin } from 'vite';
import { skiId } from '../src/features/ski-status/schemas.ts';

const file = normalizePath(fileURLToPath(new URL('../projects/ski-status/data/resort-mountains.json', import.meta.url)));
const moduleId = 'virtual:ski-mountain-base';
const resolved = '\0' + moduleId;

// Keep the complete database available in map credits, but only send the
// selected area's geometry to the map. Use the same paths in dev and builds.
export function skiMountainDataPlugin(): Plugin {
    let local: Map<string, string> | undefined;
    return {
        name: 'ski-status-mountain-data',
        configureServer(server) {
            local = new Map();
            server.middlewares.use((req, res, next) => {
                if (req.method !== 'GET' && req.method !== 'HEAD') return next();
                const path = req.url?.split('?', 1)[0];
                if (!path?.startsWith(server.config.base)) return next();
                const data = local?.get(path.slice(server.config.base.length));
                if (!data) return next();
                res.setHeader('Content-Type', 'application/json');
                res.end(req.method === 'HEAD' ? undefined : data);
            });
        },
        resolveId(id) { if (id === moduleId) return resolved; },
        async load(id) {
            if (id !== resolved) return;
            this.addWatchFile(file);
            const raw = await readFile(file, 'utf8');
            const revision = createHash('sha256').update(raw).digest('hex').slice(0, 16);
            const base = `assets/ski-mountains-${revision}/`;
            local?.clear();
            for (const [area, network] of Object.entries(JSON.parse(raw))) {
                if (!skiId.safeParse(area).success) throw new Error('Invalid mountain ID ' + area);
                const fileName = base + area + '.json';
                const source = JSON.stringify(network);
                if (local) local.set(fileName, source);
                else this.emitFile({ type: 'asset', fileName, source });
            }
            return `export default import.meta.env.BASE_URL + ${JSON.stringify(base)};`;
        },
        hotUpdate({ file: changed, modules }) {
            if (normalizePath(changed) !== file) return;
            const module = this.environment.moduleGraph.getModuleById(resolved);
            if (module && !modules.includes(module)) return [...modules, module];
        },
    };
}
