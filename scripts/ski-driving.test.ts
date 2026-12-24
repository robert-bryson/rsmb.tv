import { describe, expect, it, vi } from 'vitest';
import { alaskaCameras, cameraListEntries, collectCameraList, montanaCameras } from '../projects/ski-status/scripts/driving-camera-lists';
import { northDakotaCameras } from '../projects/ski-status/scripts/north-dakota-cameras';
import { kentuckyCameras } from '../projects/ski-status/scripts/kentucky-cameras';
import { rusutsuImage } from '../shared/skiRusutsuCamera';
import { rusutsuFrames, bigWhiteFrames, skapingFrames, caltransChains, caltransClosures, cotripCameras, driveBcCameras, driveBcEvents, drivingLocalTime, tripCheckCameras, udotCameras, udotEvents,
    inCameraRegion, mobilitatCameras, publicMapCameras, southDakotaCameras, sunPeaksCapture, wsdotAlerts, wsdotCameras, wsdotPasses } from '../projects/ski-status/scripts/driving-parsers';
import { drivingDigest, publishDriving } from '../projects/ski-status/scripts/driving-publication';
import { roadMapCameras, roadMapQuery, virginiaCameras } from '../projects/ski-status/scripts/road-map-cameras';
import { createDrivingCollectors } from '../projects/ski-status/scripts/sync-driving';
import { collectWyomingCameras, wyomingCameras } from '../projects/ski-status/scripts/wyoming-cameras';
import { collectMichiganCameras } from '../projects/ski-status/scripts/michigan-cameras';
import { collectNewMexicoCameras } from '../projects/ski-status/scripts/new-mexico-cameras';
import { scotlandCameras } from '../projects/ski-status/scripts/scotland-cameras';
import { tirolCameras } from '../projects/ski-status/scripts/tirol-cameras';
import { fintrafficCameras } from '../projects/ski-status/scripts/finland-cameras';
import { sugarBowlCapture, sugarBowlImage } from '../shared/skiSugarBowlCamera';
import { sunPeaksImage } from '../shared/skiSunPeaksCamera';
import type { ConditionsStore } from '../projects/ski-status/scripts/conditions-store';
import { skapingImage } from '../shared/skiSkapingCameras';
import { drivingBulletinMatches, drivingBulletinState, type DrivingBulletin } from '../shared/skiDriving';

const now = '2026-11-22T12:00:00.000Z';
const point = [-122.959218, 50.116028] as [number, number];
const pass = `\uFEFF<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark id="ID 11"><name>Snoqualmie Pass I-90</name>
  <description><![CDATA[<strong>Snoqualmie Pass I-90</strong><br/>11/22/2026 3:30 AM<br/>
    <strong>Eastbound</strong><br/>Traction tires advised<br/>
    <strong>Westbound</strong><br/>No restrictions<br/>Snow and ice.]]></description><Point><coordinates>-121.405833,47.41</coordinates></Point>
  </Placemark></Document></kml>`;
const event = { id: 'drivebc.ca/example-512', headline: 'Highway 99 closed', status: 'ACTIVE', updated: '2026-11-22T03:00:00-08:00',
    geography: { type: 'Point', coordinates: point }, roads: [{ name: 'Highway 99', direction: 'N', state: 'ALL_LANES_CLOSED' }],
    schedule: { intervals: ['2026-11-22T11:00/2026-11-22T18:00'] } };

