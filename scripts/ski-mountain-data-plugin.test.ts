// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { skiMountainDataPlugin } from './ski-mountain-data-plugin';

it('publishes each mountain under the revision and base URL used by the client', async () => {
    const raw = await readFile(new URL('../projects/ski-status/data/resort-mountains.json', import.meta.url), 'utf8');
    const revision = createHash('sha256').update(raw).digest('hex').slice(0, 16);
    const directory = 'assets/ski-mountains-' + revision + '/';
    const result = await build({
        configFile: false, logLevel: 'silent', base: '/preview/',
        plugins: [skiMountainDataPlugin(), {
            name: 'mountain-build-fixture',
            resolveId(id) { if (id === 'entry') return id; },
            load(id) { if (id === 'entry') return 'import base from "virtual:ski-mountain-base"; console.log(base);'; },
        }],
        build: { write: false, copyPublicDir: false, rolldownOptions: { input: 'entry' } },
    });
    if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one fixture build');
    const bundle = result.output.find(item => item.type === 'chunk');
    expect(bundle?.code).toContain('/preview/' + directory);
    const areas: Record<string, unknown> = JSON.parse(raw);
    const files = result.output.filter(item => item.type === 'asset');
    expect(files).toHaveLength(Object.keys(areas).length);
    for (const file of files) {
        const id = file.fileName.slice(directory.length, -'.json'.length);
        expect(file.fileName).toBe(directory + id + '.json');
        expect(file.source, id).toBe(JSON.stringify(areas[id]));
    }
});
