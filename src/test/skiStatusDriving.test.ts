import { describe, expect, it, vi } from 'vitest';
import areas from '../../projects/ski-status/data/areas.json';
import corridors from '../../projects/ski-status/data/driving-corridors.json';
import roadApproaches from '../../projects/ski-status/research/road-approaches.json';
import { drivingBulletinMatches, drivingBulletinState, drivingDistanceMeters, normalizeCameraRoad, normalizeDrivingDirection, normalizeDrivingRoad,
    type DrivingBulletin, type DrivingProvider, type DrivingSegment } from '../../shared/skiDriving';
import { readDrivingCatalog } from '../../shared/skiDrivingCatalog';
import { approachLine, drivingApproachReports, drivingCameraImage, drivingCameraProvider, drivingCameraProviders, drivingMapFeatures, nearestDrivingCameras, roadReportState, shortlistCamera } from '../features/ski-status/drivingView';
import { skiAreas } from '../features/ski-status/catalog';
import { skiResortAccess } from '../features/ski-status/resortAccessData';
import type { SkiDriving } from '../features/ski-status/useSkiDriving';

const now = Date.parse('2026-11-22T12:00:00Z');
const checkedAt = '2026-11-22T11:55:00Z';
const point = [-121.09, 47.745] as [number, number];
const bulletin: DrivingBulletin = { id: '101', direction: 'east', road: 'US-2', title: 'Road closed', point,
    kind: 'closure', source: 'https://wsdot.com/' };

describe('winter driving catalog', () => {
    const catalog = readDrivingCatalog(corridors, roadApproaches, areas);

    it('shares pass markers, merges reviewed routes, and keeps directional approaches distinct', () => {
        expect(Object.values(catalog.approaches).flat()).toHaveLength(
            Object.values(roadApproaches.approachesByArea).flat().length + 2);
        const routes = catalog.approaches['stevens-pass'];
        expect(routes.map(route => route.direction)).toEqual(['east', 'west']);
        expect(routes[0].passIds).toEqual(['us-wa-stevens-pass']);
        expect(routes[1].passIds).toEqual([]);
        expect(routes[0].arrivalId).toBe(routes[1].arrivalId);
        const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'idle', feed: { providers: {} } };
        const markers = drivingMapFeatures(data);
        const passes = markers.filter(marker => marker.kind === 'pass');
        expect(new Set(passes.map(pass => pass.id)).size).toBe(Object.keys(roadApproaches.mountainPasses).length);
        expect(markers.filter(marker => marker.kind === 'parking')).toHaveLength(Object.keys(corridors.arrivals).length);
    });

    it('publishes connected road sections that end at parking points', () => {
        for (const [id, arrival] of Object.entries(catalog.arrivals)) {
            expect(arrival.connector.line.at(-1), id).toEqual(arrival.point);
            expect(arrival.connector.osmWays.length, id).toBeGreaterThan(0);
            expect(skiResortAccess.get(arrival.areaId)?.parking?.map(lot => lot.name), id).toContain(arrival.parkingRecord);
        }
        const [route] = catalog.approaches['whistler-blackcomb'];
        expect(approachLine(route, catalog.arrivals).at(-1)?.at(-1)).toEqual(catalog.arrivals['whistler-creekside'].point);
        for (const [id, routes] of Object.entries(catalog.approaches)) {
            for (const route of routes) {
                if (!route.segments?.length || !route.arrivalId) continue;
                const lines = approachLine(route, catalog.arrivals);
                for (let i = 1; i < lines.length; i++) {
                    expect(lines[i][0], id).toEqual(lines[i - 1].at(-1));
                }
            }
        }
    });

    it('rejects a connector that ends elsewhere and a route with an unknown pass', () => {
        const moved = structuredClone(corridors);
        moved.arrivals.alpental.point = [-121.40, 47.42];
        expect(() => readDrivingCatalog(moved, roadApproaches, areas)).toThrow(/does not end at its entrance/);
        const unknown = structuredClone(corridors);
        unknown.approaches['stevens-pass-eastbound'].passIds = ['unknown-pass'];
        expect(() => readDrivingCatalog(unknown, roadApproaches, areas)).toThrow(/Unknown or unrelated mountain pass/);
    });

    it('rejects a reviewed road section disconnected from the entrance connector', () => {
        const disconnected = structuredClone(corridors);
        disconnected.approaches['stevens-pass-eastbound'].segments[0].line.pop();
        expect(() => readDrivingCatalog(disconnected, roadApproaches, areas)).toThrow(/Disconnected driving section/);
    });
});

