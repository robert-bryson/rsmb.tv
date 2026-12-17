// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { collectorState, releaseDeferredSlots, selectWork, tickMs } from '../../projects/ski-status/scripts/collection-schedule';
import { memoryStore } from './skiCollectorFixtures';
import { withConditionsStore } from '../../projects/ski-status/scripts/conditions-store';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { vailSnow, vailTerrain } from '../../projects/ski-status/scripts/vail-source';
import { liftService, skiDayStatus, terrainStatusText } from '../../src/features/ski-status/conditions';

const now = '2026-12-16T03:30:00.000Z';
const url = 'https://www.vail.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx';
const lift = { Id: 1, Name: 'Chair', Status: 'Open', Type: 'quad', Mountain: 'Bowl' };
const trail = { Id: 1, Name: 'Basin', TrailType: 'Skiing', Difficulty: 'Blue', IsOpen: true, IsGroomed: false };
const feed = {
    IsSuccessful: true, ResortId: 15, Date: '2026-12-15T20:09:14.1723785-07:00',
    Lifts: [lift, { ...lift, Id: 2, Name: 'Next', Status: 'Scheduled' }, { ...lift, Id: 3, Name: 'Tubing Hill' }],
    GroomingAreas: [{ Name: 'Upper', Trails: [trail, { ...trail, Id: 2, TrailType: 'Unknown' }] }],
};
const inventory = (fields = {}) => `<script>
    FR.TerrainStatusFeed = {"Date":"/Date(1234)/","ResortId":15};
    FR.TerrainStatusFeed = ${JSON.stringify({ ...feed, ...fields })};
</script>`;
const snow = (time = 'December 15, 2026 at 5:33 AM MST') => `<link rel="canonical" href="${url}" />
<script>
    FR.snowReportData = {"BaseDepth":{"Inches":"29","Centimeters":"73"},"TwentyFourHourSnowfall":{"Inches":"0","Centimeters":"0"},"LastUpdatedText":"Updated ${time}"};
</script>`;

