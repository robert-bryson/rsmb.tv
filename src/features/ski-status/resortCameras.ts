import type { ResortAccess } from '../../../shared/skiResortAccess';
import { bigWhiteImages, bigWhiteStem } from '../../../shared/skiBigWhiteCameras';
import { skapingId, skapingImages, skapingPhotos, skapingPanoramas } from '../../../shared/skiSkapingCameras';
import { isLocalCameraHost } from './cameraPolicy';

export type WebcamRecords = NonNullable<ResortAccess['webcams']>;
type Webcam = WebcamRecords['cameras'][number];

export type CameraMedia = { kind: 'snapshot' | 'youtube' | 'provider' | 'panorama' | 'photo'; src: string };

const youtube = 'https://www.youtube-nocookie.com/embed/';
const youtubeImages = 'https://i.ytimg.com/vi/';
const brownrice = 'https://player.brownrice.com/embed/';
const camStreamer = 'https://camstreamer.com/embed/';
const panoramas = [
    'https://goryu.panomax.com/',
    'https://skiwhitefish.roundshot.com/summit/',
    'https://crystalmountainresort.roundshot.com/summit/',
    'https://skilouise.roundshot.com/ptarmigan/',
    'https://iwatake.panomax.com/',
    'https://aspen.roundshot.com/aspen/',
    'https://aspen.roundshot.com/snowmass/',
    'https://aspen.roundshot.com/snowmass-samsknob/',
    'https://aspen.roundshot.com/highlands/',
    'https://aspen.roundshot.com/buttermilk/',
    'https://jacksonhole.roundshot.com/summit/',
    'https://jacksonhole.roundshot.com/rendezvous-lodge/',
    'https://schweitzer.roundshot.com/skyhouse/',
    'https://bigbearmountainresort.roundshot.com/snow-valley/',
    'https://killington.roundshot.com/baselodge/',
    'https://www.skaping.com/massif-de-charlevoix/camp-boule',
    'https://lutsen.roundshot.com/',
    ...skapingPanoramas,
];
// Use the public poster for hover and the provider's own player for local
// playback. Keep just the reviewed camera/profile pairs, no signed links.
const hdRelay = 'https://watch.hdrelay.io/player.html';
const hdRelayProfiles = {
    cam_eldora___snow_stake_1792456287972: 'p_mvfykicbalsz',
    cam_eldora___alpenglow_1792456287847: 'p_mvfykhhk3k3t',
    cam_ipela_snc_wr630_1792456288119: 'p_mvfykj53kur0',
};
// SeeJH expressly allows loopback origins. Keep these and the personal
// Bretton Woods viewers on the operator gallery in hosted builds.
const localPlayerSources = [
    'https://cams.seejh.ai/embed/gtrdream',
    'https://cams.seejh.ai/embed/gtrsummit',
    'https://cams.seejh.ai/embed/gtrcolter',
    'https://cams.seejh.ai/embed/tetonvalley',
    'https://cams.seejh.ai/embed/gtrplaza',
    'https://cams.seejh.ai/embed/gtrsnowstick',
    'https://share.earthcam.net/public/tJ90CoLmq7TzrY396Yd88OU2Ku2wsJIhhIYM-honxgs/bretton_woods',
    'https://share.earthcam.net/public/tJ90CoLmq7TzrY396Yd88MlGBqOqJTN_pjTjufj7dk4/base_lodge',
];
const localPlayers = new Set([...localPlayerSources,
    ...Object.entries(hdRelayProfiles).map(([cam, profile]) => hdRelay + '?cam=' + cam + '&profile=' + profile),
]);
const angelcam = 'https://v.angelcam.com/iframe';
const angelPlayers = new Set([
    'https://v.angelcam.com/iframe?v=16lb823dl4',
    'https://v.angelcam.com/iframe?v=2dy6e070rk',
    'https://v.angelcam.com/iframe?v=ger25omkrm&autoplay=1',
    'https://v.angelcam.com/iframe?v=ger25415rm&autoplay=1',
]);
const burkePlayers = ['https://rtsp.me/embed/RQyhZSN2/', 'https://rtsp.me/embed/Ne77N52Z/', 'https://rtsp.me/embed/Dsr7Fi5b/'];
const ozolio = 'https://relay.ozolio.com/pub.api';
const ipCamLive = 'https://g1.ipcamlive.com/player/player.php';
const ipCamLive3 = 'https://g3.ipcamlive.com/player/player.php';
const ipCamWithPreview = [
    '690b67247173f', '6345e54d48886', '6345e3cb46ea4', '63485bb43c85b',
    '5c3526110e41f', '5c352da4f3420', '6a7f4bb048dc1', '62f3df1aa7818', '65bbd53a9d289', '673f66bd8dab2',
    '5a342008e8e37', '5bfda7834246f', '5a341fad9120f',
];
const ipCamPlayers = new Set([
    ...['lodgedreamliftcam', 'littlebeavercam', 'beaversnowdepthboard', 'beaverparkinglot', 'chaletoutside',
        '5c8193f8ba576', '613a4e47724d8', '5c6d8ba5a8388', 'powcam', ...ipCamWithPreview].map(alias => ipCamLive + '?alias=' + alias),
    ...['summit', '5fb419457d74f'].map(alias => ipCamLive3 + '?alias=' + alias),
]);
// CamStreamer resolves its permanent camera ID to the current YouTube embed.
export const cameraFrameSources = [youtube, brownrice, camStreamer, 'https://www.youtube.com/embed/', ...panoramas,
    ...skapingPhotos, ozolio, ipCamLive, ipCamLive3, angelcam, ...burkePlayers];

