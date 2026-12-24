// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchReportPalReport, mammothReport, reportPalAreas, reportPalReport } from '../../projects/ski-status/scripts/report-pal-source';
import { reportOverview } from '../../projects/ski-status/scripts/conditions-publication';
import { liftService, mergeResortReports, recentLiftEvidence, skiDayStatus, skiDayStatusText, terrainStatusText } from '../../src/features/ski-status/conditions';

const retrievedAt = '2026-11-21T18:00:00.000Z';
const xml = `<report name="Mammoth Mountain" units="USC" updated="2026-11-21T09:59:00-0800">
    <currentConditions><resortLocations>
        <location name="Base" base="33 - 37" snowOverNight="0" snow24Hours="0" snow48Hours="7"
            snow72Hours="12" snow7Days="--" snowSeasonTotal="30" primarySurface="Packed Powder"/>
        <location name="Mid Mountain" base="--" snow48Hours="9" snow7Days="22"/>
        <location name="Summit" base="42" snow24Hours="-3" snow48Hours="11"/>
    </resortLocations></currentConditions>
    <forecast>
        <day name="Today" high="25" low="7" weather="Sunny"/>
        <day name="Sunday" high="--" low="13" weather="Light snow"/>
        <day name="Wednesday" high="30" low="16"/>
        <day name="Tuesday" high="-5" low="-10"/>
        <day name="Wednesday" high="15" low="25" weather="Chance of snow"/>
    </forecast>
    <facilities><areas>
        <area name="Main Lodge">
            <lifts><lift name="Broadway Express 1" type="High-Speed 6 Chair" status="Open"/></lifts>
            <trails><trail name="Main Run" status="Open" difficulty="Difficult" groomed="Yes" snowMaking="No"/></trails>
        </area>
        <area name="Canyon Lodge">
            <lifts><lift name="Canyon Express" status="On Hold"/></lifts>
            <trails><trail name="Main Run" status="Closed" groomed="No" snowMaking="Yes"/></trails>
        </area>
        <area name="Eagle Lodge"><lifts/><trails/></area>
        <area name="MTB - Mammoth Mountain">
            <lifts><lift name="Bike Park Shuttle" status="Open"/></lifts>
            <trails><trail name="Bike Trail" status="Open"/></trails>
        </area>
    </areas></facilities>
</report>`;