describe('road agency adapters', () => {
    it.each([
        ['Scotland', () => scotlandCameras({ status: 'ok', results: [{}] })],
        ['Tirol', () => tirolCameras([{}])],
        ['North Dakota', () => northDakotaCameras({ features: [{}] })],
        ['Kentucky', () => kentuckyCameras({ features: [{}] }, { features: [{}] })],
    ] as const)('rejects a %s directory with no usable stations', (_, parse) => {
        expect(parse).toThrow('No valid cameras');
    });

    it('keeps both Tirol camera captions without inferring the second from the first', () => {
        const site = { id: '601', roadcode: 'L6', name: 'Finkenberg', quelle: '1', lon: '11.805662', lat: '47.149562',
            blickrichtung: 'Hintertux', lage2: 'Finkenberg Rchtg. Finkenberg, L6 km 4.3',
            url: 'https://webcams.tirol.gv.at/ftpl6/aktuell/cam1.jpg', url2: 'https://webcams.tirol.gv.at/ftpl6/aktuell/cam2.jpg' };
        const cameras = tirolCameras([site, site, { ...site, id: '602', lat: '0' }]);
        expect(cameras).toHaveLength(2);
        expect(cameras[0]).toMatchObject({ id: '601', view: 'Toward Hintertux', point: [11.805662, 47.149562], image: site.url });
        expect(cameras[1]).toMatchObject({ id: '601-2', view: 'Toward Finkenberg', point: cameras[0].point, image: site.url2 });
        expect(tirolCameras([{ ...site, lage2: 'Other view' }])[1].view).toBeUndefined();
        expect(tirolCameras([{ ...site, id: '17707' }])[1].image).toBeUndefined();
        expect(tirolCameras([{ ...site, url2: site.url }])).toHaveLength(1);
        expect(tirolCameras([{ ...site, quelle: '2', blickrichtung: 'variabel',
            lage2: 'A12, bei Wattens, Blickrichtung Salzburg - Km 61,40' }]).map(c => c.view))
            .toEqual(['Variable view', 'Toward Salzburg']);
    });

    it('only pairs a regional Skaping preview with the gallery and folder that publish it', () => {
        const root = 'https://www.skaping.com/';
        const lens = { is_online: true, player_url: root + 'portes-du-soleil/avoriaz/arare',
            last_media: 'https://skaping.s3.gra.io.cloud.ovh.net/avoriaz/CS3/arare/2026/12/23/mini/13-50.jpg' };
        const html = JSON.stringify({ explore: { data: [{ povs: { a: lens } }], enable: true } });
        expect(skapingFrames(root + 'avoriaz/fornet', html)).toEqual({ 'pds-avoriaz-arare': '2026/12/23/13-50' });
        expect(skapingFrames(root + 'morzine/chamossiere', html)).toBeUndefined();
        expect(skapingFrames(root + 'avoriaz/fornet', html.replace('CS3/arare', 'fornet'))).toBeUndefined();
    });

    it('matches Traffic Scotland lens captions independently of order, place names and carriageways', () => {
        const site = { sid: '100', title: 'A82 Tyndrum', lat: '56.4374201', lng: '-4.712435', roadname: 'A82', images: '175,174' };
        const entries = scotlandCameras({ status: 'ok', results: [
            site, site, { ...site, sid: '88', title: 'A82 North Junction', images: '174' },
            { ...site, sid: '99', images: '174/175' }, { ...site, sid: '98', lat: '4' },
        ] });
        expect(entries).toHaveLength(3);
        expect(entries[0]).toMatchObject({ id: '100-175', point: [-4.712435, 56.4374201], view: 'south' });
        expect(entries[1]).toMatchObject({ id: '100-174', view: 'north' });
        expect(entries[2].view).toBeUndefined();
        expect(() => scotlandCameras({ status: 'error', results: [site] })).toThrow();
    });

    it('accepts only the matching Les Menuires folder and frame layout', () => {
        const root = 'https://www.skaping.com/';
        const station = root + 'les-menuires/clocher';
        const image = 'https://skaping.s3.gra.io.cloud.ovh.net/';
        const lens = (path: string, file: string) => ({ is_online: true, player_url: root + path, last_media: image + file });
        const data = [{ povs: {
            a: lens('lesmenuires/croisette', 'menuires_croisette/2026/12/23/mini/13-50.jpg'),
            b: lens('les-menuires/depart-masse', 'les-menuires/depart-masse/2026/12/23/13-40.jpg'),
            c: lens('les-menuires/depart-croisette', 'les-menuires/depart-masse/2026/12/23/13-40.jpg'),
            d: lens('les-menuires/clocher', 'les-menuires/clocher/2026/12/23/13-40.jpg'),
        } }];
        expect(skapingFrames(station, JSON.stringify({ explore: { data, enable: true } }))).toEqual({
            'menuires-croisette': '2026/12/23/13-50', 'menuires-depart-masse': '2026/12/23/13-40',
        });
    });

    it('checks ND Roads lens headings against captions and keeps pavement separate', () => {
        const root = 'https://www.dot.nd.gov/travel-info/cameras/';
        const cameras = northDakotaCameras({ features: [{
            geometry: { type: 'Point', coordinates: [-103.21688, 48.34177] },
            properties: { Cameras: [
                { Description: 'Ray - North (US 2 MP 51.3) - NDDOT', LinkPath: root + 'US2RP51Raycenter.jpg ', Direction: 'North' },
                { Description: 'Ray - East (US 2)', LinkPath: root + 'US2RP51Rayeast.jpg', Direction: 'West' },
                { Description: 'Ray - Pavement (US 2)', LinkPath: root + 'US2RP51Raypavement.jpg', Direction: 'North' },
                { Description: 'Tappen - West (I 94)', LinkPath: root + 'I94RP213TappenWest.jpg', Direction: 'West' },
                { Description: 'Invalid', LinkPath: root + '../file.jpg' },
            ] },
        }] });
        expect(cameras).toHaveLength(4);
        expect(cameras[0]).toMatchObject({ road: 'US-2', view: 'north', image: root + 'US2RP51Raycenter.jpg' });
        expect(cameras[1].view).toBeUndefined();
        expect(cameras[2].view).toBe('Pavement');
        expect(cameras[3]).toMatchObject({ road: 'I-94', view: 'west', image: undefined });
    });

    it('keeps GoKY highway and Lexington lenses distinct and rejects offline and unapproved previews', () => {
        const snapshot = 'https://www.trimarc.org/images/milestone/CCTV_05_71_0103.jpg';
        const row = { id: 52, state: 'Kentucky', longitude: -85.56, latitude: 38.32, description: 'I-71 at Old Brownsboro Rd',
            status: 'Online', highway: 'I-71', direction: 'North', snapshot };
        const city = (lens: string) => ({
            geometry: { x: -84.46, y: 37.99 }, attributes: { location: 'Alumni/New Circle',
                still_url: 'https://6855e4345af72.streamlock.net:1935/thumbnail?application=lexington-live&streamname=lex-cam-' +
                    lens + '.stream&fitmode=stretch&size=600x400' },
        });
        const cameras = kentuckyCameras({ features: [
            { attributes: row }, { attributes: { ...row, id: 53, direction: 'North-South', status: 'Offline', snapshot: snapshot.replace('0103', '0104') } },
            { attributes: { ...row, state: 'Indiana', id: 54 } },
        ] }, { features: [city('052'), city('014'), city('invalid')] });
        expect(cameras.map(c => c.id)).toEqual(['ky-52', 'ky-53', 'lex-052', 'lex-014']);
        expect(cameras[0]).toMatchObject({ image: snapshot, view: 'north' });
        expect(cameras[1].view).toBeUndefined();
        expect(cameras[1].image).toBeUndefined();
        expect(cameras[2].image).toContain('lex-cam-052.stream');
        expect(cameras[3].image).toBeUndefined();
    });

    it('only resolves the current Rusutsu winter caption for its own reviewed lens', () => {
        const lens = '00000000ba88488c';
        const page = 'https://powdercam.net/app/show.php?serial_number=' + lens;
        const frame = 'ExampleFrame1234&20261222121';
        const html = '<li class="tab02 winter_only "><h4>West Mt.</h4><img src="' + page + '&force=' + frame + '"></li>';
        expect(rusutsuFrames(html)).toEqual({ [lens]: frame });
        expect(rusutsuFrames(html.replaceAll('&', '&amp;'))).toEqual({ [lens]: frame });
        expect(rusutsuImage(page, frame)).toBe(page + '&force=' + frame);
        for (const altered of [html.replace('winter', 'summer'), html.replace('West', 'East'), html.replace('powdercam.net', 'example.com'),
            html.replace(lens, '0000000000000000'), html.replace(frame, frame + '&next=bad')]) expect(rusutsuFrames(altered)).toEqual({});
    });

    const lens = { cameraSiteId: 381, id: 518, imageUrl: '/map/Cctv/518', disabled: false, blocked: false,
        isVideoAuthRequired: false, videoUrl: 'https://example.org/unused.m3u8' };
    const site = { id: 381, location: 'I-90 Lookout Pass', roadway: 'I-90', visible: true, direction: 'Southbound',
        latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-115.695 47.453)' } }, images: [lens] };

    it('joins 511 lenses to the right site and ignores hidden, blocked or mismatched images', () => {
        const entries = cameraListEntries('itd', [{ ...site, visible: false }, { ...site, roadway: 'Local Boise' },
            { ...site, images: [lens, { ...lens, id: 520, imageUrl: '/map/Cctv/520' },
                { ...lens, disabled: true }, { ...lens, blocked: true }, { ...lens, isVideoAuthRequired: true },
                { ...lens, imageUrl: '/map/Cctv/519' }, { ...lens, cameraSiteId: 2 }] }]);
        expect(entries).toHaveLength(2);
        expect(entries[0]).toMatchObject({ id: '381-518', view: 'east', point: [-115.695, 47.453], elevationFt: 4526,
            image: 'https://511.idaho.gov/map/Cctv/518' });
        expect(entries[1].view).toBe('Pavement');
        expect(JSON.stringify(entries)).not.toContain('m3u8');
    });

    it('matches Sweetzer Summit by lens ID and skips Idaho placeholders even when listed as active', () => {
        const station = (id: number, ...images: number[]) => ({
            ...site, id, roadway: 'I-84', location: 'I-84 Sweetzer Summit',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-113.046 42.2078)' } },
            images: images.map(n => ({ ...lens, cameraSiteId: id, id: n, imageUrl: '/map/Cctv/' + n })),
        });
        const summit = station(310, 366, 365, 364, 999);
        const offline = station(245, 1248);
        expect(cameraListEntries('itd', [summit, station(470, 665), station(477, 672),
            { ...offline, images: [{ ...offline.images[0], description: 'Camera offline' }] }])
            .map(({ view, elevationFt }) => [view, elevationFt]))
            .toEqual([['west', 5512], ['Pavement', 5512], ['east', 5512], [undefined, 5512]]);
    });

    it('joins Finnish captures to active station and preset IDs and preserves named destinations', () => {
        const id = 'C12509';
        const measuredTime = '2026-12-19T17:45:58Z';
        const presets = ['01', '03', '07', '09', '99'].map(n => ({ id: id + n, inCollection: n !== '07' }));
        const ruka = { id, geometry: { type: 'Point', coordinates: [29.11913, 66.165673, 0] },
            properties: { id, collectionStatus: 'GATHERING', name: 'vt5_Kuusamo_Ruka', presets } };
        const features = [ruka, { ...ruka, id: 'C14583' }];
        const stations = [
            { id, presets: [{ id: 'C1250901', measuredTime }] },
            { id: 'C14583', presets: [{ id: 'C1250909', measuredTime }] },
        ];
        const entries = fintrafficCameras({ features }, { stations });
        expect(entries.map(c => [c.view, c.imageUpdatedAt])).toEqual([
            ['Toward Kemijärvi', measuredTime], ['Road 8692 to Ruka', undefined], ['Pavement', undefined],
        ]);
        expect(entries[0]).toMatchObject({ road: 'Road 5', point: [29.11913, 66.165673],
            image: 'https://weathercam.digitraffic.fi/C1250901.jpg' });
        expect(() => fintrafficCameras({ features: [] }, { stations })).toThrow();
    });

    it('keeps the labeled Idaho summit views separate from pavement and unknown lenses', () => {
        const conner = { ...site, id: 367, roadway: 'SH-77', location: 'SH-77 Conner Summit',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-113.499 42.331)' } },
            images: [489, 488, 487, 490].map(id => ({ ...lens, cameraSiteId: 367, id, imageUrl: '/map/Cctv/' + id })) };
        expect(cameraListEntries('itd', [conner]).map(c => [c.view, c.elevationFt]))
            .toEqual([['south', 5690], ['Pavement', 5690], ['north', 5690], [undefined, 5690]]);
    });

    it('accepts the public 511PA still without collecting a restricted video or a blocked lens', () => {
        const image = { ...lens, isVideoAuthRequired: true, description: null };
        const station = { ...site, roadway: 'I-80', location: 'I-80 at Tannersville', direction: 'Westbound',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-75.3142 41.0445)' } },
            images: [image, { ...image, blocked: true }, { ...image, disabled: true }, { ...image, imageUrl: image.videoUrl }] };
        const entries = cameraListEntries('511pa', [station, { ...station, visible: false }]);
        expect(entries).toHaveLength(1);
        expect(entries[0].image).toBe('https://www.511pa.com/map/Cctv/518');
        expect(entries[0].view).toBeUndefined();
        expect(JSON.stringify(entries)).not.toContain('m3u8');
    });

    it('keeps only public DriveNC stills when the video requires sign-in', () => {
        const image = { ...lens, isVideoAuthRequired: true, description: 'CCTV11-NC105-N_BOONE' };
        const station = { ...site, location: image.description, roadway: 'NC-105', direction: 'Northbound',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-81.74302 36.19599)' } },
            images: [image, { ...image, blocked: true }, { ...image, disabled: true }, { ...image, imageUrl: image.videoUrl }] };
        const entries = cameraListEntries('drivenc', [station, { ...station, roadway: 'NC-12' }, { ...station, visible: false }]);
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ road: 'NC-105', image: 'https://www.drivenc.gov/map/Cctv/518' });
        expect(entries[0].view).toBeUndefined();
        expect(JSON.stringify(entries)).not.toContain('m3u8');
    });

    it('keeps SD511 headings separate from traffic and rejects placeholder or mismatched views', () => {
        const root = 'https://sd.cdn.iteris-atis.com/camera_images/';
        const lensAt = (id: string, name: string) => ({ id, name, image: root + 'CSDRCW/' + id + '/latest.jpg' });
        const cameras = [lensAt('1', 'Camera Looking South (EB)'), lensAt('2', 'Road Surface View'),
            lensAt('3', 'Camera Looking West zoomed'), { ...lensAt('4', 'Camera Looking East'), id: '5' },
            { ...lensAt('0', 'Camera Looking North'), image: root + 'camera_unavailable.jpg' }];
        const station = { id: 'CSDRCW', geometry: { type: 'Point', coordinates: [-103.28, 44.13] },
            properties: { name: 'Rapid City West', route: 'I-90', cameras } };
        const elsewhere = { ...station, geometry: { type: 'Point', coordinates: [-96.39, 43.6] } };
        expect(inCameraRegion('sd511', 'I-90', [-96.73, 43.6])).toBe(true);
        const entries = southDakotaCameras({ features: [station, elsewhere, { ...station, id: 'CSDDWD' }] });
        expect(entries.map(({ id, view }) => [id, view])).toEqual([['CSDRCW-1', 'south'], ['CSDRCW-2', undefined], ['CSDRCW-3', 'west']]);
        expect(entries[1].name).toContain('road surface');
        expect(entries[2].name).toContain('zoom');
        expect(() => southDakotaCameras({ features: [elsewhere] })).toThrow();
    });

    it('checks each 511 map lens against its station and uses the lens heading only', () => {
        const title = 'US 77: South Cortland';
        const root = 'https://dot511.nebraska.gov/images/';
        const view = (id: number, suffix: string) => ({
            uri: 'camera/512/' + id, title: title + ': ' + suffix,
            url: root + 'vid-001077037-0' + id + '.jpg?1797804960000', category: 'IMAGE',
        });
        const row = { __typename: 'Camera', active: true, uri: 'camera/512', title,
            bbox: [-96.73382, 40.46516, -96.73382, 40.46516],
            views: [view(3, 'North'), view(4, 'Surface'), view(5, 'South Zoom'), view(6, 'WB Ramp'),
                { ...view(3, 'West'), uri: 'camera/512/7' }, { ...view(8, 'East'), uri: 'camera/411/8' },
                { ...view(9, 'East'), url: root + 'vid-001077037-09.jpg?token=123' }] };
        const data = { mapFeaturesQuery: { mapFeatures: [row, { ...row, active: false }, { ...row, bbox: [0, 0, 0, 0] }], error: null } };
        const result = roadMapCameras('ne511', { data });
        expect(result.map(r => r.view)).toEqual(['north', 'Surface', 'south', undefined]);
        expect(result[0]).toMatchObject({ id: '512-3', name: 'South Cortland', road: 'US 77', image: root + 'vid-001077037-03.jpg' });
        expect(result[2].name).toBe('South Cortland · Zoom');
        expect(() => roadMapCameras('ne511', { data, errors: [{ message: 'partial' }] })).toThrow();
        expect(() => roadMapCameras('ne511', { data: { mapFeaturesQuery: { ...data.mapFeaturesQuery, error: {} } } })).toThrow();
        expect(JSON.parse(roadMapQuery('ia511')).variables.input.layerSlugs).toEqual(['normalCameras']);
        expect(roadMapQuery('ia511')).not.toContain('sources');
    });

    it('keeps agency links for outage notices and restores images when the lens URL changes', () => {
        const title = 'I-90: Charlton WB';
        const lens = { uri: 'camera/13312/1', category: 'VIDEO', title: title + ': EAST' };
        const station = { __typename: 'Camera', active: true, uri: 'camera/13312', title, bbox: [-72.04, 42.13, -72.04, 42.13] };
        const root = 'https://public.carsprogram.org/cameras/MA/';
        const get = (file: string) => roadMapCameras('mass511', { data: { mapFeaturesQuery: {
            mapFeatures: [{ ...station, views: [{ ...lens, url: root + file }] }],
        } } })[0];
        expect(get('ma-unavailable.png')).toMatchObject({ image: undefined, view: 'east', source: 'https://mass511.com/list/cameras' });
        expect(get('407968-fullJpeg.jpg').image).toBeUndefined();
        expect(get('432530-fullJpeg.jpg').image).toBe(root + '432530-fullJpeg.jpg');
        expect(inCameraRegion('yukon511', 'Alaska Highway', [-135.1, 60.7])).toBe(true);
        expect(inCameraRegion('yukon511', 'Alaska Highway', [-72, 45])).toBe(false);
    });

    it('matches operating VDOT stations to their own thumbnails without inferring a camera heading from a lane', () => {
        const properties = { id: '100', name: 'HamptonRoads227', route: 'I-64', description: 'I-64 / MM 300.2 / WB',
            active: true, problem_stream: false, direction: 'WB', image_url: 'https://snapshot.vdotcameras.com/thumbs/HamptonRoads227.flv.png' };
        const row = { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [-76.25, 36.79] } };
        const result = virginiaCameras({ data: [row, { ...row, properties: { ...properties, active: false } },
            { ...row, properties: { ...properties, problem_stream: true } }, { ...row, properties: { ...properties, name: 'HamptonRoads228' } },
            { ...row, geometry: { type: 'Point', coordinates: [-72, 45] } }] });
        expect(result).toHaveLength(1);
        expect(result[0].image).toBe(properties.image_url);
        expect(result[0].view).toBeUndefined();
    });

    it('matches INDOT headings to the station and camera and distinguishes the KanDrive heading from the lane', () => {
        const map = (id: number, title: string, url: string, x = -86.70581) => ({ data: { mapFeaturesQuery: { mapFeatures: [{
            __typename: 'Camera', active: true, uri: 'camera/' + id, title, bbox: [x, 38.22357, x, 38.22357],
            views: [{ uri: 'camera/' + id + '/1', category: 'VIDEO', title, url }],
        }] } } });
        const indiana = 'https://public.carsprogram.org/cameras/IN/INDOT_711_R-4shxBU4o7Op4Ku.flv.png';
        const road = 'I-64: BIRDSEYE';
        expect(roadMapCameras('in511', map(28760, road, indiana))[0].view).toBe('west');
        expect(roadMapCameras('in511', map(28760, road, indiana.replace('711', '912')))[0].view).toBeUndefined();
        expect(roadMapCameras('in511', map(28823, road, indiana))[0].view).toBeUndefined();
        const kansas = 'https://kscam.carsprogram.org/D6_MeadeStateLake_N.jpg';
        const view = (title: string) => roadMapCameras('kandrive', map(16, title, kansas, -100.45))[0];
        expect(view('K-23 Meade State Lake, North')).toMatchObject({ view: 'north', road: 'K-23' });
        expect(view('K-23 Meade State Lake, South').view).toBeUndefined();
        expect(view('K-23 NB @ crossing').view).toBeUndefined();
        expect(() => roadMapCameras('kandrive', map(16, 'K-23', indiana, -100.45))).toThrow();
    });

    it('keeps the Alaska intersection menu separate from RWIS and highway signs', () => {
        const junction = { ...site, roadway: 'Airport Way', location: 'Airport Way / Noble Street',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-147.7152 64.836)' } },
            images: [{ ...lens, description: 'Northbound approach' }] };
        const result = cameraListEntries('ak511', [junction, { ...junction, type: 'RWIS' }, { ...junction, location: 'Airport DMS' }]);
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({ name: 'Airport Way / Noble Street · Northbound approach', view: undefined,
            image: 'https://511.alaska.gov/map/Cctv/518' });
        expect(cameraListEntries('pei511', [junction])).toHaveLength(0);
    });

    it('uses only the reviewed lens heading for paired New Brunswick cameras', () => {
        const grandBay = { ...site, id: 6, roadway: 'Route 7', location: 'Grand Bay-Westfield Route 7 S',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-66.20394 45.26646)' } },
            images: [6, 7, 8].map(id => ({ ...lens, id, cameraSiteId: 6, description: null, imageUrl: '/map/Cctv/' + id })) };
        expect(cameraListEntries('nb511', [grandBay]).map(entry => entry.view)).toEqual(['south', 'north', undefined]);
        expect(cameraListEntries('sk511', [grandBay])).toEqual([]);
    });

    it('keeps public Connecticut stills separate from restricted video and ignores traffic labels', () => {
        const ct = { ...site, roadway: 'RT-9', location: 'RT-9 Middletown',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-72.65 41.56)' } },
            images: [{ ...lens, isVideoAuthRequired: true, description: 'Traffic closest to camera is southbound' },
                { ...lens, imageUrl: '/map/Cctv/519' }] };
        const entries = cameraListEntries('ctroads', [ct]);
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ source: 'https://ctroads.org/cctv', image: 'https://ctroads.org/map/Cctv/518' });
        expect(entries[0].view).toBeUndefined();
        expect(JSON.stringify(entries)).not.toContain('m3u8');
    });

    it('keeps unavailable views as links and excludes Newfoundland wind signs', () => {
        const station = { ...site, roadway: 'Route 1', location: 'Corner Brook', id: 2,
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-57.9 48.96)' } },
            images: [{ ...lens, cameraSiteId: 2, id: 2, imageUrl: '/map/Cctv/2' }] };
        const entries = cameraListEntries('nl511', [station, { ...station, location: 'DMS wind sign' }]);
        expect(entries).toHaveLength(1);
        expect(entries[0].source).toBe('https://511nl.ca/list/cameras');
        expect(entries[0].image).toBeUndefined();
    });

    it('reads Alberta camera labels without turning traffic directions into bearings', () => {
        const entries = cameraListEntries('alberta511', [{ ...site, roadway: 'Hwy 1', location: 'Lake Louise TCH',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-116.18 51.42)' } },
            images: [lens, { ...lens, id: 519, imageUrl: '/map/Cctv/519', description: 'Southeast (road)' }] }]);
        expect(entries.map(x => x.view)).toEqual([undefined, 'southeast']);
    });

    it('keeps western Manitoba and Utah mountain approaches without guessing a direction from the roadway', () => {
        function station(roadway: string, point: string) {
            return { ...site, roadway, latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (' + point + ')' } } };
        }
        const entries = cameraListEntries('manitoba511', [station('Hwy 16', '-101.45 50.77'), station('Hwy 16', '-95 50.77')]);
        expect(entries).toHaveLength(1);
        expect(entries[0].image).toBe('https://www.manitoba511.ca/map/Cctv/518');
        expect(entries[0].view).toBeUndefined();
        expect(cameraListEntries('udot', [station('SR 143', '-112.85 37.7'), station('US 89', '-111.56 41.93')])).toHaveLength(2);
    });

    it('reads WYDOT station views, decodes HTML padding and isolates unavailable sites', async () => {
        const ref = 'A'.repeat(118);
        const card = (label: string, url = '/web-cam/cache?ref=' + ref + '&#x3D;&#x3D;') =>
            '<div class="title popUp">WYO 22 &#x2F; WYO 390 Junction - ' + label + '</div>\n<img src="' + url + '">';
        const html = '<span class="title popUp-title">WY22 Junction - mm 4.06<br/></span>'
            + card('WYO 22 East') + card('Intersection') + card('WYO 390') + card('Cabinet')
            + card('West', 'https://example.org/image') + card('North', '/web-cam/cache?ref=' + ref + '&extra=1');
        const entries = await collectWyomingCameras(async url => {
            if (url.endsWith('site=WYO22WYO390Jct')) return html;
            throw Error('Unavailable');
        });
        expect(entries.map(x => x.view)).toEqual(['east', 'Intersection', 'WYO 390']);
        expect(entries[0]).toMatchObject({
            name: 'WYO 22 / WYO 390 Junction', road: 'WY 22', point: [-110.84585, 43.49979],
            source: 'https://www.wyoroad.info/highway/webcameras/view?site=WYO22WYO390Jct',
            image: 'https://www.wyoroad.info/web-cam/cache?ref=' + ref + '==',
        });
        expect(entries[2].road).toBe('WY 390');
        expect(wyomingCameras('WYO22Wilson', html)).toEqual([]);
        await expect(collectWyomingCameras(async () => '<html/>')).rejects.toThrow('No WYDOT');
    });

    it('uses the measured I-80 station and keeps Arlington’s working lenses without its outage image', () => {
        const html = '<span class="title popUp-title">Arlington - mm 271.80<br/></span>'
            + ['West', 'East', 'Road Surface'].map(label => '<div class="title popUp">Arlington - ' + label
                + '</div><img src="/web-cam/cache?ref=' + 'A'.repeat(120) + '">').join('');
        const entries = wyomingCameras('I80Arlington', html);
        expect(entries.map(entry => entry.view)).toEqual(['west', 'east']);
        expect(entries[0]).toMatchObject({ road: 'I 80', point: [-106.21489, 41.59761] });
        expect(wyomingCameras('I80ArlingtonEast', html)).toEqual([]);
    });

    it('joins NMRoads capture times to enabled ski approaches without treating traffic labels as bearings', async () => {
        const base = { name: 'I-25NB@LaCienega', title: 'I-25 NB @ La Cienega', lat: 35.55, lon: -106.12,
            enabled: true, demo: false, mobile: false };
        const cameraInfo = [base, base, { ...base, name: 'BobcatPass', title: 'Bobcat Pass' },
            { ...base, name: 'offline', enabled: false }, { ...base, name: 'other', title: 'I-10 @ Las Cruces' },
            { ...base, name: 'a&key=bad' }, { ...base, name: 'US84-285@NM502' },
            { ...base, name: 'missing' }, { ...base, name: 'undated' }];
        const read = vi.fn(async (url: string) => {
            if (url.endsWith('GetCameraInfo')) return { cameraInfo };
            if (url.endsWith('missingTime')) throw Error('Offline');
            return url.endsWith('undatedTime') ? 0 : Date.parse(now);
        });
        const entries = await collectNewMexicoCameras(read);
        expect(read).toHaveBeenCalledTimes(5);
        expect(read).toHaveBeenCalledWith('https://nmroads.com/RealMapWAR/GetCachedObject?key=I-25NB%40LaCienegaTime');
        expect(entries).toHaveLength(2);
        expect(entries[0]).toMatchObject({ road: 'I-25', point: [-106.12, 35.55], imageUpdatedAt: now,
            image: 'https://nmroads.com/RealMapWAR/GetCameraImage?ts=0&cameraName=I-25NB%40LaCienega' });
        expect(entries[0].view).toBeUndefined();
        expect(entries[1].road).toBe('NM 38');
        await expect(collectNewMexicoCameras(async () => ({ cameraInfo: [] }))).rejects.toThrow('No dated NMRoads');
    });

    it('joins northern Mi Drive highway cameras to their own station details and separates traffic from headings', async () => {
        const base = { id: 721, latitude: 44.613028, longitude: -84.707583, title: 'I-75 @ Grayling Rest Area' };
        const rwis = { ...base, id: 2063, title: 'M-64 @ 107th Engineers Memorial Highway' };
        const link = 'micamerasimages.net/image-000705020-00-00.jpg?bucket=ftp';
        const still = 'https://mdotjboss.state.mi.us/docs/drive/camfiles/rwis/2063.jpg';
        const fetchSite = vi.fn(async (url: string) => {
            if (url.endsWith('/AllForMap')) return [base, base, rwis, { ...base, id: 722 }, { ...base, id: 723 },
                { ...base, id: 724, latitude: 42 }, { ...base, id: 725, title: 'Local' }, { ...base, id: 2250 }];
            if (url.endsWith('/721')) return { ...base, link, orientation: 'Traffic closest to camera is traveling south.' };
            if (url.endsWith('/2063')) return { ...rwis, link: still + '?random=123', orientation: 'View from median camera.' };
            if (url.endsWith('/722')) return { ...base, link };
            throw Error('Station offline');
        });
        const entries = await collectMichiganCameras(fetchSite);
        expect(fetchSite).toHaveBeenCalledTimes(5);
        expect(entries).toHaveLength(2);
        expect(entries[0]).toMatchObject({ id: '721', road: 'I-75', point: [-84.707583, 44.613028],
            image: 'https://' + link, view: 'Nearest traffic heads south' });
        expect(entries[1]).toMatchObject({ road: 'M-64', image: still });
        expect(entries[1].view).toBeUndefined();
        await expect(collectMichiganCameras(async url => url.endsWith('AllForMap') ? [base]
            : { ...base, link: 'https://example.org/frame.jpg' })).rejects.toThrow('No Mi Drive');
    });

    it('paginates the public catalog and rejects truncated or empty replacements', async () => {
        const pages = vi.fn().mockResolvedValueOnce({ recordsFiltered: 101, data: Array(100).fill({}) })
            .mockResolvedValueOnce({ recordsFiltered: 101, data: [site] });
        expect(await collectCameraList('itd', pages)).toHaveLength(1);
        expect(pages.mock.calls.map(([url]) => JSON.parse(url.searchParams.get('query')).start)).toEqual([0, 100]);
        await expect(collectCameraList('itd', async () => ({ recordsFiltered: 4, data: [site] }))).rejects.toThrow(/Incomplete/);
        await expect(collectCameraList('itd', async () => ({ recordsFiltered: 0, data: [] }))).rejects.toThrow(/No 511/);
    });

    it('keeps a failed Ontario image as an agency link without hiding other cameras on the same pole', () => {
        const camera = { ...site, id: 163, roadway: 'Highway 401', location: 'Highway 401 at Highway 416',
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-75.488696 44.748608)' } },
            images: [472, 474].map(id => ({ ...lens, id, cameraSiteId: 163, imageUrl: '/map/Cctv/' + id,
                description: id === 474 ? 'Looking East' : 'Looking West' })) };
        const [west, east] = cameraListEntries('ontario511', [camera]);
        expect(west).toMatchObject({ view: 'west', image: 'https://511on.ca/map/Cctv/472' });
        expect(east).toMatchObject({ view: 'east', source: 'https://511on.ca/list/cameras' });
        expect(east.image).toBeUndefined();
    });

    it('keeps Ontario lens directions separate from destinations and multi-direction views', () => {
        const images = ['Looking West', 'Toronto Bound', 'Looking Down', 'Looking West and North'].map((description, i) =>
            ({ ...lens, id: 300 + i, imageUrl: '/map/Cctv/' + (300 + i), description }));
        const entries = cameraListEntries('ontario511', [{ ...site, roadway: 'Highway 26', location: 'Collingwood', images,
            latLng: { geography: { coordinateSystemId: 4326, wellKnownText: 'POINT (-80.325 44.525)' } } }]);
        expect(entries.map(entry => entry.view)).toEqual(['west', undefined, undefined, undefined]);
        expect(entries[0].image).toBe('https://511on.ca/map/Cctv/300');
    });

    it('matches Alaska station, lens and UTC minute without treating the lane as the direction', () => {
        const image = 'https://dotdeswus2prodrwissto01.blob.core.windows.net/images/Vid-000351043-00-02-2026-12-19-01-01.jpg';
        const latestImage = { rpuid: 43, viewNumber: 2, downloadUrl: image };
        const lens = { viewNumber: 2, viewName: 'Seward Highway - North View', latestImage };
        const properties = { rpuid: 43, isDotCamera: true, description: 'Seward Highway MP 69.9 @ Turnagain Pass (#43)',
            cameras: { 2: lens, 3: { ...lens, viewNumber: 3 }, 4: { ...lens, latestImage: null },
                5: { ...lens, latestImage: { ...latestImage, downloadUrl: image.replace('043-', '044-') } } } };
        const station = { properties, geometry: { type: 'Point', coordinates: [-149.2, 60.6] } };
        expect(alaskaCameras([station])).toEqual([expect.objectContaining({
            id: '43-2', road: 'Seward Highway', view: 'north', image, imageUpdatedAt: '2026-12-19T01:01:00.000Z',
        })]);
        lens.viewName = 'Southbound Lanes';
        expect(alaskaCameras([station])[0].view).toBeUndefined();
        expect(() => alaskaCameras([{ ...station, properties: { ...properties, siteNotice: 'Camera images currently unavailable' } }])).toThrow();
    });

    it('matches Andorran stations to CG and CS routes without treating place names or cache tokens as camera facts', () => {
        const station = { title: 'CG2 / PK 5+880 (Encamp Nord) / 1.330 metres', lat: '42.537', lng: '1.589',
            url_gif: 'https://imgs.mobilitat.ad/prod/EncampN.gif?t=20261220200820' };
        const second = { ...station, title: 'CS380 / PK 0+750 (Arcalís Sud) / 1.900 metres',
            url_gif: 'https://imgs.mobilitat.ad/prod/Arcalis.gif' };
        const entries = mobilitatCameras({ success: true, result: [station, second,
            { ...station, lng: '-1.59' }, { ...station, url_gif: station.url_gif.replace('prod/', 'prod/other/') },
            { ...station, url_gif: station.url_gif + '&other=1' }] });
        expect(entries).toHaveLength(2);
        expect(entries[0]).toMatchObject({ id: 'EncampN', road: 'CG-2', name: 'CG-2 / PK 5+880 (Encamp Nord)',
            point: [1.589, 42.537], elevationFt: 4364, image: 'https://imgs.mobilitat.ad/prod/EncampN.gif' });
        expect(entries[1].road).toBe('CS-380');
        expect(entries[0].view).toBeUndefined();
        expect(entries[0].imageUpdatedAt).toBeUndefined();
        expect(() => mobilitatCameras({ success: false, result: [station] })).toThrow();
    });

    it('limits New York and Minnesota previews to the public camera owner and the matching image service', () => {
        const ny = 'https://public.carsprogram.org/cameras/NYSDOT/R1_071.flv.png';
        const mn = 'https://public.carsprogram.org/cameras/MN/C30436-v1';
        const preview = { name: 'I-87 Northbound at Schroon', type: 'WMP', videoPreviewUrl: ny, broken: false };
        const properties = { id: 4, name: preview.name, public: true, route: 'I-87', cameraOwner: 'NYSDOT',
            views: [preview, { ...preview, broken: true }, { ...preview, videoPreviewUrl: mn }, { ...preview, videoPreviewUrl: ny + '?x' }] };
        const site = { properties, geometry: { type: 'Point', coordinates: [-73.75, 43.85] } };
        const entries = publicMapCameras('511ny', { features: [site, { ...site, properties: { ...properties, public: false } }] });
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ id: '4-R1_071.flv.png', image: ny });
        expect(entries[0].view).toBeUndefined();
        const shore = { geometry: { type: 'Point', coordinates: [-90.68, 47.64] },
            properties: { ...properties, cameraOwner: 'Iris', route: 'MN 61', views: [{ ...preview, type: 'STILL_IMAGE', url: mn }] } };
        const [untimed] = publicMapCameras('511mn', { features: [shore] });
        expect(untimed.image).toBe(mn);
        expect(untimed.imageUpdatedAt).toBeUndefined();
        const timed = { ...shore, properties: { ...shore.properties,
            views: [{ ...shore.properties.views[0], imageTimestamp: Date.parse(now) }] } };
        expect(publicMapCameras('511mn', { features: [timed] })[0].imageUpdatedAt).toBe(now);
        const unavailable = { ...shore, properties: { ...shore.properties, id: 527106, views: [
            { ...preview, videoPreviewUrl: 'https://public.carsprogram.org/cameras/MN/C30041' },
            { ...preview, videoPreviewUrl: mn },
        ] } };
        const [link, working] = publicMapCameras('511mn', { features: [unavailable] });
        expect(link.image).toBeUndefined();
        expect(link.source).toContain('511mn.org');
        expect(working.image).toBe(mn);
        expect(() => publicMapCameras('511mn', { features: [site] })).toThrow();
    });

    it('matches Montana station coordinates to dated frames independently of the slide position ID', () => {
        const map = '<markers><marker lat="45.2854" lng="-111.3727" icontype="camera" id="564013"/></markers>';
        const image = 'https://mdt.mt.gov/other/WebAppData/External/RRS/RWIS/Big-Sky-Road-564013-02-12-18-2026-16-30-13.jpg';
        const gallery = `<!-- camera images --><div class="small">MT-64 MP 4</div><h1 class="modal-title">Big Sky Road</h1>
            <img src="${image}" alt="East Elev 7250 - 12/18/2026 04:30 PM" data-positionId="564132"/>`;
        expect(montanaCameras(map, gallery)).toEqual([expect.objectContaining({
            id: '564013-02', name: 'Big Sky Road', road: 'MT-64', point: [-111.3727, 45.2854], image,
            view: 'east', imageUpdatedAt: '2026-12-18T23:30:00.000Z', elevationFt: 7250,
        })]);
        expect(() => montanaCameras(map, gallery.replace('mdt.mt.gov', 'example.org'))).toThrow();
        expect(() => montanaCameras(map, gallery.replace('564013', '111111'))).toThrow();
        const hour = gallery.replace('-16-30-', '-16-0-').replace('04:30 PM', '04:00 PM');
        expect(montanaCameras(map, hour)[0].imageUpdatedAt).toBe('2026-12-18T23:00:00.000Z');
    });

    it('selects public COtrip snapshots, separating lens direction from vehicle direction', () => {
        const name = 'CO 91 MP 022.20 NB at Copper Rd in Copper Mountain';
        const frame = { type: 'STILL_IMAGE', imageTimestamp: Date.parse(now), broken: false };
        const preview = 'https://cocam.carsprogram.org/Snapshots/091N02220CAM1SEC.flv.png';
        const url = 'https://cocam.carsprogram.org/Cellular/050W19935CAM1RHS-W.jpg';
        const properties = { id: 100, route: 'CO 91', public: true, cameraOwner: 'Colorado DOT', name, views: [
            { ...frame, name, type: 'WMP', videoPreviewUrl: preview, url: 'https://example.org/video.m3u8' },
            { ...frame, name: 'Looking West', url },
            { ...frame, name: 'Looking South', url, broken: true },
            { ...frame, name: 'Looking North', url: 'https://example.org/north.jpg' },
        ] };
        const geometry = { type: 'Point', coordinates: [-106.14, 39.5] };
        const records = cotripCameras({ features: [{ properties, geometry },
            { properties: { ...properties, public: false }, geometry }, { properties, geometry: { ...geometry, coordinates: point } }] });
        expect(records.map(item => item.image)).toEqual([preview, url]);
        expect(records.map(item => item.view)).toEqual([undefined, 'west']);
        expect(records[0].id).not.toBe(records[1].id);
        expect(JSON.stringify(records)).not.toContain('m3u8');
        expect(() => cotripCameras({ features: [] })).toThrow();
    });

    it('maps both Century Drive cameras to Bachelor and rejects mismatched or unrelated TripCheck files', () => {
        const site = { route: 'CITY  ', title: 'Century Drive at MP 21.11', latitude: 43.99178, longitude: -121.65663 };
        const features = [[3545, 'E'], [3557, 'W'], [2, 'N']].map(([publishedImageId, side]) => ({
            attributes: { ...site, publishedImageId, filename: `Century Dr at MP 21.11 ${side}_pid${publishedImageId}.JPG` },
        }));
        const records = tripCheckCameras({ features: [...features,
            { attributes: { ...site, route: 'US97', publishedImageId: 4, filename: 'US97 NB_pid5.jpg' } },
            { attributes: { ...site, route: 'US97', publishedImageId: 7, filename: 'US97 NB_pid7.jpg' } },
        ] });
        expect(records.map(item => item.view)).toEqual(['east', 'west', undefined]);
        expect(records[0]).toMatchObject({ road: 'OR 372', point: [-121.65663, 43.99178], credit: 'Camera courtesy of ODOT' });
        expect(records[1].image).toMatch(/%20W_pid3557\.JPG$/);
    });

    it('pairs Big White panels with their own rotating frame numbers only', () => {
        const panel = (site: string, file: string) => `<article about="/mountain-conditions/webcams/${site}">
            <a href="http://m.bigwhite.com/sites/default/files/${file}.jpg"></a></article>`;
        expect(bigWhiteFrames(panel('easy-street-3', 'hwy33_612') + panel('cliff', 'cliff_720')
            + panel('bullet', 'cliff_721') + panel('unknown', 'snowghost_45') + panel('pow', '../powpow_818')))
            .toEqual({ hwy33: '612', cliff: '720' });
    });

    it('publishes only the latest recent pair of matching Rusty camera images', () => {
        const token = '2026-11-22/035500';
        const base = '/sites/default/files/styles/1920/public/spr_website_data/webcams/archive/rustysnowcam/';
        const jpg = base + token + '.jpg';
        const t = Date.parse(now) / 1000 - 300;
        const frame = { t, jpg, jpg_small: jpg.replace('1920', '960') };
        const older = { t: t - 300, jpg: jpg.replace('035500', '035000'), jpg_small: frame.jpg_small.replace('035500', '035000') };
        const gallery = { camera: 'rustysnowcam', frames: [null, frame, older] };
        expect(sunPeaksCapture(gallery, Date.parse(now))).toBe(token);
        expect(sunPeaksImage(token, true)).toBe('https://www.sunpeaksresort.com' + jpg);
        expect(sunPeaksImage('../' + token, false)).toBeUndefined();
        expect(sunPeaksCapture({ ...gallery, camera: 'other' }, Date.parse(now))).toBeUndefined();
        for (const invalid of [{ jpg_small: older.jpg_small }, { jpg: '/other/' + token + '.jpg' },
            { t: t - 1500 }, { t: t + 301 }]) {
            expect(sunPeaksCapture({ ...gallery, frames: [{ ...frame, ...invalid }] }, Date.parse(now))).toBeUndefined();
        }
    });

    it('accepts only the dated East Face file from the Sugar Bowl gallery', () => {
        const token = '26-12-18_21-04-57-44_00809';
        const jpeg = 'https://sugar3.sugarbowl.com/graphics/webcams/nobhill/XMasTreeTop' + token + '.jpg';
        const html = '<img class="flex_bg_img_hide" src="' + jpeg + ' ">';
        expect(sugarBowlCapture(html)).toBe(token);
        expect(sugarBowlImage(token)).toBe(jpeg);
        expect(sugarBowlCapture(html.replace('sugar3.', 'other.'))).toBeUndefined();
        expect(sugarBowlCapture(html.replace('nobhill', 'royalgorge1'))).toBeUndefined();
        expect(sugarBowlImage('../' + token)).toBeUndefined();
    });

    it('extracts only online Bromont frames matched to their own dated image folder', () => {
        const viewer = 'https://www.skaping.com/bromont/';
        const root = 'https://skaping.s3.gra.io.cloud.ovh.net/';
        const image = root + 'Bromont/RM5/2026/12/19/mini/03-40.jpg';
        const lens = { is_online: true, player_url: viewer + 'rm-5', last_media: image };
        const data = [{ povs: { 371: lens, 372: { ...lens, player_url: viewer + 'rm-4' } } },
            { povs: { 373: { ...lens, last_media: image.replace('03-40', '03-45'), is_online: false },
                374: { ...lens, last_media: image.replace(root, 'https://example.org/').replace('03-40', '03-50') } } }];
        const html = 'Launcher.start(' + JSON.stringify({ explore: { data, enable: true } }).replaceAll('/', '\\/') + ')';
        expect(skapingFrames(viewer + 'panoramique-sommet', html)).toEqual({ 'rm-5': '2026/12/19/03-40' });
        expect(skapingFrames(viewer + 'panoramique-sommet', '<html>offline</html>')).toBeUndefined();
        expect(skapingFrames('https://www.skaping.com/ski-mont-blanc/base', html)).toBeUndefined();
        expect(skapingImage('rm-5', '2026/12/19/03-40', 'large')).toBe(image.replace('/mini/', '/large/'));
        expect(skapingImage('rm-5', '../03-40', 'large')).toBeUndefined();
        expect(skapingImage('other', '2026/12/19/03-40', 'large')).toBeUndefined();
    });

    it('maps Saint-Bruno’s SNOGO player to its differently named photo directory', () => {
        const viewer = 'https://www.skaping.com/ski-saint-bruno/';
        const folder = 'https://skaping.s3.gra.io.cloud.ovh.net/ski-saint-bruno/skigo-snogo/2026/12/19/';
        const lens = { is_online: true, player_url: viewer + 'snogo', last_media: folder + 'mini/07-10.jpg' };
        const menu = JSON.stringify({ explore: { data: [{ povs: { 1: lens } }], enable: true } });
        expect(skapingFrames(viewer + 'chalet-base', menu)).toEqual({ 'bruno-snow': '2026/12/19/07-10' });
        expect(skapingImage('bruno-snow', '2026/12/19/07-10', 'large')).toBe(folder + 'large/07-10.jpg');
        expect(skapingFrames(viewer + 'chalet-base', menu.replace('skigo-snogo', 'sommet'))).toBeUndefined();
    });

    it('accepts the standalone Flégère and Prarion stations only in the Chamonix gallery', () => {
        const station = { is_online: true, player_url: 'https://www.skaping.com/chamonix-flegere-G1',
            last_media: 'https://skaping.s3.gra.io.cloud.ovh.net/chamonix-flegere-G1/2026/12/20/mini/20-30.jpg' };
        const prarion = { is_online: true, player_url: 'https://www.skaping.com/les-houches/prarion',
            last_media: 'https://skaping.s3.gra.io.cloud.ovh.net/les-houches/prarion/2026/12/20/mini/20-40.jpg' };
        const menu = JSON.stringify({ explore: { data: [{ povs: { 720: station, 721: prarion } }], enable: true } });
        expect(skapingFrames('https://www.skaping.com/chamonix/plan-praz', menu)).toEqual({
            'chamonix-flegere-base': '2026/12/20/20-30', 'houches-prarion': '2026/12/20/20-40',
        });
        expect(skapingFrames('https://www.skaping.com/megeve/village', menu)).toBeUndefined();
    });

    it('matches a nested Skaping sector to its own folder and rejects other resorts and archived lenses', () => {
        const viewer = 'https://www.skaping.com/les7laux/pipay/grand-cerf';
        const lens = { is_online: true, player_url: 'https://www.skaping.com/les7laux/pleynet/oursiere',
            last_media: 'https://skaping.s3.gra.io.cloud.ovh.net/oursiere/panoramique/2026/12/20/mini/20-30.jpg' };
        const menu = JSON.stringify({ explore: { data: [{ povs: { 720: lens } }], enable: true } });
        expect(skapingFrames(viewer, menu)).toEqual({ 'laux-pleynet-oursiere': '2026/12/20/20-30' });
        expect(skapingFrames(viewer, menu.replace('true', 'false'))).toBeUndefined();
        expect(skapingFrames(viewer, menu.replace('oursiere/panoramique', 'megeve/fontaine'))).toBeUndefined();
        expect(skapingFrames('https://www.skaping.com/megeve/village', menu)).toBeUndefined();
    });

    it('checks standalone Skaping images and keeps working galleries when another site is down', async () => {
        const base = 'https://www.skaping.com/';
        const cdn = 'https://skaping.s3.gra.io.cloud.ovh.net/';
        const photo = '<meta property="og:image" content="' + cdn + 'mont-edouard/snap/2026/12/19/large/05-30.jpg">';
        const lens = { is_online: true, player_url: base + 'ski-mont-blanc/sommet/',
            last_media: cdn + 'ski-mont-blanc/sommet/panoramique/2026/12/19/mini/05-20.jpg' };
        const menu = JSON.stringify({ explore: { data: [{ povs: { 17: lens } }], enable: true } });
        expect(skapingFrames(base + 'mont-edouard/base', photo.replace('/snap/', '/other/'))).toBeUndefined();
        expect(skapingFrames(base + 'banff/mount-norquay', photo.replace('mont-edouard/snap', 'banff/mount-norquay')))
            .toEqual({ norquay: '2026/12/19/05-30' });
        const sky = base + 'cypress-mountain/mount-strachan';
        expect(skapingFrames(sky, photo)).toBeUndefined();
        expect(skapingFrames(sky, photo.replace('mont-edouard/snap', 'bc-canada')))
            .toEqual({ 'cypress-sky': '2026/12/19/05-30' });
        expect(skapingImage('cypress-sky', '2026/12/19/05-30', 'mini')).toBe(cdn + 'bc-canada/2026/12/19/mini/05-30.jpg');
        const irene = base + 'tourisme-gaspesie/parc-regional-val-irene';
        const regional = menu.replace('ski-mont-blanc/sommet/panoramique', 'tourisme-gaspesie/val-d-irene')
            .replace('ski-mont-blanc/sommet', 'tourisme-gaspesie/val-irene');
        expect(skapingFrames(irene, regional)).toEqual({ 'val-irene': '2026/12/19/05-20' });
        expect(skapingFrames(irene, regional.replace('true', 'false'))).toBeUndefined();
        expect(skapingFrames(irene, regional.replace('val-d-irene', 'another-site'))).toBeUndefined();
        expect(skapingFrames(base + 'mont-rigaud/base-montagne', menu)).toBeUndefined();
        const collectors = createDrivingCollectors(async url => {
            if (String(url).endsWith('mont-edouard/base')) return new Response(photo);
            if (String(url).endsWith('ski-mont-blanc/base')) return new Response(menu);
            throw Error('Gallery unavailable');
        });
        expect(await collectors.bromontFrames!()).toEqual({ 'edouard-base': '2026/12/19/05-30', 'blanc-summit': '2026/12/19/05-20' });
    });

    it('converts local times and rejects skipped or ambiguous times', () => {
        expect(drivingLocalTime('2026-11-22T07:15', 'America/Los_Angeles')).toBe('2026-11-22T15:15:00.000Z');
        expect(drivingLocalTime('2026-03-08T02:30', 'America/Los_Angeles')).toBeUndefined();
        expect(drivingLocalTime('2026-11-01T01:30', 'America/Los_Angeles')).toBeUndefined();
        expect(drivingLocalTime('2026-11-01T01:30:00-07:00', 'America/Los_Angeles')).toBe('2026-11-01T08:30:00.000Z');
        expect(drivingLocalTime('2026-02-30T08:00', 'America/Los_Angeles')).toBeUndefined();
        expect(drivingLocalTime('2026-11-01T01:30', 'America/Vancouver')).toBe('2026-11-01T08:30:00.000Z');
    });

    it('keeps WSDOT pass observations separate from text-only alerts', () => {
        expect(wsdotPasses(pass)).toEqual([expect.objectContaining({
            id: 'pass-snoqualmie-conditions', road: 'I-90', observedAt: '2026-11-22T11:30:00.000Z',
            description: expect.stringContaining('Eastbound\nTraction tires advised\nWestbound\nNo restrictions'),
        })]);
        const alert = pass.replace('ID 11', 'ID 51').replace('<name>Snoqualmie Pass I-90</name>', '<name>Eastbound I-90 lane closure</name>');
        expect(wsdotAlerts(alert)).toEqual([expect.objectContaining({ advisory: true, direction: 'east', road: 'I-90' })]);
        expect(wsdotAlerts(alert.replace('Eastbound I-90', 'Eastbound I90'))).toEqual([
            expect.objectContaining({ advisory: true, direction: 'east', road: 'I90' }),
        ]);
        expect(wsdotPasses(pass.replace('3:30 AM', '13:30 AM'))[0].observedAt).toBeUndefined();
        expect(() => wsdotAlerts('<!DOCTYPE kml><kml/>')).toThrow(/document type/);
    });

    it.each([{ name: 'alerts', parse: wsdotAlerts }, { name: 'pass conditions', parse: wsdotPasses }])(
        'checks all required placemark fields for WSDOT $name', ({ parse }) => {
        expect(parse('<kml><Document/></kml>')).toEqual([]);
        expect(() => parse(pass.replace('ID 11', 'invalid'))).toThrow(/placemark/);
        expect(() => parse(pass.replace('<name>Snoqualmie Pass I-90</name>', ''))).toThrow(/placemark/);
        expect(() => parse(pass.replace('-121.405833,47.41', 'invalid,47.41'))).toThrow(/placemark/);
    });

    it('preserves DriveBC lane status and scheduled direction', () => {
        const [closure] = driveBcEvents({ events: [event] });
        expect(closure).toMatchObject({ kind: 'closure', direction: 'north', startsAt: '2026-11-22T11:00:00.000Z',
            endsAt: '2026-11-22T18:00:00.000Z' });
        expect(drivingBulletinState(closure, { provider: 'drivebc', checkedAt: now }, Date.parse(now), true)).toBe('active');
        const [uncertain] = driveBcEvents({ events: [{ ...event, schedule: { recurring_schedules: [] } }] });
        expect(uncertain).toMatchObject({ advisory: true });
        const [weekdayClosure] = driveBcEvents({ events: [{ ...event, description: 'Closed weekdays only.' }] });
        expect(weekdayClosure.advisory).toBe(true);
        expect(weekdayClosure.startsAt).toBeUndefined();
        expect(driveBcEvents({ events: [{ ...event, status: 'ARCHIVED' }] })).toEqual([]);
        expect(() => driveBcEvents({ events: [event], pagination: { next_url: '/events?offset=1' } })).toThrow(/incomplete/);
    });

    it('uses a supplied DriveBC zone and resolves the exact event link', () => {
        const [closure] = driveBcEvents({ events: [{ ...event, url: '/events/drivebc.ca/example-512', timezone: 'America/Vancouver',
            schedule: { intervals: ['2026-11-22T05:00/'] } }] });
        expect(closure).toMatchObject({
            startsAt: now, source: 'https://api.open511.gov.bc.ca/events/drivebc.ca/example-512',
        });
        expect(closure.endsAt).toBeUndefined();
        expect(closure.advisory).toBeUndefined();
        const [invalid] = driveBcEvents({ events: [{ ...event, timezone: 'Unknown/Zone', url: '//example.test/untrusted' }] });
        expect(invalid).toMatchObject({ advisory: true, source: 'https://www.drivebc.ca/' });
    });

    it('retains DriveBC lines that cross the pilot even when both points lie outside it', () => {
        const line = [[-123.5, 50], [-122.7, 50]];
        const [report] = driveBcEvents({ events: [{ ...event, geography: { type: 'LineString', coordinates: line } }] });
        expect(report).toMatchObject({ line, point: [-123.39, 50] });
        expect(drivingBulletinMatches(report, { road: 'BC 99', direction: 'north', line: [[-123, 50], [-122.992, 50]] })).toBe(true);
        expect(driveBcEvents({ events: [{ ...event, geography: { type: 'LineString', coordinates: [[-123.5, 49], [-122.7, 49]] } }] })).toEqual([]);
    });

    it('rejects malformed agency rows instead of publishing a successful empty report', () => {
        expect(() => driveBcEvents({ events: [{ ...event, geography: { type: 'Point', coordinates: [] } }] })).toThrow();
        expect(() => caltransChains({ data: [{ cc: {} }] })).toThrow();
        expect(() => caltransClosures({ data: [{ lcs: {} }] })).toThrow();
        expect(() => udotEvents([{ ID: 71 }])).toThrow();
        expect(driveBcEvents({ events: [], pagination: { next_url: null } })).toEqual([]);
    });

    it('joins WSDOT camera directions on both ID and image and prefers a named view', () => {
        const cameraUrl = 'https://images.wsdot.wa.gov/nw/090vc11820.jpg';
        const xml = pass.replace('<strong>Eastbound</strong>', '<img src="' + cameraUrl + '"/>');
        const station = { cameraId: 11, cameraUrl, direction: 'Westbound' };
        expect(wsdotCameras(xml, [null, station])[0].view).toBe('west');
        expect(wsdotCameras(xml.replace('I-90', 'I-90 (View East)'), [station])[0].view).toBe('east');
        for (const other of [{ cameraId: 12 }, { cameraUrl: cameraUrl.replace('11820', '11821') },
            { direction: 'Both directions' }]) {
            expect(wsdotCameras(xml, [{ ...station, ...other }])[0].view).toBeUndefined();
        }
    });

    it('still displays Washington cameras when the optional direction service is unavailable', async () => {
        const collectors = createDrivingCollectors(async url => {
            if (String(url).includes('/HighwayCameras/')) return new Response(pass);
            throw Error('Direction directory offline');
        });
        expect(await collectors.wsdot!.cameras!()).toMatchObject([{ id: '11', road: 'I-90' }]);
    });

    it('limits the additional camera inventories to the reviewed highway approaches', () => {
        expect(inCameraRegion('ontario511', 'Highway 401', [-81.016315, 42.963149])).toBe(true);
        expect(inCameraRegion('manitoba511', 'Hwy 75', [-97.237482, 49.00545])).toBe(true);
        expect(inCameraRegion('511pa', 'I-476', [-75.35, 40.08])).toBe(true);
        expect(inCameraRegion('udot', 'I-80', [-112.43963, 40.6835])).toBe(true);
        expect(inCameraRegion('drivenc', 'I-40', [-78.98874, 35.93336])).toBe(true);
        expect(inCameraRegion('itd', 'SH-53', [-117.002398, 47.752716])).toBe(true);
        expect(inCameraRegion('nvroads', 'I80', [-117.6811, 40.99085])).toBe(true);
        expect(inCameraRegion('az511', 'SR-95', [-114.566108, 35.172449])).toBe(true);
        expect(inCameraRegion('511wi', 'I-94', [-91.532477, 44.778462])).toBe(true);
        expect(inCameraRegion('drivenc', 'I-40', [-77.91, 34.26])).toBeFalsy();
        expect(inCameraRegion('itd', 'SH-53', [-116.22, 43.61])).toBeFalsy();
    });

    it('includes reviewed roads to the passes without picking the same road everywhere', () => {
        expect(inCameraRegion('wsdot', 'SR 525', [-122.3, 47.928])).toBe(true);
        expect(inCameraRegion('drivebc', 'BC 97', [-121.79, 51.96])).toBe(true);
        expect(inCameraRegion('tripcheck', 'I-5', [-123.36, 43.22])).toBe(true);
        expect(inCameraRegion('alberta511', 'Glenmore Trail', [-114.07, 50.99])).toBe(true);
        expect(inCameraRegion('caltrans', 'I-210', [-118.15, 34.15])).toBe(true);
        expect(inCameraRegion('caltrans', 'I-5', [-118.15, 34.15])).toBe(true);
        expect(inCameraRegion('caltrans', 'I-5', [-118.15, 34.95])).toBeFalsy();
        expect(inCameraRegion('caltrans', 'SR-68', [-121.706, 36.592])).toBe(true);
        expect(inCameraRegion('caltrans', 'SR-76', [-117.234, 33.276])).toBe(true);
        expect(inCameraRegion('wsdot', 'I-82', [-119.3695, 46.2504])).toBe(true);
        expect(inCameraRegion('udot', 'I-215', [-111.95, 40.75])).toBe(true);
        expect(inCameraRegion('udot', 'I-215', [-113, 37.75])).toBeFalsy();
        expect(inCameraRegion('nvroads', 'SR-157', [-115.52, 36.28])).toBe(true);
        expect(inCameraRegion('511mn', 'I-35', [-92.99, 45.64])).toBe(true);
    });

    it('keeps the new approach cameras inside the reviewed highway windows', () => {
        expect(inCameraRegion('wsdot', 'I-90', [-118.4, 47.11])).toBe(true);
        expect(inCameraRegion('wsdot', 'SR 520', [-118.4, 47.11])).toBeFalsy();
        expect(inCameraRegion('cotrip', 'CO 74', [-105.34, 39.65])).toBe(true);
        expect(inCameraRegion('ontario511', 'QEW', [-79.62, 43.55])).toBe(true);
        expect(inCameraRegion('ontario511', 'QEW', [-79.1, 43.12])).toBe(true);
        expect(inCameraRegion('ontario511', 'QEW', [-80.1, 43.12])).toBeFalsy();
        expect(inCameraRegion('alberta511', 'Hwy 1', [-112.78, 50.83])).toBe(true);
    });

    it('limits the connecting roads to the reviewed ski corridors', () => {
        expect(inCameraRegion('511ny', 'I-490', [-77.6, 43.15])).toBe(true);
        expect(inCameraRegion('511ny', 'I-495', [-73.47, 40.78])).toBe(true);
        expect(inCameraRegion('511mn', 'US 14', [-94.0, 44.19])).toBe(true);
        expect(inCameraRegion('drivebc', 'BC 101', [-123.51, 49.41])).toBe(true);
        expect(inCameraRegion('tripcheck', 'US101', [-123.82, 46.16])).toBe(true);
        expect(inCameraRegion('sd511', 'I-29', [-96.77, 43.59])).toBe(true);
        expect(inCameraRegion('cotrip', 'I-25', [-104.9, 40.88])).toBe(true);
        expect(inCameraRegion('511ny', 'I-490', [-73.8, 40.84])).toBeFalsy();
        expect(inCameraRegion('511wi', 'WIS 100', [-88.04, 43.03])).toBe(true);
        expect(inCameraRegion('drivenc', 'I-77', [-80.87, 35.43])).toBe(true);
        expect(inCameraRegion('newengland511', 'VT-5A', [-72.03, 44.72])).toBe(true);
        expect(inCameraRegion('az511', 'SR-202', [-111.8, 33.43])).toBe(true);
        expect(inCameraRegion('az511', 'SR-202', [-111.9, 35.2])).toBeFalsy();
        expect(inCameraRegion('alberta511', 'Airport Trail', [-114.001, 51.139])).toBe(true);
        expect(inCameraRegion('drivebc', 'BC 18', [-123.88, 48.8])).toBe(true);
        expect(inCameraRegion('tripcheck', 'I-405', [-122.69, 45.53])).toBe(true);
        expect(inCameraRegion('wsdot', 'SR 28', [-120.29, 47.41])).toBe(true);
        expect(inCameraRegion('cotrip', 'I-76', [-105.03, 39.80])).toBe(true);
    });

    it('adds mountain approach cameras without extending the highway report area', () => {
        const tiger = pass.replace('ID 11', 'ID 5010').replaceAll('Snoqualmie Pass I-90', 'SR 18 at MP 23.5: Tiger Mountain')
            .replace('-121.405833,47.41', '-121.931452,47.466325');
        expect(wsdotCameras(tiger)[0]).toMatchObject({ road: 'SR 18', view: 'east' });
        expect(wsdotAlerts(tiger)).toEqual([]);
        expect(wsdotCameras(tiger.replace('ID 5010', 'ID 88888'))[0].view).toBeUndefined();
        expect(inCameraRegion('tripcheck', 'US 20', [-123.108, 44.642])).toBe(true);
        expect(inCameraRegion('cotrip', 'C-470', [-105.152, 39.623])).toBe(true);
        expect(inCameraRegion('alberta511', 'Hwy 201', [-113.977, 50.901])).toBe(true);
        expect(inCameraRegion('ontario511', 'Highway 6', [-80.42, 43.735])).toBe(true);
        expect(inCameraRegion('ontario511', 'Highway 6', [-80.42, 42.6])).toBeFalsy();
        expect(inCameraRegion('wsdot', 'SR 18', [-120.25, 47.44])).toBeFalsy();
    });

    it('limits the additional ski approaches to the selected routes and bounds', () => {
        expect(inCameraRegion('drivebc', 'BC 17', [-123.412, 48.63])).toBe(true);
        expect(inCameraRegion('caltrans', 'I-80', [-122.298, 37.847])).toBe(true);
        expect(inCameraRegion('caltrans', 'I-5', [-122.298, 37.847])).toBeFalsy();
        expect(inCameraRegion('nvroads', 'I580', [-119.825, 39.306])).toBe(true);
        expect(inCameraRegion('nvroads', 'I-580', [-119.825, 39.306])).toBe(true);
        expect(inCameraRegion('nvroads', 'I-80', [-115.1, 40.9])).toBe(true);
        expect(inCameraRegion('nvroads', 'I-80', [-117.7, 40.9])).toBe(true);
        expect(inCameraRegion('nvroads', 'I-80', [-113.8, 40.9])).toBeFalsy();
        expect(inCameraRegion('nvroads', 'US-93', [-115.1, 40.9])).toBeFalsy();
        expect(inCameraRegion('newengland511', 'I-93', [-71.404, 42.954])).toBe(true);
        expect(inCameraRegion('newengland511', 'I-93', [-71.1, 42.35])).toBeFalsy();
    });

    it('keeps White Pass cameras separate from WSDOT reports and reads explicit directions only', () => {
        const white = pass.replace('ID 11', 'ID 9464').replaceAll('Snoqualmie Pass I-90', 'US 12 at MP 150.9: White Pass Summit')
            .replace('-121.405833,47.41', '-121.391,46.639');
        expect(wsdotCameras(white)[0]).toMatchObject({ id: '9464', road: 'US 12', view: 'east' });
        expect(wsdotAlerts(white)).toEqual([]);
        const unknown = white.replace('ID 9464', 'ID 88888');
        expect(wsdotCameras(unknown.replace('Summit', 'Summit EB'))[0].view).toBeUndefined();
        expect(wsdotCameras(unknown.replace('Summit', 'Summit looking SW'))[0].view).toBe('southwest');
    });

    it('preserves ordinal DriveBC directions and the Panorama access road without expanding the event corridor', () => {
        const camera = { id: 21, name: 'Panorama', highway: '0', highway_display: 'Toby Creek Road',
            orientation: 'NE', is_on: true, should_appear: true, location: { type: 'Point', coordinates: [-116.23, 50.46] } };
        expect(driveBcCameras([camera, { ...camera, highway_display: 'Unknown' }, { ...camera, is_on: false }]))
            .toEqual([expect.objectContaining({ view: 'northeast', road: 'Toby Creek Road' })]);
        expect(driveBcEvents({ events: [{ ...event, geography: camera.location }] })).toEqual([]);
    });

    it('includes the island and northern BC approaches with agency headings and elevations', () => {
        const camera = { id: 903, name: 'Hwy 1 at 176 Street - N', highway: '1', orientation: 'N', elevation: 64,
            is_on: true, should_appear: true, location: { type: 'Point', coordinates: [-122.735, 49.181] } };
        const views = driveBcCameras([camera, { ...camera, id: 2, highway: '19', location: { type: 'Point', coordinates: [-124, 49.2] } },
            { ...camera, id: 3, highway: '97', elevation: null, location: { type: 'Point', coordinates: [-122.6, 55.35] } },
            { ...camera, id: 4, highway: '12' }]);
        expect(views.map(v => v.road)).toEqual(['BC 1', 'BC 19', 'BC 97']);
        expect(views[0]).toMatchObject({ view: 'north', elevationFt: 210 });
        expect(views[2].elevationFt).toBeUndefined();
    });

    it('keeps third-party, delayed and mismatched camera image URLs as links only', () => {
        const camera = { id: 519, name: 'Whistler Village Gate - N', highway: '99', orientation: 'N',
            location: { type: 'Point', coordinates: point }, links: { imageDisplay: '/images/519.jpg?t=123' },
            last_update_modified: '2026-11-22T03:55:00-08:00', marked_stale: false, marked_delayed: false,
            https_cam: true, is_on: true, should_appear: true };
        const entries = driveBcCameras([camera, { ...camera, credit: 'Third party' },
            { ...camera, marked_delayed: true }, { ...camera, links: { imageDisplay: '/images/520.jpg' } }]);
        expect(entries[0]).toMatchObject({
            view: 'north', source: 'https://www.drivebc.ca/cameras/519', image: 'https://www.drivebc.ca/images/519.jpg?t=123',
        });
        expect(entries.slice(1).every(entry => !entry.image)).toBe(true);
        const notice = 'This camera is located in a remote area and relies on solar power. As a result, transmission delays may occur. Thank you for your understanding.';
        const remote = { ...camera, credit: notice };
        const [current, delayed, sponsored, switching] = driveBcCameras([remote, { ...remote, marked_delayed: true },
            { ...remote, credit: 'Images provided by a partner. ' + notice }, { ...camera, credit: '* Views may switch between north and south' }]);
        expect(current.image).toBe(entries[0].image);
        expect(current.credit).toContain('updates may be delayed');
        expect(delayed.image).toBeUndefined();
        expect(sponsored.image).toBeUndefined();
        expect(switching.view).toBeUndefined();
    });

    it('uses Caltrans status time and keeps R-0 as a point observation', () => {
        const [chain] = caltransChains({ data: [{ cc: { index: 'R89-N', inService: 'true',
            location: { route: 'SR-89', locationName: 'Truckee', direction: 'North', longitude: '-120.18', latitude: '39.32' },
            recordTimestamp: { recordDate: '2026-11-22', recordTime: '03:58:00' },
            statusData: { status: 'R-0', statusDescription: 'No chain controls', statusTimestamp: { statusDate: '2026-11-21', statusTime: '10:00:00' } },
        } }] });
        expect(chain).toMatchObject({ kind: 'condition', direction: 'north', observedAt: '2026-11-21T18:00:00.000Z' });
        expect(drivingBulletinState(chain, { provider: 'caltrans', checkedAt: now }, Date.parse(now), true)).toBe('stale');
    });

    it('reads UDOT route geometry and milepost labels and keeps recurring closures advisory', () => {
        const event = { ID: 71, RoadwayName: 'SR-210', DirectionOfTravel: 'Eastbound', Description: 'Uphill closure',
            Latitude: 40.58, Longitude: -111.67, StartDate: 1795341600, MPStart: 'MP 9.1', MPEnd: '9.4', IsFullClosure: true,
            EncodedPolyline: '_xtvFnpqhT?o}@g^o}@' };
        expect(udotEvents([event])[0]).toMatchObject({
            kind: 'closure', direction: 'east', mileposts: [9.1, 9.4], line: [[-111.67, 40.58], [-111.66, 40.58], [-111.65, 40.585]],
        });
        expect(udotEvents([{ ...event, Recurrence: 'Weekdays' }])[0].advisory).toBe(true);
        expect(udotEvents([{ ...event, IsFullClosure: false, NumberOfAffectedLanes: 1 }])[0].kind).toBe('restriction');
        expect(udotEvents([{ ...event, IsFullClosure: false }])[0].kind).toBe('condition');
        expect(() => udotEvents([{ ...event, EncodedPolyline: '_xtvFnpqhT?' }])).toThrow(/geometry/);
    });

    it('shows only the enabled UDOT camera view links in the canyon', () => {
        const view = { Id: 123, Url: 'https://www.udottraffic.utah.gov/map/Cctv/123', Status: 'Enabled', Description: 'Looking uphill' };
        expect(udotCameras([{ Id: 1, Roadway: 'SR-210', Direction: 'East', Location: 'Little Cottonwood Canyon',
            Latitude: 40.58, Longitude: -111.66, Views: [view, { ...view, Id: 124, Status: 'Disabled' }],
        }])).toEqual([expect.objectContaining({ id: '1-123', view: 'Looking uphill', source: view.Url })]);
    });

    it('requires a started mainline record for a Caltrans closure and ignores cancelled work', () => {
        const epoch = (offset: number) => String(Date.parse(now) / 1000 + offset);
        const work = {
            index: 'C49-1', location: { travelFlowDirection: 'East', begin: {
                beginRoute: 'I-80', beginMilepost: '192', beginLocationName: 'Donner Summit', beginLongitude: '-120.34', beginLatitude: '39.33',
            }, end: { endRoute: 'I-80', endMilepost: '194', endLocationName: 'Truckee' } },
            closure: { facility: 'Mainline', typeOfClosure: 'Full', durationOfClosure: 'Standard', typeOfWork: 'Maintenance', lanesClosed: 'All',
                closureTimestamp: { closureStartEpoch: epoch(-900), closureEndEpoch: epoch(900), isClosureEndIndefinite: 'false' },
                code1097: { isCode1097: 'true', code1097Timestamp: { code1097Epoch: epoch(-500) } },
                code1098: { isCode1098: 'false' }, code1022: { isCode1022: 'false' },
            },
        };
        const parse = (closure = work.closure) => caltransClosures({ data: [{ lcs: { ...work, closure } }] }, Date.parse(now));
        expect(parse()).toEqual([expect.objectContaining({ kind: 'closure', direction: 'east', mileposts: [192, 194], advisory: undefined })]);
        expect(parse({ ...work.closure, facility: 'Conventional Hwy' })[0]).toMatchObject({ kind: 'closure' });
        expect(parse({ ...work.closure, durationOfClosure: 'Intermittent' })[0].advisory).toBe(true);
        expect(parse({ ...work.closure, facility: 'Connector' })[0]).toMatchObject({ kind: 'restriction', advisory: true });
        expect(parse({ ...work.closure, code1098: { isCode1098: 'true' } })).toEqual([]);
        expect(parse({ ...work.closure, code1022: { isCode1022: 'true' } })).toEqual([]);
        expect(() => parse({ ...work.closure, code1098: { isCode1098: 'unknown' } })).toThrow();
        const feed = { provider: 'caltrans', checkedAt: now } as const;
        const [scheduled] = parse({ ...work.closure, code1097: { isCode1097: 'false', code1097Timestamp: { code1097Epoch: '' } },
            closureTimestamp: { ...work.closure.closureTimestamp, closureStartEpoch: epoch(300) } });
        expect(drivingBulletinState(scheduled, feed, Date.parse(now), true)).toBe('scheduled');
        expect(drivingBulletinState(scheduled, feed, Date.parse(now) + 600_000, true)).toBe('advisory');

        const [overdue] = parse({ ...work.closure,
            closureTimestamp: { ...work.closure.closureTimestamp, closureEndEpoch: epoch(-600) } });
        expect(overdue).toMatchObject({ endsAt: '2026-11-22T11:50:00.000Z', startsAt: '2026-11-22T11:51:40.000Z' });
        expect(drivingBulletinState(overdue, feed, Date.parse(now), true)).toBe('active');
        expect(drivingBulletinState(overdue, feed, Date.parse(now) + 900_000, true)).toBe('stale');

        const [confirmedWithoutTime] = parse({ ...work.closure, code1097: { isCode1097: 'true', code1097Timestamp: { code1097Epoch: '' } },
            closureTimestamp: { ...work.closure.closureTimestamp, closureStartEpoch: epoch(300) } });
        expect(confirmedWithoutTime.startsAt).toBeUndefined();
        expect(drivingBulletinState(confirmedWithoutTime, feed, Date.parse(now), true)).toBe('active');
        const [futureStart] = parse({ ...work.closure, code1097: { isCode1097: 'true', code1097Timestamp: { code1097Epoch: epoch(300) } } });
        expect(drivingBulletinState(futureStart, feed, Date.parse(now), true)).toBe('advisory');
    });
});

