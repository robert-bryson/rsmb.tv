// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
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

    it('accepts compact script assignments and diagnoses substitute pages without recording their text', async () => {
        const compact = (html: string) => html.replace(/\n\s*/g, '');
        expect(vailTerrain(compact(inventory()), 15, now).items).toHaveLength(3);
        expect(vailSnow(compact(snow()), url, 'America/Denver', now).snowfallCm).toBe(0);
        const area = conditionsReportSources().areas.find(candidate => candidate.areaId === 'vail-mountain')!;
        const record = vi.fn();
        vi.stubGlobal('fetch', async (input: string | URL) => new Response(String(input) === url
            ? '<title>Access Denied</title><p>private request id</p>' : '<script>otherContent()</script>'));
        await expect(area.fetch(undefined, record)).rejects.toThrow();
        expect(record).toHaveBeenCalledWith(expect.objectContaining({
            snowFailure: 'access denied page', terrainFailure: 'missing terrain data (31 bytes)',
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

    it('keeps observations on independent failures and never certifies an operating lift from page time', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        let weather: string | undefined = snow();
        let terrain: string | undefined = inventory();
        vi.stubGlobal('fetch', async (input: string | URL) => {
            const data = String(input) === url ? weather : terrain;
            return data ? new Response(data) : new Response(null, { status: 403 });
        });
        const area = conditionsReportSources().areas.find(item => item.areaId === 'vail-mountain')!;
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
        expect(record).toHaveBeenLastCalledWith(expect.objectContaining({ snow: 'rejected', snowFailure: 'HTTP 403', terrain: 'accepted' }));
        terrain = undefined;
        weather = snow('December 15, 2026 at 7:33 AM MST');
        const third = await area.fetch(second, record);
        expect(third.snowReportedAt).toBe('2026-12-15T14:33:00.000Z');
        expect(third.terrain).toEqual(second.terrain);
        weather = undefined;
        await expect(area.fetch(third, record)).rejects.toThrow();
    });
});
