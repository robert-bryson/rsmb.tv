import { describe, expect, it } from 'vitest';
import scorecard from '../../projects/ski-status/research/visitor-facilities/coverage.csv?raw';
import { skiAreas } from '../features/ski-status/catalog';
import { mountainView } from '../features/ski-status/mountainView';
import { layoutPlaces, placeFile, placeGroups, placesSchema, type ResortPlace } from '../features/ski-status/resortPlaces';
import { networks } from './helpers/skiMountains';

const inputs = import.meta.glob('../../projects/ski-status/data/resort-places/*.json', { eager: true, import: 'default' });
const resorts = Object.fromEntries(Object.entries(inputs).map(([file, raw]) =>
    [file.split('/').at(-1)!.slice(0, -5), placesSchema.parse(raw)]));
const sunPeaks = resorts['sun-peaks-resort'];

function inside({ point: [x, y], outline }: ResortPlace) {
    let odd = false;
    for (let i = 1; outline && i < outline.length; i++) {
        const [ax, ay] = outline[i - 1], [bx, by] = outline[i];
        if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) odd = !odd;
    }
    return odd;
}

describe('reviewed resort places', () => {
    it('agrees with every batch, including areas held for review', () => {
        const [header, ...lines] = scorecard.trim().split(/\r?\n/);
        const keys = header.split(',');
        const rows = lines.map(line => Object.fromEntries(line.split(',').map((value, index) => [keys[index], value])));
        expect(rows.length).toBe(403);
        expect(new Set(rows.map(row => row.area)).size).toBe(rows.length);
        for (const [index, row] of rows.entries()) {
            expect(+row.batch).toBe(1 + Math.floor(index / 10));
            const pins = resorts[row.area]?.places ?? [];
            expect(pins, row.area).toHaveLength(+row.pins);
            expect(+row.linkedToExisting + +row.newPins).toBe(pins.length);
            expect(pins.filter(p => p.precision === 'lot')).toHaveLength(+row.lots);
            expect(pins.filter(p => p.precision === 'site')).toHaveLength(+row.sites);
            const options = placeGroups(pins).flatMap(g => g.items);
            expect(options).toHaveLength(+row.tenants + pins.length);
            expect(options).toHaveLength(+row.mapLabels + +row.directoryLabels);
            if (pins.length) expect(resorts[row.area].season).toBe(row.season);
        }
        const pilot = [
            'angel-fire-resort', 'big-white-ski-resort', 'cortina-d-ampezzo', 'fernie-alpine-resort', 'mt-baker-ski-area',
            'nelson-nordic-ski-club', 'snowbird', 'sun-peaks-resort', 'val-gardena-alpe-di-siusi',
        ];
        expect(Object.keys(resorts).sort()).toEqual([...pilot, ...rows.filter(r => +r.pins).map(r => r.area)].sort());
        expect(placeFile('unknown-area')).toBeUndefined();
    });

    it('keeps points local and menu destinations distinct', () => {
        for (const [id, data] of Object.entries(resorts)) {
            expect(placeFile(id)).toBeTruthy();
            const options = placeGroups(data.places).flatMap(g => g.items.map(t => [t.name, t.place.name].join('|')));
            expect(new Set(options).size, id).toBe(options.length);
            const area = skiAreas.find(item => item.id === id)!;
            const outline = mountainView(area, networks[id]).outline;
            for (const place of data.places) {
                for (const point of [place.point, ...(place.outline ?? [])]) {
                    for (const axis of [0, 1]) {
                        const values = outline.map(p => p[axis]);
                        expect(point[axis], place.name).toBeGreaterThan(Math.min(...values) - 0.05);
                        expect(point[axis], place.name).toBeLessThan(Math.max(...values) + 0.05);
                    }
                }
                if (place.kind === 'Parking') {
                    if (place.aerialPoint) {
                        expect(data.imagery?.provider).toBe('USDA NAIP');
                        expect(place.precision).toBe('site');
                        expect(place.outline).toBeUndefined();
                    } else expect(inside(place), place.name).toBe(true);
                }
            }
        }
    });

    it('keeps aerial checks separate from terrain, existing markers and lot boundaries', () => {
        const areas = Object.keys(resorts).filter(id => resorts[id].imagery);
        expect(areas).toHaveLength(21);
        const bases = areas.filter(id => !networks[id]);
        expect(bases).toHaveLength(7);
        for (const id of bases) {
            const view = mountainView(skiAreas.find(a => a.id === id)!);
            expect([...view.lifts, ...view.runs, ...view.trails]).toHaveLength(0);
            const [lon, lat] = view.landmarks[0].point;
            for (const { point } of resorts[id].places) {
                expect(Math.hypot((point[0] - lon) * Math.cos(lat * Math.PI / 180), point[1] - lat) * 111195).toBeLessThan(250);
            }
        }
        const data = resorts['silverton-mountain'];
        expect(data.places.map(p => p.kind)).toEqual(['Parking']);
        const parking = data.places[0];
        for (const changes of [{ imagery: undefined }, { imagery: resorts['cupid-valley'].imagery },
            { places: [{ ...parking, precision: 'lot' }] }, { places: [{ ...parking, kind: 'Lodges' }] },
            { places: [{ ...parking, osm: 'way/123' }] }, { places: [parking, parking] }]) {
            expect(placesSchema.safeParse({ ...data, ...changes }).success).toBe(false);
        }
        expect(placesSchema.safeParse({ ...sunPeaks, license: undefined }).success).toBe(false);
        const lodge = resorts['cupid-valley'].places[0];
        expect(lodge.overture).toBeTruthy();
        expect(placesSchema.safeParse({ ...resorts['cupid-valley'], places: [{ ...lodge, overture: undefined }] }).success).toBe(false);
    });

    it('keeps directory evidence separate from the map locating the building', () => {
        const data = resorts['stevens-pass'];
        const lodge = data.places.find(p => p.name === 'Pacific Crest Lodge')!;
        const sheet = lodge.tenantSheets!['Fall Line Sports'];
        expect(sheet).not.toBe(lodge.sheet);
        expect(data.sourceLabels![lodge.sheet]).toContain('2026/27');
        expect(data.places.filter(p => p.kind === 'Parking')).toHaveLength(11);
        for (const tenantSheets of [{ 'Fall Line Sports': 'absent' }, { unknown: lodge.sheet }]) {
            expect(placesSchema.safeParse({ ...data, places: [{ ...lodge, tenantSheets }] }).success).toBe(false);
        }
        expect(placesSchema.safeParse({ ...data, season: '2026/28' }).success).toBe(false);
    });

    it('does not infer an overnight area, emergency station or lot from a road entrance', () => {
        const sites = resorts.snowbird.places;
        expect(sites.filter(s => s.precision === 'junction').map(s => s.name))
            .toEqual(['Entry 1', 'Entry 2', 'Entry 3', 'Entry 4']);
        expect(sites.some(s => s.kind === 'Parking')).toBe(false);
        expect(Object.values(resorts).flatMap(r => r.places).some(s => /patrol|first aid/i.test(s.name))).toBe(false);
        expect(sunPeaks.places.filter(s => s.kind === 'Parking').map(s => s.name))
            .toEqual(['Parking P1', 'Parking P2', 'Parking P3', 'Parking P5']);
    });

    it('rejects missing source sheets, duplicate features and broken rings', () => {
        const lot = sunPeaks.places.find(p => p.outline)!;
        for (const places of [[lot, lot], [{ ...lot, sheet: 'absent' }], [{ ...lot, outline: lot.outline!.slice(1) }]]) {
            expect(placesSchema.safeParse({ ...sunPeaks, places }).success).toBe(false);
        }
    });

    it('shows one real pin for a shared building and lets a selection win a collision', () => {
        const rows = placeGroups(sunPeaks.places).flatMap(group => group.items);
        const lodge = rows.find(r => r.name === 'Village Day Lodge')!.place;
        expect(rows.find(r => r.name === 'Café Soleil')?.place).toBe(lodge);
        const other = rows.find(r => r.name === 'Parking P3')!.place;
        const project = () => ({ x: 50, y: 50, covered: false });
        const sites = [lodge, other];
        expect(layoutPlaces(sites, undefined, project, 100, 100, [])).toEqual([{ place: lodge, x: 50, y: 50 }]);
        expect(layoutPlaces(sites, other, project, 100, 100, [])).toEqual([{ place: other, x: 50, y: 50 }]);
        expect(layoutPlaces(sites, other, () => ({ ...project(), covered: true }), 100, 100, [])).toHaveLength(0);
    });
});
