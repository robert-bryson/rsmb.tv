import type { ResortAccess } from '../../../shared/skiResortAccess';
import { bigWhiteStem } from '../../../shared/skiBigWhiteCameras';
import { pairedCamera } from '../../../shared/skiCameraPairs';
import {
    angelPlayers, approvedFiles, brownrice, camStreamer, cooperPlayers, fixedSnapshots, gunstockPlayers,
    imagePaths, ipCamPlayers, kelloggPeakPlayer, localBrownricePreviews, localMotionJpegs, localPlayers,
    localSnapshots, nestPlayers, ozolio, panomax, panomaxImages, panoramas, powderhornChannels, rtspPlayers,
    schmitten, skidayPhotos, skylineVideo, spiritMountain, streams, twitchImages, wetMet, youtube,
    youtubeImages,
} from '../../../shared/skiCameraSources';
import { rusutsuLens } from '../../../shared/skiRusutsuCamera';
import { skapingId, skapingPhotos } from '../../../shared/skiSkapingCameras';
import { sugarBowlGallery } from '../../../shared/skiSugarBowlCamera';
import { sunPeaksGallery } from '../../../shared/skiSunPeaksCamera';
import { isLocalCameraHost } from './cameraPolicy';

export type WebcamRecords = NonNullable<ResortAccess['webcams']>;
type Webcam = WebcamRecords['cameras'][number];

export type CameraMedia = { kind: 'snapshot' | 'mjpeg' | 'hls' | 'youtube' | 'provider' | 'panorama' | 'photo'; src: string };

function snapshot(url: string) {
    if (localSnapshots.has(url)) return isLocalCameraHost() ? url : undefined;
    if (skylineVideo(url) || approvedFiles.has(url) || fixedSnapshots.includes(url)) return url;
    if (!imagePaths.some(prefix => url.startsWith(prefix))) return;
    if (/^https:\/\/cameras\.skibanff\.com\/dynamic\/\d+m$/.test(url)
        || /^https:\/\/api\.mtbachelor\.com\/api\/v1\/cams\/mtn\/\d+$/.test(url)) return url;
    if (url.startsWith(wetMet)) {
        return /^\?uid=[a-f0-9]{32}&type=image&format=image\.jpg$/.test(url.slice(wetMet.length)) ? url : undefined;
    }
    // Only Falls Creek publishes a fixed width parameter. Reject encoded
    // separators and parent directory traversal before handing off to <img>.
    if (url.includes('?') && !url.startsWith('https://www.skifalls.com.au/')) return;
    if (!/^https:\/\/[\w.-]+\/(?:[\w./-]|%20)+\.jpg(?:\?w=2000)?$/.test(url) || new URL(url).href !== url) return;
    return url;
}

// Only approved provider pages may be opened in the embedded player.
export function cameraPlayer({ embedUrl, source, externalOnly }: Webcam) {
    if (externalOnly) return;
    // The Twitch player must name its actual parent. The catalog cannot supply one.
    if (embedUrl && powderhornChannels.has(embedUrl)) {
        if (isLocalCameraHost()) return embedUrl + '&parent=' + globalThis.location.hostname + '&autoplay=false&muted=true';
        return;
    }
    if (embedUrl && (cooperPlayers.includes(embedUrl) || gunstockPlayers.includes(embedUrl) || embedUrl === kelloggPeakPlayer
        || embedUrl === spiritMountain || nestPlayers.some(url => embedUrl === url + '?autoplay=1'))) return embedUrl;
    if (embedUrl && localPlayers.has(embedUrl)) return isLocalCameraHost() ? embedUrl : undefined;
    if (embedUrl && (pairedCamera(embedUrl) || panoramas.includes(embedUrl) || skapingPhotos.includes(embedUrl)
        || skidayPhotos.includes(embedUrl))) return embedUrl;
    if (embedUrl?.startsWith(ozolio) && /^\?cmd=embed&oid=EMB_[A-Z]{4}[A-F0-9]{8}$/.test(embedUrl.slice(ozolio.length))) return embedUrl;
    if (embedUrl && (ipCamPlayers.has(embedUrl) || angelPlayers.has(embedUrl) || rtspPlayers.includes(embedUrl) || schmitten.has(embedUrl))) return embedUrl;
    const candidate = embedUrl ?? source;
    if (!candidate || !URL.canParse(candidate)) return;
    const url = new URL(candidate);
    if (url.username || url.password) return;
    if (embedUrl && url.origin === 'https://camstreamer.com') {
        const stream = /^\/embed\/([a-zA-Z0-9]{40}|[a-f0-9]{15}\/S-\d+)$/.exec(url.pathname)?.[1];
        return stream ? camStreamer + stream : undefined;
    }
    if (embedUrl && ['https://player.brownrice.com', 'https://live2.brownrice.com'].includes(url.origin)) {
        const stream = /^\/embed\/([\w-]+)(?:&em=1|\/live)?$/.exec(url.pathname)?.[1];
        return stream ? brownrice + stream : undefined;
    }
    if (!['https://www.youtube.com', 'https://www.youtube-nocookie.com'].includes(url.origin)) return;
    if (url.pathname === '/embed/live_stream') {
        const channel = url.searchParams.get('channel');
        if (channel && /^UC[\w-]{22}$/.test(channel)) return youtube + 'live_stream?channel=' + channel;
        return;
    }
    const id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/embed\/([\w-]+)$/.exec(url.pathname)?.[1];
    if (id && /^[\w-]{11}$/.test(id)) return youtube + id;
}