describe('road bulletin scope and freshness', () => {
    it('normalizes numbered routes without merging alternate routes or interstate and state routes', () => {
        expect(normalizeDrivingRoad('us-002A')).toBe('US 2A');
        expect(normalizeDrivingRoad('BC 99')).toBe(normalizeDrivingRoad('Highway 99'));
        expect(normalizeDrivingRoad('I-90')).not.toBe(normalizeDrivingRoad('SR 90'));
        expect(normalizeDrivingDirection('EASTBOUND')).toBe('east');
        expect(normalizeDrivingDirection('Unknown')).toBeUndefined();
    });

    it('requires the same road, direction, and overlapping mileposts', () => {
        const segment: DrivingSegment = { road: 'US 2', direction: 'east', mileposts: [62, 64.5] };
        expect(drivingBulletinMatches({ ...bulletin, mileposts: [65, 66] }, segment)).toBe(false);
        expect(drivingBulletinMatches({ ...bulletin, mileposts: [64.5, 63] }, segment)).toBe(true);
        expect(drivingBulletinMatches({ ...bulletin, direction: 'west', mileposts: [63, 64] }, segment)).toBe(false);
        expect(drivingBulletinMatches({ ...bulletin, direction: undefined, mileposts: [63, 64] }, segment)).toBe(false);
        expect(drivingBulletinMatches({ ...bulletin, direction: 'both', mileposts: [63, 64] }, segment)).toBe(true);
        expect(drivingBulletinMatches({ ...bulletin, road: 'SR 2', mileposts: [63, 64] }, segment)).toBe(false);
    });

    it('does not move a closure past the turn onto a resort route or onto a parallel road', () => {
        const segment: DrivingSegment = { road: 'US 2', direction: 'east', line: [[-121.1, 47.745], [-121.089, 47.745]] };
        expect(drivingBulletinMatches(bulletin, segment)).toBe(true);
        expect(drivingBulletinMatches({ ...bulletin, point: [-121.088, 47.745] }, segment)).toBe(false);
        expect(drivingBulletinMatches({ ...bulletin, point: [-121.09, 47.746] }, segment)).toBe(false);
        expect(drivingBulletinMatches({ ...bulletin, road: 'US 2A' }, segment)).toBe(false);
    });

    it('matches a line that covers the reviewed section and excludes crossings and lines beyond it', () => {
        const segment: DrivingSegment = { road: 'US 2', direction: 'east', line: [[-121.1, 47.745], [-121.089, 47.745]] };
        const matches = (line: NonNullable<DrivingBulletin['line']>) =>
            drivingBulletinMatches({ ...bulletin, point: line[0], line }, segment);
        expect(matches([[-121.109, 47.7451], [-121.08, 47.7451]])).toBe(true);
        expect(matches([[-121.08, 47.745], [-121.089, 47.745]])).toBe(false);
        expect(matches([[-121.08, 47.745], [-121.0889, 47.745]])).toBe(false);
        expect(matches([[-121.09, 47.74], [-121.09, 47.745], [-121.09, 47.75]])).toBe(false);
        expect(matches([[-121.109, 47.7454], [-121.08, 47.7454]])).toBe(false);
    });

    it('matches an uphill closure past Snowbird to Alta only', () => {
        const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
        const alta = catalog.approaches.alta[0].segments?.[0];
        const snowbird = catalog.approaches.snowbird.find(route => route.id === 'snowbird-entry-2-uphill')?.segments?.[0];
        const location = alta?.line?.at(-2);
        expect(alta && snowbird && location).toBeTruthy();
        const closure = { ...bulletin, road: 'SR-210', point: location! };
        expect(drivingBulletinMatches(closure, alta!)).toBe(true);
        expect(drivingBulletinMatches(closure, snowbird!)).toBe(false);
    });

    it('separates a current event from a future event and an old observation', () => {
        const feed = { provider: 'wsdot', checkedAt } as const;
        const state = (entry: DrivingBulletin) => drivingBulletinState(entry, feed, now, true);
        expect(state(bulletin)).toBe('active');
        expect(state({ ...bulletin, startsAt: '2026-11-22T13:00:00Z' })).toBe('scheduled');
        expect(state({ ...bulletin, advisory: true })).toBe('advisory');
        expect(state({ ...bulletin, advisory: true, startsAt: '2026-11-22T13:00:00Z' })).toBe('advisory');
        expect(state({ ...bulletin, startsAt: '2026-11-22T13:00:00Z', endsAt: checkedAt })).toBe('advisory');
        expect(state({ ...bulletin, endsAt: '2026-11-22T12:00:00Z' })).toBe('advisory');
        expect(state({ ...bulletin, kind: 'condition', observedAt: '2026-11-22T02:00:00Z' })).toBe('stale');
        expect(drivingBulletinState(bulletin, { ...feed, checkedAt: '2026-11-22T11:45:00Z' }, now, true)).toBe('stale');
        expect(drivingBulletinState(bulletin, feed, now, false)).toBe('stale');
    });

    it('keeps a nearby opposite-direction alert out of matching reports after refresh and outage', () => {
        const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
        const route = catalog.approaches['stevens-pass'][0];
        const line = route.segments?.[0].line;
        expect(line?.length).toBeGreaterThan(1);
        const coordinates = line![1];
        const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
            wsdot: { reportsReady: true, camerasReady: false, reportsStatus: 'available', reports: {
                file: 'reports.json', data: { version: 1, provider: 'wsdot', checkedAt,
                    entries: [{ ...bulletin, point: coordinates }, { ...bulletin, id: '102', direction: 'west', point: coordinates }] },
            } },
        } } };
        const { exact, nearby } = drivingApproachReports(data, 'stevens-pass', coordinates, route);
        expect(exact.map(report => report.entry.id)).toEqual(['101']);
        expect(nearby.map(report => report.entry.id)).toEqual(['102']);
        expect(roadReportState(data, 'wsdot')).toBe('current');
        const outage = { ...data, feedStatus: 'unavailable' } as const;
        expect(roadReportState(outage, 'wsdot')).toBe('unavailable');
        expect(drivingApproachReports(outage, 'stevens-pass', coordinates, route).exact[0].state).toBe('stale');
        expect(drivingMapFeatures(outage).some(feature => feature.kind === 'report')).toBe(false);
    });

    it('calculates straight-line distance across the antimeridian', () => {
        expect(drivingDistanceMeters([179.5, 0], [-179.5, 0])).toBeCloseTo(111_194.9266, 3);
    });
});

