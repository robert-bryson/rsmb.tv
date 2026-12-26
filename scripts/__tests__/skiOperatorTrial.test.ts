// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportOrigin } from '../../shared/skiReportOrigin';
import { liftService, recentLiftEvidence, skiDayStatus } from '../../src/features/ski-status/conditions';
import { collectorState } from '../../projects/ski-status/scripts/collection-schedule';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { coverageAreas, coverageHours, cutoff } from '../../projects/ski-status/scripts/coverage-registry';
import { publishConditions } from '../../projects/ski-status/scripts/conditions-publication';
import { kickingHorse, rcrLifts, rcrReport } from '../../projects/ski-status/scripts/fernie-source';
import { trialSummary } from '../../projects/ski-status/scripts/monitor-trial';
import { candidateReport, operatorCandidates } from '../../projects/ski-status/scripts/operator-candidates';
import { OperatorTrial, selectCandidates } from '../../projects/ski-status/scripts/operator-trial';
import { sourceProvenance } from '../../projects/ski-status/scripts/provider-dependency';
import { withOperatorDocument } from '../../projects/ski-status/scripts/operator-document';
import { sharedSectorReports } from '../../projects/ski-status/scripts/operator-snow-source';
import { RequestPolicy, requestState } from '../../projects/ski-status/scripts/request-policy';
import { sourceInventory } from '../../projects/ski-status/scripts/source-inventory';
import { memoryStore } from './skiCollectorFixtures';

const checked = '2026-12-16T19:00:00.000Z';
const now = Date.parse(checked);
const at = () => now;
const castle = 'castle-mountain-resort';
const jackson = 'snowriver-mountain-resort-jackson-creek-summit';
const basin = 'snowriver-mountain-resort-black-river-basin';
const bald = 'sun-valley-bald-mountain';
const dollar = 'sun-valley-dollar-mountain';
const candidate = (id: string) => operatorCandidates.find(row => row.areaId === id)!;
const parse = (id: string, html: string, time = checked) =>
    withOperatorDocument(html, document => candidateReport(document, candidate(id), time));
const policy = () => new RequestPolicy(requestState.parse({}), Infinity, { now: at, wait: async () => {} });
const rcrDaily = { resortName: encodeURIComponent(kickingHorse.name), resortOpenFlag: 'Open', runsOpen: '12', liftsOperating: '3',
    snowPack: '78', saveDate: 'Wed Dec 16 2026 12:27:57 GMT-0600', editor: '<p>Wednesday, December 16 - Open!</p>' };
const rcrInventory = { formNameEditor: 'liftFormReport', resortName: rcrDaily.resortName, resortOpenText: 'Open',
    saveDate: 'Wed Dec 16 2026 12:40:00 GMT-0600', liftStatusCatamount: 'OpenCloseAuto', liftStatusStairway: 'Closed',
    liftStatusGoldenEagle: 'On Hold', liftStatusPioneer: 'Closed', liftStatusJellyBean: 'Closed' };

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

// Small synthetic fixtures follow the December 16 markup. They contain no full operator bulletins.
const castlePage = (statement: string, lifts = 3, runs = 18) => `<title>Castle Mountain Resort</title>
    <div class="cml-report"><p>Here's what to expect for Wednesday, December 16!</p><p>${statement}</p></div>
    <p class="cml-updated">Last updated: 2026-12-15 - 17:11 MT</p>
    <p class="cml-count">${lifts} of 7 lifts open</p><p class="cml-count">${runs} of 120 trails open</p>`;
const snowriver = (text: string) => `<div class="field--name-field-daily-report"><h3>Snowriver | December 16</h3><p>${text}</p></div>`;
const valley = (text: string) => `<title>Mountain Report | Sun Valley</title><div class="mc__callout"><div class="forecast-text">
    <p>${text}</p><p class="mc__timestamp-gray">Last Updated Dec 16, 11:04 AM MT</p></div></div>`;
const alpine = (state = 'ouvert') => ['Installations', 'Pistes'].map((panel, i) => `<button aria-controls="a${i}">
    <h2 class="facility-item__title">${panel} 4 Vallées</h2></button><div id="a${i}">
    <div class="text-grey text-end small">Mise à jour 16.12.2026 09:28</div>
    ${['Matze', 'Cheminée'].map(name => `<section class="facility-item"><h3 class="facility-item__title">${name}</h3>
    <span class="facility-item__subtitle">${i ? 'Rouge' : 'Téléski'}</span>
    <span class="facility-item__status-text">${name === 'Matze' ? state : 'ouvert'}</span></section>`).join('')}</div>`).join('');

