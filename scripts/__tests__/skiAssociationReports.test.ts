// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { fetchOperatorSnowReport, operatorSnowAreas } from '../../projects/ski-status/scripts/operator-snow-source';
import { collectorState } from '../../projects/ski-status/scripts/collection-schedule';
import { memoryStore } from './skiCollectorFixtures';
import { liftService } from '../../src/features/ski-status/conditions';

const now = Date.parse('2026-12-16T15:30:00Z');
const vermontCard = (slug: string, contents: string, time?: string) =>
    `<div class="card"><div class="name"><a href="${slug}">Area</a></div><div class="info"><div class="mtn_info">
    ${contents}</div>${time ? `<div class="pull_date">${time}</div>` : ''}</div></div>`;
const card = (slug: string, time = '2026-12-16 06:30:00', lifts = 5) => vermontCard(slug,
    `<div class="item"><span>${lifts} / 8</span> Lifts</div><div class="item"><span>17 / 61</span> Trails</div>`, time);
const reopening = (time?: string) => vermontCard('killington', '<p>Reopen Saturday</p>', time);
const section = (body: string, hour = 8) => `<section class="list-item"><h3 class="list-heading-primary">
    <a href="https://www.skinh.com/resorts/bretton-woods">Bretton Woods</a></h3>
    <div class="data">${body}<div class="timestamp">Last Updated: 12.16.2026 ${hour}:02am</div></div></section>`;