describe('road cameras', () => {
    const camera = { id: '519', name: 'Whistler Village Gate', road: 'BC 99', point,
        source: 'https://www.drivebc.ca/cameras/519', image: 'https://www.drivebc.ca/images/519.jpg?t=10', imageUpdatedAt: checkedAt };
    it('requires the exact 511 provider and lens and checks the age of dated Montana frames', () => {
        const show = (provider: DrivingProvider, id: string, image: string, time = now) =>
            drivingCameraImage({ provider, entry: { ...camera, id, image }, available: true }, time);
        const idaho = 'https://511.idaho.gov/map/Cctv/518';
        expect(show('itd', '381-518', idaho)).toContain(idaho);
        expect(show('udot', '381-518', idaho)).toBeUndefined();
        expect(show('itd', '381-519', idaho)).toBeUndefined();
        expect(show('itd', '381-518', idaho + '?redirect=1')).toBeUndefined();
        const mdt = 'https://mdt.mt.gov/other/WebAppData/External/RRS/RWIS/Lookout-Pass-150000-00-11-22-2026-04-55-1.jpg';
        expect(show('mdt', '150000-00', mdt)).toBe(mdt);
        expect(show('mdt', '150000-01', mdt)).toBeUndefined();
        expect(show('mdt', '150000-00', mdt, now + 3600_000)).toBeUndefined();
    });

    it('checks the Alaska frame time and refuses images borrowed from another public camera', () => {
        const image = 'https://dotdeswus2prodrwissto01.blob.core.windows.net/images/Vid-000351043-00-02-2026-11-22-11-55.jpg';
        const entry = { ...camera, id: '43-2', image, imageUpdatedAt: new Date(checkedAt).toISOString() };
        const show = (item = entry, time = now) => drivingCameraImage({ provider: 'alaska', entry: item, available: true }, time);
        expect(show()).toBe(image);
        expect(show({ ...entry, id: '43-1' })).toBeUndefined();
        expect(show({ ...entry, image: image.replace('11-55', '11-51') })).toBeUndefined();
        expect(show(entry, now + 3600_000)).toBeUndefined();
        const ny = { ...camera, id: '34449-R1_071.flv.png', image: 'https://public.carsprogram.org/cameras/NYSDOT/R1_071.flv.png' };
        expect(drivingCameraImage({ provider: '511ny', entry: ny, available: true }, now)).toContain(ny.image);
        expect(drivingCameraImage({ provider: '511mn', entry: ny, available: true }, now)).toBeUndefined();
    });

    it('accepts only reviewed Tirol snapshot paths on loopback', () => {
        const source = 'https://verkehrsinformation.tirol.gv.at/web/html/wc.html';
        const photo = 'https://webcams.tirol.gv.at/ftpb188/aktuell/cam1.jpg';
        const motorway = 'https://webcams2.asfinag.at/webcamviewer/CamPicServlet?user=webcamstartseite&wcsid=A012_035,850_Q_00112401';
        const preview = (image: string, url = source) => drivingCameraImage({
            entry: { ...camera, image, source: url }, provider: 'tirol', available: true,
        }, now);
        expect(preview(photo)).toContain(photo + '?t=');
        expect(preview(motorway)).toContain(motorway + '&t=');
        expect(preview(photo, 'https://example.org/')).toBeUndefined();
        expect(preview(photo + '/extra.jpg')).toBeUndefined();
        expect(preview(motorway + '&url=elsewhere')).toBeUndefined();
        expect(drivingCameraProvider(skiAreas.find(a => a.id === 'mayrhofen')!)).toBe('tirol');
        try {
            vi.stubGlobal('location', { hostname: 'example.org' });
            expect(preview(photo)).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('keeps Scottish previews local and matches the agency, gate and lens', () => {
        const source = 'https://www.traffic.gov.scot/traffic-cameras';
        const preview = (id: string, link = source) =>
            drivingCameraImage({ provider: 'trafficScotland', entry: { ...camera, id, source: link }, available: true }, now);
        expect(preview('100-174')).toContain('/.cache/ski-driving/traffic-scotland/100-174?t=');
        expect(preview('100-174', 'https://example.org/')).toBeUndefined();
        expect(preview('100-174/extra')).toBeUndefined();
        expect(preview('28-47')).toBeUndefined();
        const entry = { ...camera, id: 'glenshee', image: 'https://www.snowgatecameras.co.uk/glenshee/image00003.jpg' };
        const gate = (id: string) => drivingCameraImage({ provider: 'snowgate', entry: { ...entry, id }, available: true }, now);
        expect(gate('glenshee')).toContain(entry.image);
        expect(gate('braemar')).toBeUndefined();
        expect(drivingCameraProviders(skiAreas.find(a => a.id === 'glenshee-ski-centre')!)).toEqual(['snowgate', 'trafficScotland']);
        try {
            vi.stubGlobal('location', { hostname: 'example.org' });
            expect(preview('100-174')).toBeUndefined();
            expect(gate('glenshee')).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('restricts new highway snapshots to their own agency and approved paths', () => {
        const show = (provider: DrivingProvider, image: string) =>
            drivingCameraImage({ provider, entry: { ...camera, id: '10-10', image }, available: true }, now);
        const images = {
            nddot: 'https://www.dot.nd.gov/travel-info/cameras/US2RP51Raywest.jpg',
            goky: 'https://www.trimarc.org/images/milestone/CCTV_05_71_0103.jpg',
            in511: 'https://public.carsprogram.org/cameras/IN/INDOT_711_R-4shxBU4o7Op4Ku.flv.png',
            kandrive: 'https://kscam.carsprogram.org/D6_MeadeStateLake_N.jpg',
            ak511: 'https://511.alaska.gov/map/Cctv/10',
            pei511: 'https://511.gov.pe.ca/map/Cctv/10',
            mass511: 'https://public.carsprogram.org/cameras/MA/432530-fullJpeg.jpg',
            ia511: 'https://atmsqf.iowadot.gov/snapshots/public/RWIS/RWIS_27-00.jpg',
            ne511: 'https://dot511.nebraska.gov/images/vid-005080014-02.jpg',
            vdot: 'https://snapshot.vdotcameras.com/thumbs/HamptonRoads227.flv.png',
            yukon511: 'https://511yukon.ca/map/Cctv/10',
        };
        const mosaic = 'https://6855e4345af72.streamlock.net:1935/thumbnail?application=lexington-live&streamname=lex-cam-052.stream&fitmode=stretch&size=600x400';
        expect(show('goky', mosaic)).toBe(mosaic + '&t=' + Math.floor(now / 60_000));
        expect(show('goky', mosaic + '&key=test')).toBeUndefined();
        expect(show('nddot', mosaic)).toBeUndefined();
        for (const provider of Object.keys(images) as (keyof typeof images)[]) {
            const image = images[provider];
            expect(show(provider, image)).toBe(image + '?t=' + Math.floor(now / 60_000));
            expect(show(provider, image + '?other=1')).toBeUndefined();
            expect(show(provider, image.replace('https://', 'https://example.org/'))).toBeUndefined();
            expect(show(provider === 'ia511' ? 'ne511' : 'ia511', image)).toBeUndefined();
        }
    });

    it('checks the station and lens before loading a Black Hills or DriveNC image', () => {
        const show = (provider: DrivingProvider, id: string, image: string) =>
            drivingCameraImage({ provider, entry: { ...camera, id, image }, available: true }, now);
        const sd = 'https://sd.cdn.iteris-atis.com/camera_images/CSDDWD/0/latest.jpg';
        expect(show('sd511', 'CSDDWD-0', sd)).toBe(sd + '?t=' + Math.floor(now / 60_000));
        expect(show('sd511', 'CSDDWD-1', sd)).toBeUndefined();
        expect(show('sd511', 'CSDKEY-0', sd)).toBeUndefined();
        expect(show('sd511', 'CSDDWD-0', sd + '?other=1')).toBeUndefined();
        const nc = 'https://www.drivenc.gov/map/Cctv/4797';
        expect(show('drivenc', '4797-4797', nc)).toContain(nc);
        expect(show('drivenc', '4797-4798', nc)).toBeUndefined();
        expect(show('sd511', '4797-4797', nc)).toBeUndefined();
    });

    it('refreshes only approved WYDOT preview URLs while preserving the agency image reference', () => {
        const image = 'https://www.wyoroad.info/web-cam/cache?ref=' + 'A'.repeat(118) + '==';
        const entry = { ...camera, id: 'WYO22Wilson-east', source: 'https://www.wyoroad.info/highway/webcameras/view?site=WYO22Wilson', image };
        const show = (url: string) => drivingCameraImage({ provider: 'wydot', entry: { ...entry, image: url }, available: true }, now);
        expect(show(image)).toBe(image + '&t=' + Math.floor(now / 60_000));
        for (const url of [image + '#a', image + '&url=other', image.replace('www.', 'test.'), image.replace('ref=', 'ref=../')]) {
            expect(show(url)).toBeUndefined();
        }
        expect(drivingCameraImage({ provider: 'wydot', entry, available: false }, now)).toBeUndefined();
        expect(drivingCameraImage({ provider: 'manitoba511', entry, available: true }, now)).toBeUndefined();
    });

    it('loads only the selected Mobilitat GIF locally and requires a capture time elsewhere', () => {
        const image = 'https://imgs.mobilitat.ad/prod/ElTarter.gif';
        const show = (url: string, id = 'ElTarter') => drivingCameraImage({ provider: 'mobilitat', available: true,
            entry: { ...camera, id, image: url, imageUpdatedAt: undefined } }, now);
        expect(show(image)).toBe(image + '?t=' + Math.floor(now / 60_000));
        expect(show(image, 'Soldeu')).toBeUndefined();
        expect(show(image.replace('prod/', 'prod/../'), '../ElTarter')).toBeUndefined();
        expect(show(image + '?other')).toBeUndefined();
        try {
            vi.stubGlobal('location', { hostname: 'rsmb.tv' });
            expect(show(image)).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('requires a current Fintraffic timestamp and a matching image even on localhost', () => {
        const image = 'https://weathercam.digitraffic.fi/C1250901.jpg';
        const show = (url: string, time?: string) => drivingCameraImage({ provider: 'fintraffic', available: true,
            entry: { ...camera, id: 'C1250901', image: url, imageUpdatedAt: time } }, now);
        expect(show(image, checkedAt)).toBe(image + '?t=' + Date.parse(checkedAt));
        expect(show(image)).toBeUndefined();
        expect(show(image, '2026-11-22T10:59:59Z')).toBeUndefined();
        expect(show(image.replace('0901', '0902'), checkedAt)).toBeUndefined();
        expect(show(image + '?other', checkedAt)).toBeUndefined();
    });

    it('checks the camera name and capture time on NMRoads previews even on localhost', () => {
        const url = 'https://nmroads.com/RealMapWAR/GetCameraImage?ts=0&cameraName=NM536%40NM14';
        const show = (image: string, imageUpdatedAt?: string) => drivingCameraImage({ provider: 'nmroads', available: true,
            entry: { ...camera, id: 'NM536@NM14', image, imageUpdatedAt } }, now);
        expect(show(url, checkedAt)).toBe(url + '&' + Date.parse(checkedAt));
        expect(show(url)).toBeUndefined();
        expect(show(url, new Date(now - 61 * 60_000).toISOString())).toBeUndefined();
        expect(show(url, new Date(now + 1).toISOString())).toBeUndefined();
        for (const other of [url + '&extra', url.replace('NM14', 'NM13'), url.replace('.com/', '.com.example/')]) {
            expect(show(other, checkedAt)).toBeUndefined();
        }
        expect(normalizeCameraRoad('NM-536')).toBe('SR 536');
    });

    it('preserves Mi Drive image queries and rejects unrelated hosts, lens IDs and additional parameters', () => {
        const show = (image: string) => drivingCameraImage({ provider: 'midrive', available: true,
            entry: { ...camera, id: '2063', image, imageUpdatedAt: undefined } }, now);
        const root = 'https://micamerasimages.net/';
        const still = 'https://mdotjboss.state.mi.us/docs/drive/camfiles/rwis/2063.jpg';
        const bucket = root + 'image-000705020-00-00.jpg?bucket=ftp';
        const thumb = root + 'thumbs/internet_cam_025.flv.jpg?item=1';
        const stamp = Math.floor(now / 60_000);
        expect(show(bucket)).toBe(bucket + '&t=' + stamp);
        expect(show(thumb)).toBe(thumb + '&t=' + stamp);
        expect(show(still)).toBe(still + '?t=' + stamp);
        for (const invalid of [still.replace('2063', '721'), still + '?extra', bucket + '&a=1', thumb + '#frag',
            thumb.replace('.net/', '.net.example/'), bucket.replace('ftp', 'other'), root + '../a.jpg']) expect(show(invalid)).toBeUndefined();
        expect(normalizeCameraRoad('M-64')).toBe(normalizeCameraRoad('MI 64'));
        try {
            vi.stubGlobal('location', { hostname: 'rsmb.tv' });
            expect(show(bucket)).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('selects camera-only coverage by resort region and matches different local highway prefixes', () => {
        const provider = (id: string) => drivingCameraProvider(skiAreas.find(area => area.id === id)!);
        expect(provider('paoli-peaks')).toBe('in511');
        expect(provider('snow-creek')).toBe('kandrive');
        expect(drivingCameraProviders(skiAreas.find(area => area.id === 'alyeska-resort')!)).toEqual(['alaska', 'ak511']);
        expect(provider('ski-butternut')).toBe('mass511');
        expect(provider('sundown-mountain')).toBe('ia511');
        expect(provider('wintergreen-resort')).toBe('vdot');
        expect(provider('whitehorse-nordic-centre')).toBe('yukon511');
        expect(provider('killington')).toBe('newengland511');
        expect(provider('solitude-mountain-resort')).toBe('udot');
        expect(provider('banff-sunshine')).toBe('alberta511');
        expect(provider('big-sky-resort')).toBe('mdt');
        expect(provider('ski-land')).toBe('alaska');
        expect(provider('blue-mountain-resort-on')).toBe('ontario511');
        expect(provider('granite-peak')).toBe('511wi');
        expect(provider('seven-springs-mountain-resort')).toBe('511pa');
        expect(provider('gore-mountain')).toBe('511ny');
        expect(provider('lutsen-mountains')).toBe('511mn');
        expect(provider('jackson-hole-mountain-resort')).toBe('wydot');
        expect(provider('powder-ridge-connecticut')).toBe('ctroads');
        expect(provider('marble-mountain')).toBe('nl511');
        expect(normalizeCameraRoad('NL 1')).toBe(normalizeCameraRoad('Route 1'));
        expect(normalizeCameraRoad('CT 9')).toBe(normalizeCameraRoad('RT-9'));
        expect(provider('asessippi-ski-area-resort')).toBe('manitoba511');
        expect(provider('terry-peak')).toBe('sd511');
        expect(provider('pal-arinsal')).toBe('mobilitat');
        expect(provider('ordino-arcalis')).toBe('mobilitat');
        expect(provider('sugar-mountain-resort')).toBe('drivenc');
        expect(provider('boyne-mountain')).toBe('midrive');
        expect(provider('angel-fire-resort')).toBe('nmroads');
        const area = skiAreas.find(a => a.id === 'mt-rose-ski-tahoe')!;
        const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
        const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
            nvroads: { reportsReady: false, camerasReady: true, cameras: {
                file: 'cameras.json', data: { version: 1, provider: 'nvroads', checkedAt,
                    entries: [{ ...camera, road: 'SR431', point: area.location.coordinates }] },
            } },
        } } };
        expect(nearestDrivingCameras(data, area, area.location.coordinates, catalog.approaches[area.id][0])).toHaveLength(1);
    });

    it.each([['big-moose', 'ME-6', 'ME-15', 'US-6'], ['crystal-ridge', 'I-94', 'I-43', 'US-43']])(
        'matches both signed routes on a shared road near %s', (id, first, second, other) => {
            const area = skiAreas.find(a => a.id === id)!;
            const provider = drivingCameraProvider(area)!;
            const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
            const entries = [first, second, other].map((road, i) => ({ ...camera, id: String(i + 1), road, point: area.location.coordinates }));
            const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
                [provider]: { reportsReady: false, camerasReady: true, cameras: {
                    file: 'cameras.json', data: { version: 1, provider, checkedAt, entries },
                } },
            } } };
            const cameras = nearestDrivingCameras(data, area, area.location.coordinates, catalog.approaches[id][0]);
            expect(cameras.map(c => c.entry.road)).toEqual([first, second]);
        });

    it.each([['ruka-ski-resort', 'Road 5'], ['pyha-ski-resort', 'Road 962'], ['levi-ski-resort', 'Road 79']])(
        'matches the Finnish approach at %s to the right numbered road', (id, road) => {
            const area = skiAreas.find(a => a.id === id)!;
            const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
            const entries = [road, 'Road 42'].map((road, i) => ({ ...camera, id: 'C125090' + i, road, point: area.location.coordinates }));
            const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
                fintraffic: { reportsReady: false, camerasReady: true, cameras: {
                    file: 'cameras.json', data: { version: 1, provider: 'fintraffic', checkedAt, entries },
                } },
            } } };
            const cameras = nearestDrivingCameras(data, area, area.location.coordinates, catalog.approaches[id][0]);
            expect(cameras.map(c => c.entry.road)).toEqual([road]);
        });

    it('prefers a current highway view at a shared Alaska station on the selected approach', () => {
        const area = skiAreas.find(a => a.id === 'ski-land')!;
        const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
        const lens = (number: number, minute: string, view?: string) => ({
            id: '29-' + number, name: 'Cleary Summit', road: 'Steese Highway', point: area.location.coordinates, view,
            source: 'https://roadweather.alaska.gov/', imageUpdatedAt: '2026-11-22T' + minute.replace('-', ':') + ':00.000Z',
            image: 'https://dotdeswus2prodrwissto01.blob.core.windows.net/images/Vid-000351029-00-0' + number + '-2026-11-22-' + minute + '.jpg',
        });
        const entries = [lens(1, '10-01', 'north'), lens(2, '11-50'), lens(3, '11-50', 'south')];
        const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
            alaska: { reportsReady: false, camerasReady: true, cameras: {
                file: 'cameras.json', data: { version: 1, provider: 'alaska', checkedAt, entries },
            } },
        } } };
        expect(nearestDrivingCameras(data, area, area.location.coordinates, catalog.approaches[area.id][0])
            .map(camera => camera.entry.id)).toEqual(['29-3', '29-2', '29-1']);
    });

    it('limits COtrip and TripCheck to reviewed paths and expires old Colorado images', () => {
        const co = 'https://cocam.carsprogram.org/Snapshots/091N02220CAM1SEC.flv.png';
        const or = 'https://www.tripcheck.com/roadcams/cams/Santiam%20Pass_pid519.JPG';
        const display = (provider: DrivingProvider, image: string, time = now) =>
            drivingCameraImage({ provider, entry: { ...camera, image }, available: true }, time);
        expect(display('cotrip', co)).toContain(co);
        expect(display('cotrip', co, now + 3600_000)).toBeUndefined();
        expect(display('cotrip', co, now - 3600_000)).toBeUndefined();
        expect(display('tripcheck', or)).toContain(or);
        expect(display('tripcheck', or.replace('519', '518'))).toBeUndefined();
        expect(display('tripcheck', or.replace('Pass', '%2Fother'))).toBeUndefined();
        expect(display('tripcheck', co)).toBeUndefined();
        expect(display('cotrip', or)).toBeUndefined();
    });
    it('approves only the matching DriveBC path and only with a current image time', () => {
        const view = { provider: 'drivebc', entry: camera, available: true } as const;
        expect(drivingCameraImage(view, now)).toBe(camera.image);
        for (const image of ['https://www.drivebc.ca/images/520.jpg', 'https://unapproved.example/images/519.jpg']) {
            expect(drivingCameraImage({ ...view, entry: { ...camera, image } }, now)).toBeUndefined();
        }
        expect(drivingCameraImage(view, now + 60 * 60_000)).toBeUndefined();
        expect(drivingCameraImage({ ...view, available: false }, now)).toBeUndefined();
    });

    it('only shows cameras on the selected resort approach, including roads with local names', () => {
        const catalog = readDrivingCatalog(corridors, roadApproaches, areas);
        const area = skiAreas.find(item => item.id === 'mammoth-mountain')!;
        const route = catalog.approaches[area.id].find(item => item.roads.includes('CA 203 (Minaret Road)'))!;
        const position: [number, number] = [-118.92, 37.64];
        const local = { id: 'd9-1', road: 'SR-203', name: 'Mammoth Mountain', point: position, source: 'https://quickmap.dot.ca.gov/' };
        const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
            caltrans: { reportsReady: false, camerasReady: true, camerasStatus: 'available', cameras: {
                file: 'cameras.json', data: { version: 1, provider: 'caltrans', checkedAt,
                    entries: [local, { ...local, id: 'd9-2', road: 'US-395' }, { ...local, id: 'd9-3', point }] },
            } },
        } } };
        expect(route).toBeDefined();
        expect(nearestDrivingCameras(data, area, position, route).map(c => c.entry.id)).toEqual(['d9-1']);
        expect(drivingApproachReports(data, area.id, position, route)).toEqual({ exact: [], nearby: [] });
    });

    it('checks beyond the route list for the closest usable shortlist image and falls back to the agency link', () => {
        const area = skiAreas.find(item => item.id === 'mammoth-mountain')!;
        const route = readDrivingCatalog(corridors, roadApproaches, areas).approaches[area.id].find(item => item.roads.includes('CA 203 (Minaret Road)'))!;
        const destination: [number, number] = [-118.92, 37.64];
        const local = { road: 'SR-203', name: 'Mammoth', point: destination, source: 'https://quickmap.dot.ca.gov/' };
        const entries = Array.from({ length: 8 }, (_, i) => ({ ...local, id: 'd9-' + i }));
        const data: SkiDriving = { catalog: undefined, now, catalogFailed: false, feedStatus: 'available', feed: { providers: {
            caltrans: { reportsReady: false, camerasReady: true, camerasStatus: 'available', cameras: {
                file: 'cameras.json', data: { version: 1, provider: 'caltrans', checkedAt, entries },
            } },
        } } };
        expect(shortlistCamera(data, area, destination, route)?.entry.id).toBe('d9-0');
        entries.push({ ...local, id: 'd9-8', point: [-118.93, 37.64],
            source: 'https://cwwp2.dot.ca.gov/data/d9/cctv/image/sr203mammothmountain/sr203mammothmountain.jpg' });
        expect(nearestDrivingCameras(data, area, destination, route)).toHaveLength(8);
        expect(shortlistCamera(data, area, destination, route)?.entry.id).toBe('d9-8');
    });

    it('requires valid capture times on hosted sites and rejects stale or future images even on loopback', () => {
        const source = 'https://images.wsdot.wa.gov/sw/012vc13051.jpg';
        const preview = (imageUpdatedAt?: string) => drivingCameraImage({
            provider: 'wsdot', available: true, entry: { ...camera, source, imageUpdatedAt },
        }, now);
        try {
            expect(preview()).toContain(source);
            for (const time of ['invalid', '2026-11-22T12:00:01Z', '2026-11-22T10:59:59Z']) expect(preview(time)).toBeUndefined();
            vi.stubGlobal('location', { hostname: 'localhost.example.org' });
            expect(preview()).toBeUndefined();
            expect(preview(checkedAt)).toContain(source);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('limits new road image locations to published WSDOT directories and reviewed Caltrans districts', () => {
        const caltrans = 'https://cwwp2.dot.ca.gov/data/d9/cctv/image/sr203mammothmountain/sr203mammothmountain.jpg';
        const preview = (source: string) => drivingCameraImage({ provider: 'caltrans', entry: { ...camera, source }, available: true }, now);
        expect(preview(caltrans)).toContain(caltrans);
        const bayArea = 'https://cwwp2.dot.ca.gov/data/d4/cctv/image/tv516i80ashby/tv516i80ashby.jpg';
        expect(preview(bayArea)).toContain(bayArea);
        const pasadena = 'https://cwwp2.dot.ca.gov/data/d7/cctv/image/i10419citrusst/i10419citrusst.jpg';
        const brea = 'https://cwwp2.dot.ca.gov/data/d12/cctv/image/sr5781sr90/sr5781sr90.jpg';
        expect(preview(pasadena)).toContain(pasadena);
        expect(preview(brea)).toContain(brea);
        expect(preview(bayArea.replace('ashby.jpg', 'other.jpg'))).toBeUndefined();
        const centralCoast = 'https://cwwp2.dot.ca.gov/data/d5/cctv/image/us101northmainstreet/us101northmainstreet.jpg';
        expect(preview(centralCoast)).toContain(centralCoast);
        expect(preview(caltrans.replace('/d9/', '/d13/'))).toBeUndefined();
        expect(preview(caltrans.replace('/sr203mammothmountain/', '/different/'))).toBeUndefined();
        const wa = 'https://images.wsdot.wa.gov/sw/012vc13051.jpg';
        expect(drivingCameraImage({ provider: 'wsdot', entry: { ...camera, source: wa }, available: true }, now)).toContain(wa);
        const ramp = 'https://images.wsdot.wa.gov/ORFlow/167vc00700.jpg';
        const road = { provider: 'wsdot', entry: { ...camera, source: ramp }, available: true } as const;
        expect(drivingCameraImage(road, now)).toContain(ramp);
        const ferry = 'https://images.wsdot.wa.gov/wsf/clinton/clintwest.jpg';
        expect(drivingCameraImage({ ...road, entry: { ...camera, source: ferry } }, now)).toContain(ferry);
        const unknown = ferry.replace('clintwest', 'clintnorth');
        expect(drivingCameraImage({ ...road, entry: { ...camera, source: unknown } }, now)).toBeUndefined();
        const interchange = 'https://images.wsdot.wa.gov/rweather/medium_I182@I82.jpg';
        expect(drivingCameraImage({ ...road, entry: { ...camera, source: interchange } }, now)).toContain(interchange);
        expect(drivingCameraImage({ ...road, entry: { ...camera, source: ramp.replace('ORFlow', 'OrFlow') } }, now)).toBeUndefined();
    });

    it('refreshes reviewed road images and rejects mismatched, unavailable or untrusted sources', () => {
        const wa = 'https://images.wsdot.wa.gov/sc/090VC05200.jpg';
        const ca = 'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atkingvalewb/hwy80atkingvalewb.jpg';
        for (const [provider, source] of [['wsdot', wa], ['caltrans', ca]] as const) {
            const view = { provider, entry: { ...camera, source }, available: true };
            const url = drivingCameraImage(view, now);
            expect(url).toBe(source + '?t=' + Math.floor(now / 60_000));
            expect(drivingCameraImage(view, now + 60_000)).not.toBe(url);
            expect(drivingCameraImage({ ...view, available: false }, now)).toBeUndefined();
            for (const bad of [provider === 'wsdot' ? ca : wa, source + '?x', source + '/../../other.jpg',
                source.replace('.gov/', '.gov.example/'), source.replace('https:', 'http:')]) {
                expect(drivingCameraImage({ ...view, entry: { ...camera, source: bad } }, now)).toBeUndefined();
            }
        }
    });
});
