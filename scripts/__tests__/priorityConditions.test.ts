// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { conditionsReportSources } from '../../projects/ski-status/scripts/conditions-report-sources';
import { fernieReport } from '../../projects/ski-status/scripts/fernie-source';
import { operatorSnowAreas, parseOperatorSnowReport } from '../../projects/ski-status/scripts/operator-snow-source';
import { liftService, mergeResortReports, skiDayStatus } from '../../src/features/ski-status/conditions';

const now = '2026-12-15T18:00:00Z';
const fernie = {
    resortName: 'Fernie%20Alpine%20Resort', saveDate: encodeURIComponent('Tue Dec 15 2026 11:49:36 GMT-0600 (Mountain Daylight Time)'),
    resortOpenFlag: 'Open', liftsOperating: '3', runsOpen: '13', snowPack: '66', newSnow24: '0',
    editor: encodeURIComponent('<p>Tuesday, December 15&nbsp;- We&#39;re OPEN! (11:45am update)</p>'),
};
const report = (changes = {}) => fernieReport({ ...fernie, ...changes }, now, 'America/Edmonton', 'https://skifernie.com/conditions/snow-report/');
const north = operatorSnowAreas.find(area => area.areaId === '49-north-mountain-resort')!;
const html = `<title>Mountain Conditions | 49 North</title><section class="mountain-stats">
    <div class="stats-box"><div class="copy"><p>Last updated: 12/15/26 at 7:33am</p></div>
    <div class="row"><div class="box"><h4></h4><h3>Base</h3></div><div class="box"><h4>24 Hours</h4><h3>2"</h3></div></div>
    <div class="row"><div class="box"><h4></h4><h3>Base</h3></div><div class="box"><h4>Weather</h4><h3>Snow</h3></div></div>
    <div class="box"><h4>Chairs Operating</h4><h3>0</h3></div><div class="box"><h4>No. Trails Open</h4><h3>0</h3></div>
    <div class="box"><h4>Special Notes</h4><h5>We will be closed Monday through Thursday this week(12/14-12/17), reopening Friday.</h5></div>
    </div></section>`;
const parse = (source: string) => parseOperatorSnowReport(source, north, 'America/Los_Angeles', 'https://www.ski49n.com/', now);
const bulletin = (chairs: string, notes = 'New snow') => html.replace('Operating</h4><h3>0', 'Operating</h4><h3>' + chairs)
    .replace('Trails Open</h4><h3>0', 'Trails Open</h4><h3>55').replace(/<h5>.*<\/h5>/, '<h5>' + notes + '</h5>');

