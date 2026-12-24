import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { conditionsCatalogRevision, conditionsForecastPoints } from './conditions-forecast-points.ts';

const revision = await conditionsCatalogRevision(conditionsForecastPoints());
const output = resolve('.cache/ski-collector');
await mkdir(output, { recursive: true });
const staging = await mkdtemp(join(output, 'bundle-'));
try {
    await build({
        entryPoints: ['projects/ski-status/scripts/collector-lambda.ts'],
        bundle: true, platform: 'node', target: 'node24', format: 'esm', outfile: join(staging, 'index.mjs'),
        define: { __SKI_CATALOG_REVISION__: JSON.stringify(revision) },
        banner: { js: 'import { createRequire as nodeRequire } from "node:module"; const require = nodeRequire(import.meta.url);' },
    });
    // jsdom resolves supporting files relative to its own package. Copy only its
    // installed, locked runtime dependency tree, preserving nested versions.
    const { packages } = JSON.parse(await readFile('package-lock.json', 'utf8'));
    const copied = new Set<string>();
    async function include(name: string, parent = '') {
        let key = '';
        for (;;) {
            key = (parent ? parent + '/' : '') + 'node_modules/' + name;
            if (packages[key]) break;
            if (!parent) throw Error('Missing locked runtime dependency ' + name);
            parent = parent.slice(0, Math.max(0, parent.lastIndexOf('node_modules/') - 1));
        }
        if (copied.has(key)) return;
        copied.add(key);
        await cp(key, join(staging, key), { recursive: true, filter: path => path === key || !path.endsWith('/node_modules') });
        for (const dependency of Object.keys(packages[key].dependencies ?? {})) await include(dependency, key);
    }
    await include('jsdom');
    execFileSync(process.execPath, ['--input-type=module', '-e', 'const m = await import("./index.mjs"); if (!m.handler) process.exit(1)'], { cwd: staging });
    execFileSync('zip', ['-q', '-r', 'collector.zip', 'index.mjs', 'node_modules'], { cwd: staging });
    await rename(join(staging, 'collector.zip'), join(output, 'collector.zip'));
    console.log(`Built .cache/ski-collector/collector.zip for catalog ${revision}`);
} finally {
    await rm(staging, { recursive: true, force: true });
}