// Keep these paths narrow and in sync with the deployed img-src policy.
// A link in the visitor catalog alone doesn't make it an embeddable image.
const wetMet = 'https://api.wetmet.net/widgets/image/frame.php';
const elmwoodLodge = 'https://ftp.resortcams.com/ragged-mountain-resort/image.jpg';
const meadowsStake = 'https://b15.hdrelay.com/camera/63cadf1f426d0a9136dc81da/snapshot';
// Shared hosting services also serve other customers. Match only the
// operator-published image, never a directory or a redirect destination.
const cameraFiles: Record<string, string[]> = {
    'https://cameraftpapi.drivehq.com/api/Camera/LastImageaspx/': [
        'shareID17403860/bwdsummit.jpg', 'shareID17403629/bwdbase.jpg',
        'shareID17935300/image.jpg', 'shareID13751043/image.jpg', 'shareID13750595/image.jpg',
        'shareID13789949/image.jpg', 'shareID14584106/image.jpg',
    ],
    'https://santiampsp.org/wx/': [
        'weather1.jpg', 'weather1b.jpg', 'weather1d.jpg', 'weather1e.jpg', 'weather1i.jpg', 'weather17.jpg',
        'weather2.jpg', 'weather2a.jpg', 'weather2b.jpg', 'weather2c.jpg', 'weather2e.jpg', 'weather3.jpg', 'weather3b.jpg',
        'weather3e.jpg', 'weather4.jpg', 'weather4b.jpg', 'weather15.jpg', 'weather16.jpg',
        'weather10.jpg', 'weather12.jpg', 'weather26.jpg',
    ],
    'https://www.lemassif.com/sites/default/files/webcams/': ['summit.jpg', 'snowcamsommet.jpg'],
    'https://webcam.io/webcams/': ['z7Arw9/latest_hd.jpg', '9RmqeM/latest_hd.jpg', 'MwKk2M/latest_hd.jpg'],
    'https://player.brownrice.com/snapshot/': [
        'mtrosecam', 'mtrose1', 'mtrosesummit', 'mtroseslidebowl', 'mtrosewcl',
        'skimonarchgarfield', 'skimonarchsundeck', 'skimonarchpanoflats',
        'quadtop', 'santafe', 'swsummit', 'afskischool', 'afangelexpress', 'afchileunload', 'afrakesrider', 'afpark', 'aflive1',
    ],
    'https://www.panoramaresort.com/webcam-api/latest/': ['10', '13', '14', '20', '21', '17', '18', '19'],
    'https://alta-webcams.sfo3.cdn.digitaloceanspaces.com/': [
        'Collins_Snow_Stake.jpg',
        'Superior.jpg',
        'Highrustler.jpg',
        'sugar_peak.jpg',
        'Greeley.jpg',
        'collins_dtc.jpg',
    ],
    'https://watch.hdrelay.io/api/public/poster/': [
        ...Object.keys(hdRelayProfiles),
        'cam_arapahoe_basin_snow_stake_camera_1790623452872',
        'cam_arapahoe_basin_patrol_headquarters_1790624063379',
        'cam_arapahoe_basin_black_mountain_lodge_1790623952319',
        'cam_arapahoe_basin_pali_cam_1790623627806',
        'cam_snowshed_adventure_center_1789055086968',
    ],
    'https://img.hdrelay.com/frames/': [
        '4b4242f5-f64c-403b-ae05-4105074584c4/default/last.jpg',
        'cb74351c-d928-4ba1-b001-fab4592e7a69/default/last.jpg',
        '2a8b98fa-994e-4e36-9c61-d62e00a500b0/default/last.jpg',
        '84943abb-01cd-4907-8cc2-a9a7680d7529/default/last.jpg',
        '09f922af-169d-4949-9bb7-295c6a859daa/default/last.jpg',
        '65652b36eb0e282336694064/panorama/last.jpg/:/rs=w:1440',
        '64cd66793523045919f02c58/default/last.jpg',
    ],
    'https://b15.hdrelay.com/camera/': [
        '61e3ce02-faaa-4499-a547-6574ef6fa4f6/snapshot',
        'a0de9878-d7b7-4906-9e83-536fde35c8a9/snapshot',
        '5f4fb731-c591-464f-a60d-dccc968e8fa0/snapshot',
        '48933086-3e4f-4093-818f-603f6d084c81/snapshot',
        '6192dd615233cdcad76d7dba/snapshot',
        '1b6ed87c-f919-4e59-b9cc-7480e3ca31c3/snapshot',
        '621944828db58d080b9eac8b/snapshot',
        '62101a0b8db58d080b9eac83/snapshot',
        '61e1c2e0faf0bf0b5629ac59/snapshot',
    ],
    'https://b16.hdrelay.com/camera/': [
        '390488dd-a758-4dd3-ae95-91c408abbff0/snapshot',
        '4c82abd4-5ef5-4b16-870f-548c2885d3f0/snapshot',
        '5f27e4b8-7c51-4451-bcf5-3ab843f56bc6/snapshot',
        '9d9a56b7-bf9e-4162-be9c-06c42ca208ff/snapshot',
    ],
    'https://cams.jacksonhole.com/webcam/': [
        'codybowl.jpg', 'guncam.jpg', 'tower2.jpg', 'teton_lift_summit.jpg', 'casperchair.jpg',
        'teton_lift_base.jpg', 'AV-base.jpg', 'solitudestation.jpg', 'teewinot.jpg', 'gondi_bottom.jpg',
        'commons.jpg', 'raymersnowstake.jpg', 'trambase.jpg',
    ],
    'https://webcam-images.s3-us-west-1.amazonaws.com/': [
        'parking_lot.jpg', 'RidgeParkingLot.jpg', 'quad.jpg', 'apron.jpg', 'alpine_cabin.jpg',
        'bridger_lift.jpg', 'dpc.jpg', 'ridge_east.jpg', 'ridge_south.jpg', 'ridge_west.jpg',
    ],
    'https://pub-7925c8bdc8ac4f9ab378e230f5700977.r2.dev/': [
        'tubing.jpg', 'kellogg_peak.jpg', 'snow_depth_gauge.jpg', 'flags.jpg',
    ],
};
const approvedFiles = new Set(Object.entries(cameraFiles).flatMap(([base, files]) => files.map(file => base + file)));
const fixedSnapshots = [
    'https://backend.roundshot.com/cams/64460a72aa4ef9d439c0737b8d266be5/default',
    'https://mysterypeak.mtseymour.ca/jpg/image.jpg',
    'https://backend.roundshot.com/cams/496998291ba301c21ac85888d16169d8/medium',
    'https://backend.roundshot.com/cams/f2572122787963021c4ad2d728d69701/medium',
    ...ipCamWithPreview.map(alias => 'https://g1.ipcamlive.com/player/snapshot.php?alias=' + alias),
    'https://storage.googleapis.com/prism-cam-00091/1080-watermark.jpg',
    'https://photos.bogusbasin.org/boguscreek.php',
    'https://my.yellowstone.ai/cameras/8507/recent-image',
    'https://my.yellowstone.ai/cameras/8508/recent-image',
    'https://dirigo-resorts-f4e2bde5azc2cne6.z02.azurefd.net/arapahoe/images/medium/webcams/abasincam1001m.jpg',
    'https://dirigo-resorts-f4e2bde5azc2cne6.z02.azurefd.net/arapahoe/images/medium/webcams/abasincam5.jpg',
    'https://storage.googleapis.com/prism-cam-00054/720-watermark.jpg',
    'https://storage.googleapis.com/prism-cam-00115/720-watermark.jpg',
    'https://storage.googleapis.com/prism-cam-00065/720-watermark.jpg',
    'https://storage.googleapis.com/prism-cam-00088/720-watermark.jpg',
    'https://storage.googleapis.com/prism-cam-00038/720-watermark.jpg',
    'https://storage.googleapis.com/prism-cam-00109/360.jpg',
    'https://storage.googleapis.com/prism-cam-00112/360.jpg',
    'https://storage.googleapis.com/prism-cam-00113/360.jpg',
    'https://backend.roundshot.com/cams/6f7dc91857e22fe329e8bdeef5ee5750/default',
    'https://backend.roundshot.com/cams/12a4b2c24cd515e0a115d4a0f59ef7f8/default',
    'https://g1.ipcamlive.com/player/snapshot.php?alias=plazacam',
    'https://g1.ipcamlive.com/player/snapshot.php?alias=bonvivant',
    'https://g1.ipcamlive.com/player/snapshot.php?alias=jointpoint',
    meadowsStake,
    elmwoodLodge,
    'https://backend.roundshot.com/cams/91/medium',
    'https://backend.roundshot.com/cams/d06c2257c923777ee36fee23722ea2c2/medium',
    'https://backend.roundshot.com/cams/88/medium',
    'https://backend.roundshot.com/cams/89/medium',
    'https://backend.roundshot.com/cams/87/medium',
    'https://backend.roundshot.com/cams/3d9af2719f79f6c4447593172a4f5c6a/medium',
    'https://backend.roundshot.com/cams/19a0db224d24e8f0b9f874eeb6b18a9a/medium',
    'https://b16.hdrelay.com/camera/6376ac116db11e6bbdca2564/snapshot',
    'https://webcam.radishweb.com/image.php?camera=fhsrwebcam2',
    'https://assets3.webcam.io/w/Pdk6V9/latest_hd.jpg',
    'https://assets3.webcam.io/w/z3ZQaP/latest_hd.jpg',
    'https://assets3.webcam.io/w/PnB87P/latest_hd.jpg',
    'https://assets1.webcam.io/w/zonXgP/latest_hd.jpg',
    'https://assets4.webcam.io/w/zNJZwz/latest_hd.jpg',
    'https://assets3.webcam.io/w/9BDqAz/latest_hd.jpg',
    'https://assets3.webcam.io/w/zO8xZM/latest_hd.jpg',
    'https://assets3.webcam.io/w/z2DED9/latest_hd.jpg',
    'https://manage.hdrelay.com/snapshot/8611e276-7ee5-42c0-b8cd-d9e1890e1cd4',
    'https://manage.hdrelay.com/snapshot/544432bd-3910-4888-aa9f-14b6f51a7eb5',
    'https://manage.hdrelay.com/snapshot/5780754f-8da1-4223-ab8a-6755d84cbc10',
    'https://manage.hdrelay.com/snapshot/61b2490be101c00b9c48374f',
    'https://backend.roundshot.com/cams/44cfff4ff2a218a1178dbb105d95846a/medium',
    'https://backend.roundshot.com/cams/48fc223c0ed88474ecc2f884bf39de63/medium',
    'https://backend.roundshot.com/cams/09123258cc29cd6e86d3af9a3836c150/optional',
];
const imagePaths = [
    'https://cams.skiloveland.com/lsacams/',
    'https://ski49n.com/webcams/',
    'https://weather-redresort-com.b-cdn.net/cams/',
    'https://wxdata.redresort.com/cams/',
    'https://s3-us-west-2.amazonaws.com/skisilverstar.webcams/webcams/',
    'https://skiwhitefish.com/inbound/cams/',
    'https://api.mtbachelor.com/api/v1/cams/mtn/',
    wetMet,
    'https://banffnorquay.com/webcam-images/winter/',
    'https://brundage.com/webcam/',
    'https://cameras.skibanff.com/dynamic/',
    'https://cams.skilouise.com/',
    'https://cfeed.skimarmot.com/',
    'https://hardwoodskiandbike.ca/webcam/',
    'https://madarao.jp/livecam/upload/',
    'https://secure.skircr.com/cams/',
    'https://www.skicastle.ca/images/',
    'https://timberlinelodge.com/snowcameras/',
    'https://tsvweather.brownrice.com/img/',
    'https://webcam.skidiscovery.com/webcam-images/',
    'https://webcams.skiwhitewater.com/webcams/',
    'https://www.revelstokemountainresort.com/uploads/webcams/',
    'https://www.revelstokemountainresort.com/uploads/stoke/',
    'https://www.skifalls.com.au/Portals/0/WebCams/Live/',
    'https://www.sunpeaksresort.com/sites/default/files/spr_website_data/webcams/',
    'https://www.yukidaruma-kogen.com/html/livecam/',
];

