import { describe, expect, it, vi } from 'vitest';
import { readResortAccess } from '../../shared/skiResortAccess';
import { skiAreas } from '../features/ski-status/catalog';
import { skiResortAccess } from '../features/ski-status/resortAccessData';
import { cameraCaption, cameraPinCaption, layoutCameraPins, resortCameraPins, type CameraPin } from '../features/ski-status/resortCameraMap';
import { cameraLink, cameraMedia, cameraSnapshot, type WebcamRecords } from '../features/ski-status/resortCameras';
import type { Map as MapLibreMap } from '../maps/maplibre';
import { view } from './helpers/skiMountains';

const area = skiAreas.find(item => item.id === 'fernie-alpine-resort')!;
const mountain = view(area.id);
const webcams = skiResortAccess.get(area.id)!.webcams!;

describe('resort camera positions', () => {
    it('distinguishes reviewed lift and photo positions from area markers and offline players', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!,
            skiAreas.find(a => a.id === id)!, view(id));
        const rev = pins('revelstoke');
        expect(rev.filter(pin => pin.media?.kind === 'provider')).toHaveLength(5);
        expect(rev.find(pin => pin.name === 'Top of Stellar Chair')).toMatchObject({ bearing: 285, elevationM: 5824 * 0.3048 });
        const gnome = rev.find(pin => pin.name === 'Gnorm Powder Gnome')!;
        expect(gnome.areaOnly).toBe(true);
        expect(gnome.bearing).toBeUndefined();
        expect(gnome.elevationM).toBeUndefined();
        expect(pins('mont-rigaud').find(pin => pin.name === 'Mountain summit')).toMatchObject({
            point: [-74.33130205, 45.46441611], bearing: 305, media: { kind: 'photo' },
        });
        expect(pins('mont-blanc-quebec').filter(pin => pin.media?.kind === 'panorama' && pin.bearing === undefined)).toHaveLength(3);
        expect(pins('sasquatch-mountain-resort').find(pin => pin.name === 'Sasquatch Chair Lift Line')?.media).toBeUndefined();
    });

    it('keeps Seven Springs snapshots local and the operator gallery available on other hosts', () => {
        const records = skiResortAccess.get('seven-springs-mountain-resort')!.webcams!;
        expect(records.cameras.filter(camera => cameraMedia(camera)?.kind === 'snapshot')).toHaveLength(4);
        try {
            vi.stubGlobal('location', { hostname: 'rsmb.tv' });
            for (const camera of records.cameras) {
                expect(cameraMedia(camera)).toBeUndefined();
                expect(cameraLink(camera, records.source)).toBe(records.source);
            }
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('links all six Copper Mountain feeds to the operator on hosted sites', () => {
        const records = skiResortAccess.get('copper-mountain')!.webcams!;
        const cameras = records.cameras.filter(camera => cameraSnapshot(camera));
        expect(cameras).toHaveLength(6);
        try {
            vi.stubGlobal('location', { hostname: 'rsmb.tv' });
            for (const camera of cameras) {
                expect(cameraSnapshot(camera)).toBeUndefined();
                expect(cameraMedia(camera)).toBeUndefined();
                expect(cameraLink(camera, records.source)).toBe(records.source);
            }
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('maps every in-app feed and resolves every reviewed anchor on its own mountain', () => {
        const missing: string[] = [];
        for (const resort of skiAreas) {
            const records = skiResortAccess.get(resort.id)?.webcams;
            if (!records) continue;
            const pins = resortCameraPins(records, resort, view(resort.id));
            records.cameras.forEach((camera, index) => {
                const pin = pins.find(item => item.index === index);
                if (camera.position && !pin) missing.push(resort.id + '/' + camera.name);
                const media = cameraMedia(camera);
                if (media) expect(pin?.media, resort.id + '/' + camera.name).toEqual(media);
            });
        }
        expect(missing).toEqual([]);
        expect(cameraCaption('Tram', 0)).toBe('Near Tram · Facing N');
        expect(cameraCaption('Lodge')).toBe('Near Lodge');
    });

    it('preserves the ski patrol’s intermediate compass points and leaves the moving camera unmarked', () => {
        const id = 'hoodoo-ski-area';
        const pins = resortCameraPins(skiResortAccess.get(id)!.webcams!, skiAreas.find(a => a.id === id)!, view(id));
        expect(pins.find(p => p.name === 'Top of Manzanita')).toMatchObject({ bearing: 22.5, elevationM: 5000 * 0.3048 });
        expect(cameraCaption('Manzanita', 22.5)).toBe('Near Manzanita · Facing NNE');
        expect(cameraCaption('Ed Chair', 337.5)).toBe('Near Ed Chair · Facing NNW');
        expect(pins.find(p => p.name === 'Parking lot · south end')?.bearing).toBeUndefined();
    });

    it('uses published camera heights first, then lift elevations independent of 3D scaling', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!,
            skiAreas.find(a => a.id === id)!, view(id));
        expect(pins('mt-bachelor').find(pin => pin.name.startsWith('Tumalo Mountain'))).toMatchObject({
            elevationM: view('mt-bachelor').lifts.find(lift => lift.name === 'Outback Express')!.high, bearing: 30,
        });
        const bigWhite = pins('big-white-ski-resort');
        expect(bigWhite.find(pin => pin.name === 'Bullet')?.elevationM).toBe(2195);
        expect(bigWhite.filter(pin => pin.media?.kind === 'snapshot')).toHaveLength(12);
        const copper = pins('copper-mountain');
        expect(copper.filter(pin => pin.media?.kind === 'snapshot')).toHaveLength(6);
        expect(copper.find(pin => pin.name === 'Snowstake')?.elevationM).toBeUndefined();
    });

    it('shows Big Bear live players and the Slide Peak panorama while retaining the restricted peak link', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!,
            skiAreas.find(a => a.id === id)!, view(id));
        expect(pins('bear-mountain').find(p => p.name === 'Base Area')).toMatchObject({
            elevationM: 7140 * 0.3048, bearing: 190, media: { kind: 'provider' },
        });
        expect(pins('snow-summit').filter(pin => pin.media)).toHaveLength(4);
        const valley = pins('snow-valley-mountain-resort');
        expect(valley.find(pin => pin.name === 'Peak')?.media).toBeUndefined();
        expect(valley.find(pin => pin.name === '360')).toMatchObject({
            point: [-117.036301, 34.204093], media: { kind: 'panorama' },
        });
    });

    it('places White Pass at the café overlooking the lift and keeps the feed tied to that viewpoint', () => {
        const pins = resortCameraPins(webcams, area, mountain);
        expect(pins.find(pin => pin.name === 'White Pass Chair')).toMatchObject({
            point: mountain.lifts.find(lift => lift.name === 'Timber Bowl Express Quad')!.path.at(-1),
            bearing: 298, media: { kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/rz6_8QU5iBA' },
        });
        expect(pins.find(pin => pin.name === 'Griz Cam')).toMatchObject({
            point: [-115.1175, 49.4626],
            bearing: undefined,
        });
        expect(resortCameraPins(webcams, area, view('heavenly'))).toEqual([]);
    });

    it('labels approximate areas and never infers a bearing or a site from the scene alone', () => {
        const player = { embedUrl: 'https://player.brownrice.com/embed/stevenspasssnowstake' };
        const records: WebcamRecords = { ...webcams, cameras: [
            { ...player, name: 'Snow depth', view: 'South toward the lodge',
                position: { site: 'Base', areaOnly: true, anchor: { lodge: true }, source: webcams.source, checkedOn: '2026-12-18' } },
            { ...player, name: 'Other stake', view: 'Lodge' },
        ] };
        const pins = resortCameraPins(records, area, mountain);
        expect(pins).toHaveLength(1);
        expect(pins[0]).toMatchObject({ point: area.location.lodge!.coordinates, areaOnly: true, index: 0 });
        expect(pins[0].bearing).toBeUndefined();
        expect(cameraPinCaption(pins[0])).toBe('Base · Approximate area');
    });

    it('matches new Stevens Pass players to their own front and back side lifts', () => {
        const id = 'stevens-pass';
        const resort = skiAreas.find(item => item.id === id)!;
        const map = view(id);
        const pins = resortCameraPins(skiResortAccess.get(id)!.webcams!, resort, map);
        expect(pins.filter(pin => pin.media)).toHaveLength(5);
        expect(pins.find(pin => pin.name === 'Skyline')).toMatchObject({
            point: map.lifts.find(lift => lift.name === 'Skyline Express')!.path.at(-1),
            bearing: 46, media: { src: 'https://player.brownrice.com/embed/stevenspassskyline' },
        });
        expect(pins.find(pin => pin.name === 'Jupiter')?.point).toEqual(map.lifts.find(lift => lift.name === 'Jupiter Express')!.path.at(-1));
    });

    it('requires a unique named terminal or lodge and does not infer position from the scene', () => {
        const records: WebcamRecords = {
            ...webcams, cameras: [
                { name: 'Live view', view: 'Top of White Pass' }, { name: 'Summit' },
                { name: 'Lower', location: 'Base of White Pass' }, { name: 'White Pass Quad top' },
                { name: 'Griz Day Lodge' },
            ],
        };
        const lift = mountain.lifts.find(item => item.name === 'White Pass Quad')!;
        const pins = resortCameraPins(records, area, mountain);
        expect(pins.map(pin => pin.point)).toEqual([lift.path[0], lift.path.at(-1), area.location.lodge!.coordinates]);
        const ambiguous = { ...mountain, lifts: [lift, { ...lift, name: 'White Pass Express' }] };
        expect(resortCameraPins(records, area, ambiguous).map(pin => pin.name)).toEqual(['Griz Day Lodge']);
    });

    it('uses reported heights only to disambiguate a unique named lift and only near one end', () => {
        const chair = mountain.lifts.find(lift => lift.name === 'White Pass Quad')!;
        const name = 'White Pass Chairlift';
        const records = { ...webcams, cameras: [
            { name, location: Math.round(chair.high / 0.3048).toLocaleString('en-US') + ' ft' },
            { name, location: chair.low + ' m' },
            { name, location: (chair.low + 20) + ' m' },
            { name: 'Snow stake', location: chair.high + ' m' },
            { name: 'Griz Day Lodge', location: 'Griz Day Lodge, 3,540 ft', view: 'Northwest toward the ridge' },
        ] };
        const pins = resortCameraPins(records, area, mountain);
        expect(pins.map(pin => pin.point)).toEqual([chair.path.at(-1), chair.path[0], area.location.lodge!.coordinates]);
        expect(pins[2].bearing).toBe(315);
        const short = { ...mountain, lifts: [{ ...chair, high: chair.low + 5 }] };
        expect(resortCameraPins(records, area, short).map(pin => pin.name)).toEqual(['Griz Day Lodge']);
    });

    it('keeps both sides of Snoqualmie Pass tied to their own players and mapped areas', () => {
        for (const [id, count] of [['alpental', 3], ['the-summit-at-snoqualmie', 4]] as const) {
            const records = skiResortAccess.get(id)!.webcams!;
            const pins = resortCameraPins(records, skiAreas.find(a => a.id === id)!, view(id));
            expect(pins).toHaveLength(count);
            expect(new Set(pins.map(p => p.media?.src)).size).toBe(count);
            expect(pins.every(p => p.media?.src.startsWith('https://camstreamer.com/embed/'))).toBe(true);
            expect(pins.every(p => p.name.startsWith('Alpental') === (id === 'alpental'))).toBe(true);
        }
    });

    it('rejects invalid bearings and ambiguous anchors at data ingestion', () => {
        for (const invalid of [{ bearing: 360 }, { bearing: -1 }, { anchor: { lift: 'Gold' } }, { anchor: { lodge: true, coordinates: [10, 30] } }]) {
            const checkedOn = '2026-12-18';
            const position = { site: 'Test', source: webcams.source, checkedOn, anchor: { lodge: true }, ...invalid };
            const record = { checkedOn, webcams: { ...webcams, cameras: [{ name: 'Test', position }] } };
            expect(() => readResortAccess([{ season: '2026/27', resorts: { [area.id]: record } }], [area])).toThrow();
        }
    });
});

describe('camera map layout', () => {
    it('separates opposite viewpoints and hides points behind a ridge or outside the map', () => {
        const pin = (index: number, bearing: number, lon: number): CameraPin => ({
            name: 'Camera', point: [lon, 0], site: 'Peak', link: webcams.source, index, bearing,
        });
        const project = ([x, y]: [number, number]) => ({ x: 110 + 500 * x, y: 100 - 250 * y, covered: x < 0 });
        const map = { project } as unknown as MapLibreMap;
        const pins = [pin(0, 90, 0), pin(1, 270, 0), pin(2, 0, -0.1), pin(3, 0, 1)];
        const markers = layoutCameraPins(map, project, pins, 250, 200, []);
        expect(markers).toHaveLength(2);
        expect(markers[0].angle).toBeCloseTo(90);
        expect(markers[1].angle).toBeCloseTo(-90);
        expect(markers[0].x - markers[1].x).toBeGreaterThanOrEqual(44);
        expect(markers[0].anchor).toEqual(markers[1].anchor);
    });
});