describe('Report Pal operations and observation dates', () => {
    const area = {
        areaId: 'big-sky-resort', feedId: 162, feedName: 'Big Sky', units: 'USC', clock: 'inventory',
        groups: ['Public lifts', { name: 'Public trails', only: 'trail' }],
        snowLocation: 'Mountain station', snowClock: 'location',
    } as const;
    const reportUrl = 'https://www.bigskyresort.com/current-conditions';
    const epoch = (day: number) => Date.UTC(2026, 10, day, 15) / 1000;
    const input = `<report name="Big Sky" units="USC" updated="${epoch(21)}" liftsUpdated="${epoch(21)}" trailsUpdated="${epoch(20)}">
        <operations resortStatus="Open"/>
        <currentConditions><resortLocations>
            <location name="Mountain station" snowUpdateTime="2026-11-21T08:00:00" base="22" snow24Hours="0"/>
        </resortLocations></currentConditions>
        <facilities><areas>
            <area name="Public lifts"><lifts><lift name="Chair" status="Open"/></lifts><trails/></area>
            <area name="Public trails"><trails><trail name="Run 1" status="Open"/><trail name="Run 2" status=""/></trails></area>
            <area name="Nordic"><trails><trail name="Nordic Loop" status="Open"/></trails></area>
        </areas></facilities>
    </report>`;

    const today = input.replace(String(epoch(20)), String(epoch(21)));
    const parse = (text: string, time = retrievedAt) => reportPalReport(text, time, area, 'America/Denver', reportUrl);

    it('separates scheduled lifts and holds from skiing, including legacy snapshots', () => {
        const report = parse(today.replace('status="Open"', 'status="Scheduled"'));
        const now = Date.parse(retrievedAt);
        expect(report.status).toBe('unknown');
        expect(skiDayStatus({ ...report, status: 'limited' }, now)).toBe('unknown');
        // An independently verified daily bulletin can outlast lift hours.
        expect(skiDayStatus({ ...report, status: 'limited', terrain: undefined }, now)).toBe('limited');
        expect(liftService(report, now)).toMatchObject({ open: 0, scheduled: 1, held: 0 });
        expect(liftService(report, now)?.recentOpen).toBeUndefined();
        expect(skiDayStatusText('unknown', report, now)).toContain('scheduled');
        expect(liftService(report, now + 86_400_000)).toBeUndefined();
        const hold = parse(today.replace('status="Open"', 'status="On Hold"'));
        expect(liftService(hold, now)).toMatchObject({ open: 0, scheduled: 0, held: 1 });
        expect(hold.status).toBe('unknown');
        expect(liftService({ ...hold, reportedAt: undefined, terrain: undefined }, now)).toBeUndefined();
    });

    it('expires named lift updates separately from skiing today without verifying self-counted totals', () => {
        const time = '2026-11-21T15:05:00Z';
        const row = parse(today, time);
        expect(liftService(row, Date.parse(time))?.recentOpen).toBeUndefined();
        expect(recentLiftEvidence(row, Date.parse(time))?.open).toBe(1);
        expect(recentLiftEvidence(row, Date.parse(retrievedAt))).toBeUndefined();
        expect(skiDayStatus(row, Date.parse(retrievedAt))).toBe('limited');
    });

    it('does not equate one chair and run across four Loon groups with full resort service', () => {
        const loon = reportPalAreas.find(area => area.areaId === 'loon-mountain-resort')!;
        const time = '2026-12-15T17:55:00Z';
        const groups = loon.groups.map((name, i) => '<area name="' + name + '">' + (i ? '<lifts/><trails/>' :
            '<lifts><lift name="Chair" status="Open"/></lifts><trails><trail name="Run" status="Open"/></trails>') + '</area>').join('');
        const page = `<report name="Loon Mountain" units="USC" updated="${time}" liftsUpdated="${time}" trailsUpdated="${time}">
            <operations resortStatus="Open"/><facilities><areas>${groups}</areas></facilities></report>`;
        const row = reportPalReport(page, time, loon, 'America/New_York', 'https://example.org/loon');
        const now = Date.parse(time);
        expect(row.status).toBe('limited');
        expect(skiDayStatus({ ...row, status: 'open' }, now)).toBe('limited');
        expect(liftService(row, now)?.recentOpen).toBeUndefined();
        expect(recentLiftEvidence(row, now)).toMatchObject({ count: 1, open: 1 });
    });

    it('qualifies old and untimed lift rows even when the ski day is still current', () => {
        const row = parse(today);
        const chair = row.terrain!.items[0];
        const at = (time: string) => Date.parse('2026-11-21T' + time + 'Z');
        const live = { ...row, retrievedAt: '2026-11-21T15:00:00Z' };
        expect(terrainStatusText(chair, live, at('16:00:00'))).toBe('Open');
        expect(terrainStatusText(chair, live, at('16:00:01'))).toBe('Open (record stale)');
        expect(terrainStatusText({ ...chair, updatedAt: undefined }, live, at('15:00:00'))).toBe('Open (age unknown)');
        expect(terrainStatusText(row.terrain!.items[1], live, at('18:00:00'))).toBe('Open');
    });

    it('requires a full lift inventory that agrees with the published counts for a current service total', () => {
        const time = '2026-11-21T15:05:00Z';
        const row = parse(today, time);
        for (const lifts of [{ open: 8, total: 10 }, { open: 0, total: 1 }, undefined]) {
            const service = liftService({ ...row, lifts }, Date.parse(time));
            expect(service?.open).toBe(1);
            expect(service?.recentOpen).toBeUndefined();
        }
    });

    it.each(['Open', 'Closed'])('preserves a newer %s chair when the trail clock advances and the lift clock regresses', state => {
        const bulletin = (liftHour: number, trailHour: number, chair: string, minute: number) =>
            parse(today.replace('liftsUpdated="' + epoch(21), 'liftsUpdated="' + (epoch(21) + (liftHour - 15) * 3600))
                .replace('trailsUpdated="' + epoch(21), 'trailsUpdated="' + (epoch(21) + (trailHour - 15) * 3600))
                .replace('status="Open"', 'status="' + chair + '"'), '2026-11-21T15:' + String(minute).padStart(2, '0') + ':00Z');
        const first = bulletin(15, 13, state, 5);
        const second = bulletin(14, 14, state === 'Open' ? 'Closed' : 'Open', 10);
        const now = Date.parse(second.retrievedAt);
        for (const [a, b] of [[first, second], [second, first]]) {
            const merged = mergeResortReports(a, b, now);
            expect(merged.terrain?.items.map(item => item.updatedAt)).toEqual([
                '2026-11-21T15:00:00.000Z', '2026-11-21T14:00:00.000Z', '2026-11-21T14:00:00.000Z',
            ]);
            expect(merged.lifts).toEqual({ open: state === 'Open' ? 1 : 0, total: 1 });
            expect(skiDayStatus(merged, now)).toBe(state === 'Open' ? 'limited' : 'unknown');
            expect(liftService(merged, now)?.recentOpen).toBeUndefined();
        }
    });

    it('does not recount trails from a delayed lift-only overview', () => {
        const current = parse(today);
        const later = '2026-11-21T18:30:00Z';
        const [overview] = reportOverview({ version: 1, generatedAt: later, reports: [parse(input, later)] }).reports;
        for (const [first, second] of [[current, overview], [overview, current]]) {
            const merged = mergeResortReports(first, second, Date.parse(later));
            expect(merged.trails).toEqual(current.trails);
            expect(skiDayStatus(merged, Date.parse(later))).toBe('limited');
        }
    });

    it('withdraws a conflicting count with the same inventory clock, in either merge order', () => {
        const original = parse(today);
        const later = '2026-11-21T18:30:00Z';
        const correction = parse(today.replace('status="Open"', 'status="Closed"'), later);
        for (const [first, second] of [[original, correction], [correction, original]]) {
            expect(mergeResortReports(first, second, Date.parse(later))).toBe(correction);
        }
        expect(mergeResortReports(original, correction, Date.parse(retrievedAt))).toBe(original);
        expect(mergeResortReports(original, { ...correction, lifts: undefined }, Date.parse(later))).toBe(original);
    });

    it('requires explicit closure and consistent counts, and excludes Nordic-only terrain', () => {
        const zero = today.replaceAll('status="Open"', 'status="Closed"').replace('status=""', 'status="Closed"');
        expect(parse(zero).status).toBe('unknown');
        expect(parse(zero.replace('resortStatus="Open"', 'resortStatus="Closed"')).status).toBe('temporarily-closed');
        expect(parse(today.replace('resortStatus="Open"', 'resortStatus="Closed"')).status).toBe('unknown');
    });

    it('uses the older inventory timestamp for status and keeps snow linked to its own measurement day', () => {
        const report = reportPalReport(input, retrievedAt, area, 'America/Denver', reportUrl);
        expect(report).toMatchObject({
            reportedOn: '2026-11-20', reportedAt: '2026-11-20T15:00:00.000Z',
            status: 'limited', snowReportedOn: '2026-11-21', baseCm: 55.88, snowfallCm: 0,
            lifts: { open: 1, total: 1 }, trails: { total: 2 }, source: { exportable: false },
        });
        expect(report.trails?.open).toBeUndefined();
        expect(report.terrain?.items.map(({ name, updatedAt }) => [name, updatedAt])).toEqual([
            ['Chair', '2026-11-21T15:00:00.000Z'], ['Run 1', '2026-11-20T15:00:00.000Z'], ['Run 2', '2026-11-20T15:00:00.000Z'],
        ]);
        expect(skiDayStatus(report, Date.parse(retrievedAt))).toBe('unknown');
    });

    it('omits snow with no verified report day and rejects a missing inventory clock', () => {
        const undatedSnow = input.replace(' snowUpdateTime="2026-11-21T08:00:00"', '');
        const report = reportPalReport(undatedSnow, retrievedAt, area, 'America/Denver', reportUrl);
        expect(report.baseCm).toBeUndefined();
        expect(report.snowByLocation).toBeUndefined();
        expect(() => reportPalReport(input.replace(` trailsUpdated="${epoch(20)}"`, ''),
            retrievedAt, area, 'America/Denver', reportUrl)).toThrow();
    });

    it('ignores an excluded lift inventory even when the provider supplies it', () => {
        const source = input.replace('<area name="Public trails"><trails>', '<area name="Public trails">'
            + '<lifts><lift name="Service lift" status="Open"/></lifts><trails>');
        const report = reportPalReport(source, retrievedAt, area, 'America/Denver', reportUrl);
        expect(report.lifts).toEqual({ open: 1, total: 1 });
        expect(report.terrain?.items.map(item => item.name)).not.toContain('Service lift');
    });

    it('preserves each location clock and rejects a future local observation', () => {
        const source = input.replace('</resortLocations>',
            '<location name="Summit" snowUpdateTime="2026-11-21T09:00:00-07:00" base="41"/>'
            + '<location name="Future" snowUpdateTime="2026-11-21T23:00:00" base="77"/></resortLocations>');
        const report = reportPalReport(source, retrievedAt, area, 'America/Denver', reportUrl);
        expect(report.snowReportedAt).toBe('2026-11-21T15:00:00.000Z');
        expect(report.snowByLocation).toMatchObject([
            { location: 'Mountain station', observedAt: '2026-11-21T15:00:00.000Z' },
            { location: 'Summit', observedAt: '2026-11-21T16:00:00.000Z' },
        ]);
    });

    it('keeps dated snow when the feed generation crosses midnight', () => {
        const generated = Date.parse('2026-11-22T07:10:00Z') / 1000;
        const nextDay = input.replace(`updated="${epoch(21)}"`, `updated="${generated}"`);
        const report = reportPalReport(nextDay, '2026-11-22T07:11:00Z', area, 'America/Denver', reportUrl);
        expect(report).toMatchObject({
            reportedOn: '2026-11-20', snowReportedOn: '2026-11-21',
            snowReportedAt: '2026-11-21T15:00:00.000Z', baseCm: 55.88, snowfallCm: 0,
        });
        expect(report.snowByLocation?.[0]).toMatchObject({
            location: 'Mountain station', observedAt: '2026-11-21T15:00:00.000Z',
        });
    });
});

