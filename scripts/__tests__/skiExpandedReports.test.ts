// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { fetchFernieReport, fernieLifts } from '../../projects/ski-status/scripts/fernie-source';
import { bachelorReport } from '../../projects/ski-status/scripts/bachelor-source';
import { chamonixAreas, chamonixReport } from '../../projects/ski-status/scripts/chamonix-source';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { coverageSample } from '../../projects/ski-status/scripts/collection-run';
import { collectorState, selectWork } from '../../projects/ski-status/scripts/collection-schedule';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { formatOperatingStatus } from '../../projects/ski-status/scripts/operating-status';
import { operatorSnowAreas, parseOperatorSnowReport } from '../../projects/ski-status/scripts/operator-snow-source';
import { liftService, recentLiftEvidence, mergeResortReports, reportSnapshotSchema, skiDayStatus } from '../../src/features/ski-status/conditions';
import { memoryStore } from './skiCollectorFixtures';

const retrievedAt = '2026-12-16T15:56:00Z';
const url = 'https://example.com/conditions';
const greatGlen = 'great-glen-trails-outdoor-center';
const garnet = 'garnet-hill-xc';

function operator(areaId: string, html: string, at = retrievedAt) {
    const target = operatorSnowAreas.find(row => row.areaId === areaId)!;
    return parseOperatorSnowReport(html, target, areaId === 'verbier' ? 'Europe/Zurich' : 'America/New_York', url, at);
}

function bachelor(bulletin: string) {
    return "Mt. Bachelor's most recent snow report\nReport title: Snow Report 2026-12-16 07:30:00\n" +
        'Published Date: 2026-12-16 07:30:00\nWritten Report Information:\n' + bulletin;
}

function sectorPage(liftType = 'CHAIRLIFT', trailType = 'DOWNHILL_SKIING', operating = true, name?: string) {
    const keys = [
        { sectors: '$1', availability: '$2', generatedAt: '2026-12-16T09:05:00' },
        { type: 'SectorsQuery', sector: '$3' }, { openingStatus: 'OPEN' },
        { id: '984', lifts: '$4', trails: '$5' }, ['$6'], ['$7'],
        { type: 'SKI_LIFT', id: 'chair', name, liftType, operating, openingStatus: 'OPEN', lastModified: '2026-12-16T08:55:00+01:00' },
        { type: 'TRAIL', id: 'run', trailType, operating: true, countInTotals: true, openingStatus: 'OPEN',
            lastModified: '2026-12-16T08:45:00+01:00' },
    ];
    const lines = keys.map((data, index) => index + ':' + JSON.stringify(data)).join('\n') + '\n';
    return [lines.slice(0, 25), lines.slice(25)].map(chunk =>
        '<script>self.__next_f.push(' + JSON.stringify([1, chunk]) + ')</script>').join('');
}

function panel(name: string, kind: string, status = 'ouvert', time = '09:00') {
    return `<button aria-controls="${kind}"><h2 class="facility-item__title">${name}</h2></button>
        <section id="${kind}"><span class="text-grey text-end small">Mise à jour 16.12.2026 ${time}</span>
        <section class="facility-item"><div class="facility-item__subtitle">${kind}</div>
        <span class="facility-item__status-text">${status}</span></section></section>`;
}

function snowbowl(lift: string, run: string, name = 'Run') {
    return `<div class="hero"><h4 class="updated">UPDATED: December 16, 2026 at 9:40 am</h4></div>
        <table><thead><tr><th>Lift</th><th>Status / Hours</th></tr></thead>
        <tbody><tr><td>GRIZZLY Double Chair</td><td>${lift}</td></tr></tbody></table>
        <table><thead><tr><th>Run</th><th>Status</th><th>Condition</th><th>Comments</th></tr></thead>
        <tbody><tr><td>${name}</td><td>${run}</td><td>-</td><td>-</td></tr></tbody></table>`;
}

function readSnowbowl(html: string) {
    const area = operatorSnowAreas.find(row => row.areaId === 'montana-snowbowl')!;
    return parseOperatorSnowReport(html, area, 'America/Denver', url, '2026-12-16T17:00:00Z');
}

function glen(percent = 50, tracked = 7.5, skate = 10) {
    return `<div><h1>SNOW REPORT</h1></div><div><p>December 16, 2026</p></div>
        <table><tr><td><h3>TRAILS STATUS</h3></td><td>Total Open ${percent}%</td>
        <td>Tracked ${tracked} km</td><td>Skate ${skate} km</td><td>Grooming (24 hrs) Yes</td></tr></table>`;
}

