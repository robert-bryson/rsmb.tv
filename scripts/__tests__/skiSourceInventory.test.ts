// @vitest-environment node
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { runSourceInventory, sourceInventory } from '../../projects/ski-status/scripts/source-inventory';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

function output() {
    return {
        log: vi.spyOn(console, 'log').mockImplementation(() => {}),
        table: vi.spyOn(console, 'table').mockImplementation(() => {}),
    };
}

async function temporaryDirectory() {
    const directory = await mkdtemp(join(tmpdir(), 'ski-sources-'));
    onTestFinished(() => rm(directory, { recursive: true, force: true }));
    return directory;
}

describe('source inventory command', () => {
    it('prints the default comparison even when the writer has optional partner access', async () => {
        const { log, table } = output();
        const { summary, goals, rows, operators } = sourceInventory();
        const { personal, hosted, partnerCandidates } = summary.catalog;
        const priority = operators.filter(id => rows.some(row => row.areaId === id && row.pass));
        vi.stubEnv('SKI_MOUNTAIN_NEWS_AREAS', 'all');
        vi.stubEnv('SKI_MOUNTAIN_NEWS_API_KEY', 'test-only-key');
        await runSourceInventory([]);
        expect(table).toHaveBeenCalledWith(summary);
        expect(log).toHaveBeenCalledWith(expect.stringContaining(`${personal}/${goals.personal} personal, ${hosted}/${goals.hosted} hosted`));
        expect(log).toHaveBeenCalledWith(expect.stringContaining(`${hosted + partnerCandidates} areas`));
        expect(log).toHaveBeenCalledWith('Priority operator reports to verify', priority.join(', '));
        expect(JSON.stringify([log.mock.calls, table.mock.calls])).not.toContain('test-only-key');
    });

    it('writes the same JSON to stdout and a private file when replacing an existing export', async () => {
        const { log, table } = output();
        const directory = await temporaryDirectory();
        const file = join(directory, 'inventory.json');
        await writeFile(file, 'outdated');
        await chmod(file, 0o644);
        await runSourceInventory(['--output', file, '--json']);
        const saved = await readFile(file, 'utf8');
        expect(log).toHaveBeenCalledOnce();
        expect(table).not.toHaveBeenCalled();
        expect(saved).toBe(log.mock.calls[0][0] + '\n');
        const inventory = JSON.parse(saved);
        expect(inventory.rows).toHaveLength(inventory.summary.catalog.total);
        if (process.platform !== 'win32') expect((await lstat(file)).mode & 0o777).toBe(0o600);
    });

    it.skipIf(process.platform === 'win32')('replaces an output symlink without modifying its target', async () => {
        output();
        const directory = await temporaryDirectory();
        const original = join(directory, 'original');
        const file = join(directory, 'inventory.json');
        await writeFile(original, 'keep');
        await symlink(original, file);
        await runSourceInventory(['--output', file]);
        expect((await lstat(file)).isFile()).toBe(true);
        expect(await readFile(original, 'utf8')).toBe('keep');
    });

    it('cleans up a failed replacement and emits no misleading success output', async () => {
        const { log, table } = output();
        const directory = await temporaryDirectory();
        const target = join(directory, 'report');
        await mkdir(target);
        await expect(runSourceInventory(['--output', target, '--json'])).rejects.toThrow();
        expect((await lstat(target)).isDirectory()).toBe(true);
        expect(await readdir(directory)).toEqual(['report']);
        expect(log).not.toHaveBeenCalled();
        expect(table).not.toHaveBeenCalled();
    });

    it.each([['--output'], ['--output='], ['--unknown']])('rejects invalid arguments (%s)', async arg => {
        const { log, table } = output();
        await expect(runSourceInventory([arg])).rejects.toThrow();
        expect(log).not.toHaveBeenCalled();
        expect(table).not.toHaveBeenCalled();
    });
});
