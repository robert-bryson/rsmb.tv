import { describe, expect, it } from 'vitest';
import scorecard from '../../projects/ski-status/research/visitor-facilities/coverage.csv?raw';
import current from '../../projects/ski-status/research/visitor-facilities/parking-onsite/current.csv?raw';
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
            const pins = (resorts[row.area]?.places ?? []).filter(place => !place.sheet.startsWith('large-'));
            expect(pins, row.area).toHaveLength(+row.pins);
            expect(+row.linkedToExisting + +row.newPins).toBe(pins.length);
            const newLots = pins.filter(p => p.aerial?.method === 'winter' && p.precision === 'lot').length;
            expect(pins.filter(p => p.precision === 'lot')).toHaveLength(+row.lots + newLots);
            expect(pins.filter(p => p.precision === 'site')).toHaveLength(+row.sites - newLots);
            const options = placeGroups(pins).flatMap(g => g.items)
                .filter(t => !t.place.tenantSheets?.[t.name]?.startsWith('large-'));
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

    it('matches the current destination counts by category and separates tenants from pins', () => {
        const [header, ...lines] = current.trim().split(/\r?\n/);
        const keys = header.split(',');
        expect(lines.map(line => line.split(',')[0])).toEqual(Object.keys(resorts).sort());
        for (const line of lines) {
            const cells = line.split(',');
            const { places } = resorts[cells[0]];
            const groups = placeGroups(places);
            expect(places).toHaveLength(+cells[keys.indexOf('pins')]);
            expect(groups.flatMap(group => group.items)).toHaveLength(+cells[keys.indexOf('destinations')]);
            for (const { kind, items } of groups) expect(items).toHaveLength(+cells[keys.indexOf(kind)]);
            for (const pin of places.filter(p => p.sheet.startsWith('large-'))) {
                expect(pin.sector).toBeTruthy();
                expect(pin.aerial?.observation).toBeTruthy();
                const [lon, lat] = pin.point;
                const { provider, url } = pin.aerial!;
                if (provider === 'USDA NAIP') {
                    const [west, south, east, north] = url.split('/bbox/')[1].split('/')[0].split(',').map(Number);
                    expect(west < lon && lon < east && south < lat && lat < north).toBe(true);
                    expect(url).toContain(pin.aerial!.captured!.replaceAll('-', ''));
                } else if (provider === 'Esri World Imagery' || provider === 'GSI Japan') {
                    expect(url).toContain(provider === 'GSI Japan' ? `/${lat}/${lon}/` : `center=${lon},${lat}&`);
                } else if (provider === 'Kartverket' || provider === 'Province of British Columbia') {
                    const params = new URL(url).searchParams;
                    expect(params.get('SRS')).toBe('EPSG:4326');
                    const [west, south, east, north] = params.get('BBOX')!.split(',').map(Number);
                    expect(west < lon && lon < east && south < lat && lat < north).toBe(true);
                } else if (['Trentino 2015', 'Veneto AGEA 2024', 'South Tyrol 2023', 'Ontario Imagery', 'USGS'].includes(provider)) {
                    const params = new URL(url).searchParams;
                    const [west, south, east, north] = (params.get('BBOX') ?? params.get('bbox'))!.split(',').map(Number);
                    const x = 6378137 * lon * Math.PI / 180;
                    const y = 6378137 * Math.asinh(Math.tan(lat * Math.PI / 180));
                    expect(west < x && x < east && south < y && y < north).toBe(true);
                } else {
                    const zoom = Number(url.match(/(?:\/|TILEMATRIX=)(1[6-9])(?:\/|&)/)?.[1]);
                    const column = Math.floor((lon + 180) / 360 * 2 ** zoom);
                    const row = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) * 2 ** (zoom - 1));
                    if (provider === 'IGN France') expect(url).toContain(`TILEROW=${row}&TILECOL=${column}&`);
                    else expect(url).toContain(provider === 'swisstopo'
                        ? `/${zoom}/${column}/${row}` : `/${zoom}/${row}/${column}`);
                }
                expect(pin.aerial?.result).toEqual(pin.precision === 'site' ? 'site' : 'aligned');
            }
        }
    });

    it('keeps points local and menu destinations distinct', () => {
        for (const [id, data] of Object.entries(resorts)) {
            expect(placeFile(id)).toBe(`/projects/ski-status/data/resort-places/${id}.json`);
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
                    if (place.parkingPoint === 'area') {
                        expect(place.precision).toBe('site');
                        expect(place.osm).toMatch(/^(way|node)\//);
                        expect(place.outline).toBeUndefined();
                    } else if (place.parkingPoint) {
                        expect(place.precision).toBe('point');
                        expect(place.osm).toMatch(place.parkingPoint === 'garage' ? /^(node|way)\// : /^node\//);
                        expect(place.outline).toBeUndefined();
                    } else if (place.aerialPoint && !place.outline) {
                        if (place.sheet.startsWith('large-area-parking-') || place.aerial?.method === 'winter') {
                            expect(place.aerial?.result).toBe('site');
                            expect(place.aerial?.checkedOn).toBeTruthy();
                        } else if (place.aerial) expect(place.aerial.provider).toBe('GSI Japan');
                        else expect(data.imagery?.provider).toBe('USDA NAIP');
                        expect(place.precision).toBe('site');
                        expect(place.outline).toBeUndefined();
                    } else {
                        if (place.aerialPoint && place.aerial?.method !== 'winter') expect(place.aerial?.provider).toBe('USDA NAIP');
                        expect(inside(place), place.name).toBe(true);
                        for (const hole of place.parkingHoles ?? []) {
                            expect(inside({ ...place, outline: hole }), place.name).toBe(false);
                            for (const point of hole) expect(inside({ ...place, point }), place.name).toBe(true);
                        }
                    }
                }
            }
        }
    });

    it('requires a dated aerial and a closed outline for the original USDA parking sections', () => {
        const sections = Object.values(resorts).flatMap(data => data.places
            .filter(p => p.kind === 'Parking' && p.aerialPoint && p.outline && p.aerial?.method !== 'winter'));
        expect(sections).toHaveLength(25);
        const data = resorts['steamboat-ski-touring-center'];
        const parking = data.places.find(p => p.kind === 'Parking')!;
        expect(parking).toMatchObject({ precision: 'lot', aerialPoint: true, aerial: {
            provider: 'USDA NAIP', captured: '2023-09-26', result: 'aligned',
        } });
        const aerial = parking.aerial!;
        for (const change of [
            { outline: undefined }, { outline: parking.outline!.slice(1) },
            { aerial: { ...aerial, captured: undefined } }, { aerial: { ...aerial, checkedOn: undefined } },
            { aerial: { ...aerial, observation: undefined } }, { aerial: { ...aerial, result: 'site' } },
            { aerial: { ...aerial, provider: 'Esri World Imagery', captured: undefined,
                url: 'https://www.arcgis.com/apps/mapviewer/index.html' } },
        ]) {
            const places = data.places.map(p => p === parking ? { ...p, ...change } : p);
            expect(placesSchema.safeParse({ ...data, places }).success).toBe(false);
        }
    });

    it('distinguishes partial winter parking sections from mapped lots and unresolved sites', () => {
        const pins = Object.values(resorts).flatMap(data => data.places.filter(p => p.aerial?.method === 'winter'));
        expect(pins).toHaveLength(44);
        expect(pins.filter(p => p.aerialPoint && p.outline)).toHaveLength(35);
        expect(pins.filter(p => p.osm && p.outline)).toHaveLength(4);
        expect(pins.filter(p => p.precision === 'site' && !p.outline)).toHaveLength(5);
        const data = resorts['zao-onsen-ski-resort'];
        const section = data.places.find(p => p.name === 'P5 Yokokura ropeway parking')!;
        const aerial = section.aerial!;
        expect(aerial).toMatchObject({ provider: 'GSI Japan', result: 'aligned', method: 'winter' });
        for (const change of [
            { checkedOn: undefined }, { observation: undefined }, { result: 'site' },
            { provider: 'Esri World Imagery', url: 'https://www.arcgis.com/apps/mapviewer/index.html' },
        ]) {
            const places = data.places.map(p => p === section ? { ...p, aerial: { ...aerial, ...change } } : p);
            expect(placesSchema.safeParse({ ...data, places }).success).toBe(false);
        }
    });

    it('links winter visitors to a mapped alternative or a separate garage approach', () => {
        const links = Object.values(resorts).flatMap(data => data.places.filter(p => p.parkingAccess)
            .map(host => ({ data, host, access: host.parkingAccess! })));
        expect(links).toHaveLength(8);
        for (const { data, host, access } of links) {
            const target = data.places.find(p => p.name === access.target)!;
            if (host.kind === 'Parking') {
                expect(host.parkingPoint).toBe('garage');
                expect(target).toMatchObject({ kind: 'Access', precision: 'junction', sector: host.sector });
                expect(target.parkingPoint).toBeUndefined();
                expect(target.point).not.toEqual(host.point);
            } else {
                expect(target.kind).toBe('Parking');
                expect(target.sector).not.toBe(host.sector);
            }
            for (const bad of [{ target: host.name }, { target: 'Missing' }, { source: 'javascript:alert(1)' }]) {
                const places = data.places.map(p => p === host ? { ...p, parkingAccess: { ...access, ...bad } } : p);
                expect(placesSchema.safeParse({ ...data, places }).success).toBe(false);
            }
        }
    });

    it('rejects ambiguous garage links and day lots with no base', () => {
        const data = resorts.grandvalira;
        const garage = data.places.find(p => p.name === 'Avet parking')!;
        const approach = data.places.find(p => p.name === garage.parkingAccess!.target)!;
        const duplicate = { ...garage, osm: 'way/123', name: 'Other garage' };
        expect(placesSchema.safeParse({ ...data, places: [...data.places, duplicate] }).success).toBe(false);
        const samePoint = data.places.map(p => p === approach ? { ...p, point: garage.point } : p);
        expect(placesSchema.safeParse({ ...data, places: samePoint }).success).toBe(false);
        const bigSky = resorts['big-sky-resort'];
        const places = bigSky.places.map(p => p.name === 'Madison Base Lot' ? { ...p, sector: undefined } : p);
        expect(placesSchema.safeParse({ ...bigSky, places }).success).toBe(false);
    });

    it('requires separate photographic evidence when a map supplies the parking outline', () => {
        const data = resorts.kvitfjell;
        const section = data.places.find(p => p.aerial?.provider === 'Kartverket')!;
        const aerial = section.aerial!;
        for (const photo of [undefined, { ...aerial.photo, url: 'https://example.org/map' }]) {
            const places = data.places.map(p => p === section ? { ...p, aerial: { ...aerial, photo } } : p);
            expect(placesSchema.safeParse({ ...data, places }).success).toBe(false);
        }
    });

    it('keeps parking islands on lots and distinguishes a garage footprint from a ramp', () => {
        const deer = resorts['deer-valley-resort'];
        const lot = deer.places.find(p => p.name === 'Jordanelle gondola parking')!;
        expect(lot.parkingHoles).toHaveLength(1);
        const soldeu = resorts.grandvalira;
        const garage = soldeu.places.find(p => p.name === 'Avet parking')!;
        expect(garage.parkingPoint).toBe('garage');
        expect(garage.outline).toBeUndefined();
        for (const [data, invalid] of [
            [deer, { ...lot, parkingHoles: [lot.parkingHoles![0].slice(1)] }],
            [soldeu, { ...garage, parkingHoles: lot.parkingHoles }],
            [soldeu, { ...garage, parkingPoint: 'entrance' }],
        ] as const) {
            expect(placesSchema.safeParse({ ...data, places: [invalid] }).success).toBe(false);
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

    it('covers the remaining areas, including the pilot, with imagery for each pin', () => {
        const added = Object.values(resorts).filter(data => !data.imagery);
        const pins = added.flatMap(data => data.places).filter(p => !p.sheet.startsWith('large-'));
        expect(added).toHaveLength(391);
        expect(pins).toHaveLength(1476);
        expect(pins.every(pin => pin.aerial)).toBe(true);
        expect(pins.filter(pin => pin.aerial?.result === 'conflict')).toHaveLength(0);
        expect(pins.filter(pin => pin.aerial?.observation)).toHaveLength(82);
        expect(pins.filter(pin => pin.aerial?.result === 'unclear')).toHaveLength(0);
        expect(resorts['boyne-mountain'].places.find(pin => pin.name === 'Victor Warming House'))
            .toMatchObject({ point: [-84.9367215, 45.1611911], aerial: { result: 'corrected', method: 'lidar' } });
        expect(pins.filter(pin => pin.aerial?.method === 'lidar')).toHaveLength(6);
        expect(pins.filter(pin => pin.aerial?.result === 'site')).toHaveLength(4);
        const shops = pins.filter(pin => pin.aerial?.method === 'plan');
        expect(shops.map(pin => pin.point)).toEqual([[-119.9077501, 50.8784641], [-119.9082382, 50.8784116]]);
        for (const shop of shops) {
            expect(shop.aerial?.result).toBe('corrected');
            expect(shop.aerial?.url).toContain(`center=${shop.point.join(',')}&`);
        }
        expect(pins.filter(pin => pin.aerial?.method === 'footprint')).toHaveLength(2);
        expect(pins.filter(pin => pin.aerial?.method === 'construction')).toHaveLength(1);
        const main = resorts['donner-ski-ranch'].places[0];
        expect(main.aerial).toMatchObject({ result: 'corrected', provider: 'USDA NAIP', captured: '2024-07-30' });
        expect(main.point).toEqual(skiAreas.find(a => a.id === 'donner-ski-ranch')!.location.lodge!.coordinates);
        expect(main.osm).toBe('way/187436501');
        expect(skiAreas.find(a => a.id === 'brandywine')!.location.lodge).toMatchObject({
            coordinates: [-81.5517285, 41.2849229], approximate: true,
        });
        const changing = resorts['sundance-mountain-resort'].places;
        expect(new Set(changing.map(pin => pin.aerial?.url)).size).toBeGreaterThan(1);
        expect(changing.some(pin => pin.osm === 'node/11380236706')).toBe(false);
        expect(changing.find(pin => pin.services?.includes('Ticket Office'))).toMatchObject({
            name: 'Mountain Camp Day Lodge', precision: 'building', aerial: { result: 'aligned', provider: 'Utah County' },
        });
        expect(resorts['homewood-mountain-resort'].places.find(pin => pin.osm === 'node/2635421032'))
            .toMatchObject({ kind: 'Access', precision: 'site', aerial: { result: 'site' } });
        for (const changes of [{ captured: undefined }, { provider: 'swisstopo' }, { result: 'accurate' },
            { url: 'https://example.com/wrong' }]) {
            expect(placesSchema.safeParse({ ...resorts['donner-ski-ranch'], places: [
                { ...main, aerial: { ...main.aerial, ...changes } },
            ] }).success).toBe(false);
        }
    });

    it('keeps the latest position check separate from the original imagery grade', () => {
        const reviewed = Object.values(resorts).flatMap(data => data.places).filter(p => p.positionCheck);
        expect(reviewed).toHaveLength(265);
        expect(reviewed.filter(p => p.positionCheck?.outcome === 'confirmed')).toHaveLength(221);
        expect(reviewed.filter(p => p.positionCheck?.outcome === 'deferred')).toHaveLength(5);
        expect(reviewed.filter(p => p.positionCheck?.previous)).toHaveLength(39);
        expect(resorts['les-menuires'].places.find(p => p.name === 'Les Montagnettes')).toMatchObject({
            point: [6.542101, 45.320243],
            positionCheck: { outcome: 'corrected', previous: [6.5422833, 45.3200166] },
        });
        expect(resorts.disentis.places.find(p => p.name === 'Pizzeria Stiva Ursus')).toMatchObject({
            point: [8.841086, 46.700148],
            positionCheck: { outcome: 'corrected', previous: [8.8410722, 46.6999835] },
        });
        expect(resorts['norefjell-ski-resort'].places.find(p => p.name === 'NorefjellHytta'))
            .toMatchObject({ kind: 'Lodging', positionCheck: { previousKind: 'Dining' } });
        const lutsen = resorts['lutsen-mountains'];
        const hotel = lutsen.places.find(p => p.name === 'Eagle Ridge Resort')!;
        expect(hotel.positionCheck?.checkIn).toBe('Eagle Ridge Registration');
        expect(placesSchema.safeParse({ ...lutsen, places: [hotel] }).success).toBe(false);
        const park = resorts['park-city-mountain'];
        const spa = park.places.find(p => p.name === 'RockResorts Spa')!;
        expect(spa.point).toEqual(park.places.find(p => p.name === 'Grand Summit Hotel')!.point);
        expect(spa.positionCheck?.previous).toEqual([-111.556944, 40.6832122]);
        expect(placesSchema.safeParse({ ...park, places: [{ ...spa, point: spa.positionCheck?.previous }] }).success)
            .toBe(false);
        const k1 = resorts.killington.places.find(p => p.name === 'K-1 Lodge')!;
        expect(k1.point).toEqual(skiAreas.find(a => a.id === 'killington')!.location.lodge!.coordinates);
        expect(k1.aerial?.result).toBe('edge');
        expect(k1.positionCheck?.outcome).toBe('corrected');
    });

    it('uses the checked building, lot and lift positions without claiming a door', () => {
        const lot = resorts['nakiska-ski-area'].places.find(pin => pin.name === 'North Parking Lot')!;
        expect(lot).toMatchObject({
            point: [-115.1489808, 50.9419105], precision: 'lot', aerial: { result: 'corrected' },
        });
        expect(lot.outline!.length).toBeGreaterThan(3);
        const sweden = resorts['stoten-i-salen'].places.find(pin => pin.name === 'Ski Lodge Soltorget')!;
        expect(sweden.aerial).toMatchObject({ result: 'aligned', provider: 'Lantmäteriet' });
        expect(placesSchema.safeParse({ ...resorts['stoten-i-salen'], places: [
            { ...sweden, aerial: { ...sweden.aerial, url: 'https://example.com/map/ortofoto?' } },
        ] }).success).toBe(false);
        const office = skiAreas.find(a => a.id === 'bjorkliden')!.location.lodge;
        expect(office).toMatchObject({
            name: 'Ski-pass centre by Rakkasliften', coordinates: [18.6797231, 68.4041719],
            checkedOn: '2026-12-19', source: expect.stringContaining('minkarta.lantmateriet.se/map/ortofoto'),
        });
        expect(office?.approximate).toBeUndefined();
        expect(resorts['lutsen-mountains'].places.find(pin => pin.name === 'Eagle Ridge Resort')).toMatchObject({
            point: [-90.7144074, 47.6618783], precision: 'site', aerial: { result: 'site' },
        });
        expect(skiAreas.find(a => a.id === 'lost-trail')!.location.lodge).toMatchObject({
            coordinates: [-113.9521645, 45.6920266], approximate: true,
        });
    });

    it('keeps the seasonal estimate provisional and the five lodging buildings separate from check-in', () => {
        expect(resorts['the-remarkables'].places.find(p => p.name === 'Ice Bar')).toMatchObject({
            precision: 'site', point: [168.8216578, -45.0616996], aerial: { result: 'site' },
        });
        const data = resorts['lutsen-mountains'];
        const lodging = data.places.find(p => p.name === 'Eagle Ridge Resort')!;
        const buildings = lodging.buildings!;
        expect(buildings.map(b => b.label)).toEqual(['B', 'C', 'D', 'E', 'F']);
        for (const b of buildings) {
            expect(inside({ ...lodging, ...b })).toBe(true);
            expect(inside({ ...lodging, outline: b.outline })).toBe(false);
        }
        expect(data.places.find(p => p.name === 'Eagle Ridge Registration')?.buildings).toBeUndefined();
        for (const changes of [{ buildingSource: undefined }, { buildings: [buildings[0], buildings[0]] },
            { buildings: [{ ...buildings[0], outline: buildings[0].outline.slice(1) }] }]) {
            expect(placesSchema.safeParse({ ...data, places: [{ ...lodging, ...changes }] }).success).toBe(false);
        }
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

    it('replaces only the reviewed destinations and keeps the new evidence on their cards', () => {
        for (const [area, previous, current, provider] of [
            ['big-powderhorn', 'way/961145258', 'way/961145259', 'USDA NAIP'],
            ['vail-mountain', 'way/702165157', 'way/89626060', 'USDA NAIP'],
            ['niseko-united', 'node/1957047107', 'way/194743392', 'GSI Japan'],
            ['plain-valley-ski-trails', 'node/4233521499', 'way/1297258380', 'USDA NAIP'],
        ]) {
            const pins = resorts[area].places;
            expect(pins.some(p => p.osm === previous)).toBe(false);
            expect(pins.find(p => p.osm === current)).toMatchObject({
                precision: 'building', aerial: { result: 'corrected', provider, support: expect.stringMatching(/^https:/) },
            });
        }
        const data = resorts['sundance-mountain-resort'];
        const lodge = data.places.find(p => p.name === 'Mountain Camp Day Lodge')!;
        for (const changes of [{ support: 'javascript:alert(1)' }, { observation: undefined }, { provider: 'Esri Clarity' }]) {
            expect(placesSchema.safeParse({ ...data, places: [{ ...lodge, aerial: { ...lodge.aerial, ...changes } }] }).success)
                .toBe(false);
        }
    });

    it('does not infer an overnight area, emergency station or lot from a road entrance', () => {
        const sites = resorts.snowbird.places;
        expect(sites.filter(s => s.precision === 'junction').map(s => s.name))
            .toEqual(['Entry 1', 'Entry 2', 'Entry 3', 'Entry 4']);
        expect(sites.some(s => s.kind === 'Parking' && !s.sheet.startsWith('large-area-parking-'))).toBe(false);
        const firstAid = Object.values(resorts).flatMap(r => r.places).filter(s => /patrol|first aid/i.test(s.name));
        expect(firstAid).toMatchObject([{
            name: 'Alpine Lodge first aid', kind: 'Services', precision: 'point', sector: 'Alpine',
            aerial: { result: 'aligned' },
        }]);
        expect(resorts['palisades-tahoe'].sources[firstAid[0].sheet]).toContain('alp-direct-ada-path-11x85-lev1.pdf');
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