function hill(open = 0, trails = 0, ...notes: string[]) {
    const rows = ['Updated 12/16/26', `${open} KM Total KM Open`, `${open} KM Classic KM Open`,
        `KM Skating Open ${open}`, `Trails Open ${trails}`];
    return '<h1>Current Garnet Hill Ski Conditions</h1><div class="conditionswrap">' +
        rows.map(row => '<p class="conditionstext">' + row + '</p>').join('') + '</div>' +
        (notes.length ? '<div>' + notes.map(note => '<p>' + note + '</p>').join('') + '</div>' : '');
}

describe('operator-specific downhill evidence', () => {
    it('requires a matching dated alpine bulletin at Mt. Bachelor', () => {
        const open = bachelor('Mt. Bachelor is open for downhill skiing today.');
        expect(bachelorReport(open, retrievedAt)).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T15:30:00.000Z' });
        expect(bachelorReport(bachelor('The mountain is closed for the day.'), retrievedAt).status).toBe('temporarily-closed');
        for (const line of ['The Nordic center is open today.', 'Alpine skiing is scheduled to open tomorrow.',
            'Alpine skiing is open today. Operations are suspended.', '“Downhill skiing is open.”', 'Only the school lift is open.']) {
            expect(bachelorReport(bachelor(line), retrievedAt).status).toBe('unknown');
        }
        expect(() => bachelorReport(open.replace('07:30', '06:30'), retrievedAt)).toThrow(/date/);
        expect(() => bachelorReport(open, '2026-12-16T15:00:00Z')).toThrow();
    });

    it('resolves only the specified Chamonix sector and dates both parts of the confirmation', () => {
        const parse = (html: string) => chamonixReport(html, chamonixAreas[0], url, retrievedAt);
        const row = parse(sectorPage());
        expect(row).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T07:45:00.000Z' });
        expect(row.lifts).toBeUndefined();
        for (const page of [sectorPage('GONDOLA'), sectorPage('CHAIRLIFT', 'HIKING'), sectorPage('CHAIRLIFT', undefined, false),
            sectorPage().replace('2026-12-16T08:55', '2026-12-15T08:55'), sectorPage().replace('OPEN', 'CLOSED')]) {
            expect(parse(page).status).toBe('unknown');
        }
        expect(() => chamonixReport(sectorPage(), chamonixAreas[1], url, retrievedAt)).toThrow(/wrong resort/);
        expect(() => parse(sectorPage() + sectorPage())).toThrow(/ambiguous/);
        expect(() => parse(sectorPage().replace('08:55:', '19:55:'))).toThrow(/Future/);
        expect(() => parse('<script>alert(1)</script>')).toThrow(/missing/);
    });

    it('orders a Chamonix reopening by the new chair update without advancing the earlier run time', () => {
        const sector = sectorPage('CHAIRLIFT', 'DOWNHILL_SKIING', true, 'Autannes');
        const parse = (html: string, time: string) => chamonixReport(html, chamonixAreas[0], url, '2026-12-16T' + time + ':00Z');
        const closed = parse(sectorPage('CHAIRLIFT', 'DOWNHILL_SKIING', false, 'Autannes'), '08:00');
        const reopened = parse(sector.replace('08:55:', '09:10:'), '08:15');
        expect(closed.status).toBe('unknown');
        expect(reopened.status).toBe('limited');
        const delayed = { ...closed, retrievedAt: '2026-12-16T08:20:00Z' };
        const now = Date.parse(delayed.retrievedAt);
        const merged = mergeResortReports(closed, reopened, now);
        expect(merged).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T07:45:00.000Z' });
        expect(mergeResortReports(merged, delayed, now).status).toBe('limited');
        expect(skiDayStatus(merged, now)).toBe('limited');
    });

    it('keeps Chamonix lift clocks separate from the daily confirmation and excludes uncertain service', () => {
        const named = sectorPage(undefined, undefined, true, 'Autannes');
        const check = (page: string) => chamonixReport(page, chamonixAreas[0], url, '2026-12-16T08:00:00Z');
        const at = Date.parse('2026-12-16T08:00:00Z');
        const row = check(named);
        expect(row.terrain?.items).toMatchObject([{ name: 'Autannes', area: 'Domaine de Balme', kind: 'lift', status: 'open' }]);
        expect(recentLiftEvidence(row, at)).toMatchObject({ count: 1, latest: '2026-12-16T07:55:00.000Z' });
        expect(recentLiftEvidence(row, at + 56 * 60_000)).toBeUndefined();
        expect(liftService(row, at)?.recentOpen).toBeUndefined();
        expect(recentLiftEvidence(check(named.replace('true', 'false')), at)).toBeUndefined();
        expect(formatOperatingStatus([row], new Date(at).toISOString(), {})).toContain('1 lift updated');
    });

    it('accepts only the mapped Les Houches sector and keeps its scoped lift inventory', () => {
        const area = chamonixAreas.find(row => row.areaId === 'les-houches')!;
        const sample = sectorPage('CHAIRLIFT', 'DOWNHILL_SKIING', true, 'Bellevue').replace('984', '81');
        const row = chamonixReport(sample, area, url, retrievedAt);
        expect(row.terrain?.items[0]).toMatchObject({ name: 'Bellevue', area: 'Les Houches' });
        expect(() => chamonixReport(sectorPage(), area, url, retrievedAt)).toThrow(/wrong resort/);
    });

    it('reads the Fernie inventory on its own clock and treats automatic operating hours as scheduled', async () => {
        const keys = ['TimberBowl', 'WhitePass', 'PolarPeak', 'DeerTriple', 'GreatBear', 'ElkQuad', 'Boomerang',
            'HaulBack', 'MightyMoose', 'MiniMoose'];
        const sample = { ...Object.fromEntries(keys.map(key => ['liftStatus' + key, 'Closed'])),
            liftStatusTimberBowl: 'Open', liftStatusWhitePass: 'OpenCloseAuto', liftStatusPolarPeak: 'On Hold',
            resortName: 'Fernie Alpine Resort', formNameEditor: 'liftFormReport', saveDate: 'Wed Dec 16 2026 09:44:17 GMT-0600' };
        const zone = 'America/Edmonton';
        const items = fernieLifts(sample, retrievedAt, zone).items;
        expect(items).toHaveLength(10);
        expect(items.slice(0, 3).map(row => row.status)).toEqual(['open', 'scheduled', 'on-hold']);
        expect(() => fernieLifts({ ...sample, resortName: 'Another resort' }, retrievedAt, zone)).toThrow();
        expect(() => fernieLifts({ ...sample, liftStatusDeerTriple: undefined }, retrievedAt, zone)).toThrow();
        expect(() => fernieLifts(sample, '2026-12-16T15:35:00Z', zone)).toThrow(/Future/);
        vi.useFakeTimers({ now: Date.parse(retrievedAt), toFake: ['Date'] });
        try {
            vi.stubGlobal('fetch', vi.fn(async (input: URL) => String(input).endsWith('/liftReport.json')
                ? Response.json(sample) : new Response('', { status: 404 })));
            const record = vi.fn();
            const row = await fetchFernieReport(zone, url, undefined, record);
            expect(record).toHaveBeenCalledWith({ summary: { poll: 'rejected', failure: 'HTTP 404' }, terrain: { poll: 'accepted' } });
            expect(row.status).toBe('unknown');
            expect(row.reportedAt).toBeUndefined();
            expect(recentLiftEvidence(row, Date.now())).toMatchObject({ count: 10, open: 1, scheduled: 1, held: 1 });
            expect(liftService(row, Date.now())?.recentOpen).toBeUndefined();
            expect(recentLiftEvidence(row, Date.now() + 3_600_000)).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
            vi.useRealTimers();
        }
    });

    it('rejects a Chamonix page for a different sector through the configured report source', async () => {
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sectorPage()));
        try {
            const target = conditionsReportSources('hosted').areas.find(row => row.areaId === 'grands-montets')!;
            await expect(target.fetch(undefined, vi.fn())).rejects.toThrow(/wrong resort/i);
            expect(fetch).toHaveBeenCalledOnce();
        } finally {
            fetch.mockRestore();
        }
    });

    it('rejects an incomplete or misidentified Snowbowl inventory', () => {
        const page = snowbowl('Open', 'Open');
        expect(() => readSnowbowl(page.replace('<th>Run</th>', '<th>Activity</th>'))).toThrow(/Missing Snowbowl inventory/);
        expect(() => readSnowbowl(page.replace('GRIZZLY Double Chair', ' '))).toThrow(/Invalid Snowbowl lift/);
        expect(() => readSnowbowl(page.replace('GRIZZLY Double Chair', 'Other Chair'))).toThrow(/Wrong Snowbowl lift inventory/);
    });

    it('reads the Snowbowl status column even when a row starts with a header cell', () => {
        const page = snowbowl('Open', 'Closed').replace('<td>Run</td>', '<th scope="row">Run</th>');
        const misleading = page.replace('<td>-</td>', '<td>Open</td>');
        expect(readSnowbowl(misleading).status).toBe('unknown');
        expect(readSnowbowl(page.replace('Closed', 'Open')).status).toBe('limited');
    });

    it('requires explicit Montana lift and trail service and never treats all closed lifts as a closure', () => {
        const read = (...args: Parameters<typeof snowbowl>) => readSnowbowl(snowbowl(...args));
        expect(read('Open', 'Open').status).toBe('limited');
        expect(read('Closed', 'Closed').status).toBe('unknown');
        expect(read('Open', 'Closed').status).toBe('unknown');
        expect(read('Open', 'Open', '  ').status).toBe('unknown');
        expect(read('Inspecting', 'Open').terrain?.items[0].status).toBe('unknown');
        const scheduled = read('9:30 am - 4 pm', 'Open');
        expect(scheduled.terrain?.items[0].status).toBe('scheduled');
        expect(scheduled.status).toBe('unknown');
        expect(liftService(scheduled, Date.parse('2026-12-16T17:00:00Z'))?.recentOpen).toBeUndefined();
    });

    it('keeps dated Swiss sector lifts separate from resort totals and excludes village transport', () => {
        const runs = panel('Pistes Verbier', 'Piste');
        const page = (name: string, status = 'ouvert') => panel('Installations Verbier', 'Télésiège', status)
            .replace('<div class="facility-item__subtitle">', '<h3 class="facility-item__title">' + name + '</h3><div class="facility-item__subtitle">') + runs;
        const parse = (html: string) => operator('verbier', html, '2026-12-16T08:05:00Z');
        const at = Date.parse('2026-12-16T08:10:00Z');
        const row = parse(page('Attelas'));
        expect(row.terrain?.items).toMatchObject([{ name: 'Attelas', status: 'open', area: 'Verbier', updatedAt: row.reportedAt }]);
        expect(liftService(row, at)?.recentOpen).toBeUndefined();
        expect(recentLiftEvidence(row, at)?.count).toBe(1);
        expect(recentLiftEvidence(parse(page('Attelas', 'en préparation')), at)).toBeUndefined();
        expect(parse(page('Le Châble-Verbier')).terrain).toBeUndefined();
        expect(parse(page('Le Châble-Verbier')).status).toBe('unknown');
        expect(parse(page('Attelas', 'fermé')).terrain?.items[0].status).toBe('closed');
        expect(parse(page('')).terrain).toBeUndefined();
    });

    it('shares the 4 Vallées page and isolates a missing sector without a second request', async () => {
        const html = panel('Installations La Tzoumaz', 'Télésiège') + panel('Pistes La Tzoumaz', 'Piste');
        const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(html));
        vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(retrievedAt) });
        try {
            const { areas } = conditionsReportSources('hosted');
            const sectors = areas.filter(row => row.provider.name === '4 Vallées');
            const result = await Promise.allSettled(sectors.map(row => row.fetch(undefined, () => {})));
            expect(fetch).toHaveBeenCalledTimes(1);
            expect(result).toMatchObject([{ status: 'rejected' }, { status: 'fulfilled', value: { areaId: 'la-tzoumaz', status: 'limited' } }]);
        } finally {
            fetch.mockRestore();
            vi.useRealTimers();
        }
    });

    it('does not transfer village transport, other sectors or mismatched updates to Verbier', () => {
        const lifts = panel('Installations Verbier', 'Télésiège');
        const runs = panel('Pistes Verbier', 'Piste');
        expect(operator('verbier', lifts + runs)).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T08:00:00.000Z' });
        expect(operator('verbier', panel('Installations Verbier', 'Télécabine') + runs).status).toBe('unknown');
        expect(operator('verbier', lifts + panel('Pistes Verbier', 'Piste de luge')).status).toBe('unknown');
        expect(operator('verbier', lifts + panel('Pistes Verbier', 'Rouge')).status).toBe('limited');
        expect(operator('verbier', lifts.normalize('NFD') + panel('Pistes Verbier', 'Piste bleue')).status).toBe('limited');
        const ambiguous = runs.replace('>Piste</div>', '>Piste</div><div class="facility-item__subtitle">Luge</div>');
        expect(operator('verbier', lifts + ambiguous).status).toBe('unknown');
        expect(operator('verbier', lifts + panel('Pistes Verbier', 'Piste', 'fermé') + panel('Pistes Val', 'Piste 2')).status).toBe('unknown');
        expect(() => operator('verbier', lifts + runs.replace('09:00', '10:00'))).toThrow(/Inconsistent/);
        expect(() => operator('verbier', lifts + runs + runs)).toThrow(/sector/);
        expect(() => operator('verbier', lifts + runs.replace('09:00', '24:60'))).toThrow(/report time/);
        expect(() => operator('verbier', lifts + runs.replace('ouvert', ''))).toThrow(/facility state/);
        expect(() => operator('verbier', lifts + runs.replace('class="facility-item"', 'class="notice"'))).toThrow(/facilities/);
    });
});