describe('Mammoth Mountain operations', () => {
    const legacyOperations = () => ({ ...mammothReport(xml, retrievedAt), status: 'limited' as const,
        feedUpdatedAt: undefined, reportedAt: '2026-11-21T09:59:00-08:00', reportedOn: '2026-11-21' });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('keeps Mammoth terrain unverified when only the feed clock advances', () => {
        const prior = mammothReport(xml, retrievedAt);
        const later = '2026-11-22T18:00:00Z';
        const sameTerrain = mammothReport(xml.replace('2026-11-21T09:59', '2026-11-22T09:59'), later);
        expect(skiDayStatus(sameTerrain, Date.parse(later))).toBe('unknown');
        expect(sameTerrain.reportedAt).toBeUndefined();
        expect(sameTerrain.terrain?.items).toEqual(prior.terrain?.items);
        expect(mergeResortReports(prior, sameTerrain, Date.parse(later))).toBe(sameTerrain);
        expect(mergeResortReports(legacyOperations(), sameTerrain, Date.parse(later))).toBe(sameTerrain);
    });

    it('derives alpine counts from the lodge inventories and keeps the published item metadata', () => {
        const report = mammothReport(xml, retrievedAt);
        expect(report).toMatchObject({
            areaId: 'mammoth-mountain', status: 'unknown', feedUpdatedAt: '2026-11-21T09:59:00-08:00',
            lifts: { open: 1, total: 2 }, trails: { open: 1, total: 2 }, source: { exportable: false },
        });
        expect(report.terrain?.items).toMatchObject([
            { name: 'Broadway Express 1', kind: 'lift', status: 'open', area: 'Main Lodge', liftType: 'High-Speed 6 Chair' },
            { name: 'Main Run', kind: 'trail', status: 'open', area: 'Main Lodge', difficulty: 'Difficult', groomed: true, snowmaking: false },
            { name: 'Canyon Express', kind: 'lift', status: 'on-hold', area: 'Canyon Lodge' },
            { name: 'Main Run', kind: 'trail', status: 'closed', area: 'Canyon Lodge', groomed: false, snowmaking: true },
        ]);
        expect(report.terrain?.items[1].id).not.toBe(report.terrain?.items[3].id);
        expect(report.terrain?.items[1].updatedAt).toBeUndefined();
        expect(report.hours).toBeUndefined();
        expect(report.temperature).toBeUndefined();
        expect(report.acres).toBeUndefined();
    });

    it('preserves separate snow locations and periods, including a reported zero', () => {
        const report = mammothReport(xml, retrievedAt);
        expect(report).toMatchObject({ baseCm: [83.82, 93.98], snowfallCm: 0, snowfallHours: 24, snowLocation: 'Base' });
        expect(report.snowByLocation).toEqual([
            { location: 'Base', baseCm: [83.82, 93.98], overnightCm: 0, snow24HoursCm: 0, snow48HoursCm: 17.78,
                snow72HoursCm: 30.48, seasonTotalCm: 76.2, surface: 'Packed Powder' },
            { location: 'Mid Mountain', snow48HoursCm: 22.86, snow7DaysCm: 55.88 },
            { location: 'Summit', baseCm: 106.68, snow48HoursCm: 27.94 },
        ]);
        expect(report.snowReportedOn).toBeUndefined();
    });

    it('does not date an operator forecast from the feed clock', () => {
        expect(mammothReport(xml, retrievedAt).forecastDays).toBeUndefined();
    });

    it('ends the ski day at local midnight and keeps a newer same-source report with no confirmed opening', () => {
        const report = legacyOperations();
        const midnight = Date.parse('2026-11-22T08:00:00Z');
        expect(skiDayStatus(report, midnight - 1, 'America/Los_Angeles')).toBe('limited');
        expect(skiDayStatus(report, midnight, 'America/Los_Angeles')).toBe('unknown');
        expect(terrainStatusText(report.terrain!.items[0], report, midnight)).toBe('Open (stale)');

        const closed = mammothReport(xml.replace('09:59:00', '15:59:00').replace('Chair" status="Open"', 'Chair" status="Closed"'),
            '2026-11-22T00:00:00Z');
        expect(closed).toMatchObject({ status: 'unknown', lifts: { open: 0, total: 2 }, trails: { open: 1, total: 2 } });
        const retrieval = Date.parse(closed.retrievedAt);
        expect(mergeResortReports(report, closed, retrieval - 1)).toBe(report);
        expect(mergeResortReports(report, closed, retrieval)).toBe(closed);
    });

    it('keeps a current report when a newer same-source status has already expired', () => {
        const current = legacyOperations();
        const expired = { ...current, status: 'unknown' as const, reportedAt: '2026-11-21T18:10:00Z',
            retrievedAt: '2026-11-21T18:15:00Z', validThrough: '2026-11-21T18:20:00Z' };
        const now = Date.parse('2026-11-21T18:30:00Z');
        expect(mergeResortReports(current, expired, now)).toBe(current);
        expect(mergeResortReports(expired, current, now)).toBe(current);
    });

    it('keeps the total and named inventory when the open count is unverified', () => {
        const report = mammothReport(xml.replace('status="On Hold"', 'status="Not reported"'), retrievedAt);
        expect(report).toMatchObject({ status: 'unknown', lifts: { total: 2 }, trails: { open: 1, total: 2 } });
        expect(report.lifts?.open).toBeUndefined();
        expect(report.terrain?.items[2].status).toBe('unknown');
    });

    it.each([
        ['another resort', xml.replace('name="Mammoth Mountain"', 'name="Other resort"')],
        ['unexpected units', xml.replace('units="USC"', 'units="metric"')],
        ['a future report time', xml.replace('09:59', '10:01')],
        ['a missing lodge', xml.replace('Eagle Lodge', 'Other lodge')],
        ['a missing inventory', xml.replace('<lifts/><trails/>', '<trails/>')],
        ['duplicate items within a lodge', xml.replace('</lifts>', '<lift name="Broadway Express 1" status="Closed"/></lifts>')],
        ['a document type', '<!DOCTYPE report>' + xml],
    ])('rejects %s', (_, source) => {
        expect(() => mammothReport(source, retrievedAt)).toThrow();
    });

    it('uses the documented syndication CDN without following redirects', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(retrievedAt));
        const fetch = vi.fn(async () => new Response(xml));
        vi.stubGlobal('fetch', fetch);
        await expect(fetchReportPalReport(reportPalAreas[0], 'America/Los_Angeles', 'https://www.mammothmountain.com/on-the-mountain/mountain-report')).resolves.toMatchObject({ areaId: 'mammoth-mountain', retrievedAt, status: 'unknown' });
        expect(fetch).toHaveBeenCalledWith('https://reportpal-cdn.resorts-interactive.com/mtnxml/525',
            expect.objectContaining({ redirect: 'error' }));
    });
});