describe('collector requests', () => {
    it('accepts TripCheck’s JavaScript content type but decodes only JSON', async () => {
        const fetcher = vi.fn<typeof fetch>(async () => Response.json({ features: [{ attributes: {
            publishedImageId: 2728, title: 'US20 at Santiam Pass', route: 'US20  ', latitude: 44.422, longitude: -121.85731,
            filename: 'Santiam Pass_pid2728.JPG',
        } }] }));
        const load = createDrivingCollectors(fetcher).tripcheck!.cameras!;
        await expect(load()).resolves.toMatchObject([{ id: '2728', road: 'US 20' }]);
        expect(fetcher.mock.calls[0][1]?.headers).toEqual({ accept: 'application/javascript' });
        fetcher.mockResolvedValueOnce(new Response('var cameras = {};'));
        await expect(load()).rejects.toThrow();
    });

    it('separates Caltrans camera IDs across districts and keeps a district outage local', async () => {
        const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const fetcher = vi.fn<typeof fetch>(async url => {
            const district = String(url).match(/cctvStatusD(\d+)\.json/)?.[1];
            if (district === '08') throw Error('Unavailable');
            if (district === '01') return Response.json({ data: [{ cctv: { index: '1', inService: 'true',
                location: { route: 'SR-20', longitude: '-123.808', latitude: '39.42', direction: 'West',
                    locationName: 'SR-20 : At SR-1 - Looking East (C020)' },
            } }] });
            if (district !== '03' && district !== '04' && district !== '06' && district !== '09') return Response.json({ data: [] });
            const location = district === '03'
                ? { route: 'US-50', longitude: '-120.1', latitude: '38.8' }
                : district === '04' ? { route: 'I-80', longitude: '-122.298', latitude: '37.847' }
                : district === '06' ? { route: 'SR-168', longitude: '-119.5', latitude: '37.0' }
                : { route: 'SR-203', longitude: '-118.92', latitude: '37.64' };
            return Response.json({ data: [{ cctv: { index: '1', inService: 'true',
                location: { ...location, locationName: district === '04' ? 'Central Avenue Onramp - Looking South' : 'Pass',
                    direction: 'East' },
                imageData: { imageDescription: district === '09' ? 'Looking south' : '' },
            } }] });
        });
        try {
            const cameras = await createDrivingCollectors(fetcher).caltrans?.cameras?.();
            expect(cameras?.map(({ id, view }) => [id, view])).toEqual([
                ['1', undefined], ['d1-1', 'east'], ['d4-1', 'south'], ['d6-1', undefined], ['d9-1', 'south'],
            ]);
            expect(warning).toHaveBeenCalledWith('Caltrans district 8 cameras unavailable');
        } finally {
            warning.mockRestore();
        }
    });

    it('keeps the optional key out of other provider requests and rejects redirects', async () => {
        const fetcher = vi.fn<typeof fetch>(async url => new URL(String(url)).host === 'api.open511.gov.bc.ca'
            ? Response.json({ events: [] }) : Response.json([]));
        expect(createDrivingCollectors(fetcher).udot?.reports).toBeUndefined();
        const collectors = createDrivingCollectors(fetcher, ' fixture key ');
        await expect(collectors.udot?.reports?.()).resolves.toEqual([]);
        await expect(collectors.drivebc?.reports?.()).resolves.toEqual([]);
        const [[utah, utahInit], [bc, bcInit]] = fetcher.mock.calls;
        expect(new URL(String(utah)).searchParams.get('key')).toBe('fixture key');
        expect(new URL(String(bc)).searchParams.has('key')).toBe(false);
        expect(new URL(String(bc)).searchParams.get('status')).toBe('ACTIVE');
        for (const init of [utahInit, bcInit]) {
            expect(init).toMatchObject({ redirect: 'error', headers: { accept: 'application/json' } });
            expect(init?.signal).toBeInstanceOf(AbortSignal);
        }
    });

    it('passes transport and size errors to the publisher', async () => {
        const fetcher = vi.fn<typeof fetch>()
            .mockResolvedValueOnce(new Response(null, { status: 429 }))
            .mockResolvedValueOnce(new Response('x'.repeat(5 * 1024 * 1024 + 1)));
        const collect = createDrivingCollectors(fetcher).drivebc?.reports;
        await expect(collect?.()).rejects.toThrow(/429/);
        await expect(collect?.()).rejects.toThrow(/size limit/);
    });
});