describe('Vail mountain pages', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

    it('selects exactly one named inventory and filters non-ski terrain without deriving operations', () => {
        const terrain = vailTerrain(inventory(), 15, now);
        expect(terrain.items.map(item => [item.kind, item.status])).toEqual([['lift', 'open'], ['lift', 'scheduled'], ['trail', 'open']]);
        expect(terrain.items[2].groomed).toBe(false);
        expect(vailTerrain(inventory().replace('"IsGroomed":false', '"IsGroomed":null'), 15, now).items[2].groomed).toBeUndefined();
        expect(terrain.items.every(item => !item.updatedAt)).toBe(true);
        expect(() => vailTerrain(inventory() + inventory(), 15, now)).toThrow();
        expect(() => vailTerrain(inventory(), 19, now)).toThrow();
        expect(() => vailTerrain(inventory({ IsSuccessful: false }), 15, now)).toThrow();
        expect(() => vailTerrain(inventory({ Lifts: [lift, lift] }), 15, now)).toThrow();
        expect(() => vailTerrain(inventory({ Lifts: [], GroomingAreas: [] }), 15, now)).toThrow();
        expect(() => vailTerrain(inventory({ Date: '2026-12-16T04:00:00Z' }), 15, now)).toThrow();
    });

    it('excludes tubing and cross-country groups even when the feed classifies them as skiing', () => {
        const html = inventory({
            Lifts: [lift, { ...lift, Id: 2853, Name: 'Tube Lift', Status: 'Scheduled' }],
            GroomingAreas: [
                { Name: 'Top of Gondola', Trails: [{ ...trail, Id: 12664, Name: 'Tubing Run' }] },
                { Name: 'Cross Country Center', Trails: [
                    { ...trail, Id: 13056, Name: 'Uphill Access' }, { ...trail, Id: 2, Name: 'Schneider-Barn Loop-.5km' },
                ] },
                { Name: 'Sun Down Bowl', Trails: [{ ...trail, Name: "Ricky's Tube" }, { ...trail, Id: 3, Name: 'Tube' }] },
            ],
        });
        expect(vailTerrain(html, 15, now).items.map(item => item.name)).toEqual(['Chair', "Ricky's Tube", 'Tube']);
    });

    it('accepts compact script assignments and diagnoses substitute pages without recording their text', async () => {
        const compact = (html: string) => html.replace(/\n\s*/g, '');
        expect(vailTerrain(compact(inventory()), 15, now).items).toHaveLength(3);
        expect(vailSnow(compact(snow()), url, 'America/Denver', now).snowfallCm).toBe(0);
        const area = conditionsReportSources('local').areas.find(candidate => candidate.areaId === 'vail-mountain')!;
        const record = vi.fn();
        vi.stubGlobal('fetch', async (input: string | URL) => new Response(String(input) === url
            ? '<title>Access Denied</title><p>private request id</p>' : '<script>otherContent()</script>'));
        await expect(area.fetch(undefined, record)).rejects.toThrow();
        expect(record).toHaveBeenCalledWith(expect.objectContaining({
            snow: { poll: 'rejected', failure: 'access denied page' },
            terrain: { poll: 'rejected', failure: 'missing terrain data (31 bytes)' },
        }));
        expect(JSON.stringify(record.mock.calls)).not.toContain('private');
    });

    it('checks the weather page, clock and both units, and uses the printed offset for Whistler', () => {
        expect(vailSnow(snow(), url, 'America/Denver', now)).toMatchObject({
            snowReportedAt: '2026-12-15T12:33:00.000Z', baseCm: 73, snowfallCm: 0, snowfallHours: 24,
        });
        const whistler = 'https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx';
        expect(vailSnow(snow('December 15, 2026 at 2:36 PM PST').replace(url, whistler), whistler, 'America/Vancouver', now)
            .snowReportedAt).toBe('2026-12-15T22:36:00.000Z');
        expect(() => vailSnow(snow(), whistler, 'America/Vancouver', now)).toThrow();
        expect(() => vailSnow(snow().replace('73', '30'), url, 'America/Denver', now)).toThrow();
        expect(() => vailSnow(snow().replace('MST', 'PST'), url, 'America/Denver', now)).toThrow();
        expect(() => vailSnow(snow().replace('MST', 'PDT'), url, 'America/Denver', now)).toThrow();
        expect(() => vailSnow(snow().replace('2026', '2027'), url, 'America/Denver', now)).toThrow();
    });

    it.each(['snow', 'terrain'])('retries only the rate-limited Vail %s page on the next permitted tick', async channel => {
        vi.useFakeTimers({ now: Date.parse(now), toFake: ['Date'] });
        const { store } = memoryStore();
        const state = collectorState.parse({});
        const areaId = 'vail-mountain';
        const calls: string[] = [];
        vi.stubGlobal('fetch', async (input: URL) => {
            const page = String(input) === url ? 'snow' : 'terrain';
            calls.push(page);
            if (page === channel && calls.length <= 2) return new Response(null, { status: 429, headers: { 'retry-after': '300' } });
            return new Response(page === 'snow' ? snow() : inventory());
        });
        const tick = async () => {
            const selection = selectWork(state, Date.now(), 'reports');
            const area = conditionsReportSources('local', selection.due).areas.find(a => a.areaId === areaId)!;
            const result = await publishConditions(store, {
                areas: [area], selection, forecastAreas: [], catalogRevision: 'a'.repeat(64), refreshForecasts: false,
                reportProvider: row => row.provider, fetchReport: (row, prior, record) => row.fetch(prior, record),
                fetchForecasts: async () => [], warn: vi.fn(),
            });
            releaseDeferredSlots(state, Date.now(), result.run.byArea);
            vi.setSystemTime(Date.now() + tickMs);
            return result;
        };
        expect((await tick()).run.byArea[areaId][channel]).toMatchObject({ poll: 'rejected', failure: 'HTTP 429' });
        const retry = await tick();
        expect(calls).toEqual(['snow', 'terrain', channel]);
        expect(retry.reports[0]).toMatchObject({ baseCm: 73, feedUpdatedAt: feed.Date });
        const companion = channel === 'snow' ? 'terrain' : 'snow';
        expect(retry.run.byArea[areaId][companion]?.poll).toBe('cached');
        expect(retry.run.reports['Vail Resorts ' + companion].attempted).toBe(0);
        await tick();
        expect(calls).toHaveLength(3);
    });

    it('keeps the first snow receipt across terrain changes, unchanged weather and a weather outage', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const areaId = 'vail-mountain';
        const target = conditionsReportSources('local').areas.find(area => area.areaId === areaId)!;
        const directory = await mkdtemp(join(tmpdir(), 'vail-test-'));
        async function poll(at: string, state: string, weather?: string) {
            vi.setSystemTime(new Date(at));
            vi.stubGlobal('fetch', async (input: string | URL) => {
                if (String(input) === url) return new Response(weather, { status: weather ? 200 : 403 });
                return new Response(inventory({ Date: at, Lifts: [{ ...lift, Status: state }] }));
            });
            const result = await withConditionsStore(directory, undefined, store => publishConditions(store, {
                areas: [target], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                reportProvider: area => area.provider, fetchReport: (area, previous, record) => area.fetch(previous, record),
                fetchForecasts: async () => [], warn: vi.fn(),
            }));
            const snapshot = JSON.parse(await readFile(join(directory, result.manifest.reports!), 'utf8'));
            return { row: snapshot.reports[0], details: result.run.byArea[areaId] };
        }
        try {
            await poll(now, 'Open', snow());
            const outageTime = '2026-12-16T03:45:00.000Z';
            const { row, details } = await poll(outageTime, 'Delayed');
            expect(details.snow).toMatchObject({ poll: 'rejected', retained: true, failure: 'HTTP 403', retrievedAt: now });
            expect(details.terrain).toMatchObject({ poll: 'accepted', retained: false, retrievedAt: outageTime });
            expect(row).toMatchObject({ status: 'unknown', baseCm: 73, feedUpdatedAt: outageTime,
                snowByLocation: [{ source: { url }, retrievedAt: now, baseCm: 73, snow24HoursCm: 0 }],
                terrain: { retrievedAt: outageTime, items: [expect.objectContaining({ status: 'on-hold' }), expect.anything()] } });
            const same = await poll('2026-12-16T04:00:00.000Z', 'Closed', snow());
            expect(same.details.snow).toMatchObject({ poll: 'accepted', retained: true, retrievedAt: now });
            const later = '2026-12-16T04:15:00.000Z';
            const newer = await poll(later, 'Closed', snow('December 15, 2026 at 6:33 AM MST'));
            expect(newer.details.snow).toMatchObject({ poll: 'accepted', retained: false, retrievedAt: later });
            expect(newer.details.terrain?.retrievedAt).toBe('2026-12-16T04:00:00.000Z');
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it('keeps observations on independent failures and never certifies an operating lift from page time', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        let weather: string | undefined = snow();
        let terrain: string | undefined = inventory();
        vi.stubGlobal('fetch', async (input: string | URL) => {
            const data = String(input) === url ? weather : terrain;
            return data ? new Response(data) : new Response(null, { status: 403 });
        });
        const area = conditionsReportSources('local').areas.find(item => item.areaId === 'vail-mountain')!;
        const record = vi.fn();
        const first = await area.fetch(undefined, record);
        expect(first).toMatchObject({ status: 'unknown', baseCm: 73, snowfallCm: 0, feedUpdatedAt: feed.Date });
        expect(first.reportedAt).toBeUndefined();
        expect(first.lifts).toBeUndefined();
        expect(skiDayStatus(first, Date.parse(now))).toBe('unknown');
        expect(liftService(first, Date.parse(now))).toBeUndefined();
        expect(terrainStatusText(first.terrain!.items[0], first, Date.parse(now))).toContain('age unknown');
        weather = undefined;
        terrain = inventory({ Lifts: [{ ...lift, Status: 'OnHold' }] });
        const second = await area.fetch(first, record);
        expect(second.snowReportedAt).toBe(first.snowReportedAt);
        expect(second.terrain?.items[0].status).toBe('on-hold');
        expect(record).toHaveBeenLastCalledWith({
            snow: { poll: 'rejected', failure: 'HTTP 403' }, terrain: { poll: 'accepted' },
        });
        terrain = undefined;
        weather = snow('December 15, 2026 at 7:33 AM MST');
        const third = await area.fetch(second, record);
        expect(third.snowReportedAt).toBe('2026-12-15T14:33:00.000Z');
        expect(third.terrain).toEqual(second.terrain);
        weather = undefined;
        await expect(area.fetch(third, record)).rejects.toThrow();
    });
});