// Browsers check every redirect against img-src. Only the canonical URL
// from the operator can start a request.
export const cameraImageSources = [
    bigWhiteImages, youtubeImages, skapingImages, ozolio,
    ...fixedSnapshots.map(src => src.split('?')[0]), ...imagePaths, ...Object.keys(cameraFiles),
    'https://s73.ipcamlive.com/streams/',
    'https://s94.ipcamlive.com/streams/',
    'https://s96.ipcamlive.com/streams/',
    'https://s106.ipcamlive.com/streams/',
    'https://s37.ipcamlive.com/streams/',
    'https://s42.ipcamlive.com/streams/',
    'https://s117.ipcamlive.com/streams/',
    'https://s134.ipcamlive.com/streams/',
    'https://s135.ipcamlive.com/streams/',
    'https://s137.ipcamlive.com/streams/',
    'https://s30.ipcamlive.com/streams/',
    'https://s138.ipcamlive.com/streams/',
    'https://d1xrbm8v2c14yb.cloudfront.net/8507/',
    'https://d1xrbm8v2c14yb.cloudfront.net/8508/',
    'https://assets12.webcam.io/w12/', 'https://assets13.webcam.io/w13/',
    'https://storage2.roundshot.com/', 'https://storage4.roundshot.com/',
];

