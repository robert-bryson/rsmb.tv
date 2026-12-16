// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { dailyCoverage, latestCompletedDay, priorityResorts } from '../../projects/ski-status/scripts/daily-coverage';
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
        expect(latestCompletedDay(Date.parse('2026-12-16T00:59:59Z'))).toBe('2026-12-14');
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
        expect(read.mock.calls.filter(([key]) => key.startsWith('reports-'))).toHaveLength(2);
    });

    it('distinguishes stale, undated, inconclusive and unconfigured resorts and tracks later withdrawals', async () => {
        const { add, read } = archive();
        const early = '2026-12-15T14:55:00Z';
        const time = '2026-12-15T18:00:00Z';
        add(early, [closure('big-sky-resort', early)]);
        add(time, [
            closure('big-sky-resort', '2026-12-14T16:00:00Z'),
            { ...closure('mammoth-mountain', time), status: 'unknown', reportedAt: undefined, feedUpdatedAt: time },
            { ...closure('big-white-ski-resort', time), status: 'unknown' },
        ]);
        add('2026-12-15T23:00:00Z', [closure('big-white-ski-resort', time)]);
        const result = await dailyCoverage(day, read, now);
        const rows = new Map(result.samples.filter(row => row.hour === 11).map(row => [row.areaId, row.state]));
        expect(rows.get('big-sky-resort')).toBe('stale');
        expect(rows.get('mammoth-mountain')).toBe('undated');
        expect(rows.get('big-white-ski-resort')).toBe('inconclusive');
        expect(rows.get('palisades-tahoe')).toBe('unconfigured');
        expect(result.windows[1].failedPolls).toBeNull();
        expect(result.changes).toEqual(expect.arrayContaining([
            { areaId: 'big-sky-resort', late: false, withdrawn: true },
            { areaId: 'big-white-ski-resort', late: true, withdrawn: false },
        ]));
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
