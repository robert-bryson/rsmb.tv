import { describe, expect, it, vi } from 'vitest';
import { readResortAccess } from '../../shared/skiResortAccess';
import { skiAreas } from '../features/ski-status/catalog';
import { skiResortAccess } from '../features/ski-status/resortAccessData';
import { cameraCaption, cameraPinCaption, layoutCameraPins, resortCameraPins, type CameraPin } from '../features/ski-status/resortCameraMap';
import { cameraLink, cameraMedia, cameraSnapshot, type WebcamRecords } from '../features/ski-status/resortCameras';
import { expandedCameraImage } from '../../shared/skiCameraPairs';
import type { Map as MapLibreMap } from '../maps/maplibre';
import { view } from './helpers/skiMountains';

const area = skiAreas.find(item => item.id === 'fernie-alpine-resort')!;
const mountain = view(area.id);
const webcams = skiResortAccess.get(area.id)!.webcams!;

describe('resort camera positions', () => {
    it('pairs each Mammoth video pin with its own hover image and keeps the offline lodge on the map', () => {
        const id = 'mammoth-mountain';
        const gallery = skiResortAccess.get(id)!.webcams!;
        const pins = resortCameraPins(gallery, skiAreas.find(a => a.id === id)!, view(id));
        expect(pins).toHaveLength(11);
        for (const pin of pins) {
            const camera = gallery.cameras[pin.index];
            const preview = cameraSnapshot(camera);
            if (pin.name === 'Main Lodge') {
                expect(camera.availability).toContain('maintenance');
                expect(pin.link).toBe(gallery.source + '/main-lodge');
                expect(pin.media).toBeUndefined();
                expect(preview).toBeUndefined();
                continue;
            }
            expect(pin.media?.kind).toBe('youtube');
            const video = pin.media!.src.split('/').at(-1);
            const image = pin.name === 'The Village'
                ? 'https://media.mammothresorts.com/mmsa/mammoth/cams/Village_Stage_1280x720.jpg'
                : `https://i.ytimg.com/vi/${video}/maxresdefault_live.jpg`;
            expect(preview, pin.name).toEqual({ kind: 'snapshot', src: image });
        }
    });

    it('maps the cross-border Portes du Soleil galleries and keeps the viewer paired with its own thumbnail', () => {
        const id = 'portes-du-soleil';
        const w = skiResortAccess.get(id)!.webcams!;
        const pins = resortCameraPins(w, skiAreas.find(a => a.id === id)!, view(id));
        expect(pins.filter(pin => pin.media)).toHaveLength(w.cameras.length);
        const cam = w.cameras.find(c => c.name === 'Les Gets · Mont Chéry summit')!;
        expect(cameraSnapshot(cam)?.src).toBe(
            'https://app.webcam-hd.com/api/webcam-image/panorama/les_gets_sommet-chery/mega_les_gets_sommet-chery.jpg?config=468');
        expect(cameraMedia(cam)?.kind).toBe('panorama');
        expect(cameraMedia({ ...cam, embedUrl: cam.embedUrl + '/other' })).toBeUndefined();
        expect(pins.find(pin => pin.name === 'Châtel · Lac de la Mouille')?.areaOnly).toBe(true);
        expect(pins.find(pin => pin.name === 'Grand Conche summit')?.point).toEqual([6.815218, 46.183898]);
    });

    it('allows only the three Stranda gallery streams locally and keeps the source link elsewhere', () => {
        const w = skiResortAccess.get('stranda-ski-resort')!.webcams!;
        const motion = w.cameras.filter(c => cameraMedia(c)?.kind === 'mjpeg');
        expect(motion).toHaveLength(3);
        expect(motion[0].position?.bearing).toBe(90);
        expect(motion[1].position?.bearing).toBeUndefined();
        expect(cameraMedia({ ...motion[0], feedUrl: motion[0].feedUrl?.replace('8447', '8449') })).toBeUndefined();
        try {
            vi.stubGlobal('location', { hostname: 'example.org' });
            for (const c of motion) {
                expect(cameraMedia(c)).toBeUndefined();
                expect(cameraLink(c, w.source)).toBe(w.source);
            }
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('gives every new Alpine and Hotham in-app camera a distinct preview and a mapped location', () => {
        const counts = {
            'homewood-mountain-resort': 1, 'rusutsu-resort': 4, 'kaunertal-glacier': 2, 'takasu-snow-park': 1,
            'la-tzoumaz': 2, thyon: 3, 'bergbahnen-hohsaas': 2, 'zuoz-pizzet': 1, engstligenalp: 1,
            'pontedilegno-tonale': 3, 'pejo-3000': 11, 'monterosa-ski': 21, 'alpe-cimbra': 9,
            'glenshee-ski-centre': 1, 'glencoe-mountain-resort': 12, 'alpe-lusia-san-pellegrino': 29,
            'val-di-fiemme-obereggen': 10, 'san-martino-rolle-pass': 32, steinplatte: 5, 'rio-pusteria-bressanone': 4,
            galtuer: 5, spieljoch: 1, 'les-menuires': 13,
            'camp-fortune': 1, verbier: 7, nendaz: 5,
            'folgarida-marilleva': 6, 'andermatt-sedrun': 7, corvatsch: 4, 'diavolezza-lagalb': 2, disentis: 4,
            'grands-montets': 2, 'les-houches': 2, 'madonna-di-campiglio': 15, pinzolo: 7, 'val-di-fassa-carezza': 18,
            hotham: 2, 'balme-vallorcine': 3, '3-zinnen-dolomites': 12, 'alta-badia': 7, 'andermatt-gemsstock': 4,
            'brevent-flegere': 4, 'cervino-ski-paradise': 14, 'crans-montana': 5, kappl: 4, see: 5,
        };
        for (const [id, count] of Object.entries(counts)) {
            const cameras = skiResortAccess.get(id)!.webcams!.cameras.filter(c => cameraMedia(c));
            expect(cameras, id).toHaveLength(count);
            expect(cameras.every(c => c.position), id).toBe(true);
            const previews = cameras.map(c => cameraSnapshot(c)?.src);
            expect(previews, id).not.toContain(undefined);
            expect(new Set(previews).size, id).toBe(count);
        }
        const heights = skiResortAccess.get('hotham')!.webcams!.cameras.find(c => c.externalOnly)!;
        expect(cameraSnapshot(heights)).toBeUndefined();
    });

    it('preserves fixed headings at shared viewpoints and leaves interactive panoramas free to rotate', () => {
        const find = (id: string, name: string) => skiResortAccess.get(id)!.webcams!.cameras.find(c => c.name.includes(name))!;
        expect(find('andermatt-sedrun', 'Milez').position?.bearing).toBe(270);
        expect(find('val-di-fassa-carezza', 'Lago di Fedaia').position?.bearing).toBe(108);
        expect(find('val-di-fassa-carezza', 'Col Rodella').position?.bearing).toBe(301);
        expect(find('folgarida-marilleva', 'Monte Vigo · panorama').position?.bearing).toBeUndefined();
        const fortini = find('madonna-di-campiglio', 'Fortini Lab');
        expect(cameraMedia(fortini)).toBeUndefined();
        expect(cameraSnapshot(fortini)).toBeUndefined();
    });

    it('opens only reviewed HLS playlists locally and keeps the video URL out of links and frames', () => {
        const korea = skiResortAccess.get('mona-yongpyong')!.webcams!;
        const snowriver = ['black-river-basin', 'jackson-creek-summit']
            .flatMap(id => skiResortAccess.get('snowriver-mountain-resort-' + id)!.webcams!.cameras);
        const all = [...korea.cameras, ...snowriver];
        expect(all).toHaveLength(10);
        try {
            vi.stubGlobal('location', { hostname: '127.0.0.1' });
            for (const camera of all) {
                expect(camera.position).toBeDefined();
                expect(cameraMedia(camera)).toEqual({ kind: 'hls', src: camera.feedUrl });
                expect(cameraMedia({ ...camera, externalOnly: true })).toBeUndefined();
                expect(cameraMedia({ ...camera, feedUrl: camera.feedUrl + '?token=123' })).toBeUndefined();
                expect(cameraMedia({ ...camera, feedUrl: camera.feedUrl!.replace('https://', 'https://example.org/') })).toBeUndefined();
                expect(cameraSnapshot(camera)?.src).toBe(snowriver.includes(camera)
                    ? camera.feedUrl!.replace('playlist_dvr.m3u8', 'thumbnail.jpg') : undefined);
            }
            expect(cameraMedia({ ...korea.cameras[0], feedUrl: 'https://live.yongpyong.co.kr/cam03/index.m3u8' })).toBeUndefined();
            vi.stubGlobal('location', { hostname: 'localhost.example.org' });
            for (const camera of all) {
                expect(cameraMedia(camera)).toBeUndefined();
                expect(cameraSnapshot(camera)).toBeUndefined();
                expect(cameraLink(camera, korea.source)).toBe(korea.source);
            }
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('opens each reviewed Dolomites crop on the matching bearing and rejects altered scenes', () => {
        const cameras = ['alpe-lusia-san-pellegrino', 'san-martino-rolle-pass'].flatMap(id =>
            skiResortAccess.get(id)!.webcams!.cameras.filter(c => c.embedUrl?.startsWith('https://vrealcam.com/webcam/')));
        const crops = cameras.filter(c => c.position?.bearing != null);
        expect(crops).toHaveLength(46);
        for (const camera of crops) {
            const viewer = new URL(camera.embedUrl!);
            const angle = new URLSearchParams(viewer.hash.slice(1)).get('b');
            expect(camera.position?.bearing).toBe(Math.round(Number(angle)) % 360);
            expect(cameraMedia(camera)).toEqual({ kind: 'panorama', src: viewer.href });
            expect(cameraSnapshot(camera)?.src).toContain('/c/' + viewer.pathname.split('/').at(-1) + '/h/');
            expect(cameraMedia({ ...camera, embedUrl: viewer.href + '&more=1' })).toBeUndefined();
        }
        const first = crops.find(c => c.name.includes('Catinaccio'))!;
        expect(cameraSnapshot(first)?.src).toBe('https://vrealcam.com/c/alpe-lusia/h/catinaccio/latest.jpg');
        expect(cameraMedia({ ...first, embedUrl: first.embedUrl!.replace('alpe-lusia', 'passo-rolle') })).toBeUndefined();
    });

    it('pairs each Feratel player with its own still and rejects altered player parameters', () => {
        const [station] = skiResortAccess.get('kappl')!.webcams!.cameras;
        expect(cameraMedia(station)).toEqual({ kind: 'provider', src: station.embedUrl });
        expect(cameraSnapshot({ ...station, feedUrl: 'https://example.org/other.jpg' })?.src)
            .toBe('https://wtvpict.feratel.com/picture/38/5586.jpeg?design=v5&dcsdesign=feratel4');
        for (const embedUrl of [station.embedUrl + '&cam=5556', station.embedUrl!.replace('5586', '9999')]) {
            expect(cameraMedia({ ...station, embedUrl })).toBeUndefined();
        }
    });

    it('pairs live broadcasts and image previews with the right mapped cameras across seasons', () => {
        const counts = {
            'les-7-laux': 3, perisher: 13, 'ischgl-samnaun': 11, thredbo: 5, megeve: 11,
            'hakuba-happo-one': 5, 'mt-buller': 9, 'mont-ripley-ski-area': 2,
        };
        for (const [id, count] of Object.entries(counts)) {
            const cameras = skiResortAccess.get(id)!.webcams!.cameras;
            expect(cameras.filter(c => cameraMedia(c)), id).toHaveLength(count);
            const previews = cameras.map(c => cameraSnapshot(c)?.src);
            expect(previews, id).not.toContain(undefined);
            expect(new Set(previews).size, id).toBe(count);
        }
        const [front, village] = skiResortAccess.get('perisher')!.webcams!.cameras;
        expect(front.position?.bearing).toBe(299);
        expect(village.position?.bearing).toBe(119);
        expect(cameraMedia({ ...front, feedUrl: 'https://www.perisher.com.au/images/snowcams/Xsummit.jpg' })).toBeUndefined();
        const skibowl = skiResortAccess.get('mt-hood-skibowl')!.webcams!;
        const stake = skibowl.cameras.find(c => c.name === 'Snow stake')!;
        expect(cameraMedia(stake)?.kind).toBe('provider');
        expect(cameraSnapshot(stake)?.src).toBe(stake.embedUrl?.replace('player.php', 'snapshot.php'));
        expect(cameraMedia(skibowl.cameras.find(c => c.name === 'Skibowl East Base Area')!)).toBeUndefined();
    });

    it('accepts only the four reviewed SKIDAY viewers and keeps their timestamps inside the player', () => {
        const cameras = skiResortAccess.get('tsugaike-mountain-resort')!.webcams!.cameras;
        const photos = cameras.filter(c => cameraMedia(c)?.kind === 'photo');
        expect(photos).toHaveLength(4);
        for (const c of photos) {
            expect(cameraSnapshot(c)).toBeUndefined();
            expect(cameraMedia({ ...c, embedUrl: c.embedUrl + '?next=another-camera' })).toBeUndefined();
            expect(cameraMedia({ ...c, embedUrl: c.embedUrl?.replace('/embed', '/other/embed') })).toBeUndefined();
        }
    });

    it('keeps the Andorran and Alpine cameras mapped with a separate, approved preview for each lens', () => {
        const views = {
            grandvalira: 8, 'pal-arinsal': 2, 'ordino-arcalis': 1, 'val-gardena-alpe-di-siusi': 23,
            kitzsteinhorn: 6, 'pitztal-glacier': 4, 'st-anton-am-arlberg': 8, 'lech-am-arlberg': 13, 'stuben-am-arlberg': 3,
        };
        const previews = new Set<string>();
        for (const [id, count] of Object.entries(views)) {
            const gallery = skiResortAccess.get(id)!.webcams!;
            const pins = resortCameraPins(gallery, skiAreas.find(a => a.id === id)!, view(id));
            expect(pins, id).toHaveLength(count);
            for (const pin of pins) {
                expect(pin.media, pin.name).toBeDefined();
                const image = cameraSnapshot(gallery.cameras[pin.index])!;
                expect(image.kind).toBe('snapshot');
                expect(previews.has(image.src), pin.name).toBe(false);
                previews.add(image.src);
                if (pin.areaOnly || pin.media?.kind === 'panorama') expect(pin.bearing).toBeUndefined();
            }
        }
        const cameras = skiResortAccess.get('val-gardena-alpe-di-siusi')!.webcams!.cameras;
        const col = cameras.find(c => c.name === 'Col Raiser valley station')!;
        expect(col.position?.bearing).toBe(0);
        expect(cameraSnapshot(col)?.src).toBe('https://jaegerheim.it-wms.com/panorama1.jpg');
        expect(cameraSnapshot({ ...col, embedUrl: col.embedUrl + '/other' })).toBeUndefined();
        expect(cameraMedia({ feedUrl: 'https://www.foto-webcam.eu/webcam/other/current/1200.jpg', name: 'Unknown' })).toBeUndefined();
    });

    it('opens the KREM feed on Kellogg Peak without requesting its missing poster', () => {
        const id = 'silver-mountain-resort';
        const gallery = skiResortAccess.get(id)!.webcams!;
        const pin = resortCameraPins(gallery, skiAreas.find(a => a.id === id)!, view(id)).find(p => p.name === 'KREM 2 Cam')!;
        expect(pin).toMatchObject({ site: 'Kellogg Peak · Chair 2', bearing: 42, media: { kind: 'provider' } });
        expect(cameraSnapshot(gallery.cameras[pin.index])).toBeUndefined();
        expect(cameraMedia({ ...gallery.cameras[pin.index], embedUrl: pin.media!.src.replace('162-04', '162-05') })).toBeUndefined();
    });

    it('distinguishes a north-facing fixed view from a movable panorama and uses the matching station still', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!,
            skiAreas.find(a => a.id === id)!, view(id));
        const ruka = pins('ruka-ski-resort');
        expect(ruka).toHaveLength(11);
        expect(ruka.find(p => p.name.startsWith('Pessari'))).toMatchObject({ bearing: 0, media: { kind: 'photo' } });
        expect(ruka.find(p => p.name.includes('front slopes'))).toMatchObject({ bearing: 110, point: [29.141226, 66.167267] });
        expect(ruka.find(p => p.name.includes('360'))?.bearing).toBeUndefined();
        expect(pins('pyha-ski-resort').map(p => p.bearing)).toEqual([285, 135, 315, 180, 315]);
        const cam = skiResortAccess.get('pyha-ski-resort')!.webcams!.cameras[1];
        expect(cameraSnapshot(cam)?.src).toBe('https://pyha1.panocloud.webcam/big_current1.jpg');
        const unlisted = { ...cam, embedUrl: 'https://pyha1.panocloud.webcam/other' };
        expect(cameraMedia(unlisted)).toBeUndefined();
        expect(cameraSnapshot(unlisted)).toBeUndefined();
        expect(pins('norefjell-ski-resort').filter(p => p.areaOnly && p.media)).toHaveLength(18);
    });

    it('keeps Zermatt thumbnails and larger stills paired with the reviewed Roundshot viewer', () => {
        const cams = skiResortAccess.get('zermatt-matterhorn')!.webcams!.cameras;
        expect(new Set(cams.map(camera => cameraSnapshot(camera)?.src)).size).toBe(11);
        const rothorn = cams.find(c => c.name === 'Rothorn')!;
        const preview = cameraSnapshot(rothorn)!.src;
        expect(cameraMedia(rothorn)).toEqual({ kind: 'panorama', src: 'https://zbag.roundshot.com/rothorn/' });
        expect(preview).toBe('https://zbag.roundshot.com/cams/1045/thumbnail');
        expect(expandedCameraImage(preview)).toBe('https://zbag.roundshot.com/cams/1045');
        expect(expandedCameraImage(preview + '?x')).toBe(preview + '?x');
        expect(cameraSnapshot({ ...rothorn, externalOnly: true })).toBeUndefined();
        const deferred = skiResortAccess.get('oberstdorf-kleinwalsertal-bergbahnen')!.webcams!.cameras.find(c => c.name === 'Walmendingerhorn')!;
        expect(cameraMedia(deferred)).toBeUndefined();
    });

    it('maps each operator view separately and limits headings to identified sightlines', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!,
            skiAreas.find(a => a.id === id)!, view(id));
        const views = {
            'lost-trail': 1, 'eaglecrest-ski-area': 5, 'showdown-montana': 2, 'baldy-mountain-resort': 2,
            'skicircus-saalbach': 14, schmittenhoehe: 10, kitzbuehel: 10, skiwelt: 17, kvitfjell: 13, hafjell: 17,
        };
        for (const [id, count] of Object.entries(views)) {
            const mapped = pins(id);
            expect(new Set(mapped.flatMap(pin => pin.media ? [pin.media.src] : [])).size, id).toBe(count);
            for (const pin of mapped) {
                if (pin.areaOnly || pin.media?.kind === 'panorama') expect(pin.bearing).toBeUndefined();
            }
        }
        expect(pins('eaglecrest-ski-area').filter(p => p.name.includes('lift line')).map(p => p.bearing)).toEqual([0, 180]);
        expect(pins('baldy-mountain-resort').map(p => p.bearing)).toEqual([315, 45]);
        expect(pins('showdown-montana').find(p => p.name === 'Snow stake')?.areaOnly).toBe(true);
    });

    it('pairs the approved Panomax and Live Panorama players with their own stills and limits Alpinco presets', () => {
        const schattberg = skiResortAccess.get('skicircus-saalbach')!.webcams!.cameras.find(c => c.name === 'Schattberg Ost')!;
        expect(cameraMedia(schattberg)).toEqual({ kind: 'panorama', src: 'https://saalbach.panomax.com/schattberg' });
        expect(cameraSnapshot(schattberg)?.src).toBe('https://live-image.panomax.com/cams/1306/recent_reduced.jpg');
        const mitterberg = skiResortAccess.get('schmittenhoehe')!.webcams!.cameras.find(c => c.name === 'Mitterberg')!;
        expect(cameraMedia(mitterberg)?.kind).toBe('provider');
        expect(cameraSnapshot(mitterberg)?.src).toBe('https://portal.live-panorama.com/schmitten9.jpg');
        for (const camera of [schattberg, mitterberg]) {
            for (const other of [{ ...camera, embedUrl: camera.embedUrl + '#other' }, { ...camera, externalOnly: true }]) {
                expect(cameraMedia(other)).toBeUndefined();
                expect(cameraSnapshot(other)).toBeUndefined();
            }
        }
        const preset = skiResortAccess.get('kvitfjell')!.webcams!.cameras[0];
        expect(cameraSnapshot({ ...preset, feedUrl: 'https://nes.ehz.no/still/kvitfjell/cam4view4.jpg' })).toBeUndefined();
    });

    it('pairs playable views with matching previews and keeps broad resort pins undirected', () => {
        const pins = (id: string) => {
            const gallery = skiResortAccess.get(id)!.webcams!;
            const mapped = resortCameraPins(gallery, skiAreas.find(a => a.id === id)!, view(id));
            expect(mapped.filter(pin => pin.media)).toHaveLength(gallery.cameras.filter(c => cameraMedia(c)).length);
            return mapped;
        };
        expect(pins('sipapu-ski-summer-resort').find(pin => pin.name === 'Sipapu Lower Webcam')).toMatchObject({
            bearing: 215, elevationM: 8200 * 0.3048, media: { src: 'https://player.brownrice.com/embed/sipapu2' },
        });
        expect(pins('alyeska-resort').find(pin => pin.name === 'Glacier Bowl 360°')?.media?.kind).toBe('panorama');
        expect(pins('val-direne')[0]).toMatchObject({ point: [-67.57287025, 48.47188277], bearing: 316, media: { kind: 'photo' } });
        const stake = pins('brian-head-resort').find(pin => pin.name === 'Snow Stake')!;
        expect(stake).toMatchObject({ areaOnly: true, elevationM: 10000 * 0.3048 });
        expect(stake.bearing).toBeUndefined();
        const explorer = skiResortAccess.get('brighton-resort')!.webcams!.cameras.find(c => c.name === 'Explorer Learner Lift')!;
        expect(cameraSnapshot(explorer)?.src).toContain('/hqdefault_live.jpg');
        expect(cameraSnapshot({ ...explorer, feedUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault_live.jpg' })).toBeUndefined();
        const cannon = skiResortAccess.get('cannon-mountain')!.webcams!.cameras[0];
        expect(cameraMedia(cannon)?.kind).toBe('provider');
        expect(cameraSnapshot(cannon)?.src).toBe('https://g1.ipcamlive.com/player/snapshot.php?alias=6894a26492e8d');
    });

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

    it('opens the reviewed resort previews and leaves adjustable and area-only views without arrows', () => {
        const pins = (id: string, ...names: string[]) => {
            const records = skiResortAccess.get(id)!.webcams!;
            const mapped = resortCameraPins(records, skiAreas.find(a => a.id === id)!, view(id))
                .filter(pin => !names.length || names.includes(pin.name));
            expect(mapped).toHaveLength(names.length || records.cameras.length);
            for (const pin of mapped) {
                expect(pin.media).toBeDefined();
                expect(cameraSnapshot(records.cameras[pin.index])).toBeDefined();
                if (pin.areaOnly || pin.media?.kind === 'panorama') expect(pin.bearing).toBeUndefined();
            }
            return mapped;
        };
        expect(pins('winter-park-resort', 'Town of Winter Park')[0].point).toEqual([-105.785263, 39.921719]);
        expect(pins('jackson-hole-mountain-resort', 'Mountain View', 'Stilson').find(pin => pin.name === 'Stilson')?.point)
            .toEqual([-110.848, 43.502]);
        expect(pins('loveland-ski-area', 'Snow Stake')[0].areaOnly).toBe(true);
        expect(pins('lookout-pass', 'Top of Chair 5')[0].media?.kind).toBe('provider');
        for (const id of ['sandia-peak-ski-area', 'ski-apache']) expect(pins(id)[0].areaOnly).toBe(true);
        expect(pins('magic-mountain-ski-area')[0].bearing).toBe(135);
        expect(pins('spirit-mountain')[0].bearing).toBe(94);
        const bruno = pins('ski-saint-bruno');
        expect(bruno.filter(pin => pin.media?.kind === 'panorama')).toHaveLength(3);
        expect(bruno.find(pin => pin.name === 'SKIGO / SNOGO')).toMatchObject({ bearing: 135, media: { kind: 'photo' } });
        expect(pins('crystal-ridge').filter(pin => pin.bearing != null).map(pin => pin.bearing)).toEqual([180, 178, 185]);
    });

    it('shows the reviewed ski area cameras and keeps the standby and outdated views external', () => {
        const pins = (id: string) => resortCameraPins(skiResortAccess.get(id)!.webcams!, skiAreas.find(a => a.id === id)!, view(id));
        expect(pins('arctic-valley')[0]).toMatchObject({ bearing: 90, media: { kind: 'snapshot' } });
        expect(pins('cherry-peak').map(p => [p.name, p.bearing, p.media?.kind])).toEqual([
            ['Summit Cam', 270, 'snapshot'], ['Cherry Peak Snow Stake', 180, 'snapshot'],
        ]);
        const vista = skiResortAccess.get('cherry-peak')!.webcams!.cameras.find(c => c.name === 'Vista Valley')!;
        expect(cameraMedia(vista)).toBeUndefined();
        expect(pins('waterville-valley-resort').find(p => p.name === 'Base Area')).toMatchObject({
            point: [-71.527675, 43.965214], bearing: 270, media: { kind: 'snapshot' },
        });
        expect(pins('blue-knob-all-season-resort')[0]).toMatchObject({ areaOnly: true, media: { kind: 'provider' } });
        expect(pins('sun-valley-dollar-mountain')[0].media?.kind).toBe('snapshot');
        expect(pins('sun-peaks-resort').find(p => p.name === 'Rusty the Fox')).toMatchObject({
            areaOnly: true, media: { kind: 'snapshot' },
        });
        const sierra = skiResortAccess.get('sierra-at-tahoe-ski-resort')!.webcams!;
        expect(sierra.cameras.filter(c => cameraSnapshot(c))).toHaveLength(4);
        expect(pins('sierra-at-tahoe-ski-resort').filter(p => p.media?.kind === 'youtube')).toHaveLength(3);
    });

    it('pairs the reviewed players with current images and only uses known camera directions', () => {
        const gallery = (id: string) => skiResortAccess.get(id)!.webcams!;
        const pins = (id: string) => resortCameraPins(gallery(id), skiAreas.find(a => a.id === id)!, view(id));
        const goat = gallery('banff-sunshine').cameras.find(c => c.name === 'Goat’s Eye Base')!;
        expect(cameraSnapshot(goat)?.src).toBe('https://cameras.skibanff.com/dynamic/6m');
        expect(cameraMedia(goat)?.kind).toBe('youtube');
        expect(pins('snowbird').find(c => c.name === 'Little Cloud')).toMatchObject({ areaOnly: true, media: { kind: 'snapshot' } });
        expect(pins('red-lodge-mountain').find(c => c.name === 'Turnpike from Midway')).toMatchObject({
            point: [-109.3511019, 45.1874179], bearing: 45, media: { kind: 'provider' },
        });
        const cypress = pins('cypress-mountain');
        expect(cypress.filter(c => c.media)).toHaveLength(6);
        expect(cypress.find(c => c.name === 'Sky Chair')?.media?.kind).toBe('panorama');
        expect(cypress.filter(c => c.name.includes('Snow Stake')).map(c => c.bearing)).toEqual([undefined, undefined]);
        expect(pins('massif-du-sud')[0].media?.src).toBe('https://rtsp.me/embed/Fd8rNEeG/');
        const orford = gallery('mont-orford').cameras;
        expect(cameraMedia(orford[0])).toBeUndefined();
        expect(cameraMedia(orford[1])?.kind).toBe('provider');
        expect(cameraSnapshot(orford[1])?.src).toMatch(/snapshot\.php\?alias=69247706b6ce0$/);
    });

    it('maps the club cameras, restricts the Nest players and skips Caledonia’s no-signal image', () => {
        const gallery = (id: string) => skiResortAccess.get(id)!.webcams!;
        const id = 'caledonia-nordic-ski-club';
        const pins = resortCameraPins(gallery(id), skiAreas.find(a => a.id === id)!, view(id));
        expect(pins.map(pin => [pin.bearing, pin.media?.kind])).toEqual([[270, 'snapshot'], [90, 'snapshot']]);
        expect(cameraMedia(gallery(id).cameras[2])).toBeUndefined();
        const kimberley = gallery('kimberley-nordic-club').cameras;
        expect(kimberley.map(c => cameraMedia(c)?.kind)).toEqual(['provider', 'provider']);
        for (const embedUrl of ['https://video.nest.com/embedded/live/unreviewed?autoplay=1',
            kimberley[0].embedUrl + '&other=1', 'https://rtsp.me/embed/unknown/']) {
            expect(cameraMedia({ name: 'Test', embedUrl })).toBeUndefined();
        }
        for (const c of gallery('sovereign-lake-nordic-club').cameras) {
            expect(cameraSnapshot(c)?.src).toBe(cameraMedia(c)?.src.replace('player.php', 'snapshot.php'));
        }
    });

    it('limits Whitecap and the two snow stakes and their companion Brownrice previews to loopback', () => {
        const whitecap = skiResortAccess.get('whitecap-mountains-resort')!.webcams!;
        const stream = whitecap.cameras[0];
        expect(cameraMedia(stream)).toEqual({ kind: 'mjpeg', src: 'https://webcam.whitecapresort.com/' });
        expect(cameraMedia({ ...stream, feedUrl: stream.feedUrl + 'other' })).toBeUndefined();
        const resorts = ['keystone-resort', 'breckenridge-ski-resort'].map(id => skiResortAccess.get(id)!.webcams!);
        for (const records of resorts) for (const camera of records.cameras) {
            const src = cameraSnapshot(camera)?.src;
            if (camera.embedUrl) expect(src).toBe(camera.embedUrl.replace('/embed/', '/snapshot/'));
            else expect(src).toMatch(/^https:\/\/cache\.snow\.com\/Mtncams\//);
        }
        try {
            vi.stubGlobal('location', { hostname: 'rsmb.tv' });
            for (const records of [...resorts, whitecap]) for (const camera of records.cameras) {
                expect(cameraSnapshot(camera)).toBeUndefined();
                if (camera.embedUrl) expect(cameraMedia(camera)?.kind).toBe('provider');
                else {
                    expect(cameraMedia(camera)).toBeUndefined();
                    expect(cameraLink(camera, records.source)).toBe(records.source);
                }
            }
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('uses Winter Park’s operator gallery for the town camera outside loopback', () => {
        const records = skiResortAccess.get('winter-park-resort')!.webcams!;
        const town = records.cameras.find(c => c.name === 'Town of Winter Park')!;
        try {
            for (const hostname of ['localhost', '127.0.0.1']) {
                vi.stubGlobal('location', { hostname });
                expect(cameraMedia(town)?.kind).toBe('snapshot');
            }
            vi.stubGlobal('location', { hostname: 'localhost.example.org' });
            expect(cameraMedia(town)).toBeUndefined();
            expect(cameraLink(town, records.source)).toBe(records.source);
        } finally {
            vi.unstubAllGlobals();
        }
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
    it('keeps a camera reachable when the lodge and parking occupy nearby positions', () => {
        const pin: CameraPin = { name: 'Mountain View', index: 0, point: [0, 0], site: 'Base', areaOnly: true, link: webcams.source };
        const project = () => ({ x: 132, y: 132, covered: false });
        const map = { project } as unknown as MapLibreMap;
        const occupied = { left: 80, top: 80, right: 184, bottom: 184 };
        const [marker] = layoutCameraPins(map, project, [pin], 264, 264, [occupied]);
        expect(marker.anchor).toMatchObject({ x: 132, y: 132 });
        expect(Math.max(Math.abs(marker.x - 132), Math.abs(marker.y - 132))).toBeGreaterThanOrEqual(74);
        expect(layoutCameraPins(map, project, [pin], 264, 264, [{ left: 0, top: 0, right: 264, bottom: 264 }])).toEqual([]);
    });

    it('keeps the two Tognola panorama groups clickable at the same screen position', () => {
        const id = 'san-martino-rolle-pass';
        const pins = resortCameraPins(skiResortAccess.get(id)!.webcams!, skiAreas.find(a => a.id === id)!, view(id))
            .filter(pin => pin.site === 'Tognola Rododendro' || pin.site === 'San Martino');
        expect(pins).toHaveLength(19);
        const project = ([lon, lat]: [number, number]) => ({
            x: 310 + (lon - 11.7775) * 30000, y: 240 - (lat - 46.2418) * 40000, covered: false,
        });
        const markers = layoutCameraPins({ project } as unknown as MapLibreMap, project, pins, 620, 480,
            [{ left: 290, top: 220, right: 330, bottom: 260 }]);
        expect(markers).toHaveLength(pins.length);
        for (const [i, a] of markers.entries()) for (const b of markers.slice(i + 1)) {
            expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(44);
        }
    });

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