function fixture(page: string) {
    vi.useFakeTimers({ now, toFake: ['Date'] });
    const fetch = vi.fn(async () => new Response(page));
    vi.stubGlobal('fetch', fetch);
    const { areas } = conditionsReportSources('hosted');
    return { fetch, read: (id: string) => areas.find(a => a.areaId === id)!.fetch(undefined, () => {}) };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('state ski association reports', () => {
    const co = (id: string, name: string) => ({
        resort: { snocountry_resort_id: id, resort_title: name, is_open: true, enable_status_override: false },
        snow_report: { updated: '2026-12-16T05:27:03.891619-07:00', available_lifts: 7, open_lifts: 3,
            open_green_trails: '', available_green_trails: 0, open_intermediate_trails: 2, available_intermediate_trails: 5,
            open_black_trails: 0, available_black_trails: 4, open_expert_trails: 0, available_expert_trails: 1 },
    });
    const page = (updated = '2026-12-16 12:40:21+00:00') => `<div class="snowreport-item"><div class="snowreport-title">
        <a href="https://www.skiutah.com/go/to/service/1072139403?_ct=Snow+Report">Deer Valley Resort</a></div>
        <div class="resort-status"><div class="title">Open 8:00 AM - 4:00 PM</div></div>
        <div class="snowfall"><div class="update"><span>${updated}</span><em>${updated}</em></div>
        <dl><div class="snowfall-item">24 hours 5”</div><div class="snowfall-item">base total 29”</div></dl></div></div>`;
    const table = (snow: number, lifts: number) => `<table><thead><tr>${['Alpine Ski Areas', 'Base', 'New Snow last 24 hours',
        'New Snow last 48 hours', 'Runs Open', 'Lifts Open', 'Parks Open'].map(label => '<th>' + label + '</th>').join('')}</tr></thead>
        <tbody><tr><th>Deer Valley Resort</th><td>29</td><td>${snow}</td><td>5</td><td>48</td><td>${lifts}</td><td>0</td></tr></tbody></table>`;

    function publisher(areaId: string) {
        const { store } = memoryStore();
        const state = collectorState.parse({});
        let clock = now;
        return async (main?: string, print?: string) => {
            const { fetch } = fixture(main ?? '');
            if (print) fetch.mockResolvedValueOnce(new Response(main)).mockResolvedValueOnce(new Response(print));
            vi.setSystemTime(clock += 60_000);
            const area = conditionsReportSources('hosted').areas.find(a => a.areaId === areaId)!;
            const result = await publishConditions(store, {
                areas: [area], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: row => row.fetch(undefined, () => {}), reportProvider: row => row.provider,
                selection: { state, due: () => !!main, forecast: () => false }, fetchForecasts: async () => [], warn: vi.fn(),
            });
            return result.reports[0];
        };
    }

    it.each(['same time', 'later', 'override', 'undated'])('withdraws Colorado service on a validated change (%s)', async change => {
        const publish = publisher('steamboat-ski-resort');
        const row = co('303021', 'Steamboat');
        const feed = () => JSON.stringify({ open_resorts: row.resort.is_open ? [row] : [], closed_resorts: row.resort.is_open ? [] : [row] });
        expect((await publish(feed())).status).toBe('limited');
        row.resort.is_open = false;
        row.snow_report.updated = '2026-12-16T12:00:00Z';
        expect((await publish(feed())).status).toBe('limited');
        row.snow_report.updated = change === 'same time' ? '2026-12-16T05:27:03.891619-07:00' : '2026-12-16T14:00:00Z';
        if (change === 'override') Object.assign(row.resort, { is_open: true, enable_status_override: true, status_override_text: 'Delayed' });
        else row.snow_report.open_lifts = 0;
        if (change === 'undated') Reflect.deleteProperty(row.snow_report, 'updated');
        const withdrawn = await publish(feed());
        expect(withdrawn.status).toBe('unknown');
        expect(withdrawn.reportedAt).toBe(row.snow_report.updated);
        expect(withdrawn.lifts?.open ?? 0).toBe(0);
        expect((await publish()).status).toBe('unknown');
    });

    it('withdraws a Utah opening only after the dated card and print row agree', async () => {
        const publish = publisher('deer-valley-resort');
        expect((await publish(page(), table(5, 12))).status).toBe('limited');
        const closed = page().replace('Open 8:00 AM - 4:00 PM', 'Closed');
        expect((await publish(closed, table(4, 0))).status).toBe('limited');
        expect(await publish(closed, table(5, 0))).toMatchObject({ status: 'unknown', reportedAt: '2026-12-16T12:40:21+00:00' });
        expect((await publish()).status).toBe('unknown');
    });

    it('validates the Utah countdown date and snow measurements before withdrawing skiing', async () => {
        const publish = publisher('deer-valley-resort');
        const countdown = (time: string) => page(time).replace('Open 8:00 AM - 4:00 PM', '2 Days until open for winter');
        expect((await publish(page(), table(5, 12))).status).toBe('limited');
        expect((await publish(countdown('2026-12-16 12:00:00+00:00'), table(5, 0))).status).toBe('limited');
        const current = countdown('2026-12-16 13:00:00+00:00');
        expect((await publish(current, table(4, 0))).status).toBe('limited');
        expect(await publish(current, table(5, 0))).toMatchObject({
            status: 'unknown', reportedAt: '2026-12-16T13:00:00+00:00', lifts: { open: 0 },
        });
    });

    it('reads one Vermont page for multiple areas and isolates malformed or duplicate cards', async () => {
        const { read, fetch } = fixture(card('killington') + card('mount-snow-resort', undefined, 10) + card('okemo') + card('okemo'));
        const result = await Promise.allSettled(['killington', 'mount-snow', 'okemo-mountain-resort', 'stowe'].map(read));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(result.map(r => r.status)).toEqual(['fulfilled', 'rejected', 'rejected', 'rejected']);
        expect(result[0]).toMatchObject({ value: { status: 'limited', reportedAt: '2026-12-16T11:30:00.000Z',
            lifts: { open: 5, total: 8 }, trails: { open: 17, total: 61 }, source: { name: 'Ski Vermont' } } });
    });

    it.each([
        { areaId: 'bretton-woods', open: section('<span class="datum">8 of 103 Trails<br> 3 of 8 Lifts</span>'),
            schedule: (hour: number) => section('Reopen 12/19', hour) },
        { areaId: 'killington', open: card('killington', '2026-12-16 08:02:00'),
            schedule: (hour: number) => reopening('2026-12-16 ' + String(hour).padStart(2, '0') + ':02:00') },
    ])('orders dated reopening schedules with the same clock as counts for $areaId', async ({ areaId, open, schedule }) => {
        const publish = publisher(areaId);
        expect((await publish(open)).status).toBe('limited');
        expect((await publish(schedule(7))).status).toBe('limited');
        expect((await publish(schedule(11))).status).toBe('limited');
        expect(await publish(schedule(9))).toMatchObject({ status: 'unknown', reportedAt: '2026-12-16T14:02:00.000Z' });
        expect((await publish(open)).status).toBe('unknown');
    });

    it.each(['Reopen 13/45', 'Plan to Open 2/30', 'Reopen Funday'])('rejects a malformed notice (%s) before it can withdraw a report', async notice => {
        await expect(fixture(section(notice)).read('bretton-woods')).rejects.toThrow();
    });

    it('uses only local dated New Hampshire counts and never treats a schedule as a closure', async () => {
        const row = await fixture(section('<span class="datum">8 of 103 Trails<br> 3 of 8 Lifts</span>')).read('bretton-woods');
        expect(row).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T13:02:00.000Z', lifts: { open: 3, total: 8 } });
        expect(liftService(row, now)).toBeUndefined();
        const schedule = reopening();
        const placeholder = await fixture(schedule).read('killington');
        expect(placeholder.status).toBe('unknown');
        expect(placeholder.reportedAt).toBeUndefined();
        expect(await fixture(section('Reopen 12/19')).read('bretton-woods')).toMatchObject({ status: 'unknown' });
        expect(await fixture(card('killington', undefined, 0)).read('killington')).toMatchObject({ status: 'unknown' });
        await expect(fixture(card('killington', '2026-12-16 14:00:00')).read('killington')).rejects.toThrow();
        await expect(fixture(section('')).read('bretton-woods')).rejects.toThrow();
        await expect(fixture(schedule.replace('Reopen Saturday', 'Service unavailable')).read('killington')).rejects.toThrow();
    });

    it('blocks an old regional opening after a reopening notice until a new dated report arrives', async () => {
        const { store } = memoryStore();
        const areaId = 'killington';
        const schedule = reopening();
        const run = async (html: string, reportedAt: string, time: number) => {
            const { read } = fixture(html);
            vi.setSystemTime(time);
            const regional = { areaId, reportedAt, retrievedAt: new Date(time).toISOString(), status: 'limited' as const,
                source: { name: 'OnTheSnow', url: 'https://example.org/', exportable: false } };
            const result = await publishConditions(store, {
                areas: [{ areaId }], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: () => read(areaId), reportProvider: () => ({ name: 'Ski Vermont', kind: 'association' }),
                regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }], collect: () => Promise.allSettled([regional]) }],
                fetchForecasts: async () => [], now: () => time, warn: () => {},
            });
            return result.reports[0];
        };
        const early = '2026-12-16T11:40:00Z';
        expect((await run(card(areaId), early, now)).status).toBe('limited');
        expect(await run(schedule, early, now + 60_000)).toMatchObject({ source: { name: 'Ski Vermont' }, status: 'unknown' });
        expect((await run(card(areaId), early, now + 120_000)).status).toBe('unknown');
        expect(await run(schedule, '2026-12-16T15:32:00Z', now + 180_000)).toMatchObject({
            source: { name: 'OnTheSnow' }, status: 'limited',
        });
        expect(await run(card(areaId, '2026-12-16 10:34:00'), early, now + 300_000)).toMatchObject({
            source: { name: 'Ski Vermont' }, status: 'limited',
        });
    });

    it('selects a current association report, preserves the fallback and cannot pass the direct resort check', async () => {
        const areaId = 'killington';
        for (const [timestamp, status, expected] of [
            ['2026-12-16 08:00:00', 'limited', 'Ski Vermont'],
            ['2026-12-15 08:00:00', 'limited', 'OnTheSnow'],
            ['2026-12-16 06:00:00', 'temporarily-closed', 'OnTheSnow'],
            ['2026-12-16 08:00:00', 'temporarily-closed', 'Ski Vermont'],
        ] as const) {
            fixture(card(areaId, timestamp));
            const { store } = memoryStore();
            const area = conditionsReportSources('local').areas.find(a => a.areaId === areaId)!;
            const regional = { areaId, status, reportedAt: '2026-12-16T11:40:00Z',
                retrievedAt: new Date(now).toISOString(), source: { name: 'OnTheSnow', url: 'https://example.org/', exportable: false } };
            const { reports, run } = await publishConditions(store, {
                areas: [area], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                fetchReport: row => row.fetch(undefined, () => {}), reportProvider: row => row.provider,
                regionalReports: [{ provider: 'OnTheSnow', areas: [{ areaId }], collect: () => Promise.allSettled([regional]) }],
                fetchForecasts: async () => [], now: () => now, warn: () => {},
            });
            expect(reports[0].source.name).toBe(expected);
            expect(run.resortReportPolls).toEqual({ attempted: 0, accepted: 0 });
            expect(run.byArea[areaId].resort?.provider).toBe(expected);
        }
    });

    it('shares one Colorado feed, validates both identifiers and never promotes a closed group or empty trail counts', async () => {
        const valid = co('303004', 'Aspen Highlands');
        const partial = co('303020', 'Snowmass');
        partial.snow_report.available_green_trails = 3;
        const bad = co('303003', 'Aspen Mountain');
        bad.snow_report.open_black_trails = 5;
        const closed = co('720001', 'Echo Mountain');
        closed.resort.is_open = false;
        const future = co('303021', 'Steamboat');
        future.snow_report.updated = '2026-12-16T16:01:00Z';
        const { read, fetch } = fixture(JSON.stringify({ open_resorts: [valid, partial, bad, future, co('303027', 'Wrong')],
            closed_resorts: [closed] }));
        expect(await read('aspen-highlands')).toMatchObject({ status: 'limited', lifts: { open: 3, total: 7 }, trails: { open: 2, total: 10 } });
        expect((await read('snowmass')).trails).toBeUndefined();
        expect(await read('echo-mountain')).toMatchObject({ status: 'unknown' });
        for (const id of ['aspen-mountain', 'buttermilk', 'steamboat-ski-resort']) await expect(read(id)).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(1);
        await expect(fixture(JSON.stringify({ open_resorts: [valid, valid], closed_resorts: [] })).read('aspen-highlands')).rejects.toThrow();
    });

    it('keeps verified Echo Mountain skiing without inferring totals for an unreported category', async () => {
        const echo = co('720001', 'Echo Mountain');
        const read = (open: string | number, available: number | null = null) => {
            const snow_report = { ...echo.snow_report, open_expert_trails: open, available_expert_trails: available };
            return fixture(JSON.stringify({ open_resorts: [{ ...echo, snow_report }], closed_resorts: [] })).read('echo-mountain');
        };
        const row = await read('');
        expect(row).toMatchObject({ status: 'limited', lifts: { open: 3, total: 7 } });
        expect(row.trails).toBeUndefined();
        await expect(read(2)).rejects.toThrow();
        await expect(read('', -1)).rejects.toThrow();
    });

    function utahReport(main: string, print: string, id = 'deer-valley-resort') {
        const { read, fetch } = fixture(main);
        fetch.mockResolvedValueOnce(new Response(main)).mockResolvedValueOnce(new Response(print));
        return read(id);
    }

    it('accepts a missing base only for an empty Utah TBA bulletin and a matching all-zero row', async () => {
        const tba = 'TBA Opening day to be announced';
        const card = page().replace('1072139403', '1072139260').replace('Deer Valley Resort', 'Eagle Point')
            .replace('Open 8:00 AM - 4:00 PM', tba).replace('24 hours 5”', '24 hours 0”')
            .replace('<div class="snowfall-item">base total 29”</div>', '');
        const row = table(0, 0).replace('Deer Valley Resort', 'Eagle Point').replace(/<td>\d+<\/td>/g, '<td>0</td>');
        const read = (main: string, print = row) => utahReport(main, print, 'eagle-point');
        expect(await read(card)).toMatchObject({ status: 'unknown', reportedAt: '2026-12-16T12:40:21+00:00',
            trails: { open: 0 }, lifts: { open: 0 } });
        await expect(read(card, row.replace('<td>0', '<td>1'))).rejects.toThrow();
        await expect(read(card.replace('0”', '1”'))).rejects.toThrow();
        await expect(read(card.replace('</dl>', '<div class="snowfall-item">base total 3”</div></dl>'))).rejects.toThrow();
        await expect(read(card.replace(tba, 'Open 8:00 AM - 4:00 PM'))).rejects.toThrow();
    });

    it('matches a Utah bulletin to both snow measurements and the named print row before confirming daily skiing', async () => {
        const row = await utahReport(page(), table(5, 12));
        expect(row).toMatchObject({ status: 'limited', lifts: { open: 12 }, trails: { open: 48 } });
        expect(liftService(row, now)).toBeUndefined();
        expect((await utahReport(page(), table(5, 0))).status).toBe('unknown');
        await expect(utahReport(page(), table(4, 12))).rejects.toThrow();
        await expect(utahReport(page('2026-12-16 12:40:21'), table(5, 12))).rejects.toThrow();
        await expect(utahReport(page(), table(5, 12).replace('Runs Open', 'Forecast'))).rejects.toThrow();
    });

    it('keeps the denied Brundage page out of clean and previously initialized collectors', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const brundage = operatorSnowAreas.find(row => row.areaId === 'brundage-mountain-resort')!;
        await expect(fetchOperatorSnowReport(brundage, 'America/Boise', 'https://example.test/report')).rejects.toThrow(/suspended/);
        expect(fetch).not.toHaveBeenCalled();
        for (const scope of ['local', 'hosted', 'release'] as const) {
            const sources = conditionsReportSources(scope);
            expect(sources.areas.some(a => a.areaId === 'brundage-mountain-resort')).toBe(false);
            if (scope === 'local') expect(sources.regionalReports.some(group =>
                group.areas.some(row => row.areaId === 'brundage-mountain-resort'))).toBe(true);
        }
    });
});
