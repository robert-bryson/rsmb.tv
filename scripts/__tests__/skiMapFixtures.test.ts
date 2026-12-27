// @vitest-environment node
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import icons from '../../projects/ski-status/data/runtime-icons.json' with { type: 'json' };
import { skiArchiveIndexUrl } from '../../shared/skiArchive.ts';
import { skiAssetUrl, skiRuntimeIconFile } from '../../shared/skiAssets.ts';
import { passIconUrls } from '../../src/features/ski-status/passIcons.ts';
import { skiTerrainAsset } from '../ski-asset-files.ts';
import { baseStyle, benchmarkHeader, benchmarkPath, receivedHeader, serveSkiMapBenchmark, skiStylePath } from '../ski-map-fixtures.ts';

const headers = { [benchmarkHeader]: '1' };
const server = createServer((request, response) => {
    // A 404 distinguishes a handoff to the normal asset server from a fixture.
    serveSkiMapBenchmark(request, response, error => response.writeHead(error ? 500 : 404).end());
});
let root: string;
let origin: string;

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'ski-map-icons-'));
    vi.stubEnv('SKI_ASSETS_ROOT', root);
    await mkdir(join(root, 'runtime/pass-icons'), { recursive: true });
    await writeFile(join(root, 'runtime/pass-icons/ikon.png'), 'must still go through checksum validation');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture server address');
    origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
    vi.unstubAllEnvs();
    await server[Symbol.asyncDispose]();
    if (root) await rm(root, { recursive: true, force: true });
});

describe('ski map benchmark server', () => {
    it('retries a failed icon render and shares the successful retry', async () => {
        // Start with a cold cache even when other tests have requested icons.
        vi.resetModules();
        const { fixtureIcon } = await import('../ski-map-fixtures.ts');
        const render = vi.spyOn(sharp.prototype, 'toBuffer').mockRejectedValueOnce(new Error('Render failed'));
        try {
            await expect(fixtureIcon()).rejects.toThrow('Render failed');
            const [first, second] = await Promise.all([fixtureIcon(), fixtureIcon()]);
            expect(first).toBe(second);
            expect(await sharp(first).metadata()).toMatchObject({ format: 'png', width: 40, height: 40 });
            expect(render).toHaveBeenCalledTimes(2);
        } finally {
            render.mockRestore();
        }
    });

    it('timestamps only the benchmark document when it reaches the server', async () => {
        const url = origin + benchmarkPath + '?status=all&view=map';
        const before = Date.now();
        const response = await fetch(url, { headers });
        const received = Number(response.headers.get(receivedHeader));
        expect(received).toBeGreaterThanOrEqual(before);
        expect(received).toBeLessThanOrEqual(Date.now());
        expect((await fetch(url)).headers.has(receivedHeader)).toBe(false);
        expect((await fetch(origin + '/module.js', { headers })).headers.has(receivedHeader)).toBe(false);
    });

    it('substitutes only missing, registered icons in a partial asset directory', async () => {
        const file = 'resort-icons/alta.png';
        const resort = skiAssetUrl(skiRuntimeIconFile(file, icons[file]));
        for (const path of [passIconUrls.epic, resort]) {
            const response = await fetch(origin + path, { headers });
            expect(response.status).toBe(200);
            expect(response.headers.get('content-type')).toBe('image/png');
            expect(response.headers.get('cache-control')).toBe('no-store');
        }
        for (const path of [passIconUrls.ikon, resort.replace(icons[file], '0'.repeat(64)), resort + '/extra', skiAssetUrl(skiTerrainAsset)]) {
            expect((await fetch(origin + path, { headers })).status).toBe(404);
        }
    });

    it('keeps fixture data out of the browser cache and checks the test key', async () => {
        const style = origin + skiStylePath + '?key=browser-test-key';
        const response = await fetch(style, { headers });
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).toEqual(baseStyle);
        expect((await fetch(style, { headers, method: 'HEAD' })).status).toBe(200);
        expect((await fetch(origin + skiStylePath, { headers })).status).toBe(403);
        const archive = await fetch(origin + skiArchiveIndexUrl, { headers });
        expect(archive.headers.get('cache-control')).toBe('no-store');
        expect(await archive.json()).toEqual([]);
        const page = await fetch(origin, { headers });
        expect(page.headers.get('content-security-policy')).toContain("connect-src 'self'");
    });

    it('requires one complete test key even if the query contains another question mark', async () => {
        const style = origin + skiStylePath + '?key=browser-test-key';
        for (const suffix of ['?extra', '&key=other', '&key=browser-test-key']) {
            expect((await fetch(style + suffix, { headers })).status).toBe(403);
        }
        expect((await fetch(style + '&label=where?', { headers })).status).toBe(200);
    });

    it('leaves ordinary pages and writes alone, even on fixture paths', async () => {
        const style = skiStylePath + '?key=browser-test-key';
        for (const path of [style, skiArchiveIndexUrl, passIconUrls.epic, '/']) {
            const response = await fetch(origin + path);
            expect(response.status).toBe(404);
            expect(response.headers.has('content-security-policy')).toBe(false);
            expect((await fetch(origin + path, { method: 'POST', headers })).status).toBe(404);
        }
    });
});