describe('operator evidence', () => {
    it('isolates resort platforms, operator websites, associations and independent collection modes', () => {
        const inventory = sourceInventory();
        expect(inventory.origins).toEqual({ operator: 20, hostedOperator: 18, platforms: 12 });
        for (const row of conditionsReportSources('local').areas.filter(row => row.provider.kind === 'resort')) {
            const platform = ['Report Pal', 'Open Data Hub'].includes(row.provider.name);
            expect(reportOrigin(row.areaId, row.provider.name).kind).toBe(platform ? 'platform' : 'operator');
        }
        expect(inventory.rows.find(r => r.areaId === 'red-lodge-mountain')?.sources[0]).toMatchObject({
            kind: 'operator', personal: true, hosted: false, service: 'downhill', zone: 'America/Denver',
        });
        expect(inventory.rows.find(r => r.areaId === 'big-sky-resort')?.sources).toEqual(expect.arrayContaining([
            expect.objectContaining({ kind: 'platform', family: 'Report Pal' }),
        ]));
        expect(inventory.rows.find(r => r.areaId === 'loveland-ski-area')?.sources).toEqual(expect.arrayContaining([
            expect.objectContaining({ kind: 'operator' }),
            expect.objectContaining({ kind: 'regional', family: 'Mountain News' }),
        ]));
        expect(reportOrigin('other', 'Unverified').kind).toBe('unknown');
        expect(reportOrigin('big-sky-resort', 'Unverified').kind).toBe('unknown');
        expect(reportOrigin('banff-sunshine', 'Unverified').kind).toBe('unknown');
        expect(sourceProvenance('banff-sunshine', 'SkiBig3', 'Unverified')).toEqual({ origin: 'unknown', family: 'Unknown' });
        expect(sourceProvenance('big-sky-resort', 'Report Pal', 'Brighton').origin).toBe('unknown');
        expect(inventory.rows.find(r => r.areaId === 'jackson-hole-mountain-resort')?.sources
            .find(r => r.adapter === 'Report Pal')?.clocks.lifts).toBeUndefined();
        expect(inventory.rows.find(r => r.areaId === 'les-houches')?.sources.find(r => r.adapter === 'OnTheSnow')?.sector).toBe('les-houches');
        expect(inventory.rows.find(r => r.areaId === 'vail-mountain')?.observations).toEqual(expect.arrayContaining([
            expect.objectContaining({ adapter: 'Vail Resorts', hosted: false }),
            expect.objectContaining({ adapter: 'USDA NRCS SNOTEL', hosted: true }),
        ]));
        for (const row of inventory.rows.filter(row => row.sources.some(source => source.kind === 'association'))) {
            expect(reportOrigin(row.areaId, 'OnTheSnow').label).toBe('Regional fallback');
        }
        expect(selectCandidates('all')).toHaveLength(8);
        expect(() => selectCandidates('brundage-mountain-resort')).toThrow(/Unknown/);
    });

    it('evaluates opposing mountain decisions in the same bulletin independently', () => {
        const report = snowriver('Today at Snowriver we have skiing and riding at Jackson Creek Summit. Black River Basin is closed today.');
        expect(parse(jackson, report).status).toBe('limited');
        expect(parse(basin, report).status).toBe('temporarily-closed');
        const page = valley('Dollar Mountain is closed for the day. Baldy is open for skiing!');
        expect(parse(bald, page).status).toBe('limited');
        expect(parse(dollar, page).status).toBe('temporarily-closed');
        expect(parse(bald, valley('Baldy is open for skiing! Bald Mountain and Dollar Mountain are closed to all uphill travel.')).status).toBe('limited');
    });

    it('rejects contradictory updates, undated announcements and future service on the same mountain', () => {
        expect(parse(bald, valley('Baldy is open for skiing! Bald Mountain is now closed today.')).status).toBe('unknown');
        expect(parse(bald, valley('Baldy is open for skiing! Lifts are now on hold.')).status).toBe('unknown');
        expect(parse(castle, castlePage("We're open for skiing today! Update. We are not open today.")).status).toBe('unknown');
        expect(parse(jackson, snowriver('Today at Snowriver we have skiing and riding at Jackson Creek Summit on Friday.')).status).toBe('unknown');
        expect(parse(jackson, snowriver('Today at Snowriver we have skiing and riding at Jackson Creek Summit. We are now closed.')).status).toBe('unknown');
        expect(parse(basin, snowriver('Tomorrow. Black River Basin will open at 9 AM.')).status).toBe('unknown');
        expect(() => parse(bald, valley('Baldy is open for skiing!').repeat(2))).toThrow(/ambiguous/);
    });

    it('keeps a dated Castle decision separate from the station time and undated counters', () => {
        const open = parse(castle, castlePage('We are open for skiing today!'));
        expect(skiDayStatus(open, now)).toBe('limited');
        expect(open).toMatchObject({ reportedOn: '2026-12-16' });
        expect(open.reportedAt).toBeUndefined();
        expect(open.lifts).toBeUndefined();
        expect(skiDayStatus(open, Date.parse('2026-12-17T06:00:00Z'))).toBe('unknown');
        expect(parse(castle, castlePage('We are closed today.', 0, 0)).status).toBe('temporarily-closed');
        expect(parse(castle, castlePage('We are closed today.')).status).toBe('unknown');
        expect(parse(castle, castlePage('We are open 7 days a week!')).status).toBe('unknown');
        expect(parse(castle, castlePage('Opening soon.', 0, 0)).status).toBe('unknown');
        expect(() => parse(castle, castlePage('We are open for skiing.').replace('Wednesday, December 16', 'Thursday, December 17'))).toThrow(/date/);
        expect(() => parse(castle, castlePage('We are open for skiing.', 8))).toThrow(/count/);
    });

    it('does not transfer a group opening, lift total or a future plan to a second mountain', () => {
        const page = snowriver('Today at Snowriver we have skiing and riding at Jackson Creek Summit. Black River Basin will open Friday.');
        expect(parse(jackson, page).status).toBe('limited');
        expect(parse(basin, page).status).toBe('unknown');
        expect(parse(basin, snowriver('Black River Basin is closed for the day.')).status).toBe('temporarily-closed');
        const open = valley('Bald Mountain is open for skiing! Dollar Mountain lifts run from 9 AM to 4 PM.');
        expect(parse(bald, open)).toMatchObject({ status: 'limited', reportedAt: '2026-12-16T18:04:00.000Z' });
        expect(parse(dollar, open).status).toBe('unknown');
        expect(parse(dollar, valley('Dollar Mountain is closed today.')).status).toBe('temporarily-closed');
        expect(() => parse(bald, open.replace('Dec 16', 'Dec 15'))).toThrow(/date/);
        expect(() => parse(bald, open, '2026-12-16T18:03:59Z')).toThrow();
    });

    it('matches a named lift and ski run in the same timed Swiss panel pair', () => {
        const page = alpine('fermé');
        const timestamp = '2026-12-16T08:43:00.000Z';
        const row = parse('veysonnaz', page, timestamp);
        expect(row.status).toBe('limited');
        expect(row.terrain?.items.map(item => item.name)).toEqual(['Cheminée']);
        expect(liftService(row, Date.parse(timestamp))?.recentOpen).toBeUndefined();
        expect(recentLiftEvidence(row, Date.parse(timestamp))?.open).toBe(1);
        expect(recentLiftEvidence(row, Date.parse('2026-12-16T09:28:01Z'))).toBeUndefined();
        expect(parse('thyon', page, timestamp).status).toBe('unknown');
        expect(() => parse('thyon', page.replace('09:28', '09:27'))).toThrow(/time/);
        expect(() => parse('thyon', page.replace('Cheminée', 'Matze'))).toThrow(/duplicate/);
        expect(parse('veysonnaz', page.replaceAll('Rouge', 'Piste de raccordement')).status).toBe('unknown');
    });

    it('reuses the RCR format without inheriting Fernie identity, stale April lift flags or future plans', () => {
        const { zone, url } = candidate(kickingHorse.areaId);
        const read = (changes: Partial<typeof rcrDaily>) => rcrReport(kickingHorse, { ...rcrDaily, ...changes }, checked, zone, url);
        expect(read({}).status).toBe('limited');
        const empty = { runsOpen: '0', liftsOperating: '0' };
        expect(read({ ...empty, resortOpenFlag: 'Closed', editor: 'December 16 - Closed today.' }).status).toBe('temporarily-closed');
        expect(read({ ...empty, editor: 'Opening Saturday, December 19!' })).toMatchObject({ status: 'unknown', baseCm: 78 });
        expect(read({ ...empty, editor: 'Opening Saturday!', resortOpenFlag: 'Closed (end of season)' }).status).toBe('unknown');
        expect(read({ editor: 'December 16 - Open next Saturday' }).status).toBe('unknown');
        expect(read({ editor: rcrDaily.editor + '<p>Update. We are now closed for the day.</p>' }).status).toBe('unknown');
        expect(read({ editor: 'Tuesday, December 16 - Open!' }).status).toBe('unknown');
        expect(() => read({ resortName: 'Fernie Alpine Resort' })).toThrow(/wrong resort/);
        const inventory = { ...rcrInventory, saveDate: 'Thu Apr 23 2026 10:05:30 GMT-0600' };
        const terrain = rcrLifts(kickingHorse, inventory, checked, zone);
        expect(terrain.items.map(item => item.status)).toContain('scheduled');
        expect(liftService({ ...read(empty), terrain }, now)).toBeUndefined();
        expect(() => rcrLifts(kickingHorse, { ...inventory, resortName: 'Fernie Alpine Resort' }, checked, zone)).toThrow();
    });
});