function memoryStore() {
    const files = new Map<string, Buffer>();
    const store: ConditionsStore = {
        read: async file => files.has(file) ? { body: files.get(file)! } : undefined,
        write: async (file, data) => { files.set(file, data); },
        commit: async data => { files.set('manifest.json', data); },
    };
    return { files, store };
}

describe('driving publication', () => {
    it('keeps the last camera snapshot if every agency record is invalid', async () => {
        const { store } = memoryStore();
        const directory = (results: unknown[]) => ({ trafficScotland: {
            cameras: async () => scotlandCameras({ status: 'ok', results }),
        } });
        const site = { sid: '100', title: 'A82 Tyndrum', lat: '56.4374201', lng: '-4.712435', roadname: 'A82', images: '175' };
        const first = await publishDriving(store, directory([site]), () => new Date(now));
        const prior = first.providers.trafficScotland!.cameras;
        expect(prior.status).toBe('available');
        const failed = await publishDriving(store, directory([{}]), () => new Date(Date.parse(now) + 1000), true);
        expect(failed.providers.trafficScotland?.cameras).toEqual({ status: 'unavailable', file: prior.file });
    });

    it('expires the gallery on failure without losing agency camera inventories', async () => {
        const { store } = memoryStore();
        const clock = () => new Date(now);
        const agency = { tripcheck: { cameras: async () => [] } };
        const first = await publishDriving(store, { ...agency, bigWhiteFrames: async () => ({ hwy33: '608' }),
            sunPeaksFrame: async () => '2026-11-22/035500',
            bromontFrames: async () => ({ 'rm-5': '2026/11/22/12-00' }) }, clock);
        expect(first.sunPeaksFrame).toBe('2026-11-22/035500');
        expect(first.bigWhiteFrames).toEqual({ hwy33: '608' });
        expect(first.bromontFrames).toEqual({ 'rm-5': '2026/11/22/12-00' });
        const next = await publishDriving(store, { ...agency, bigWhiteFrames: async () => { throw Error('offline'); },
            sunPeaksFrame: async () => { throw Error('offline'); },
            bromontFrames: async () => undefined }, clock);
        expect(next.sunPeaksFrame).toBeUndefined();
        expect(next.bigWhiteFrames).toBeUndefined();
        expect(next.bromontFrames).toBeUndefined();
        expect(next.providers.tripcheck?.cameras).toEqual(first.providers.tripcheck?.cameras);
    });

    it('retains a prior snapshot on provider failure and recovers independently', async () => {
        const { files, store } = memoryStore();
        const bulletin: DrivingBulletin = { id: 'event', kind: 'closure', title: 'Highway closed', road: 'BC 99', point,
            source: 'https://www.drivebc.ca/', direction: 'north' };
        const camera = { id: '519', name: 'Whistler Village Gate', road: 'BC 99', point, source: 'https://www.drivebc.ca/cameras/519' };
        const cameras = vi.fn(async () => [camera]);
        const first = await publishDriving(store, { drivebc: { reports: async () => [bulletin, bulletin], cameras } }, () => new Date(now));
        const old = first.providers.drivebc!.reports.file!;
        expect(old).toBe(`reports-${drivingDigest(files.get(old)!)}.json`);
        expect(JSON.parse(files.get(old)!.toString()).entries).toHaveLength(1);
        const later = () => new Date(Date.parse(now) + 5 * 60_000);
        const outage = await publishDriving(store, {
            drivebc: { reports: async () => { throw Error('Upstream unavailable'); }, cameras }, wsdot: { reports: async () => [] },
        }, later);
        expect(outage.providers.drivebc?.reports).toEqual({ file: old, status: 'unavailable' });
        expect(outage.providers.wsdot?.reports.status).toBe('available');
        expect(outage.providers.tripcheck?.reports.status).toBe('unconfigured');
        expect(cameras).toHaveBeenCalledTimes(1);
        const recovery = await publishDriving(store, { drivebc: { reports: async () => [], cameras } },
            () => new Date(Date.parse(now) + 10 * 60_000));
        expect(recovery.providers.drivebc?.reports).toMatchObject({ status: 'available' });
        expect(recovery.providers.drivebc?.reports.file).not.toBe(old);
    });

    it('allows an early camera refresh and retains the verified snapshot if the agency fails', async () => {
        const { store } = memoryStore();
        const cameras = vi.fn(async () => []);
        const collectors = { wsdot: { cameras } };
        const first = await publishDriving(store, collectors, () => new Date(now));
        cameras.mockRejectedValueOnce(Error('Unavailable'));
        const next = await publishDriving(store, collectors, () => new Date(Date.parse(now) + 1000), true);
        expect(cameras).toHaveBeenCalledTimes(2);
        expect(next.providers.wsdot?.cameras).toEqual({ file: first.providers.wsdot?.cameras.file, status: 'unavailable' });
    });

    it('replaces an invalid cached camera snapshot and completes a same-time publication', async () => {
        const { files, store } = memoryStore();
        const saved = Buffer.from('{"malformed": true}');
        const file = `cameras-${drivingDigest(saved)}.json`;
        files.set(file, saved);
        files.set('manifest.json', Buffer.from(JSON.stringify({ version: 1, updatedAt: now, providers: { drivebc: {
            reports: { status: 'unconfigured' }, cameras: { status: 'available', file },
        } } })));
        const cameras = vi.fn(async () => []);
        const next = await publishDriving(store, { drivebc: { reports: async () => [], cameras } }, () => new Date(now));
        expect(cameras).toHaveBeenCalledOnce();
        expect(next.providers.drivebc?.reports.status).toBe('available');
        expect(next.providers.drivebc?.cameras).toEqual({ status: 'available', file: expect.not.stringMatching(file) });
        expect(Date.parse(next.updatedAt)).toBe(Date.parse(now) + 1);
    });

    it('waits for remaining writes after one snapshot fails and leaves the manifest in place', async () => {
        const { files, store } = memoryStore();
        const first = Buffer.from(JSON.stringify({ version: 1, updatedAt: now, providers: {} }));
        files.set('manifest.json', first);
        let finishCamera!: () => void;
        let startCamera!: () => void;
        const cameraWrite = new Promise<void>(resolve => { finishCamera = resolve; });
        const cameraStarted = new Promise<void>(resolve => { startCamera = resolve; });
        store.write = async file => {
            if (file.startsWith('reports-')) throw Error('write failed');
            startCamera();
            await cameraWrite;
        };
        const publication = publishDriving(store, { drivebc: { reports: async () => [], cameras: async () => [] } }, () => new Date(now));
        const completed = vi.fn();
        void publication.then(completed, completed);
        await cameraStarted;
        await new Promise(resolve => setTimeout(resolve, 0));
        finishCamera();
        expect(completed).not.toHaveBeenCalled();
        await expect(publication).rejects.toThrow('write failed');
        expect(files.get('manifest.json')).toBe(first);
    });

    it('retains the last valid report when the collector returns conflicting IDs', async () => {
        const { store } = memoryStore();
        const entry: DrivingBulletin = { id: 'duplicated', road: 'BC 99', point, title: 'Road closed', kind: 'closure',
            source: 'https://www.drivebc.ca/' };
        const first = await publishDriving(store, { drivebc: { reports: async () => [entry] } }, () => new Date(now));
        const next = await publishDriving(store, { drivebc: { reports: async () => [entry, { ...entry, kind: 'delay' }] } }, () => new Date(now));
        expect(next.providers.drivebc?.reports).toEqual({ status: 'unavailable', file: first.providers.drivebc?.reports.file });
    });
});
