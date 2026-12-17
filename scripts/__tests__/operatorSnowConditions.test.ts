// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { operatorSnowAreas, parseOperatorSnowReport } from '../../projects/ski-status/scripts/operator-snow-source';
import { liftService, mergeResortReports, reportStatusText, skiDayStatus } from '../../src/features/ski-status/conditions';

const retrievedAt = '2026-12-09T21:10:00Z';
const url = 'https://example.test/report';
const operator = (id: typeof operatorSnowAreas[number]['areaId']) => operatorSnowAreas.find(row => row.areaId === id)!;
const bigWhite = operator('big-white-ski-resort');
const castleMountain = operator('castle-mountain-resort');
const lostTrail = operator('lost-trail');
const brundage = operator('brundage-mountain-resort');
const jayPeak = operator('jay-peak-resort');
const redLodge = operator('red-lodge-mountain');
const mountWashington = operator('mount-washington-alpine-resort');

describe('operator snow reports', () => {
    it('reads Mount Washington’s dated dispatch and leaves zero operations unverified', () => {
        const html = `<div class="mw-dispatch-card"><div class="pgri-conditions">
            <span class="pgri-conditions__base"><strong>50 cm</strong></span>
            <span class="pgri-conditions__lifts"><strong>0 / 10</strong></span>
            <span class="pgri-conditions__trails"><strong>0 / 97</strong></span>
            <p class="pgri-conditions__updated">Updated December 9, 2026 8:12 am</p></div></div>
            <time datetime="2026-12-10T15:00:00Z">A different sensor time</time>`;
        const report = parseOperatorSnowReport(html, mountWashington, 'America/Vancouver', url, retrievedAt);
        expect(report).toMatchObject({ reportedAt: '2026-12-09T15:12:00.000Z', status: 'unknown',
            baseCm: 50, lifts: { open: 0, total: 10 }, trails: { open: 0, total: 97 } });
        expect(report.snowfallCm).toBeUndefined();
        expect(() => parseOperatorSnowReport(html.replace('2026', '2027'), mountWashington, 'America/Vancouver', url, retrievedAt)).toThrow();
    });

    it('requires a complete Mount Washington list with matching names, states and dispatch totals', () => {
        const dispatch = `<div class="mw-dispatch-card"><div class="pgri-conditions">
            <span class="pgri-conditions__base"><strong>50 cm</strong></span>
            <span class="pgri-conditions__lifts"><strong>1 / 2</strong></span>
            <span class="pgri-conditions__trails"><strong>3 / 97</strong></span>
            <p class="pgri-conditions__updated">Updated December 9, 2026 1:45 pm</p></div></div>`;
        const lift = (name: string, status: string) => `<div class="pgri-clist__row"><span class="pgri-clist__name">${name}</span>
            <span class="pgri-clist__pill">${status}</span></div>`;
        const open = lift('Eagle Quad', 'Open');
        const closed = lift('Sunrise Quad', 'Closed');
        const read = (rows: string, time = '1:45 pm', at = retrievedAt) => parseOperatorSnowReport(
            dispatch.replace('1:45 pm', time) + '<div class="pgri-clist--lifts">' + rows + '</div>', mountWashington, 'America/Vancouver', url, at);
        const row = read(open + closed);
        expect(row.terrain?.items[0]).toMatchObject({ name: 'Eagle Quad', status: 'open', updatedAt: row.reportedAt });
        expect(liftService(row, Date.parse(retrievedAt))?.recentOpen).toBe(1);
        // The published list repeats the Boomerang Quad row, including the status.
        const repeated = lift('Boomerang Quad', 'Closed');
        expect(read(open + repeated + repeated).terrain?.items).toHaveLength(2);
        expect(read(open + repeated + lift('Boomerang Quad', 'Open')).terrain).toBeUndefined();
        expect(read(lift('Tube Carpet', 'Open') + closed).status).toBe('unknown');
        const first = read(open + lift('Tube Carpet', 'Closed'), '1:45 pm', '2026-12-09T20:50:00Z');
        for (const state of ['Closed', 'Pending']) {
            const tubing = read(lift('Eagle Quad', state) + lift('Tube Carpet', 'Open'), '2:05 pm');
            const now = Date.parse(retrievedAt);
            const merged = mergeResortReports(first, tubing, now);
            expect(skiDayStatus(merged, now)).toBe('unknown');
            expect(merged.terrain).toBeUndefined();
            expect(liftService(merged, now)?.recentOpen).toBeUndefined();
        }
        const mixed = (time: string, at: string, chair: string, carpet: string) => parseOperatorSnowReport(
            dispatch.replace('1 / 2', '2 / 3').replace('1:45 pm', time) + '<div class="pgri-clist--lifts">' +
            open + lift('Hawk', chair) + lift('Tube Carpet', carpet) + '</div>', mountWashington, 'America/Vancouver', url, at);
        const current = mixed('2:05 pm', retrievedAt, 'Closed', 'Open');
        const delayed = mixed('1:45 pm', '2026-12-09T21:12:00Z', 'Open', 'Closed');
        const at = Date.parse(delayed.retrievedAt);
        expect(mergeResortReports(current, delayed, at).terrain).toBeUndefined();
        expect(liftService(mergeResortReports(delayed, current, at), at)?.recentOpen).toBeUndefined();
        expect(liftService(row, Date.parse(retrievedAt) + 36 * 60_000)?.recentOpen).toBeUndefined();
        for (const list of [open, open + lift('Eagle Quad', 'Closed'), open + lift('Hawk', 'Open'),
            open + lift('Hawk', 'Pending'), open + closed + lift('Hawk', 'Pending'), lift('Tube Carpet', 'Open') + closed]) {
            expect(read(list).terrain).toBeUndefined();
        }
    });

    it('reads metric alpine snow and lift counts from Big White’s dated report', () => {
        const html = `<div>Last Updated: <strong>December 9th, 2026 12:55 PM MST</strong></div>
            <div id="metric">
                <div class="text-left">Alpine snow Base<br><span>77 cm</span><br>Cumulative snowfall<br><span>91 cm</span></div>
                <div class="text-left">New Snow (24hrs)<br><span>0 cm</span><br>New Snow (7 Days)<br><span>17 cm</span></div>
                <div class="lifts"><div class="text-left">Lift Open <div>6</div></div>
                    <div class="text-left">Runs Open <div>32</div> Runs Groomed <div>0</div></div></div>
            </div><div id="imperial">Alpine snow Base 30 in</div>`;
        const report = parseOperatorSnowReport(html, bigWhite, 'America/Vancouver', url, retrievedAt);
        expect(report).toMatchObject({ reportedAt: '2026-12-09T19:55:00.000Z', status: 'open', baseCm: 77, snowfallCm: 0,
            lifts: { open: 6 }, trails: { open: 32 }, snowByLocation: [{ location: 'Alpine snow plot', snow7DaysCm: 17, seasonTotalCm: 91 }] });
        expect(report.lifts?.total).toBeUndefined();
        expect(report.temperature).toBeUndefined();
        const mixedClock = html.replace('12:55 PM MST', '14:30 PM MST');
        const later = '2026-12-09T21:37:00Z';
        expect(parseOperatorSnowReport(mixedClock, bigWhite, 'America/Vancouver', url, later).reportedAt).toBe('2026-12-09T21:30:00.000Z');
        expect(() => parseOperatorSnowReport(mixedClock.replace('14:30 PM', '14:30 AM'), bigWhite, 'America/Vancouver', url, later)).toThrow();
    });

    it('keeps Castle Mountain’s snow station timestamp separate from the undated lift table', () => {
        const html = `<table class="cml-snow"><thead><tr><th>Snow Fall (cm)</th><th>Mid Mountain - altitude (1915 m)</th></tr></thead>
            <tbody><tr><td>Snow Base</td><td>39</td></tr><tr><td>Fresh Snow (24 hrs)</td><td>20</td></tr></tbody></table>
            <p class="cml-updated">Last updated: 2026-12-08 - 19:31 MT</p>
            <p>0 of 7 lifts open</p>`;
        const report = parseOperatorSnowReport(html, castleMountain, 'America/Edmonton', url, retrievedAt);
        expect(report).toMatchObject({ reportedAt: '2026-12-09T01:31:00.000Z', reportedOn: '2026-12-08',
            status: 'unknown', baseCm: 39, snowfallCm: 20, snowLocation: 'Mid Mountain - altitude (1915 m)' });
        expect(report.lifts).toBeUndefined();
        expect(() => parseOperatorSnowReport(html.replace('cml-updated', 'other-clock'), castleMountain, 'America/Edmonton', url, retrievedAt)).toThrow();
    });

    it('shows Lost Trail’s measured top and bottom depths and does not infer an all-day closure from counts', () => {
        const heading = (value: string) => `<div class="elementor-widget-heading"><div class="elementor-heading-title">${value}</div></div>`;
        const html = heading('Snow Report for December 9, 2026 8:00 am') + [
            ['Snow Depth - Bottom', '11"'], ['Snow Depth - Top', '20"'], ['New Snow, 24 hours', '2–4"'],
            ['Number of Lifts Open', '0/5'], ['Trails Open', '0/69'],
        ].map(([label, value]) => `<section>${heading(label)}${heading(value)}</section>`).join('');
        const report = parseOperatorSnowReport(html, lostTrail, 'America/Denver', url, retrievedAt);
        expect(report).toMatchObject({ reportedAt: '2026-12-09T15:00:00.000Z', status: 'unknown', baseCm: 27.94, snowfallCm: [5.08, 10.16],
            snowLocation: 'Bottom', snowfallLocation: 'Resort snowfall report',
            lifts: { open: 0, total: 5 }, trails: { open: 0, total: 69 }, snowByLocation: [{ location: 'Bottom', baseCm: 27.94 },
                { location: 'Top', baseCm: 50.8 }, { location: 'Resort snowfall report', snow24HoursCm: [5.08, 10.16] }] });
        expect(report.source.exportable).toBe(false);
        expect(() => parseOperatorSnowReport(html, lostTrail, 'America/Denver', url, '2026-12-09T14:59:00Z')).toThrow();
    });

    it('labels a past date-only operator report as stale on its first retrieval', () => {
        const report = { areaId: redLodge.areaId, status: 'limited', reportedOn: '2026-12-08', retrievedAt,
            source: { name: redLodge.name, url, exportable: false } } as const;
        expect(skiDayStatus(report, Date.parse(retrievedAt))).toBe('unknown');
        expect(reportStatusText(report, Date.parse(retrievedAt), 'America/Denver')).toBe('Limited (stale)');
    });

    it('keeps Brundage snow periods and depths at their respective observation sites', () => {
        const html = `<div class="weather-box-dropdown">
            <div class="weather-box-dropdown-top">Trail Conditions Report (Last Updated 12/9/26 6:36AM MST)</div>
            <div class="weather-box-title">Snow Depths</div>
            <ul><li>Base: 15″</li><li>Lakeview: 25″</li><li>Summit: 26″</li><li>Total Season Snowfall (Base ): 29″</li></ul>
            <div class="weather-box-winter-new-snow"><span>New Snow Since 4:30 PM</span><span>Base: 0″</span><span>Lakeview: 2″</span></div>
            <div class="weather-box-winter-locations">
                <div><div>Base (6,050')</div><ul><li>24 Hours: 3″</li><li>48 Hours: 3″</li><li>72 Hours: 3″</li><li>1 Week: 5″</li></ul></div>
                <div><div>Lakeview (7,400')</div><ul><li>24 Hours: 4″</li><li>1 Week: 6″</li></ul></div>
            </div>
            <div class="weather-box-title">Lifts Open</div><div class="weather-box-count"><div><div>0</div><div>6</div></div></div>
            <div class="weather-box-title">Trails Open</div><div class="weather-box-count"><div><div>0</div><div>70</div></div></div>
        </div>`;
        const report = parseOperatorSnowReport(html, brundage, 'America/Boise', url, retrievedAt);
        expect(report).toMatchObject({ reportedAt: '2026-12-09T13:36:00.000Z', status: 'unknown', baseCm: 38.1, snowfallCm: 7.62,
            lifts: { open: 0, total: 6 }, trails: { open: 0, total: 70 }, snowByLocation: [
                { location: 'Base', overnightCm: 0, snow72HoursCm: 7.62, seasonTotalCm: 73.66 },
                { location: 'Lakeview', baseCm: 63.5, overnightCm: 5.08, snow24HoursCm: 10.16, snow7DaysCm: 15.24 },
                { location: 'Summit', baseCm: 66.04 },
            ] });
        expect(report.snowByLocation?.at(-1)?.snow24HoursCm).toBeUndefined();
        expect(() => parseOperatorSnowReport(html.replace('MST', 'MDT'), brundage, 'America/Boise', url, retrievedAt)).toThrow();
    });

    it('matches Jay Peak’s yearless update to the local ski day and independently checks lift totals', () => {
        const html = `<dl class="update-info"><dd>Wednesday December 9 at 7:42 AM</dd></dl>
            <dl class="SnowReport-measure"><dt>Base Depth</dt><dd>12 - 36 "</dd></dl>
            <dl class="SnowReport-measure"><dt>Last 24 Hours</dt><dd>1 " - 2 "</dd></dl>
            <dl class="SnowReport-measure"><dt>Open Lifts</dt><dd>1 / 2</dd></dl>
            <dl class="SnowReport-measure"><dt>Open Trails</dt><dd>4 / 82</dd></dl>
            <section class="SnowReport-section--lifts">
                <article class="SnowReport-Lift"><h3 class="SnowReport-feature-title">Jet Triple</h3>
                    <span class="SnowReport-item-status"><span class="SnowReport-sr-label">Open</span></span></article>
                <article class="SnowReport-Lift"><h3 class="SnowReport-feature-title">Aerial Tram</h3>
                    <span class="SnowReport-item-status"><span class="SnowReport-sr-label">Closed</span></span></article>
            </section>`;
        const parse = (body: string, at = retrievedAt) => parseOperatorSnowReport(body, jayPeak, 'America/New_York', url, at);
        expect(parse(html)).toMatchObject({ reportedAt: '2026-12-09T12:42:00.000Z', status: 'limited', baseCm: [30.48, 91.44],
            snowfallCm: [2.54, 5.08], terrain: { items: [{ name: 'Jet Triple', status: 'open' }, { name: 'Aerial Tram', status: 'closed' }] } });
        expect(parse(html.replace('Aerial Tram', 'Jet Triple')).terrain).toBeUndefined();
        expect(parse(html.replace('1 / 2', '1 / 3')).terrain).toBeUndefined();
        expect(() => parse(html, '2026-12-10T05:01:00Z')).toThrow('report date');
        expect(() => parse(html.replace('Wednesday', 'Tuesday'))).toThrow();
    });

    it('dates Red Lodge’s operating status to the ski day and gives its snow report a separate timestamp', () => {
        const counts = (label: string, open: number, total: number) => `<div id="lift-stats-wrapper"><div class="subhead">${label}</div>
            <span class="numerator">${open}</span><span class="denominator">/${total}</span></div>`;
        const html = `<div class="col-sm-6 left"><strong>Daily Report for:</strong> Wed, December 09, 2026</div><p><strong>12/9/26 6AM:</strong></p>
            <div class="area-wrapper"><div class="area-title"><div class="sr-head">Base</div></div>
                <div><div class="base-depth">Base Depth</div>11″</div>
                <div class="snow-24-hr"><div class="item-subhead">24 Hr</div>0″</div>
                <div><div class="7-day-snow-total">7 Day</div>3″</div>
            </div>${counts('Lifts Open', 3, 7)}${counts('Runs Open', 9, 70)}`;
        const report = parseOperatorSnowReport(html, redLodge, 'America/Denver', url, retrievedAt);
        expect(report).toMatchObject({ reportedOn: '2026-12-09', validThrough: '2026-12-10T06:59:59.999Z',
            snowReportedAt: '2026-12-09T13:00:00.000Z', baseCm: 27.94, snowfallCm: 0, status: 'limited',
            lifts: { open: 3, total: 7 }, trails: { open: 9, total: 70 }, snowByLocation: [{ location: 'Base', snow7DaysCm: 7.62 }] });
        expect(report.reportedAt).toBeUndefined();
        expect(skiDayStatus(report, Date.parse('2026-12-10T06:59:59.999Z'))).toBe('limited');
        expect(skiDayStatus(report, Date.parse('2026-12-10T07:00:00Z'))).toBe('unknown');
        expect(() => parseOperatorSnowReport(html.replace('12/9/26 6AM', '12/8/26 6AM'), redLodge, 'America/Denver', url, retrievedAt))
            .toThrow('does not match the report date');
    });

    it('accepts a separate Red Lodge clock only immediately after its unambiguous matching date', () => {
        const date = '<p><strong>12/9/26&nbsp;</strong></p>';
        const time = '<p><strong>6AM</strong>: Snow report</p>';
        const parse = (post: string) => parseOperatorSnowReport(`
            <div class="col-sm-6 left"><strong>Daily Report for:</strong> Wed, December 09, 2026</div>
            ${post}<div class="area-wrapper"><div class="area-title"><div class="sr-head">Base</div></div>
            <div><div class="base-depth">Base Depth</div>11″</div></div>`, redLodge, 'America/Denver', url, retrievedAt);
        expect(parse(date + time)).toMatchObject({ snowReportedAt: '2026-12-09T13:00:00.000Z', status: 'unknown',
            source: { exportable: false } });
        for (const post of [date, time, date.replace('12/9', '12/8') + time, date + '<h3>Other news</h3>' + time,
            date + time + date + time, date + time + '<p><strong>12/8/26 6AM:</strong></p>']) {
            expect(() => parse(post)).toThrow('does not match the report date');
        }
    });
});