describe('private operator collection', () => {
    it('keeps the newer Kicking Horse observation on each clock after a partial failure or an older bulletin', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const { areaId, zone, url } = candidate(kickingHorse.areaId);
        const key = 'pilot/Kicking Horse/' + areaId;
        const prior = { ...rcrReport(kickingHorse, rcrDaily, checked, zone, url),
            terrain: rcrLifts(kickingHorse, rcrInventory, checked, zone) };
        async function refresh(summary: Response, lifts: Response) {
            const state = collectorState.parse({ observations: { [key]: prior } });
            vi.stubGlobal('fetch', vi.fn(async (url: URL) => url.pathname.endsWith('liftReport.json') ? lifts : summary));
            const trial = new OperatorTrial(selectCandidates(areaId));
            await trial.finish(state, policy(), now, {}, at);
            return { report: state.observations[key], outcome: trial.get(areaId) };
        }
        const unavailable = () => new Response('', { status: 500 });
        const updated = await refresh(Response.json({ ...rcrDaily, saveDate: 'Wed Dec 16 2026 12:50:00 GMT-0600' }), unavailable());
        expect(updated.report.terrain).toEqual(prior.terrain);
        expect(updated.outcome).toMatchObject({ terrainFailure: 'HTTP 500', reportedAt: '2026-12-16T18:50:00.000Z' });
        for (const summary of [unavailable(), Response.json({ ...rcrDaily, saveDate: 'Wed Dec 16 2026 12:00:00 GMT-0600' })]) {
            const newerLift = await refresh(summary, Response.json({ ...rcrInventory, saveDate: 'Wed Dec 16 2026 12:55:00 GMT-0600' }));
            expect(newerLift.outcome).toMatchObject({ reportedAt: prior.reportedAt, liftObservedAt: '2026-12-16T18:55:00.000Z' });
        }
        const bothFailed = await refresh(unavailable(), unavailable());
        expect(bothFailed.report).toEqual(prior);
        expect(bothFailed.outcome).toMatchObject({ poll: 'rejected', failure: 'HTTP 500', terrainFailure: 'HTTP 500' });
    });

    it('retries only a deferred file, preserving the successful companion and the rate limit across restarts', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const state = collectorState.parse({});
        const { areaId } = kickingHorse;
        const requests: string[] = [];
        vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
            requests.push(url.pathname.split('/').at(-1)!);
            if (url.pathname.endsWith('snowReport.json')) return Response.json(rcrDaily);
            if (requests.length === 2) return new Response('', { status: 429, headers: { 'retry-after': '600' } });
            return Response.json(rcrInventory);
        }));
        async function tick(time: number) {
            vi.setSystemTime(time);
            const trial = new OperatorTrial(selectCandidates(areaId));
            const control = new RequestPolicy(state.http, Infinity, { now: Date.now, wait: async () => {} });
            await trial.finish(state, control, time, {}, Date.now);
            return trial.get(areaId);
        }
        expect(await tick(now)).toMatchObject({ terrainFailure: 'HTTP 429', status: 'limited' });
        await tick(now + 300_000);
        expect(requests).toEqual(['snowReport.json', 'liftReport.json']);
        expect(await tick(now + 600_000)).toMatchObject({ liftObservedAt: '2026-12-16T18:40:00.000Z', receivedAt: checked });
        await tick(now + 900_000);
        expect(requests).toEqual(['snowReport.json', 'liftReport.json', 'liftReport.json']);
    });

    it('does not fetch the previous afternoon slot when started before the first check of the day', async () => {
        const fetch = vi.fn(async () => new Response('Unexpected request'));
        vi.stubGlobal('fetch', fetch);
        const trial = new OperatorTrial(selectCandidates(bald));
        const dawn = Date.parse('2026-12-16T13:30:00Z');
        await trial.finish(collectorState.parse({}), policy(), dawn, {}, () => dawn);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('keeps the first receipt of the same daily statement and accepts a subsequent withdrawal', async () => {
        const state = collectorState.parse({});
        async function inspect(statement: string, minute: number) {
            const trial = new OperatorTrial(selectCandidates(castle));
            const time = now + minute * 60_000;
            withOperatorDocument(castlePage(statement), doc => trial.inspect(castle, doc, new Date(time).toISOString()));
            await trial.finish(state, policy(), time, {}, () => time);
            return trial.get(castle);
        }
        const daily = 'We are open for skiing.';
        expect(await inspect(daily, 0)).toMatchObject({ status: 'limited', receivedAt: checked });
        expect(await inspect(daily, 15)).toMatchObject({ status: 'limited', receivedAt: checked });
        expect(await inspect('Service suspended.', 20)).toMatchObject({ status: 'unknown', freshness: 'inconclusive' });
        const failed = new OperatorTrial(selectCandidates(castle));
        await failed.finish(state, policy(), now, { [castle]: { snow: { poll: 'rejected', provider: 'Operator pages',
            retained: true, failure: 'HTTP 503', freshness: 'current' } } }, () => now + 25 * 60_000);
        expect(failed.get(castle)).toMatchObject({ status: 'unknown', failure: 'HTTP 503' });
    });

    it('charges shared pages once and preserves both sector outcomes across restarts', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const fetch = vi.fn(async () => new Response(snowriver('Today at Snowriver we have skiing and riding at Jackson Creek Summit.')));
        vi.stubGlobal('fetch', fetch);
        const areas = selectCandidates(jackson + ',' + basin);
        const trial = new OperatorTrial(areas);
        const state = collectorState.parse({});
        const control = policy();
        await trial.finish(state, control, now, {}, at);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(control.traffic.Snowriver.requests).toBe(1);
        expect(trial.get(jackson)).toMatchObject({ status: 'limited', poll: 'accepted' });
        expect(trial.get(basin)).toMatchObject({ status: 'unknown', poll: 'accepted' });
        expect(trial.polls()).toHaveLength(2);
        const restart = new OperatorTrial(areas);
        await restart.finish(collectorState.parse(JSON.parse(JSON.stringify(state))), control, now + 300_000, {}, () => now + 300_000);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(restart.get(jackson)).toMatchObject({ status: 'limited', poll: 'cached', receivedAt: checked });
        expect(restart.get(basin)?.status).toBe('unknown');
        expect(restart.polls()).toHaveLength(0);
        expect(Object.keys(state.observations).every(key => key.startsWith('pilot/'))).toBe(true);
    });

    it('isolates a broken sector without a second operator request or a second publication', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(now);
        const fetch = vi.fn(async () => new Response(alpine().replace('Matze', 'Other')));
        vi.stubGlobal('fetch', fetch);
        const trial = new OperatorTrial(selectCandidates('thyon,veysonnaz'));
        const sector = sharedSectorReports(trial.inspect);
        const read = (areaId: 'verbier' | 'la-tzoumaz') => sector(areaId === 'verbier' ?
            { areaId, sector: 'Verbier', name: 'Verbier 4Vallées' } : { areaId, sector: 'La Tzoumaz', name: 'La Tzoumaz 4Vallées' },
            'Europe/Zurich', candidate('thyon').url);
        // The fixture contains only the two trial sectors.
        const primary = await Promise.allSettled([read('verbier'), read('la-tzoumaz')]);
        expect(primary.every(row => row.status === 'rejected')).toBe(true);
        await trial.finish(collectorState.parse({}), policy(), now, {}, at);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(trial.get('thyon')).toMatchObject({ poll: 'rejected', status: 'unknown' });
        expect(trial.get('veysonnaz')).toMatchObject({ poll: 'accepted', status: 'limited' });
    });

    it('migrates a legacy report and isolates two primary providers for one resort', async () => {
        const { store } = memoryStore();
        const row = parse(castle, castlePage('We are open for skiing.'));
        let state = collectorState.parse({ observations: { ['direct/' + castle]: row } });
        const publish = (name: string, poll: boolean) => publishConditions(store, {
            areas: [row], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            selection: { state, due: () => poll, forecast: () => false },
            fetchReport: async (_, previous) => {
                if (name === 'Operator pages') return previous!;
                expect(previous).toBeUndefined();
                return { ...row, source: { ...row.source, name, url: 'https://second.test/' }, status: 'temporarily-closed' };
            },
            reportProvider: () => ({ name, kind: 'resort' }), fetchForecasts: vi.fn(), warn: vi.fn(), now: at,
        });
        expect((await publish('Operator pages', true)).reports[0].status).toBe('limited');
        expect((await publish('Second', true)).reports[0].status).toBe('temporarily-closed');
        state = collectorState.parse(JSON.parse(JSON.stringify(state)));
        expect((await publish('Operator pages', false)).reports[0].status).toBe('limited');
        expect(state.observations['Second/' + castle].status).toBe('temporarily-closed');
        expect(state.observations['direct/' + castle]).toBeUndefined();
    });

    it('does not give the first replacement reader the previous publisher’s report or dispute', async () => {
        const { store } = memoryStore();
        const areaId = 'alta';
        const previous = { areaId, source: { name: 'Ski Utah', url: 'https://www.skiutah.com/snowreport/', exportable: false },
            status: 'limited' as const, reportedAt: checked, retrievedAt: checked };
        const state = collectorState.parse({ observations: { 'direct/alta': previous }, disputedAt: { 'direct/alta': now } });
        const publish = (name: string, poll: boolean) => publishConditions(store, {
            areas: [previous], forecastAreas: [], refreshForecasts: false, catalogRevision: 'a'.repeat(64),
            selection: { state, due: () => poll, forecast: () => false },
            fetchReport: async (_, cached) => {
                expect(cached).toBeUndefined();
                return { ...previous, source: { ...previous.source, name }, status: 'temporarily-closed' };
            },
            reportProvider: () => ({ name, kind: 'resort' }), fetchForecasts: vi.fn(), warn: vi.fn(), now: at,
        });
        expect((await publish('Replacement', true)).reports[0].status).toBe('temporarily-closed');
        expect(state.disputedAt['Replacement/alta']).toBeUndefined();
        expect((await publish('Ski Utah', false)).reports[0]).toMatchObject(previous);
        expect(state.disputedAt['Ski Utah/alta']).toBe(now);
        expect(state.observations['direct/alta']).toBeUndefined();
        state.observations = {};
        expect((await publish('Replacement', true)).reports[0].source.name).toBe('Replacement');
    });

    it('enforces four attempts per URL and twenty across sources in a rolling day, including failures', async () => {
        const state = requestState.parse({});
        let clock = now;
        const fetch = vi.fn(async () => new Response('ok'));
        vi.stubGlobal('fetch', fetch);
        const run = (i: number) => {
            const control = new RequestPolicy(state, Infinity, { now: () => clock, wait: async () => {} });
            return control.runPilot('test', () => control.request(new URL('https://operator.test/' + i), {}, r => r.text()));
        };
        for (let i = 0; i < 4; i++) await run(1);
        await expect(run(1)).rejects.toThrow(/deferred/);
        fetch.mockResolvedValueOnce(new Response('', { status: 500 }));
        await expect(run(2)).rejects.toThrow(/500/);
        for (let i = 3; i < 18; i++) await run(i);
        await expect(run(18)).rejects.toThrow(/deferred/);
        expect(fetch).toHaveBeenCalledTimes(20);
        clock += 86_400_000;
        await expect(run(1)).resolves.toBe('ok');
    });

    it('persists the charge before sending and fails closed if a restart cannot recover the budget', async () => {
        const state = requestState.parse({});
        const clock = { now: at, wait: async () => {} };
        let saved = requestState.parse({});
        const url = new URL('https://operator.test/pilot');
        const fetch = vi.fn(async () => {
            expect(saved.operatorUsage).toHaveLength(1);
            return new Response('ok');
        });
        vi.stubGlobal('fetch', fetch);
        const first = new RequestPolicy(state, Infinity, clock, async () => { saved = requestState.parse(state); });
        await first.runPilot('test', () => first.request(url, {}, response => response.text()));
        const second = new RequestPolicy(saved, Infinity, clock, async () => { throw Error('write failed'); });
        await expect(second.runPilot('test', () => second.request(url, {}, response => response.text()))).rejects.toThrow(/deferred/);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(second.stats).toMatchObject({ requests: 0, deferred: 1 });
    });

    it('does not re-fetch the lift companion when upgrading a journal with a single completed slot', async () => {
        const fetch = vi.fn(async () => new Response('Unexpected request'));
        vi.stubGlobal('fetch', fetch);
        const state = collectorState.parse({ slots: { 'Operator trial/kicking-horse': '2026-12-16/640' } });
        const trial = new OperatorTrial(selectCandidates(kickingHorse.areaId));
        await trial.finish(state, policy(), now, {}, at);
        expect(fetch).not.toHaveBeenCalled();
        expect(trial.polls()).toEqual([]);
    });

    it('keeps an independent comparison out of hosted totals and rejects future, disputed and expired candidates', () => {
        const checkedAt = '2026-12-16T16:55:00.000Z';
        const sample = (status: string, overrides = {}) => trialSummary([{
            scope: 'hosted', startedAt: checkedAt, publishedAt: checkedAt, checkedAt, elapsedMs: 10,
            requests: { requests: 1, bytes: 45, units: 0, failed: 0, denied: 0, limited: 0, deferred: 0 },
            traffic: { operator: { requests: 1, bytes: 45, failed: 0 } },
            operatorPolls: [{ family: 'Castle Mountain Resort', areaId: castle, checkedAt, status: 'unknown',
                poll: 'rejected', failure: 'invalid time', freshness: 'missing' }],
            priority: [{ areaId: castle, status, reportedAt: checkedAt, provider: 'OnTheSnow', family: 'Mountain News',
                candidate: { family: 'Castle Mountain Resort', checkedAt, receivedAt: checkedAt, reportedAt: checkedAt,
                    status: 'limited', poll: 'accepted', freshness: 'current', ...overrides } }],
        }], '2026-12-16', 1);
        const gain = sample('unknown');
        expect(gain.catalog[1].operators).toMatchObject({ gains: [castle], withCandidates: 1 });
        expect(gain.catalog[1].operators?.outages).toMatchObject([{ family: 'Castle Mountain Resort', withCandidates: 0 }]);
        expect(gain.traffic.operator.bytes).toBe(45);
        expect(gain.operatorPolls[castle]).toMatchObject({ failures: 1, polls: 1, lastFailure: 'invalid time' });
        expect(gain.operatorReview).toMatchObject({ candidates: 1, completeDays: [], daysAtTarget: 0,
            suppliers: [{ family: 'Castle Mountain Resort', gains: 0, backups: 0, gainsPerRequest: null }] });
        expect(gain.catalog[1].current).toBe(0);
        expect(gain.windows[1].confirmed).toBe(0);
        expect(gain.readiness.coveragePassed).toBe(false);
        const comparison = sample('open').catalog[1].operators;
        expect(comparison?.outages[0]).toMatchObject({ remaining: 0, withCandidates: 1, recovered: [castle], lost: [] });
        expect(sample('temporarily-closed').catalog[1].operators?.disagreements).toBe(1);
        for (const changes of [{ family: 'OnTheSnow' }, { conflict: true }, { reportedAt: '2026-12-15T16:55:00Z' }]) {
            expect(sample('open', changes).catalog[1].operators?.backups).toEqual([]);
        }
        expect(sample('unknown', { checkedAt: checked }).catalog[1].operators).toBeUndefined();
        expect(sample('unknown', { family: 'Unverified' }).catalog[1].operators?.gains).toEqual([]);
        expect(sample('unknown', { receivedAt: '2026-12-16T16:54:00Z' }).catalog[1].operators?.gains).toEqual([]);
    });
});