// Keep personal previews on loopback when public reuse is unconfirmed.
const localSnapshots = new Set([
    'https://player.brownrice.com/snapshot/sevensprings',
    'https://player.brownrice.com/snapshot/sevenspringstahoe',
    'https://player.brownrice.com/snapshot/sevenspringsnorthface',
    'https://player.brownrice.com/snapshot/sevenspringstubing',
    'https://watch.hdrelay.io/api/public/poster/cam_copper_mountain___center_village_1791904709663',
    'https://watch.hdrelay.io/api/public/poster/cam_copper_mountain___excelerator_1791911614707',
    'https://watch.hdrelay.io/api/public/poster/cam_copper_mountain___super_bee_1791911334637',
    'https://watch.hdrelay.io/api/public/poster/cam_copper_mountain___union_1790871057199',
    'https://img.hdrelay.com/frames/fb469125-f1f3-459f-aeb4-98cb674e395f/default/last.jpg',
    'https://img.hdrelay.com/frames/671bcfb507697ecebbaffc13/default/last.jpg/:/rs=w:640',
]);

function snapshot(url: string) {
    if (localSnapshots.has(url)) return isLocalCameraHost() ? url : undefined;
    if (approvedFiles.has(url) || fixedSnapshots.includes(url)) return url;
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

// Only the provider's own player may serve video. Never pass through an
// arbitrary URL, playback flags, HTML, or an operator's raw media stream.
export function cameraPlayer({ embedUrl, source, externalOnly }: Webcam) {
    if (externalOnly) return;
    if (embedUrl && localPlayers.has(embedUrl)) return isLocalCameraHost() ? embedUrl : undefined;
    if (embedUrl && (panoramas.includes(embedUrl) || skapingPhotos.includes(embedUrl))) return embedUrl;
    if (embedUrl?.startsWith(ozolio) && /^\?cmd=embed&oid=EMB_[A-Z]{4}[A-F0-9]{8}$/.test(embedUrl.slice(ozolio.length))) return embedUrl;
    if (embedUrl && (ipCamPlayers.has(embedUrl) || angelPlayers.has(embedUrl) || burkePlayers.includes(embedUrl))) return embedUrl;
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
        const id = /^([\w-]{11})\/(?:maxres|sd)default_live\.jpg$/.exec(camera.feedUrl.slice(youtubeImages.length))?.[1];
        if (id && cameraPlayer(camera) === youtube + id) return { kind: 'snapshot', src: camera.feedUrl };
        return;
    }
    const src = camera.feedUrl && snapshot(camera.feedUrl);
    if (src) return { kind: 'snapshot', src };
}

export function cameraMedia(camera: Webcam): CameraMedia | undefined {
    const player = cameraPlayer(camera);
    if (player && panoramas.includes(player)) return { kind: 'panorama', src: player };
    if (player && skapingPhotos.includes(player)) return { kind: 'photo', src: player };
    return player ? { kind: player.startsWith(youtube) ? 'youtube' : 'provider', src: player } : cameraSnapshot(camera);
}

export function cameraLink(camera: Webcam, resortSource: string) {
    if (camera.externalOnly || (camera.feedUrl && localSnapshots.has(camera.feedUrl) && !isLocalCameraHost())) return resortSource;
    const player = cameraPlayer(camera);
    if (player && !player.startsWith(youtube)) return player;
    if (player) {
        const channel = new URL(player).searchParams.get('channel');
        return channel ? `https://www.youtube.com/channel/${channel}/live` : `https://www.youtube.com/watch?v=${player.split('/').at(-1)}`;
    }
    if (camera.embedUrl && localPlayers.has(camera.embedUrl)) return resortSource;
    return camera.feedUrl ?? camera.embedUrl ?? camera.source ?? resortSource;
}
