// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { monitorCoverage } from '../../projects/ski-status/scripts/monitor-coverage';
import { coverageDiagnostics, dailyCoverage, latestCompletedDay, priorityResorts } from '../../projects/ski-status/scripts/daily-coverage';
import { digest } from '../../projects/ski-status/scripts/conditions-publication';
import type { ResortReport } from '../../src/features/ski-status/conditions';

const day = '2026-12-15';
const now = Date.parse('2026-12-16T03:00:00Z');
const source = { name: 'Ski report', url: 'https://example.test/', exportable: false };
const closure = (areaId: string, reportedAt: string): ResortReport => ({
    areaId, reportedAt, retrievedAt: reportedAt, source, status: 'temporarily-closed', lifts: { open: 0 }, trails: { open: 0 },
});

function archive() {
    const files = new Map<string, Buffer>();
    const read = vi.fn(async (file: string) => files.get(file)!);
    function add(updatedAt: string, reports: ResortReport[]) {
        const previous = files.get('manifest.json');
        const previousManifest = previous && `manifest-${digest(previous)}.json`;
        if (previous && previousManifest) files.set(previousManifest, previous);
        const body = Buffer.from(JSON.stringify({ version: 1, generatedAt: updatedAt, reports }));
        const file = `reports-${digest(body)}.json`;
        files.set(file, body);
        files.set('manifest.json', Buffer.from(JSON.stringify({
            version: 1, updatedAt, reports: file, previousManifest, catalogRevision: 'a'.repeat(64),
        })));
        return file;
    }
    return { add, read, files };
}