describe('operator trial cutoffs', () => {
    const day = '2026-12-16';
    const { areaId, family, zone } = candidate(kickingHorse.areaId);
    const requests = { requests: 1, bytes: 40, units: 0, failed: 0, denied: 0, limited: 0, deferred: 0 };
    const stamp = (minutes: number) => new Date(cutoff(day, 11, zone) + minutes * 60_000).toISOString();
    function tick(at: string, candidate = {}, status = 'unknown') {
        return { startedAt: at, publishedAt: at, checkedAt: at, elapsedMs: 1500, requests, operatorAreas: [areaId],
            traffic: { [family]: { requests: 1, bytes: 40, failed: 0 } },
            priority: [{ areaId, provider: 'OnTheSnow', family: 'Mountain News', status, reportedAt: stamp(-30),
                candidate: { family, checkedAt: at, reportedAt: at, receivedAt: at, status: 'limited', poll: 'accepted',
                    freshness: 'current', ...candidate } }] };
    }

    it('uses the last ready pair without moving the published cutoff or accepting an older gap', () => {
        const late = tick(stamp(-1), { checkedAt: stamp(1) }, 'open');
        const midday = trialSummary([tick(stamp(-15)), late], day, 1).catalog[1];
        expect(midday.current).toBe(1);
        expect(midday.operators).toMatchObject({ baseline: 0, gains: [areaId], withCandidates: 1 });
        expect(trialSummary([tick(stamp(-16)), late], day, 1).catalog[1].operators).toBeUndefined();
    });

    it('reports a newer operator withdrawal as a loss and keeps it separate from a closure', () => {
        const compare = (changes = {}) => trialSummary([tick(stamp(-3),
            { status: 'unknown', freshness: 'inconclusive', withdrawal: true, ...changes }, 'open')], day, 1).catalog[1];
        const { current, operators } = compare();
        expect(current).toBe(1);
        expect(operators).toMatchObject({ baseline: 1, withCandidates: 0, losses: [areaId], disagreements: 0,
            outages: [{ family: 'Mountain News', remaining: 0, withCandidates: 0 }] });
        for (const changes of [{ reportedAt: stamp(-31) }, { withdrawal: false }, { conflict: true }]) {
            expect(compare(changes).operators?.losses).toEqual([]);
        }
    });

    it('compares only complete local days and excludes missing candidates, incomplete traffic and unverified samples', () => {
        const instants = new Set(coverageAreas.flatMap(area => coverageHours.map(hour => cutoff(day, hour, area.zone))));
        const controls = coverageAreas.filter(area => area.areaId !== areaId).map(({ areaId }) => ({ areaId, status: 'unknown' }));
        const ticks = [...instants].map(instant => {
            const at = new Date(instant - 60_000).toISOString();
            const control = tick(at, { liftObservedAt: at });
            return { ...control, catalog: controls, traffic: undefined };
        });
        // This extra request is already December 17 at the resort, but still December 16 in Pacific time.
        const tomorrow = new Date(cutoff('2026-12-17', 1, zone)).toISOString();
        const usage = [tick(stamp(-90)), tick(tomorrow)];
        const review = () => trialSummary([...ticks, ...usage], day, 1).operatorReview;
        expect(review()).toMatchObject({ candidates: 1, completeDays: [day], daysAtTarget: 0,
            suppliers: [{ family, samples: 1, gains: 1, skiing: 1, closed: 0, namedLifts: 1, requests: 1, bytes: 40, gainsPerRequest: 1 }] });
        const morning = ticks.find(row => Date.parse(row.checkedAt) === cutoff(day, 8, zone) - 60_000)!;
        const sample = morning.priority[0].candidate;
        Object.assign(sample, { status: 'unknown', freshness: 'inconclusive' });
        expect(review()?.completeDays).toEqual([day]);
        Object.assign(sample, { receivedAt: undefined, freshness: 'missing', poll: 'cached' });
        expect(review()?.completeDays).toEqual([]);
        Object.assign(sample, { receivedAt: morning.checkedAt, freshness: 'current' });
        morning.operatorAreas.push(castle);
        expect(review()).toMatchObject({ candidates: 2, completeDays: [] });
    });
});
