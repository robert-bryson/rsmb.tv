// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { fetchOperatorSnowReport, localClock, operatorSnowAreas, parseOperatorSnowReport } from '../../projects/ski-status/scripts/operator-snow-source';
import { skiAreas } from '../../src/features/ski-status/catalog';

const received = '2026-12-09T21:10:00.000Z';
type OperatorId = typeof operatorSnowAreas[number]['areaId'];

function parse(id: OperatorId, html: string) {
    const operator = operatorSnowAreas.find(row => row.areaId === id)!;
    const area = skiAreas.find(row => row.id === id)!;
    return parseOperatorSnowReport(html, operator, area.location.timeZone!, area.reportUrl!, received);
}

describe('operator update clocks', () => {
    const zone = 'America/New_York';
    it.each([
        'February 29, 2026 8:00 AM', 'March 8, 2026 2:30 AM', 'November 1, 2026 1:30 AM',
        'December 11st, 2026 8:00 AM', 'December 9, 2026 24:00 PM', 'December 9, 2026 8:00',
    ])('does not assign an instant to %s', label => {
        expect(localClock(label, zone, true)).toBeUndefined();
    });

    it('distinguishes midnight, noon and the day after a leap day', () => {
        expect(localClock('February 29th, 2024 12:00 AM', zone)).toBe('2024-02-29T05:00:00.000Z');
        expect(localClock('March 1st, 2024 12:00 PM', zone)).toBe('2024-03-01T17:00:00.000Z');
    });
});

describe('snow and operations with incomplete evidence', () => {
    it('keeps a zero Big White depth without inferring skiing from conflicting lift counts', () => {
        const stamp = '<p>Last Updated: <strong>December 9th, 2026 8:05 AM MST</strong></p>';
        const metric = `<div id="metric"><div class="text-left">Alpine snow Base 0 cm</div>
            <div class="lifts"><span class="text-left">Lift Open 4</span><span class="text-left">Lift Open 0</span>
            <span class="text-left">Runs Open 15 Runs Groomed 5</span></div></div>`;
        const read = (panels: string) => parse('big-white-ski-resort', stamp + panels);
        const row = read(metric);
        expect(row).toMatchObject({ status: 'unknown', baseCm: 0, trails: { open: 15 } });
        expect(row.lifts).toBeUndefined();
        expect(() => read(metric.replace('metric', 'imperial'))).toThrow(/metric/);
        expect(() => read(metric + metric.replace('0 cm', '90 cm'))).toThrow(/metric/);
    });

    it('does not choose between two Castle Mountain station reports or borrow a value from a duplicate row', () => {
        const panel = `<table class="cml-snow"><thead><tr><th>Snow Fall (cm)</th><th>Mid Mountain</th></tr></thead>
            <tbody><tr><td>Snow Base</td><td>23</td></tr><tr><td>Snow Base</td><td>99</td></tr>
            <tr><td>Fresh Snow (24 hrs)</td><td>0</td></tr></tbody></table>
            <div class="cml-updated">Last updated: 2026-12-09 - 09:00 MT</div>`;
        const row = parse('castle-mountain-resort', panel);
        expect(row).toMatchObject({ status: 'unknown', snowfallCm: 0, snowLocation: 'Mid Mountain' });
        expect(row.baseCm).toBeUndefined();
        expect(() => parse('castle-mountain-resort', panel + panel.replace('09:00', '08:00'))).toThrow(/Castle Mountain/);
    });

    it('preserves only the reported Lost Trail snow site and rejects reversed inch ranges', () => {
        const heading = (text: string) => `<div class="elementor-widget-heading"><h3 class="elementor-heading-title">${text}</h3></div>`;
        const report = heading('Snow Report for December 9, 2026 8:00 am') +
            heading('Number of Lifts Open') + heading('5/5') + heading('Trails Open') + heading('69/69');
        const summit = parse('lost-trail', report + heading('Snow Depth - Top') + heading('12″'));
        expect(summit).toMatchObject({ status: 'open', snowByLocation: [{ location: 'Top', baseCm: 30.48 }] });
        expect(summit.baseCm).toBeUndefined();
        expect(summit.snowfallLocation).toBeUndefined();
        const bottom = parse('lost-trail', report + heading('Snow Depth - Bottom') + heading('0″'));
        expect(bottom.snowByLocation).toEqual([{ location: 'Bottom', baseCm: 0 }]);
        expect(() => parse('lost-trail', report + heading('New Snow, 24 hours') + heading('5–2″'))).toThrow();
    });

    it('reads a Brundage summit measurement offline without inventing totals or bypassing suspension', async () => {
        const html = `<div class="weather-box-dropdown">
            <div class="weather-box-dropdown-top">Trail Conditions Report (Last Updated 12/9/2026 6AM MST)</div>
            <div class="weather-box-winter-new-snow"><span>Summit: 1″</span></div></div>`;
        const id = 'brundage-mountain-resort';
        const row = parse(id, html);
        expect(row.snowByLocation).toEqual([{ location: 'Summit', overnightCm: 2.54 }]);
        expect(row.status).toBe('unknown');
        expect(row.lifts).toBeUndefined();
        expect(() => parse(id, html + html)).toThrow(/winter conditions panel/);
        const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('unexpected request'));
        try {
            const operator = operatorSnowAreas.find(area => area.areaId === id)!;
            await expect(fetchOperatorSnowReport(operator, 'America/Boise', 'https://example.test/')).rejects.toThrow(/suspended/);
            expect(fetch).not.toHaveBeenCalled();
        } finally {
            fetch.mockRestore();
        }
    });

    it('keeps Red Lodge snow separate from lift hours and rejects an invalid calendar date', () => {
        const page = `<div class="col-sm-6 left">Daily Report for: Wed, December 09, 2026</div>
            <p><strong>12/9/26 6AM:</strong> Fresh snow</p><p><strong>9AM</strong> First chair</p>
            <div class="area-wrapper"><div class="area-title"><span class="sr-head">Summit</span></div>
            <div><span class="base-depth">Depth</span>20″</div></div>`;
        const row = parse('red-lodge-mountain', page);
        expect(row.snowReportedAt).toBe('2026-12-09T13:00:00.000Z');
        expect(row.snowByLocation).toEqual([{ location: 'Summit', baseCm: 50.8 }]);
        expect(row.reportedAt).toBeUndefined();
        expect(row.baseCm).toBeUndefined();
        expect(() => parse('red-lodge-mountain', page.replace('December 09', 'December 32'))).toThrow(/report date/);
    });

    it('does not discard a valid Mount Washington dispatch when snow depth is unavailable', () => {
        const page = `<div class="mw-dispatch-card"><div class="pgri-conditions">
            <div class="pgri-conditions__base"><strong>n/a</strong></div>
            <div class="pgri-conditions__lifts"><strong>1/3</strong></div>
            <div class="pgri-conditions__trails"><strong>2/80</strong></div>
            <span class="pgri-conditions__updated">Updated December 9, 2026 11:05 am</span></div></div>
            <div class="pgri-clist--lifts"><div class="pgri-clist__row">
            <span class="pgri-clist__name">Eagle Quad</span><span class="pgri-clist__pill">Open</span></div></div>`;
        const read = (body: string) => parse('mount-washington-alpine-resort', body);
        const row = read(page);
        expect(row.status).toBe('limited');
        expect(row.snowByLocation).toBeUndefined();
        expect(row.terrain).toBeUndefined();
        expect(() => read(page.replace('Updated', 'Scheduled'))).toThrow(/dated snow report/);
    });
});

