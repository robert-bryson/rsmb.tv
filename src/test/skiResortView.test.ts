import { describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import { mountainTargets } from '../features/ski-status/mountainView';
import { cameraLink, cameraMedia, cameraPlayer, cameraSnapshot } from '../features/ski-status/resortCameras';
import { readImageryMode } from '../features/ski-status/resortImagery';
import { hasNaip } from '../features/ski-status/usgsImagery';
import { view } from './helpers/skiMountains';

describe('resort cameras', () => {
    const name = 'Summit';
    const resort = 'https://example.org/cameras';
    const host = 'https://www.youtube-nocookie.com/embed/';
    const video = 'MGKJlITiEZA';
    const channel = 'UC0123456789_1234567890-';

    it('keeps just the video or live channel ID in the player and offers a direct link', () => {
        const source = 'https://www.youtube.com/watch?v=' + video;
        const embedUrl = host + 'live_stream?channel=' + channel;
        expect(cameraPlayer({ name, source: source + '&autoplay=1' })).toBe(host + video);
        expect(cameraLink({ name, embedUrl: host + video }, resort)).toBe(source);
        expect(cameraPlayer({ name, embedUrl: embedUrl + '&autoplay=1' })).toBe(embedUrl);
        expect(cameraLink({ name, embedUrl }, resort)).toBe('https://www.youtube.com/channel/' + channel + '/live');
    });

    it('normalizes operator players without forwarding playback flags or embedding unrelated pages', () => {
        const player = 'https://player.brownrice.com/embed/wolfcreektreasure';
        const stream = 'https://camstreamer.com/embed/QOEw0n5iYoDuo29nGI2ROCZhB3nwB2KSF5jEPy99';
        expect(cameraMedia({ name, embedUrl: 'https://live2.brownrice.com/embed/wolfcreektreasure&em=1' }))
            .toEqual({ kind: 'provider', src: player });
        expect(cameraLink({ name, embedUrl: player + '?extra=1' }, resort)).toBe(player);
        expect(cameraPlayer({ name, embedUrl: stream + '?autoplay=1' })).toBe(stream);
        expect(cameraMedia({ name, embedUrl: stream, externalOnly: true })).toBeUndefined();
        expect(cameraLink({ name, embedUrl: stream, externalOnly: true }, resort)).toBe(resort);
        for (const embedUrl of [player + '/unrelated', player.replace('.com/', '.com.example.org/'),
            player.replace('https:', 'http:'), stream.slice(0, -1), stream + '/redirect', stream.replace('https://', 'https://user@')]) {
            expect(cameraMedia({ name, embedUrl })).toBeUndefined();
        }
    });

    it('restricts Ozolio and IPCamLive to provider player routes without extra parameters', () => {
        for (const embedUrl of [
            'https://relay.ozolio.com/pub.api?cmd=embed&oid=EMB_ZIGI00000147',
            'https://g1.ipcamlive.com/player/player.php?alias=lodgedreamliftcam',
        ]) {
            expect(cameraMedia({ name, embedUrl })).toEqual({ kind: 'provider', src: embedUrl });
            expect(cameraMedia({ name, source: embedUrl })).toBeUndefined();
            for (const url of [embedUrl + '&autoplay=1', embedUrl + '/redirect', embedUrl.replace('.com/', '.com.example/'),
                embedUrl.replace('https:', 'http:'), embedUrl.replace(/=[^=]+$/, '=unreviewed')]) {
                expect(cameraPlayer({ name, embedUrl: url })).toBeUndefined();
            }
        }
    });

    it('accepts the reviewed Spirit Mountain player, poster and Crystal Ridge thumbnail paths only', () => {
        const embedUrl = 'https://www.resortcams.com/webcams/spirit-mountain/iframe/';
        const poster = 'https://preview.resortcams.com/thumbnail?application=live&streamname=spiritmtn.stream&size=1280x720';
        const ridge = 'https://wms.apt9stream.com/ridge/crystal-bowl_output/dvr_thumbnail.jpg';
        expect(cameraPlayer({ name, embedUrl })).toBe(embedUrl);
        expect(cameraPlayer({ name, embedUrl: embedUrl + '?src=other' })).toBeUndefined();
        expect(cameraPlayer({ name, embedUrl: embedUrl.replace('spirit-mountain', 'another') })).toBeUndefined();
        for (const feedUrl of [poster, ridge]) {
            expect(cameraSnapshot({ name, feedUrl })?.src).toBe(feedUrl);
            expect(cameraSnapshot({ name, feedUrl: feedUrl.replace(/spiritmtn|crystal-bowl/, 'other') })).toBeUndefined();
            expect(cameraSnapshot({ name, feedUrl: feedUrl + '&extra=1' })).toBeUndefined();
        }
    });

    it('pairs Powderhorn previews with the correct channel and builds the player parent locally', () => {
        const embedUrl = 'https://player.twitch.tv/?channel=bigpowderhorn1';
        const feedUrl = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_bigpowderhorn1-1280x720.jpg';
        const camera = { name, embedUrl, feedUrl };
        try {
            for (const hostname of ['localhost', '127.0.0.1']) {
                vi.stubGlobal('location', { hostname });
                expect(cameraPlayer(camera)).toBe(embedUrl + '&parent=' + hostname + '&autoplay=false&muted=true');
                expect(cameraLink(camera, resort)).toBe('https://www.twitch.tv/bigpowderhorn1');
                expect(cameraSnapshot(camera)?.src).toBe(feedUrl);
                expect(cameraSnapshot({ ...camera, feedUrl: feedUrl.replace('horn1', 'horn3') })).toBeUndefined();
                expect(cameraPlayer({ ...camera, embedUrl: embedUrl + '&parent=example.com' })).toBeUndefined();
                expect(cameraPlayer({ ...camera, embedUrl: embedUrl.replace('horn1', 'horn4') })).toBeUndefined();
                expect(cameraMedia({ ...camera, externalOnly: true })).toBeUndefined();
            }
            vi.stubGlobal('location', { hostname: 'localhost.example.com' });
            expect(cameraMedia(camera)).toEqual({ kind: 'snapshot', src: feedUrl });
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('allows only the reviewed resort frames and image files', () => {
        for (const embedUrl of [
            'https://skicooper.com:8443/ridge/',
            'https://video.nest.com/embedded/live/yuJOHWDpwf?autoplay=1',
            'https://api.wetmet.net/client-content/PlayerFrame.php?CAMERA=196-03-01&CFVER=CB&WIDTH=640&HEIGHT=480',
            'https://g0.ipcamlive.com/player/player.php?alias=sopris',
        ]) {
            expect(cameraPlayer({ name, embedUrl })).toBe(embedUrl);
            expect(cameraPlayer({ name, embedUrl: embedUrl + '&extra=1' })).toBeUndefined();
            expect(cameraPlayer({ name, embedUrl: embedUrl.replace(/ridge|yuJOHWDpwf|196-03-01|sopris/, 'other') })).toBeUndefined();
        }
        const feedUrl = 'https://storage.googleapis.com/shames_webcam_images/camera1-latest-timestamp.png';
        expect(cameraSnapshot({ name, feedUrl })?.src).toBe(feedUrl);
        expect(cameraSnapshot({ name, feedUrl: feedUrl.replace('camera1', 'camera3') })).toBeUndefined();
    });

    it('uses the approved local players on loopback and the gallery on other hosts', () => {
        const embedUrl = 'https://cams.seejh.ai/embed/gtrdream';
        try {
            for (const hostname of ['localhost', '127.0.0.1']) {
                vi.stubGlobal('location', { hostname });
                expect(cameraPlayer({ name, embedUrl })).toBe(embedUrl);
                expect(cameraPlayer({ name, embedUrl: embedUrl + '?autoplay=1' })).toBeUndefined();
                expect(cameraPlayer({ name, embedUrl: embedUrl.replace('gtrdream', 'other') })).toBeUndefined();
            }
            vi.stubGlobal('location', { hostname: 'localhost.example.org' });
            expect(cameraMedia({ name, embedUrl })).toBeUndefined();
            expect(cameraLink({ name, embedUrl }, resort)).toBe(resort);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('derives Ozolio posters only from approved players and limits Burke and Nub’s Nob to the reviewed frames', () => {
        const embedUrl = 'https://relay.ozolio.com/pub.api?cmd=embed&oid=EMB_NJJN000010BA';
        const poster = embedUrl.replace('cmd=embed', 'cmd=poster');
        expect(cameraSnapshot({ name, embedUrl })?.src).toBe(poster);
        expect(cameraSnapshot({ name, feedUrl: poster })).toBeUndefined();
        expect(cameraSnapshot({ name, embedUrl: embedUrl + '&url=other' })).toBeUndefined();
        for (const url of ['https://rtsp.me/embed/RQyhZSN2/', 'https://v.angelcam.com/iframe?v=ger25omkrm&autoplay=1']) {
            expect(cameraPlayer({ name, embedUrl: url })).toBe(url);
            expect(cameraPlayer({ name, embedUrl: url + '&extra=1' })).toBeUndefined();
            expect(cameraPlayer({ name, embedUrl: url.replace(/RQyhZSN2|ger25omkrm/, 'unverified') })).toBeUndefined();
        }
    });

    it('pairs live thumbnails only with the reviewed broadcast and rejects other CameraFTP shares', () => {
        const embedUrl = host + video;
        const feedUrl = 'https://i.ytimg.com/vi/' + video + '/maxresdefault_live.jpg';
        expect(cameraSnapshot({ name, embedUrl, feedUrl })?.src).toBe(feedUrl);
        const standard = feedUrl.replace('maxres', 'sd');
        expect(cameraSnapshot({ name, embedUrl, feedUrl: standard })?.src).toBe(standard);
        expect(cameraSnapshot({ name, embedUrl, feedUrl: standard.replace(video, 'abcdefghijk') })).toBeUndefined();
        expect(cameraMedia({ name, embedUrl, feedUrl })?.kind).toBe('youtube');
        expect(cameraSnapshot({ name, feedUrl })).toBeUndefined();
        expect(cameraSnapshot({ name, embedUrl, feedUrl: feedUrl.replace(video, 'abcdefghijk') })).toBeUndefined();
        expect(cameraSnapshot({ name, embedUrl, feedUrl: feedUrl + '?other=1' })).toBeUndefined();
        const still = 'https://cameraftpapi.drivehq.com/api/Camera/LastImageaspx/shareID13751043/image.jpg';
        expect(cameraSnapshot({ name, feedUrl: still })?.src).toBe(still);
        expect(cameraSnapshot({ name, feedUrl: still.replace('13751043', '123') })).toBeUndefined();
    });

    it('uses the Eldora profile on loopback and keeps the public still on other hosts', () => {
        const id = 'cam_eldora___alpenglow_1792456287847';
        const embedUrl = 'https://watch.hdrelay.io/player.html?cam=' + id + '&profile=p_mvfykhhk3k3t';
        const feedUrl = 'https://watch.hdrelay.io/api/public/poster/' + id;
        try {
            vi.stubGlobal('location', { hostname: '127.0.0.1' });
            expect(cameraMedia({ name, embedUrl, feedUrl })).toEqual({ kind: 'provider', src: embedUrl });
            expect(cameraSnapshot({ name, embedUrl, feedUrl })?.src).toBe(feedUrl);
            expect(cameraPlayer({ name, embedUrl: embedUrl + '&sig=invalid' })).toBeUndefined();
            expect(cameraPlayer({ name, embedUrl: embedUrl.replace('p_mvfykhhk3k3t', 'p_mvfykicbalsz') })).toBeUndefined();
            vi.stubGlobal('location', { hostname: 'example.org' });
            expect(cameraMedia({ name, embedUrl, feedUrl })).toEqual({ kind: 'snapshot', src: feedUrl });
            expect(cameraLink({ name, embedUrl, feedUrl }, resort)).toBe(resort);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('distinguishes fixed Skaping photo viewers from interactive panoramas', () => {
        const base = 'https://www.skaping.com/bromont/';
        expect(cameraMedia({ name, embedUrl: base + 'rm-6' })?.kind).toBe('photo');
        expect(cameraSnapshot({ name, embedUrl: base + 'rm-6' })?.src).toBe(base + 'rm-6');
        expect(cameraSnapshot({ name, embedUrl: base + 'rm-6?redirect=x' })).toBeUndefined();
        expect(cameraMedia({ name, embedUrl: base + 'panoramique-sommet' })?.kind).toBe('panorama');
        expect(cameraMedia({ name, embedUrl: base + 'rm-6?redirect=x' })).toBeUndefined();
        expect(cameraMedia({ name, embedUrl: base + 'rm-9' })).toBeUndefined();
    });

    it('limits the interactive panorama to the operator’s exact viewer', () => {
        const embedUrl = 'https://goryu.panomax.com/';
        expect(cameraMedia({ name, embedUrl })).toEqual({ kind: 'panorama', src: embedUrl });
        expect(cameraLink({ name, embedUrl }, resort)).toBe(embedUrl);
        for (const url of [embedUrl + 'other', embedUrl + '?to=other', embedUrl.replace('goryu', 'other')]) {
            expect(cameraMedia({ name, embedUrl: url })).toBeUndefined();
        }
        expect(cameraMedia({ name, source: embedUrl })).toBeUndefined();
    });

    it('limits provider snapshots to their published image paths and query format', () => {
        for (const feedUrl of [
            'https://api.wetmet.net/widgets/image/frame.php?uid=d7a6360b9dff90024f21fe07423232b5&type=image&format=image.jpg',
            'https://b15.hdrelay.com/camera/63cadf1f426d0a9136dc81da/snapshot',
            'https://ftp.resortcams.com/ragged-mountain-resort/image.jpg',
            'https://assets3.webcam.io/w/Pdk6V9/latest_hd.jpg',
            'https://webcam.io/webcams/z7Arw9/latest_hd.jpg',
            'https://player.brownrice.com/snapshot/mtrosecam',
            'https://santiampsp.org/wx/weather2a.jpg',
            'https://www.lemassif.com/sites/default/files/webcams/summit.jpg',
            'https://manage.hdrelay.com/snapshot/61b2490be101c00b9c48374f',
            'https://backend.roundshot.com/cams/44cfff4ff2a218a1178dbb105d95846a/medium',
        ]) {
            expect(cameraMedia({ name, feedUrl })).toEqual({ kind: 'snapshot', src: feedUrl });
            for (const suffix of ['&redirect=elsewhere', '/extra.jpg', '?url=other']) {
                expect(cameraMedia({ name, feedUrl: feedUrl + suffix })).toBeUndefined();
            }
        }
    });

    it('does not accept shared storage redirects as initial camera URLs', () => {
        for (const feedUrl of ['https://assets13.webcam.io/w13/other.jpg', 'https://storage4.roundshot.com/latest.jpg',
            'https://webcam.io/webcams/other/latest_hd.jpg', 'https://player.brownrice.com/snapshot/other',
            'https://santiampsp.org/wx/weather6.jpg', 'https://www.lemassif.com/sites/default/files/webcams/other.jpg',
            'https://assets3.webcam.io/w/other/latest_hd.jpg', 'https://s3-us-west-2.amazonaws.com/another-bucket/webcams/webcam.jpg']) {
            expect(cameraMedia({ name, feedUrl })).toBeUndefined();
        }
    });

    it('matches exact shared-host files and camera aliases, excluding redirect targets and stale frames', () => {
        const jackson = 'https://cams.jacksonhole.com/webcam/codybowl.jpg';
        const telluride = 'https://g1.ipcamlive.com/player/snapshot.php?alias=plazacam';
        const bridger = 'https://webcam-images.s3-us-west-1.amazonaws.com/ridge_east.jpg';
        for (const feedUrl of [jackson, telluride, bridger]) {
            expect(cameraMedia({ name, feedUrl })).toEqual({ kind: 'snapshot', src: feedUrl });
        }
        for (const feedUrl of [jackson.replace('codybowl', 'other'), telluride + '&redirect=x', telluride.replace('plazacam', 'other'),
            bridger.replace('east', 'north'), 'https://s96.ipcamlive.com/streams/other/snapshot.jpg']) {
            expect(cameraMedia({ name, feedUrl })).toBeUndefined();
        }
    });

    it('only previews images from the reviewed camera paths and prefers a video when available', () => {
        const feedUrl = 'https://secure.skircr.com/cams/fecam7/image.jpg';
        expect(cameraMedia({ name, feedUrl })).toEqual({ kind: 'snapshot', src: feedUrl });
        expect(cameraMedia({ name, feedUrl, embedUrl: host + video })).toEqual({ kind: 'youtube', src: host + video });
        expect(cameraMedia({ name, feedUrl, externalOnly: true })).toBeUndefined();
        for (const url of [feedUrl + '?redirect=1', feedUrl + '.html', feedUrl.replace('/cams/', '/other/'),
            feedUrl.replace('fecam7', '..'), feedUrl.replace('fecam7', '%2e%2e'), 'https://api.mtbachelor.com/api/v1/cams/mtn/1/extra',
            'https://cameras.skibanff.com/dynamic/15m.html', 'https://example.com/image.jpg']) {
            expect(cameraMedia({ name, feedUrl: url })).toBeUndefined();
        }
    });

    it('leaves other operator viewers and media as external links', () => {
        for (const embedUrl of [
            'invalid', 'http://www.youtube.com/embed/' + video, 'https://www.youtube.com.example.org/embed/' + video,
            'https://example.org/embed/' + video, host + 'invalid', host + video + '/extra', host + 'live_stream?channel=fake',
        ]) expect(cameraPlayer({ name, embedUrl })).toBeUndefined();
        const feedUrl = 'https://example.org/summit.jpg';
        expect(cameraPlayer({ name, feedUrl })).toBeUndefined();
        expect(cameraLink({ name, feedUrl }, resort)).toBe(feedUrl);
        expect(cameraLink({ name }, resort)).toBe(resort);
    });
});

describe('exploring the mountain', () => {
    it('offers US aerials only in the covered region and recognizes shared imagery choices', () => {
        const heavenly = skiAreas.find(area => area.id === 'heavenly')!;
        expect(hasNaip(heavenly)).toBe(true);
        expect(hasNaip(skiAreas.find(area => area.id === 'fernie-alpine-resort')!)).toBe(false);
        expect(hasNaip({ ...heavenly, location: { ...heavenly.location, coordinates: [-149, 61] } })).toBe(false);
        for (const mode of ['terrain', 'naip', 'mapterhorn', 'esri', 'sentinel-2']) expect(readImageryMode(mode)).toBe(mode);
        expect(readImageryMode('unknown')).toBe('terrain');
        expect(readImageryMode(null)).toBe('terrain');
    });

    it('matches the visible layers and frames all parts of a named run together', () => {
        const mountain = view('heavenly');
        const [places, lifts, runs] = mountainTargets(mountain, true, true);
        expect(places.items.some(item => item.name === 'California Lodge')).toBe(true);
        expect(lifts.items.some(item => item.name === 'Sky Express')).toBe(true);
        expect(runs.items.length).toBeGreaterThan(0);
        const lines = [...mountain.runs, ...mountain.trails].filter(line => line.name);
        expect(runs.items).toHaveLength(new Set(lines.map(line => line.name)).size);
        for (const item of runs.items) {
            expect('paths' in item && item.paths).toEqual(lines.filter(line => line.name === item.name).map(line => line.path));
        }
        const [limited, hiddenLifts, hiddenRuns] = mountainTargets(mountain, false, false);
        expect(limited.items.map(item => 'landmark' in item && item.landmark.kind)).toEqual(['base']);
        expect(hiddenLifts.items).toHaveLength(0);
        expect(hiddenRuns.items).toHaveLength(0);
    });
});