describe('Nordic evidence', () => {
    const update = (title: string, percent: number, km: number, clock = '') =>
        glen(percent, km, 0).replace('December 16, 2026', title + ' Update: December 16th, 2026' + clock);

    it('rejects conflicting periods, invalid ordinals and future afternoon bulletins', () => {
        const time = '2026-12-16T21:00:00Z';
        expect(() => operator(greatGlen, update('Afternoon', 75, 7, ' (9 am)'), time)).toThrow();
        expect(() => operator(greatGlen, update('Morning', 75, 7, ' (1 pm)'), time)).toThrow();
        expect(() => operator(greatGlen, update('Morning', 75, 7).replace('16th', '16st'), time)).toThrow();
        expect(() => operator(greatGlen, update('Afternoon', 75, 7), retrievedAt)).toThrow();
        expect(operator(greatGlen, update('Afternoon', 75, 7, ' (12 pm)'), time).reportedAt)
            .toBe('2026-12-16T17:00:00.000Z');
    });

    it.each([' (2 pm)', ''])('keeps a public afternoon withdrawal on a fresh runner (clock "%s")', clock => {
        const time = '2026-12-16T21:00:00Z';
        const closed = operator(greatGlen, update('Afternoon', 0, 0, clock), '2026-12-16T20:00:00Z');
        const snapshot = { ...closed, nordic: undefined };
        const delayed = operator(greatGlen, update('Morning', 75, 8), time);
        expect(mergeResortReports(snapshot, delayed, Date.parse(time))).toBe(snapshot);
    });

    it('protects the public withdrawal across fresh hosted runs and accepts a later reopening', async () => {
        const { store } = memoryStore();
        const run = (at: string, body: string) => publishConditions(store, {
            hosted: true, areas: [{ areaId: greatGlen }], forecastAreas: [{ areaId: greatGlen, location: 'Base' }],
            refreshForecasts: true, catalogRevision: 'a'.repeat(64),
            selection: { state: collectorState.parse({}), due: () => true, forecast: () => true },
            fetchReport: async () => operator(greatGlen, body, at),
            fetchForecasts: async areas => Promise.allSettled(areas.map(area => ({
                ...area, retrievedAt: at, startsAt: at, endsAt: '2026-12-17T00:00:00Z', temperatureC: -2,
                source: { name: 'Forecast', url, exportable: false },
            }))),
            reportProvider: () => ({ kind: 'resort', name: 'Operator pages' }), now: () => Date.parse(at), warn: () => {},
        });
        const morning = update('Morning', 75, 8);
        await run('2026-12-16T14:00:00Z', update('Morning', 0, 0));
        expect((await run('2026-12-16T16:59:00Z', morning)).reports[0].status).toBe('limited');
        const withdrawal = await run('2026-12-16T17:00:00Z', update('Afternoon', 0, 0));
        expect(withdrawal.reports[0].status).toBe('unknown');
        const delayed = await run('2026-12-16T18:00:00Z', morning);
        expect(delayed.pending).toBeFalsy();
        expect(delayed.manifest.reports).toBe(withdrawal.manifest.reports);
        expect(delayed.run.byArea[greatGlen].resort).toMatchObject({ retained: true, status: 'unknown' });
        expect(delayed.run.byArea[greatGlen].resort?.nordic).toBeUndefined();
        const reopening = await run('2026-12-16T19:00:00Z', update('Afternoon', 30, 3));
        expect(reopening.reports[0].status).toBe('limited');
        expect(reopening.run.byArea[greatGlen].resort?.nordic?.trackedKm).toBe(3);
    });

    it.each([[0, ''], [0, ' (2 pm)'], [3, '']] as const)(
        'preserves the afternoon decision and %d km after a delayed morning update (clock "%s")',
        async (km, clock) => {
            const { store, files } = memoryStore();
            let state = collectorState.parse({});
            const run = (at: string, body?: string) => publishConditions(store, {
                areas: [{ areaId: greatGlen }], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
                selection: { state, due: () => body !== undefined, forecast: () => false },
                fetchReport: async () => operator(greatGlen, body!, at),
                reportProvider: () => ({ kind: 'resort', name: 'Operator pages' }), fetchForecasts: async () => [],
                now: () => Date.parse(at), warn: () => {},
            });
            const morning = update('Morning', 75, 8);
            const afternoon = update('Afternoon', km ? 30 : 0, km, clock);
            const time = '2026-12-16T20:00:00Z';
            const late = '2026-12-16T20:15:00Z';
            const prior = operator(greatGlen, afternoon, time);
            const delayed = operator(greatGlen, morning, late);
            expect(mergeResortReports(prior, delayed, Date.parse(late))).toBe(prior);
            expect(mergeResortReports(delayed, prior, Date.parse(late))).toBe(prior);
            await run(time, afternoon);
            state = collectorState.parse(JSON.parse(JSON.stringify(state)));
            for (const result of [await run(late, morning), await run('2026-12-16T20:20:00Z')]) {
                expect(result.run.byArea[greatGlen].resort).toMatchObject({ retained: true, nordic: { trackedKm: km } });
                const publicData = files.get(result.manifest.reports!)!.toString();
                expect(publicData).not.toMatch(/trackedKm|period|morning|afternoon/i);
                expect(reportSnapshotSchema.parse(JSON.parse(publicData)).reports[0].status).toBe(km ? 'limited' : 'unknown');
            }
            const tomorrow = await run('2026-12-17T15:00:00Z', morning.replace('16th', '17th'));
            expect(tomorrow.run.byArea[greatGlen].resort?.nordic?.trackedKm).toBe(8);
        });

    it('reads the Great Glen afternoon update without treating the update label as a clock or a new ski day', () => {
        const report = (percent: number) => glen(percent, percent ? 8 : 0, 0)
            .replace('December 16, 2026', 'Afternoon Update: December 23rd, 2026')
            .replace('Total Open ', 'Total Open: ');
        const sameDay = '2026-12-23T20:00:00Z';
        const nextDay = '2026-12-24T17:00:00Z';
        const row = operator(greatGlen, report(50), sameDay);
        expect(row).toMatchObject({ status: 'limited', reportedOn: '2026-12-23', validThrough: '2026-12-24T04:59:59.999Z' });
        expect(row.reportedAt).toBeUndefined();
        const timed = report(50).replace('2026</p>', '2026 (2:30 pm)</p>');
        expect(operator(greatGlen, timed, sameDay).reportedAt).toBe('2026-12-23T19:30:00.000Z');
        expect(() => operator(greatGlen, timed.replace('2:30 pm', '8:30 pm'), sameDay)).toThrow();
        expect(skiDayStatus(operator(greatGlen, report(50), nextDay), Date.parse(nextDay))).toBe('unknown');
        expect(operator(greatGlen, report(0), nextDay)).toMatchObject({ reportedOn: '2026-12-23', status: 'unknown' });
        expect(() => operator(greatGlen, report(50).replace('</p>', '</p><p>December 23, 2026</p>'), sameDay)).toThrow();
        expect(() => operator(greatGlen, report(50).replace('23rd', '24th'), sameDay)).toThrow();
        expect(() => operator(greatGlen, report(50).replace('50%', '101%'), sameDay)).toThrow();
    });

    it('keeps Garnet Hill available locally and skips its denied page on every fresh hosted run', () => {
        const configured = (scope: 'local' | 'hosted' | 'release') =>
            conditionsReportSources(scope, undefined, {}).areas.some(area => area.areaId === garnet);
        expect(configured('local')).toBe(true);
        expect(configured('hosted')).toBe(false);
        expect(configured('release')).toBe(false);
    });

    it('does not infer Garnet Hill skiing from the outdoor center hours or a page edit date', () => {
        const hours = 'The outdoor center is open from 9 am to 4 pm.';
        const article = '<time datetime="2026-12-16"></time>' + hill(5, 2, hours);
        expect(() => operator(garnet, article.replace('Updated 12/16/26', ''))).toThrow(/Nordic report date/);
        const old = operator(garnet, article.replace('Updated 12/16/26', 'Updated 12/15/26'));
        expect(old.reportedOn).toBe('2026-12-15');
        expect(skiDayStatus(old, Date.parse(retrievedAt))).toBe('unknown');
        expect(operator(garnet, hill(0, 0, hours)).status).toBe('unknown');
        const conditional = 'Visit the outdoor center when ski trails are closed for the season.';
        expect(operator(garnet, hill(5, 2, conditional)).status).toBe('limited');
    });

    it.each([
        ['Ski trails are closed for the season. The outdoor center is open from 9 am to 4 pm.'],
        ['The outdoor center is open.', 'Ski trails are closed for the season.'],
        ['The outdoor center is open. Ski trails are closed for the season.'],
    ])('honors a Garnet Hill closure alongside visitor hours: %s', (...notes) => {
        expect(operator(garnet, hill(5, 2, ...notes)).status).toBe('unknown');
        expect(operator(garnet, hill(0, 0, ...notes)).status).toBe('season-closed');
    });

    it('reads consecutive report paragraphs and stops at the next section', () => {
        const report = hill(5, 2) + '<p>The outdoor center is open.</p>';
        const closure = '<p>Ski trails are closed for the season.</p>';
        expect(operator(garnet, report + closure).status).toBe('unknown');
        expect(operator(garnet, report + '<h2>Last winter</h2>' + closure).status).toBe('limited');
    });

    it('stops at the first heading inside a Garnet Hill report wrapper', () => {
        const hours = '<p>The outdoor center is open.</p>';
        const closure = '<p>Ski trails are closed for the season.</p>';
        const history = '<section><h2>Last winter</h2>' + closure + '</section>';
        const notes = '<div>' + hours + history + '</div>';
        expect(operator(garnet, hill(5, 2) + notes).status).toBe('limited');
        expect(operator(garnet, hill(0, 0) + notes).status).toBe('unknown');
        expect(operator(garnet, hill(0, 0) + '<div>' + hours + closure + history + '</div>').status).toBe('season-closed');
    });

    it('does not renew a Garnet Hill bulletin when the collector reads it again after local midnight', () => {
        const page = hill(5, 2);
        const before = '2026-12-17T04:59:59Z';
        const midnight = '2026-12-17T05:00:00Z';
        expect(skiDayStatus(operator(garnet, page, before), Date.parse(before))).toBe('limited');
        const reread = operator(garnet, page, midnight);
        expect(reread.reportedOn).toBe('2026-12-16');
        expect(skiDayStatus(reread, Date.parse(midnight))).toBe('unknown');
    });

    it('accepts a Great Glen month and day only when they match the local ski day', () => {
        const page = glen(0, 0, 0).replace('December 16, 2026', '<strong>December 26</strong>')
            .replace('Total Open ', 'Total Open: ').replace('(24 hrs) Yes', '(24 hrs) No');
        const beforeMidnight = '2026-12-27T04:59:59Z';
        const row = operator(greatGlen, page, beforeMidnight);
        expect(row).toMatchObject({ status: 'unknown', reportedOn: '2026-12-26', validThrough: '2026-12-27T04:59:59.999Z',
            nordic: { openPercent: 0, trackedKm: 0, skateKm: 0, groomedLast24h: false } });
        expect(row.reportedAt).toBeUndefined();
        expect(() => operator(greatGlen, page, '2026-12-27T05:00:00Z')).toThrow();
        expect(() => operator(greatGlen, page.replace('26', '27'), beforeMidnight)).toThrow();
        expect(() => operator(greatGlen, page.replace('26', '26th, 26'), beforeMidnight)).toThrow();
        expect(() => operator(greatGlen, page.replace('</p>', '</p><p>December 26, 2026</p>'), beforeMidnight)).toThrow();
        const newYear = page.replace('December 26', 'December 31st');
        expect(operator(greatGlen, newYear, '2027-01-01T03:00:00Z').reportedOn).toBe('2026-12-31');
        expect(() => operator(greatGlen, newYear, '2027-01-01T06:00:00Z')).toThrow();
    });

    it('accepts a Great Glen report with a valid local clock and keeps the daily deadline', () => {
        const page = (time: string) => glen().replace('2026</p>', '2026 (' + time + ')</p>');
        for (const [time, expected] of [['9 am', '14:00'], ['9:30 AM', '14:30']]) {
            const row = operator(greatGlen, page(time));
            expect(row).toMatchObject({ status: 'limited', reportedOn: '2026-12-16',
                reportedAt: '2026-12-16T' + expected + ':00.000Z', validThrough: '2026-12-17T04:59:59.999Z' });
        }
        const withdrawal = operator(greatGlen, page('10 am').replace('50%', '0%'), '2026-12-16T15:30:00Z');
        expect(mergeResortReports(withdrawal, operator(greatGlen, page('9 am')), Date.parse(retrievedAt))).toBe(withdrawal);
        expect(operator(greatGlen, glen()).reportedAt).toBeUndefined();
        expect(() => operator(greatGlen, page('9 am').replace('</p>', '</p><p>December 15, 2026</p>'))).toThrow();
        for (const time of ['9 pm', '13 am', '9:70 am', '9 am tomorrow']) expect(() => operator(greatGlen, page(time))).toThrow();
    });

    it.each([[true, true], [false, true], [true, false]])('withdraws skiing on a zero percentage with clocks %s, %s', (first, second) => {
        const page = (percent: number, timed: boolean) => glen(percent).replace('2026</p>', timed ? '2026 (9 am)</p>' : '2026</p>');
        const earlier = operator(greatGlen, page(90, first));
        const later = operator(greatGlen, page(0, second), '2026-12-16T16:00:00Z');
        expect(mergeResortReports(earlier, later, Date.parse(later.retrievedAt))).toBe(later);
    });

    it('separates grooming, open distances and explicit closures, including local midnight expiry', () => {
        expect(operator(greatGlen, glen(0)).status).toBe('unknown');
        expect(operator(greatGlen, glen(60, 0, 0)).status).toBe('unknown');
        expect(() => operator(greatGlen, glen(101))).toThrow();
        expect(() => operator(greatGlen, glen().replace('Skate', 'Snowshoe'))).toThrow();
        expect(operator(garnet, hill(5, 2))).toMatchObject({ status: 'limited', trails: { open: 2 } });
        expect(operator(garnet, hill()).status).toBe('unknown');
        const note = 'Ski trails are closed for the season.';
        expect(operator(garnet, hill(5, 1, note)).status).toBe('unknown');
        const row = operator(garnet, hill(0, 0, note));
        expect(skiDayStatus(row, Date.parse(retrievedAt))).toBe('season-closed');
        expect(skiDayStatus(row, Date.parse('2026-12-17T05:00:00Z'))).toBe('unknown');
        const next = operator(greatGlen, glen(0, 0, 0), '2026-12-16T16:00:00Z');
        expect(mergeResortReports(operator(greatGlen, glen()), next, Date.parse(next.retrievedAt)).status).toBe('unknown');
    });

    it('rejects Nordic pages with missing or ambiguous trail evidence', () => {
        expect(() => operator(greatGlen, glen().replace('TRAILS STATUS', 'SNOWSHOE STATUS'))).toThrow(/trail table/);
        expect(() => operator(garnet, hill(4, 2) + hill(0, 0))).toThrow(/Garnet Hill/);
        expect(() => operator(garnet, hill(4, 2).replace('KM Skating Open', 'Snowshoe'))).toThrow(/distance/);
        expect(operator(garnet, hill(4, 2).replace('4 KM Classic', '0 KM Classic')).status).toBe('limited');
        expect(operator(garnet, hill(4, 2).replace('4 KM Classic', '0 KM Classic').replace('Skating Open 4', 'Skating Open 0')).status)
            .toBe('unknown');
    });

    it('keeps the Nordic distances from the winning bulletin when an older time arrives late', async () => {
        const { store } = memoryStore();
        const state = collectorState.parse({});
        const run = (hour: number, km: number, at: string) => publishConditions(store, {
            areas: [{ areaId: greatGlen }], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            selection: { state, due: () => true, forecast: () => false },
            fetchReport: async () => operator(greatGlen, glen(50, km).replace('2026</p>', '2026 (' + hour + ' am)</p>'), at),
            reportProvider: () => ({ kind: 'resort', name: 'Operator pages' }), fetchForecasts: async () => [],
            now: () => Date.parse(at), warn: () => {},
        });
        await run(10, 8, '2026-12-16T15:30:00Z');
        const behind = await run(9, 2, retrievedAt);
        expect(behind.run.byArea[greatGlen].resort).toMatchObject({ retained: true, nordic: { trackedKm: 8 } });
    });

    it('keeps distances in private diagnostics on cached ticks without changing the public v1 snapshot', async () => {
        const { store, files } = memoryStore();
        const state = collectorState.parse({});
        const run = (now: number) => publishConditions(store, {
            areas: [{ areaId: greatGlen }], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            selection: selectWork(state, now, 'reports'), fetchReport: async () => operator(greatGlen, glen()),
            reportProvider: () => ({ kind: 'resort', name: 'Operator pages' }), fetchForecasts: async () => [],
            now: () => now, warn: () => {},
        });
        const first = await run(Date.parse(retrievedAt));
        const body = files.get(first.manifest.reports!)!.toString();
        expect(body).not.toContain('trackedKm');
        expect(reportSnapshotSchema.parse(JSON.parse(body)).reports[0].status).toBe('limited');
        const cached = await run(Date.parse(retrievedAt) + 60_000);
        const nordic = { openPercent: 50, trackedKm: 7.5, skateKm: 10, groomedLast24h: true };
        expect(cached.run.byArea[greatGlen]?.resort).toMatchObject({ poll: 'cached', nordic });
        expect(coverageSample(cached.reports, cached.run, 'local').catalog.find(row => row.areaId === greatGlen)?.nordic).toEqual(nordic);
        const text = formatOperatingStatus(cached.reports, cached.run.checkedAt, cached.run.byArea);
        expect(text).toContain('Nordic · 7.5 km classic · 10 km skating');
        expect(text).not.toContain('Lift service unverified');
    });
});