describe('operator requests', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('routes Jay Peak to its digital report and rejects an access denial before inspecting the document', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(received) });
        const html = `<dl class="update-info"><dd>Wednesday December 9 at 7:42 AM</dd></dl>
            <dl class="SnowReport-measure"><dt>Base Depth</dt><dd>20″</dd></dl>
            <dl class="SnowReport-measure"><dt>Open Lifts</dt><dd>1/1</dd></dl>
            <dl class="SnowReport-measure"><dt>Open Trails</dt><dd>2/3</dd></dl>
            <section class="SnowReport-section--lifts"><article class="SnowReport-Lift">
            <h3 class="SnowReport-feature-title">Jet Triple</h3>
            <div class="SnowReport-item-type"><span class="SnowReport-sr-label">Triple</span></div>
            <div class="SnowReport-item-status"><span class="SnowReport-sr-label">Open</span></div></article></section>`;
        const fetch = vi.fn().mockResolvedValueOnce(new Response('<title>Access Denied</title>' + html))
            .mockResolvedValueOnce(new Response(html));
        vi.stubGlobal('fetch', fetch);
        const inspect = vi.fn();
        const sources = conditionsReportSources('hosted', undefined, {}, inspect);
        const jay = sources.areas.find(area => area.areaId === 'jay-peak-resort')!;
        await expect(jay.fetch(undefined, vi.fn())).rejects.toThrow(/access denied page/);
        expect(inspect).not.toHaveBeenCalled();
        const row = await jay.fetch(undefined, vi.fn());
        expect(fetch.mock.calls[0][0]).toBe('https://digital.jaypeakresort.com/conditions/snow-report/snow-report/');
        expect(row.source.url).toBe(fetch.mock.calls[1][0]);
        expect(row.terrain?.items).toMatchObject([{ name: 'Jet Triple', status: 'open', liftType: 'Triple' }]);
        expect(inspect).toHaveBeenCalledOnce();
        expect(inspect).toHaveBeenCalledWith(jay.areaId, expect.anything(), received);
    });
});