describe('fixed daily ski coverage', () => {
    it('freezes ten unique areas per pass and waits for the last local window', () => {
        const lists = Object.values(priorityResorts);
        expect(lists.map(list => list.length)).toEqual([10, 10, 10]);
        expect(new Set(lists.flat()).size).toBe(30);
        expect(latestCompletedDay(now)).toBe(day);
        expect(latestCompletedDay(Date.parse('2026-12-16T01:59:59Z'))).toBe('2026-12-14');
        expect(latestCompletedDay(Date.parse('2026-12-16T02:00:00Z'))).toBe(day);
    });

    it('uses the last published report at or before each local cutoff and counts closures separately', async () => {
        const { add, read } = archive();
        const sunshine = 'banff-sunshine';
        const north = '49-north-mountain-resort';
        const early = '2026-12-15T16:55:00Z';
        const late = '2026-12-15T18:59:00Z';
        add(early, [closure(sunshine, early)]);
        add(late, [closure(north, late)]);
        add('2026-12-15T19:00:01Z', []);
        const result = await dailyCoverage(day, read, now, [
            { publishedAt: early, run: { byArea: { [sunshine]: { resort: { poll: 'rejected', failure: 'HTTP 500' } } } } },
            { publishedAt: late, run: { byArea: { 'mt-hood-meadows': { resort: { poll: 'rejected', failure: 'timeout' } } } } },
        ]);
        expect(result.samples).toHaveLength(90);
        const midday = result.samples.filter(row => row.hour === 11);
        expect(midday.find(row => row.areaId === sunshine)).toMatchObject({
            publishedAt: early, status: 'temporarily-closed', poll: 'rejected', state: 'current',
        });
        expect(midday.find(row => row.areaId === north)).toMatchObject({ publishedAt: late, status: 'temporarily-closed' });
        expect(midday.find(row => row.areaId === 'mt-hood-meadows')).toMatchObject({ state: 'failed', failure: 'timeout' });
        expect(result.windows[1]).toMatchObject({ hour: 11, total: 30, skiing: 0, closed: 2, current: 2 });
        expect(result.windows[2].gaps).toBe(30);
        // Later zones also use the third snapshot. Read each file once across all windows.
        const reads = read.mock.calls.filter(([key]) => key.startsWith('reports-'));
        expect(reads).toHaveLength(3);
        expect(new Set(reads.map(([file]) => file)).size).toBe(3);
        expect(result.catalog.map(view => view.rows.length)).toEqual([598, 598, 598]);
        expect(result.catalog[1].byService.downhill).toMatchObject({ total: 534, current: 2 });
        expect(result.catalog[1].byService.nordic).toMatchObject({ total: 52, current: 0 });
        expect(result.catalog[1].rows.find(row => row.areaId === sunshine)).toMatchObject({
            state: 'current', poll: 'rejected', status: 'temporarily-closed',
        });
    });

    it('excludes personal reports and their poll history from hosted coverage of the same archive', async () => {
        const { add, read } = archive();
        const areaId = 'palisades-tahoe';
        const publishedAt = '2026-12-15T18:55:00Z';
        const provider = 'OnTheSnow';
        const row = { ...closure(areaId, publishedAt), source: { ...source, name: provider } };
        add(publishedAt, [row]);
        const resort = { provider, poll: 'accepted' as const, status: row.status, reportedAt: publishedAt, counts: { lifts: row.lifts } };
        const runs = [{ publishedAt, run: { byArea: { [areaId]: { resort } } } }];

        const hosted = await dailyCoverage(day, read, now, runs);
        expect(hosted.windows[1]).toMatchObject({ current: 0, matchedPolls: 0 });
        expect(hosted.catalog[1].rows.find(r => r.areaId === areaId)).toMatchObject({ state: 'unconfigured', status: 'unknown' });
        const sample = hosted.samples.find(r => r.hour === 11 && r.areaId === areaId);
        expect(sample?.lastAcceptedAt).toBeUndefined();
        expect(sample?.lastVerifiedCounts).toBeUndefined();

        const personal = await dailyCoverage(day, read, now, runs, 'personal');
        expect(personal.windows[1]).toMatchObject({ current: 1, closed: 1, matchedPolls: 1 });
        expect(personal.samples.find(r => r.hour === 11 && r.areaId === areaId))
            .toMatchObject({ lastAcceptedAt: publishedAt, lastVerifiedCounts: { lifts: { open: 0 } } });
    });

    it('distinguishes stale, undated, inconclusive and unconfigured resorts and tracks later withdrawals', async () => {
        const { add, read } = archive();
        const early = '2026-12-15T14:55:00Z';
        const time = '2026-12-15T18:00:00Z';
        add(early, [closure('big-sky-resort', early)]);
        add(time, [
            closure('big-sky-resort', '2026-12-14T16:00:00Z'),
            { ...closure('lost-trail', time), status: 'unknown', reportedAt: undefined, feedUpdatedAt: time },
            { ...closure('mammoth-mountain', time), status: 'unknown', reportedAt: undefined, feedUpdatedAt: time },
            { ...closure('big-white-ski-resort', time), status: 'unknown' },
        ]);
        add('2026-12-15T23:00:00Z', [closure('big-white-ski-resort', time)]);
        const result = await dailyCoverage(day, read, now);
        const rows = new Map(result.samples.filter(row => row.hour === 11).map(row => [row.areaId, row.state]));
        expect(rows.get('big-sky-resort')).toBe('stale');
        expect(rows.get('lost-trail')).toBe('undated');
        expect(rows.get('mammoth-mountain')).toBe('unconfigured');
        expect(rows.get('big-white-ski-resort')).toBe('inconclusive');
        expect(rows.get('loveland-ski-area')).toBe('missing');
        expect(rows.get('palisades-tahoe')).toBe('unconfigured');
        expect(rows.get('mt-bachelor')).toBe('missing');
        expect(result.windows[1].failedPolls).toBeNull();
        expect(result.changes).toEqual(expect.arrayContaining([
            { areaId: 'big-sky-resort', late: false, withdrawn: true },
            { areaId: 'big-white-ski-resort', late: true, withdrawn: false },
        ]));
    });

    it('does not attribute a later failed poll to an unchanged earlier publication', async () => {
        const { add, read } = archive();
        const id = 'banff-sunshine';
        const publishedAt = '2026-12-15T16:55:00Z';
        add(publishedAt, [closure(id, publishedAt)]);
        const diagnostic = (checkedAt: string, poll: string) => coverageDiagnostics.parse({
            publishedAt, run: { checkedAt, byArea: { [id]: { resort: { poll } } } },
        });
        const first = diagnostic(publishedAt, 'accepted');
        const retry = diagnostic('2026-12-15T18:05:00Z', 'rejected');
        const result = await dailyCoverage(day, read, now, [first, retry]);
        expect(result.windows[1]).toMatchObject({ matchedPolls: 1, failedPolls: 0 });
        expect((await dailyCoverage(day, read, now, [retry])).windows[1].matchedPolls).toBe(0);
    });

    it('follows matched earlier polls for the last verified day and counts after repeated failures', async () => {
        const { add, read } = archive();
        const id = 'banff-sunshine';
        const accepted = '2026-12-15T12:30:00Z';
        const failed = ['2026-12-15T14:00:00Z', '2026-12-15T17:00:00Z', '2026-12-15T23:00:00Z'];
        const first = closure(id, accepted);
        add(accepted, [first]);
        for (const time of failed) add(time, []);
        const result = await dailyCoverage(day, read, now, [
            { publishedAt: accepted, run: { byArea: { [id]: { resort: {
                poll: 'accepted', status: first.status, reportedAt: accepted, counts: { lifts: first.lifts, trails: first.trails },
            } } } } },
            // A diagnostic for a different publication cannot fill a gap in this chain.
            { publishedAt: '2026-12-15T13:00:00Z', run: { byArea: { [id]: { resort: { poll: 'accepted' } } } } },
            ...failed.map(publishedAt => ({ publishedAt, run: { byArea: { [id]: { resort: {
                poll: 'rejected' as const, failure: 'timeout',
            } } } } })),
        ]);
        for (const sample of result.samples.filter(row => row.areaId === id)) {
            expect(sample).toMatchObject({ state: 'failed', status: 'unknown', lastAcceptedAt: accepted, lastVerifiedDay: day,
                lastVerifiedCounts: { lifts: { open: 0 }, trails: { open: 0 } } });
        }
    });

    it('keeps transitions between adjacent valid windows when the third window is missing', async () => {
        const id = 'big-sky-resort';
        const early = '2026-12-15T14:00:00Z';
        const noon = '2026-12-15T17:00:00Z';
        const late = '2026-12-15T23:00:00Z';
        const first = archive();
        first.add(early, [closure(id, early)]);
        first.add(noon, []);
        const withdrawal = await dailyCoverage(day, first.read, now);
        expect(withdrawal.changes).toEqual([{ areaId: id, late: false, withdrawn: true }]);

        const midday = archive();
        midday.add(early, []);
        midday.add(noon, [closure(id, noon)]);
        expect((await dailyCoverage(day, midday.read, now)).changes)
            .toEqual([{ areaId: id, late: true, withdrawn: false }]);

        const second = archive();
        second.add(noon, []);
        second.add(late, [closure(id, late)]);
        const confirmation = await dailyCoverage(day, second.read, now);
        expect(confirmation.changes).toEqual([{ areaId: id, late: true, withdrawn: false }]);

        const third = archive();
        third.add(early, [closure(id, early)]);
        third.add(late, []);
        expect((await dailyCoverage(day, third.read, now)).changes).toEqual([]);
    });

    it('writes the daily artifact and summary even if an optional poll file is corrupt', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-coverage-'));
        const diagnostics = join(directory, 'polls');
        const output = join(directory, 'coverage.json');
        const summary = join(directory, 'summary.md');
        const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const id = 'banff-sunshine';
        const time = '2026-12-15T17:00:00Z';
        try {
            const { add, files } = archive();
            for (const hour of [-5, -2, 1, 4, 7, 10, 13, 14]) {
                add(new Date(Date.parse(day) + hour * 3_600_000).toISOString(), []);
            }
            add(time, [closure(id, time)]);
            add('2026-12-15T20:00:00Z', []);
            add('2026-12-15T23:00:00Z', []);
            for (const [file, body] of files) await writeFile(join(directory, file), body);
            await mkdir(diagnostics);
            await writeFile(join(diagnostics, 'broken.json'), 'private invalid provider text');
            await writeFile(join(diagnostics, 'legacy.json'), '{"run":{"reports":{}}}');
            await writeFile(join(diagnostics, 'valid.json'), JSON.stringify({
                publishedAt: time, run: { byArea: { [id]: { resort: { poll: 'rejected', failure: 'HTTP 503' } } } },
            }));
            await monitorCoverage({ directory, diagnostics, output, summary }, now);
            const result = JSON.parse(await readFile(output, 'utf8'));
            expect(result.windows[1]).toMatchObject({ failedPolls: 1, matchedPolls: 1, closed: 1 });
            expect(result.windows[0].failedPolls).toBeNull();
            expect(await readFile(summary, 'utf8')).toContain('temporarily-closed (retained)');
            expect(JSON.stringify(warnings.mock.calls)).not.toContain('private');
            expect(warnings).toHaveBeenCalledWith(expect.stringContaining('1 unreadable'));
        } finally {
            warnings.mockRestore();
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('saves the local result before failing a publication gap without a job summary', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'ski-coverage-'));
        const output = join(directory, 'coverage.json');
        try {
            const { add, files } = archive();
            add('2026-12-15T17:00:00Z', []);
            for (const [file, body] of files) await writeFile(join(directory, file), body);
            await expect(monitorCoverage({ date: day, directory, output }, now)).rejects.toThrow('timely publication');
            const result = JSON.parse(await readFile(output, 'utf8'));
            expect(result.windows[2]).toMatchObject({ gaps: 30, failedPolls: null });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('rejects checksum failures, missing report objects, impossible days and incomplete windows', async () => {
        const { add, files, read } = archive();
        const file = add('2026-12-15T18:50:00Z', []);
        files.set(file, Buffer.from('{}'));
        await expect(dailyCoverage(day, read, now)).rejects.toThrow('checksum');
        await expect(dailyCoverage('2026-02-30', read, now)).rejects.toThrow();
        await expect(dailyCoverage('2026-12-16', read, now)).rejects.toThrow('complete');
        const key = Buffer.from(files.get('manifest.json')!);
        add('2026-12-15T21:00:00Z', []);
        files.set(`manifest-${digest(key)}.json`, Buffer.from('{}'));
        await expect(dailyCoverage(day, read, now)).rejects.toThrow('checksum');
    });
});