export function cameraSnapshot(camera: Webcam): CameraMedia | undefined {
    if (camera.externalOnly) return;
    const thumbnail = camera.feedUrl && streams.get(camera.feedUrl);
    if (thumbnail && isLocalCameraHost()) return { kind: 'snapshot', src: thumbnail };
    if (camera.embedUrl) {
        const pair = pairedCamera(camera.embedUrl);
        if (pair) return { kind: 'snapshot', src: pair.preview };
        const image = panomax.get(camera.embedUrl);
        if (image) return { kind: 'snapshot', src: panomaxImages + (typeof image === 'number' ? image + '/recent_reduced.jpg' : image) };
        const poster = schmitten.get(camera.embedUrl);
        if (poster) return { kind: 'snapshot', src: poster };
    }
    if (camera.embedUrl && localBrownricePreviews.has(camera.embedUrl)) {
        if (isLocalCameraHost()) return { kind: 'snapshot', src: camera.embedUrl.replace('/embed/', '/snapshot/') };
        return;
    }
    if (camera.feedUrl?.startsWith(twitchImages)) {
        const channel = camera.embedUrl && powderhornChannels.get(camera.embedUrl);
        if (channel && camera.feedUrl === twitchImages + 'live_user_' + channel + '-1280x720.jpg') {
            return { kind: 'snapshot', src: camera.feedUrl };
        }
        return;
    }
    if (camera.feedUrl && rusutsuLens(camera.feedUrl) && isLocalCameraHost()) return { kind: 'snapshot', src: camera.feedUrl };
    if (camera.feedUrl === sugarBowlGallery || camera.feedUrl === sunPeaksGallery) return { kind: 'snapshot', src: camera.feedUrl };
    if (camera.source && bigWhiteStem(camera.source)) return { kind: 'snapshot', src: camera.source };
    if (camera.embedUrl && skapingId(camera.embedUrl)) return { kind: 'snapshot', src: camera.embedUrl };
    // Ozolio serves a public poster under the same ID as the player.
    // Derive it only from a validated embed, never from a supplied image URL.
    if (!camera.feedUrl && camera.embedUrl?.startsWith(ozolio)) {
        const player = cameraPlayer(camera);
        if (player) return { kind: 'snapshot', src: player.replace('?cmd=embed&', '?cmd=poster&') };
        return;
    }
    // Some broadcasts have a generic poster. Only use a reviewed live
    // thumbnail when its video ID matches this camera's approved player.
    if (camera.feedUrl?.startsWith(youtubeImages)) {
        const id = /^([\w-]{11})\/(?:maxres|sd|hq)default_live\.jpg$/.exec(camera.feedUrl.slice(youtubeImages.length))?.[1];
        if (id && cameraPlayer(camera) === youtube + id) return { kind: 'snapshot', src: camera.feedUrl };
        return;
    }
    const src = camera.feedUrl && snapshot(camera.feedUrl);
    if (src) return { kind: 'snapshot', src };
}

export function cameraMedia(camera: Webcam): CameraMedia | undefined {
    if (!camera.externalOnly && camera.feedUrl && streams.has(camera.feedUrl) && isLocalCameraHost()) {
        return { kind: 'hls', src: camera.feedUrl };
    }
    if (!camera.externalOnly && camera.feedUrl && localMotionJpegs.has(camera.feedUrl) && isLocalCameraHost()) {
        return { kind: 'mjpeg', src: camera.feedUrl };
    }
    const player = cameraPlayer(camera);
    const pair = player && pairedCamera(player);
    if (player && pair) return { kind: pair.kind, src: player };
    if (player && panoramas.includes(player)) return { kind: 'panorama', src: player };
    if (player && skapingId(player) === 'menuires-video') return { kind: 'provider', src: player };
    if (player && (skapingPhotos.includes(player) || skidayPhotos.includes(player))) return { kind: 'photo', src: player };
    return player ? { kind: player.startsWith(youtube) ? 'youtube' : 'provider', src: player } : cameraSnapshot(camera);
}

export function cameraLink(camera: Webcam, resortSource: string) {
    const broadcast = camera.feedUrl && skylineVideo(camera.feedUrl);
    if (broadcast) return broadcast;
    if (camera.feedUrl && (streams.has(camera.feedUrl) || rusutsuLens(camera.feedUrl))) return resortSource;
    if (camera.externalOnly || (camera.feedUrl && (localMotionJpegs.has(camera.feedUrl) || localSnapshots.has(camera.feedUrl))
        && !isLocalCameraHost())) return resortSource;
    const channel = camera.embedUrl && powderhornChannels.get(camera.embedUrl);
    if (channel) return 'https://www.twitch.tv/' + channel;
    const player = cameraPlayer(camera);
    if (player && !player.startsWith(youtube)) return player;
    if (player) {
        const channel = new URL(player).searchParams.get('channel');
        return channel ? `https://www.youtube.com/channel/${channel}/live` : `https://www.youtube.com/watch?v=${player.split('/').at(-1)}`;
    }
    if (camera.embedUrl && localPlayers.has(camera.embedUrl)) return resortSource;
    return camera.feedUrl ?? camera.embedUrl ?? camera.source ?? resortSource;
}