describe('priority resort reports', () => {
    it('includes the three primary summaries and leaves Norquay in the pilot', () => {
        const ids = conditionsReportSources().areas.map(area => area.areaId);
        expect(ids).toEqual(expect.arrayContaining(['banff-sunshine', 'fernie-alpine-resort', '49-north-mountain-resort']));
        expect(ids).not.toContain('mt-norquay');
    });

    it('uses a dated Fernie bulletin without inferring current lift service', () => {
        expect(report({ editor: 'December 15 - Open for skiing today!' }).status).toBe('limited');
        expect(report({ editor: 'December 15 - Closed today.', resortOpenFlag: 'Closed', liftsOperating: '0', runsOpen: '0' }).status).toBe('unknown');
        const row = report();
        expect(row).toMatchObject({ status: 'limited', lifts: { open: 3 }, trails: { open: 13 },
            reportedAt: '2026-12-15T17:49:36.000Z', baseCm: 66, snowfallCm: 0, snowfallHours: 24 });
        expect(liftService(row, Date.parse(now))).toBeUndefined();
        expect(skiDayStatus(row, Date.parse('2026-12-16T07:00:00Z'))).toBe('unknown');
    });

    it('rejects wrong resorts, ambiguous offsets and future updates', () => {
        expect(() => report({ resortName: 'Kicking Horse' })).toThrow();
        expect(() => report({ saveDate: fernie.saveDate.replace('0600', '0800') })).toThrow();
        expect(() => report({ saveDate: fernie.saveDate.replace('11%', '15%') })).toThrow();
        expect(() => report({ runsOpen: '-1' })).toThrow();
    });

    it.each([{ liftsOperating: '0' }, { resortOpenFlag: 'End of Season' }, { editor: 'Opening soon' },
        { editor: 'December 14 - We are open!' }, { editor: 'December 15 - Closed today' }])('keeps snow on a conflicting report %j', change => {
        expect(report(change)).toMatchObject({ status: 'unknown', snowfallCm: 0 });
    });

    it('keeps partial and contradictory closure notices out of the confirmed lists at 49° North', () => {
        const notes = (text: string) => html.replace(/<h5>.*?<\/h5>/, '<h5>' + text + '</h5>');
        for (const message of [
            'We are closed for night skiing (12/14-12/17), but day skiing starts at 9.',
            'We will be closed for tubing (12/14-12/17).',
            'We are closed (12/14-12/17). We are open today.',
            'We are closed (12/14-12/32).',
            'If we are closed (12/14-12/17), tickets remain valid.',
            'We are closed (12/14-12/17) for night skiing only.',
            'We are closed (12/14-12/17), for night skiing only.',
            'We will be closed (12/14-12/17), if high winds persist.',
            'We will be closed (12/14-12/17), reopening Wednesday.',
            'We will be closed (12/14-12/17), reopening Friday if winds ease.',
            'We will be closed (12/14-12/17). This applies to night skiing only.',
            'We are closed (12/14-12/17). This closure is conditional on high winds.',
            'Night skiing only. We are closed (12/14-12/17).',
            'We are closed Tuesday through Friday (12/14-12/17).',
        ]) expect(parse(notes(message)).status).toBe('unknown');
        expect(parse(notes('We are closed today due to high winds.').replaceAll('>0<', '>1<')).status).toBe('unknown');
        expect(parse(notes('The mountain is closed (12/14-12/17).')).status).toBe('temporarily-closed');
        expect(parse(notes('We will be closed (12/18-12/19).').replaceAll('>0<', '>1<')).status).toBe('limited');
    });

    it('counts distinct lifts in the 49° North operating list without inventing individual dispatch times', () => {
        const list = 'Northern Spirit High Speed Quad, Sunrise Quad, Dreamer Quad, Silver Lode Double, Gold Fever Conveyor';
        const row = parse(bulletin(list));
        expect(row).toMatchObject({ status: 'limited', lifts: { open: 5 }, trails: { open: 55 } });
        expect(row.terrain).toBeUndefined();
        expect(liftService(row, Date.parse(now))).toBeUndefined();
        expect(parse(bulletin('Sunrise Quad')).lifts).toEqual({ open: 1 });
        expect(parse(bulletin(list + ', Angel Peak Double, Grubstake Double')).lifts).toEqual({ open: 7 });
        expect(parse(bulletin(list).replace('>55<', '>0<')).status).toBe('unknown');
        expect(parse(bulletin(list).replace('New snow', 'We are closed (12/14-12/17).')).status).toBe('unknown');
        for (const text of ['Sunrise Quad, sunrise quad', 'Sunrise Quad,', 'Sunrise Quad, Wind Hold',
            'Sunrise Quad, Dreamer Quad scheduled', 'Unknown Quad', '0, Sunrise Quad']) {
            expect(() => parse(bulletin(text))).toThrow();
        }
        expect(() => parse(bulletin(list).replace('>55<', '>Sunrise Quad<'))).toThrow();
    });

    it.each([
        'Sunrise Quad is on wind hold.', 'All lifts are on wind hold.', 'No lifts operating today.',
        'Sunrise Quad scheduled to open at noon.', 'Sunrise Quad is closed.', 'Lifts are on standby.', 'Sunrise Quad: wind hold.',
        'Sunrise Quad: HOLD', 'All chairs on mechanical hold.', 'Sunrise Quad is not open.',
        'The lifts are on wind hold.', 'The chairs are closed.',
        'Sunrise Quad and Dreamer Quad are on wind hold.',
        'Dreamer Quad is open, Sunrise Quad is on wind hold.',
    ])('withholds conflicting 49° North service while keeping snowfall for %s', notes => {
        const row = parse(bulletin('Sunrise Quad', notes));
        expect(row).toMatchObject({ status: 'unknown', snowfallCm: 5.08 });
        expect(row.lifts?.open).toBeUndefined();
        expect(skiDayStatus(row, Date.parse(now))).toBe('unknown');
    });

    it.each([
        'Sunrise Quad is open and Dreamer Quad is on wind hold.',
        'Sunrise Quad is open, Dreamer Quad is on wind hold.',
        'Dreamer Quad is on wind hold and Sunrise Quad is open.',
    ])('keeps an operating lift when the hold applies to another lift in %s', notes => {
        expect(parse(bulletin('Sunrise Quad', notes))).toMatchObject({ status: 'limited', lifts: { open: 1 } });
    });

    it('separates unrelated notes from current operations and rejects impossible lift totals', () => {
        expect(parse(bulletin('Sunrise Quad', 'Dreamer Quad is on wind hold.')).status).toBe('limited');
        expect(parse(bulletin('Sunrise Quad', 'Tubing is scheduled to open at noon.')).status).toBe('limited');
        expect(parse(bulletin('Sunrise Quad', 'Sunrise Quad is open while other lifts are closed.')).status).toBe('limited');
        expect(parse(bulletin('Sunrise Quad', 'Please hold on to your poles on Sunrise Quad.')).status).toBe('limited');
        const twoNotes = bulletin('Sunrise Quad').replace('</h5>', '</h5><h4>Special Notes</h4><h5>All lifts closed.</h5>');
        expect(parse(twoNotes).status).toBe('unknown');
        expect(parse(bulletin('1', 'All lifts are on hold.')).status).toBe('unknown');
        expect(parse(bulletin('7')).lifts?.open).toBe(7);
        expect(() => parse(bulletin('8'))).toThrow();
    });

    it('withdraws 49° North service when a power outage replaces the operating list despite positive trail counts', () => {
        const open = parse(bulletin('Sunrise Quad'));
        const closed = bulletin('Closed today POWER OUTAGE ', 'POWER OUTAGE PLEASE STAND BY')
            .replace('>55<', '>68<').replace('7:33am', '8:06am');
        const row = parse(closed);
        expect(row).toMatchObject({ status: 'unknown', lifts: { open: 0 }, trails: { open: 68 }, snowfallCm: 5.08 });
        expect(mergeResortReports(open, row, Date.parse(now))).toBe(row);
        expect(skiDayStatus(row, Date.parse(now))).toBe('unknown');
        for (const partial of ['Closed today for night skiing', 'Closed today if winds persist', 'Sunrise Quad, Closed today']) {
            expect(() => parse(bulletin(partial))).toThrow();
        }
    });

    it('withdraws stale 49° North service when the operator puts the listed chair on hold', () => {
        const open = parse(bulletin('Sunrise Quad'));
        const held = parse(bulletin('Sunrise Quad', 'Sunrise Quad on wind hold.').replace('7:33am', '8:33am'));
        const restored = parse(bulletin('Sunrise Quad').replace('7:33am', '9:33am'));
        expect(mergeResortReports(open, held, Date.parse(now))).toBe(held);
        expect(mergeResortReports(held, open, Date.parse(now))).toBe(held);
        expect(mergeResortReports(held, restored, Date.parse(now))).toBe(restored);
    });

    it('keeps dated operations when the 49° North snow table is blank', () => {
        expect(parse(html.replace('2"', '--').replace('reopening Friday', 'if high winds persist'))).toMatchObject({
            status: 'unknown', lifts: { open: 0 }, trails: { open: 0 }, reportedAt: '2026-12-15T15:33:00.000Z',
        });
        const row = parse(html.replace('2"', '--'));
        expect(row.status).toBe('temporarily-closed');
        expect(row.snowByLocation).toBeUndefined();
        expect(row.snowReportedOn).toBeUndefined();
        expect(row.snowfallCm).toBeUndefined();
    });

    it('requires one identified 49° North panel and a single valid report time', () => {
        expect(() => parse(html + html)).toThrow(/Missing 49° North report/);
        expect(() => parse(html.replace('49 North', 'Other resort'))).toThrow(/Missing 49° North report/);
        expect(() => parse(html.replace('7:33am', '7:63am'))).toThrow(/report time/);
    });

    it('uses dated closure notes at 49° North through local midnight only', () => {
        const row = parse(html);
        expect(row).toMatchObject({ reportedAt: '2026-12-15T15:33:00.000Z', status: 'temporarily-closed', snowfallCm: 5.08 });
        expect(skiDayStatus(row, Date.parse('2026-12-16T07:59:59Z'))).toBe('temporarily-closed');
        expect(skiDayStatus(row, Date.parse('2026-12-16T08:00:00Z'))).toBe('unknown');
        expect(parse(html.replace('12/14-12/17', '12/01-12/05')).status).toBe('unknown');
        expect(parse(html.replace('closed', 'open')).status).toBe('unknown');
        expect(parse(html.replaceAll('>0<', '>1<')).status).toBe('unknown');
        expect(parse(html.replaceAll('>0<', '>1<').replace('closed', 'open')).status).toBe('limited');
        expect(() => parse(html.replace('12/15/26', '12/16/26'))).toThrow();
    });
});
