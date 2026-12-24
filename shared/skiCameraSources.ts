import { bigWhiteImages } from './skiBigWhiteCameras.ts';
import { pairedImages, pairedPlayers } from './skiCameraPairs.ts';
import { skapingImages, skapingPhotos, skapingPanoramas } from './skiSkapingCameras.ts';
import { sugarBowlImages } from './skiSugarBowlCamera.ts';
import { sunPeaksImages } from './skiSunPeaksCamera.ts';

// Exact public playlists from the resort galleries. These are personal
// previews only. Never treat a catalog-supplied video URL as an iframe.
export const streams = new Map<string, string | undefined>();
for (const lens of ['01', '02', '04', '05', '08', '10', '11']) {
    streams.set(`https://live.yongpyong.co.kr/cam${lens}/index.m3u8`, undefined);
}
for (const lens of ['jackson-top', 'blackriver-top', 'blackriver-bottom']) {
    const base = `https://wms.apt9stream.com/snowriver/${lens}_output/`;
    streams.set(base + 'playlist_dvr.m3u8', base + 'thumbnail.jpg');
}

export const youtube = 'https://www.youtube-nocookie.com/embed/';
export const youtubeImages = 'https://i.ytimg.com/vi/';
export const brownrice = 'https://player.brownrice.com/embed/';
export const localBrownricePreviews = new Set([
    'keystonedercum', 'keystoneriverrun', 'keystonelakeside', 'keystonenorthpeak', 'keystonebergman',
    'breckenridge10', 'breckenridge9', 'breckenridge7',
].map(stream => brownrice + stream));
export const localMotionJpegs = new Set([
    'https://webcam.whitecapresort.com/',
    ...[8447, 8443, 8442].map(port => `https://camera.strandafjellet.no:${port}/axis-cgi/mjpg/video.cgi?resolution=800x450`),
]);
const twitch = 'https://player.twitch.tv/?channel=';
export const twitchImages = 'https://static-cdn.jtvnw.net/previews-ttv/';
export const powderhornChannels = new Map(['bigpowderhorn1', 'bigpowderhorn2', 'bigpowderhorn3']
    .map(channel => [twitch + channel, channel]));
export const camStreamer = 'https://camstreamer.com/embed/';
// Match each operator player to the image from the same camera. Panomax uses
// a numeric image ID independent of the URL visitors use to explore the scene.
export const panomaxImages = 'https://live-image.panomax.com/cams/';
export const panomax = new Map<string, number | string>([
    ['https://kuehtai.panomax.com/kaiserbahn', 1766],
    ['https://patscherkofel.panomax.com/gipfelstube?hidetopbar=on&cu=en-gb', 9015],
    ['https://stjohannintirol.panomax.com/?weather=off', 10040],
    ['https://dosson.panomax.com/', 5497],
    ['https://paganella.panomax.com/teresat', 4761],
    ['https://meriz.panomax.com/', 5500],
    ['https://paganella.panomax.com/', 1634],
    ['https://andalo.panomax.com/', 11785],
    ['https://bellamonte.panomax.com/?r=224&z=161&tl=-380', '14514/Pista_Le_Fassane.jpg'],
    ['https://bellamonte.panomax.com/?r=320&z=194&tl=183', '14514/Pista_Direttissima.jpg'],
    ['https://bellamonte.panomax.com/?r=114&z=160&tl=92', '14514/pale_di_san_martino.jpg'],
    ['https://bellamonte.panomax.com/', 14514],
    ['https://steinplatte-waidring.panomax.com/', 5924],
    ['https://plose.panomax.com/cima?livestream=1', 14322],
    ['https://plosenewcam.panomax.com/?cu=it-IT', 9485],
    ['https://plose.panomax.com/plancios?livestream=1', 12997],
    ['https://pontedilegnotonale.panomax.com/passodeltonale', 10583],
    ['https://pontedilegnotonale.panomax.com/pontedilegno', 10524],
    ['https://pontedilegnotonale.panomax.com/tettocabinovia', 10989],
    ['https://tarlenta.panomax.com/', 8018],
    ['https://pejo.panomax.com/', 1684],
    ['https://saroden.panomax.com/', 2748],
    ['https://folgaria.panomax.com/salizzona', 1749],
    ['https://lavarone.panomax.com/', 2395],
    ['https://madonna.panomax.com/nubedargento', 12497],
    ['https://folgarida.panomax.com/', 1654],
    ['https://madonna.panomax.com/groste', 1267],
    ['https://pinzolo.panomax.com/', 1694],
    ['https://madonna.panomax.com/', 1023],
    ['https://madonna.panomax.com/spinale', 4752],
    ['https://chaletrosaalpina.panomax.com/', 7656],
    ['https://madonna.panomax.com/campocarlomagno', 7054],
    ['https://ciampac.panomax.com/', 1674],
    ['https://buffaure.panomax.com/', 1455],
    ['https://cervinia.panomax.com/plateau-rosa', 931],
    ['https://cervinia.panomax.com/matterhorn', 867],
    ['https://cervinia.panomax.com/bec-carre', 1256],
    ['https://palinkopf.panomax.com/', 101],
    ['https://samnaun.panomax.com/alp-trida-sattel', 1934],
    ['https://ischgl.panomax.com/vider-truja', 8093],
    ['https://samnaun.panomax.com/compatsch', 1996],
    ['https://samnaun.panomax.com/Dorf', 1997],
    ['https://tsugaike.panomax.com/', 11200],
    ['https://valgardena.panomax.com/sassolevante', 4495],
    ['https://valgardena.panomax.com/colraiser', 1226],
    ['https://seiseralm-puflatsch.panomax.com/', 7296],
    ['https://valgardena.panomax.com/seceda', 1044],
    ['https://valgardena.panomax.com/dantercepies', 1186],
    ['https://valgardena.panomax.com/ciampinoi', 1219],
    ['https://valgardena.panomax.com/citta-dei-sassi', 1382],
    ['https://valgardena.panomax.com/pizsella', 12030],
    ['https://valgardena.panomax.com/plandegralba', 12122],
    ['https://strolz.panomax.com/', 1102],
    ['https://goldenerberg.panomax.com/', 9],
    ['https://stuben.panomax.com/', 1586],
    ['https://skiarlberg-stanton.panomax.com/', 12804],
    ['https://kriegerhorn.skiarlberg.at/', 982],
    ['https://ok-bergbahnen.panomax.com/nebelhorn', 8892],
    ['https://ok-bergbahnen.panomax.com/kanzelwand', 8888],
    ['https://ok-bergbahnen.panomax.com/schrattenwang', 2418],
    ['https://ok-bergbahnen.panomax.com/soellereck-mittelstation', 9565],
    ['https://soellereck.panomax.com/', 1177],
    ['https://ok-bergbahnen.panomax.com/ochsenhoefle', 9700],
    ['https://ok-bergbahnen.panomax.com/parsenn', 12825],
    ['https://ok-bergbahnen.panomax.com/ifen', 8884],
    ['https://flycam.panomax.com/tuikku', 1651],
    ['https://saalbach.panomax.com/zwoelferkogel', 1304],
    ['https://saalbach.panomax.com/wildenkarkogel', 1305],
    ['https://saalbach.panomax.com/kohlmais', 1970],
    ['https://saalbach.panomax.com/grosserasitz', 3884],
    ['https://saalbach.panomax.com/laerchfilzkogel', 1302],
    ['https://fieberbrunn.panomax.com/streuboeden-talstation', 3976],
    ['https://fieberbrunn.panomax.com/reckmoos', 5843],
    ['https://fieberbrunn.panomax.com/mittelstation', 5650],
    ['https://saalbach.panomax.com/reiterkogel', 8965],
    ['https://saalbach.panomax.com/schattberg', 1306],
    ['https://saalbach.panomax.com/doischberg', 14477],
    ['https://going.panomax.com/astberg', 1571],
    ['https://westendorf.panomax.com/fleiding', 2929],
]);
const schmittenPlayer = 'https://portal.live-panorama.com/';
export const schmitten = new Map([[64, 12], [63, 11], [61, 9], [65, 13], [62, 10], [59, 7], [67, 15]].map(([id, poster]) =>
    [schmittenPlayer + '?id=' + id + '&html5=true&responsive=true&autoplay=true', schmittenPlayer + 'schmitten' + poster + '.jpg']));
export const panoramas = [
    ...panomax.keys(),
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
    'https://alyeskaresort.roundshot.com/glacierbowl',
    ...skapingPanoramas,
];
// Use the public poster for hover and the provider's own player for local
// playback. Keep just the reviewed camera/profile pairs, no signed links.
const hdRelay = 'https://watch.hdrelay.io/player.html';
const hdRelayProfiles = {
    cam_sundance_mountain___mandan_summit_1781718266360: 'p_mqiel6k222qk',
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
export const localPlayers = new Set([...localPlayerSources,
    ...Object.entries(hdRelayProfiles).map(([cam, profile]) => hdRelay + '?cam=' + cam + '&profile=' + profile),
]);
const angelcam = 'https://v.angelcam.com/iframe';
export const angelPlayers = new Set([
    'https://v.angelcam.com/iframe?v=16rb82kzr4',
    'https://v.angelcam.com/iframe?v=2dy6e2kprk',
    'https://v.angelcam.com/iframe?v=16lb823dl4',
    'https://v.angelcam.com/iframe?v=2dy6e070rk',
    'https://v.angelcam.com/iframe?v=ger25omkrm&autoplay=1',
    'https://v.angelcam.com/iframe?v=ger25415rm&autoplay=1',
]);
export const rtspPlayers = ['https://rtsp.me/embed/RQyhZSN2/', 'https://rtsp.me/embed/Ne77N52Z/',
    'https://rtsp.me/embed/Dsr7Fi5b/', 'https://rtsp.me/embed/Fd8rNEeG/'];
export const cooperPlayers = ['https://skicooper.com:8443/top_mtn/', 'https://skicooper.com:8443/ridge/', 'https://skicooper.com:8443/stake/'];
// These operator embeds are timestamped photo viewers. Their image filenames change on every capture.
export const skidayPhotos = [
    'https://skiday.app/Y2oE7beX4q7UrkXyQIx9/ie9KVgBJ5G9R1jlmtfxp/embed',
    'https://skiday.app/Y2oE7beX4q7UrkXyQIx9/865036042041226/embed',
    'https://skiday.app/emHjDgWUUgt0bg1H7v0z/865036047347206/embed',
    'https://skiday.app/Y2oE7beX4q7UrkXyQIx9/ZOnFf6zRy8AEphO7dA1q/embed',
];
export const nestPlayers = ['hjhrRMA7lc', 'yuJOHWDpwf', 'khqfLRNMjD', 'fByX7wHsrh', 'hZpTGj8LaK', 'KV9EQWjVRQ', 'ctdggULiyj']
    .map(id => 'https://video.nest.com/embedded/live/' + id);
export const spiritMountain = 'https://www.resortcams.com/webcams/spirit-mountain/iframe/';
const wetMetPlayer = 'https://api.wetmet.net/client-content/PlayerFrame.php';
export const gunstockPlayers = ['196-01-01&CFVER=WM', '196-03-01&CFVER=CB', '196-02-01&CFVER=CB']
    .map(camera => wetMetPlayer + '?CAMERA=' + camera + '&WIDTH=640&HEIGHT=480');
export const kelloggPeakPlayer = wetMetPlayer + '?CAMERA=162-04-01&CFVER=WM&WIDTH=100%&HEIGHT=100%';
export const ozolio = 'https://relay.ozolio.com/pub.api';
const ipCamLive0 = 'https://g0.ipcamlive.com/player/player.php';
const sunlightPlayers = ['compasspeak', 'sopris'];
const ipCamLive = 'https://g1.ipcamlive.com/player/player.php';
const ipCamLive3 = 'https://g3.ipcamlive.com/player/player.php';
const ipCamWithPreview = [
    '6b1456f040376',
    '690b67247173f', '6345e54d48886', '6345e3cb46ea4', '63485bb43c85b',
    '5c3526110e41f', '5c352da4f3420', '6a7f4bb048dc1', '62f3df1aa7818', '65bbd53a9d289', '673f66bd8dab2',
    '5a342008e8e37', '5bfda7834246f', '5a341fad9120f', '6894a26492e8d', 'sunlightsnowstake',
    'topoffive', '67e2ff1b16013', 'blueknob',
    '69247706b6ce0', '5bc66d0347247', '5be4ad7318f0b', '659c534a4e2a6', '68f93f2e09bf7',
];
export const ipCamPlayers = new Set([
    ...sunlightPlayers.map(alias => ipCamLive0 + '?alias=' + alias),
    ...['lodgedreamliftcam', 'littlebeavercam', 'beaversnowdepthboard', 'beaverparkinglot', 'chaletoutside',
        '5c8193f8ba576', '613a4e47724d8', '5c6d8ba5a8388', 'powcam', ...ipCamWithPreview].map(alias => ipCamLive + '?alias=' + alias),
    ...['summit', '5fb419457d74f'].map(alias => ipCamLive3 + '?alias=' + alias),
]);
// CamStreamer resolves its permanent camera ID to the current YouTube embed.
export const cameraFrameSources = [youtube, brownrice, camStreamer, 'https://www.youtube.com/embed/', ...new Set(panoramas.map(url => url.split('?')[0])),
    ...pairedPlayers, ...skapingPhotos, ...skidayPhotos, ozolio, ipCamLive, ipCamLive3, angelcam, ...rtspPlayers,
    ...cooperPlayers, ...nestPlayers, schmittenPlayer, wetMetPlayer, ipCamLive0, spiritMountain];

// Keep these paths narrow and in sync with the deployed img-src policy.
// A link in the visitor catalog alone doesn't make it an embeddable image.
export const wetMet = 'https://api.wetmet.net/widgets/image/frame.php';
const elmwoodLodge = 'https://ftp.resortcams.com/ragged-mountain-resort/image.jpg';
const meadowsStake = 'https://b15.hdrelay.com/camera/63cadf1f426d0a9136dc81da/snapshot';

function alpincoViews(counts: number[]) {
    return counts.flatMap((count, camera) =>
        Array.from({ length: count }, (_, view) => `cam${camera + 1}view${view + 1}.jpg`));
}

// Shared hosting services also serve other customers. Match only the
// operator-published image, never a directory or a redirect destination.
// Skyline prints a play button on its public previews. The resort links
// that image to the matching broadcast on Skyline's site.
const skylineImages = 'https://embed.skylinewebcams.com/img/';
const skylineVideos = new Map([
    [skylineImages + '822.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/folgaria-passo-coe.html'],
    [skylineImages + '5339.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/veneto/vicenza/monte-coston.html'],
    [skylineImages + '577.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/baita-tonda.html'],
    [skylineImages + '655.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/lavarone-ski-area-tablat.html'],
    [skylineImages + '186.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/lavarone-seggiovia-tablat.html'],
    [skylineImages + '402.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/folgaria-fondo-grande.html'],
    [skylineImages + '409.jpg', 'https://www.skylinewebcams.com/en/webcam/italia/trentino-alto-adige/trento/folgaria-stella-italia.html'],
]);

export function skylineVideo(preview: string) {
    return skylineVideos.get(preview);
}

const cameraFiles: Record<string, string[]> = {
    'https://www.lescontamines.net/camera/': [
        'camaiguille.jpg', 'panocol3.jpg', 'departbuche.jpg', 'vorachere.jpg', 'panocol2.jpg', 'etape-lac.jpg', 'etape.jpg',
    ],
    'https://www.ortswaerme.info/templates/sjon.at/php/webcamcache.php': ['?cam=8', '?cam=1'],
    'https://www.winterhighland.info/cams/glencoe/': [
        'flypaper.jpeg', 'base.jpeg', 'base1200.jpeg', 'sledge.jpeg', 'dryslope.jpeg', 'cliffy.jpeg',
        'newchair.jpeg', 'access2200.jpeg', 'wall.jpeg', 'spring.jpeg', 'mainbasin.jpeg', 'rannoch.jpeg',
    ],
    'https://www.latemar.it/webcam-realtime/': ['Gardone.jpg'],
    'https://www.monterosa2000.it/webcam/': [
        '3030/022/3030.jpg', '3030/024/3030.jpg', '3030/025/3030.jpg',
        '3030/026/3030.jpg', 'Alagna/501/Alagna.jpg', 'Alagna/502/Alagna.jpg',
        'Bocchetta/001/Bocchetta.jpg', 'Bocchetta/006/Bocchetta.jpg', 'Bocchetta/009/Bocchetta.jpg',
        'Cimalegna/011/Cimalegna.jpg', 'Cimalegna/013/Cimalegna.jpg', 'Cimalegna/015/Cimalegna.jpg',
        'Lago/101/Lago.jpg', 'Lago/109/Lago.jpg', 'Mosso/601/Mosso.jpg',
        'Mosso/602/Mosso.jpg', 'Mosso/603/Mosso.jpg', 'Mosso/604/Mosso.jpg',
        'Mosso/606/Mosso.jpg', 'Pianalunga/001/Pianalunga.jpg', 'Pianalunga/002/Pianalunga.jpg',
    ],
    'https://live-image.panomax.com/cams/8018/': ['pejo3000.jpg', 'camposcuola.jpg', 'scoiattolo.jpg', 'kinderland.jpg', 'valdiPejo.jpg'],
    'https://panodata.panomax.com/cams/1684/': ['viozemite.jpg', 'cogolo.jpg', 'presanella.jpg'],
    'https://webcam.skiarena.ch/': ['naetschen/image.jpg', 'milez-tal/image.jpg', 'dieni/image.jpg', 'valtgeva/image.jpg'],
    'https://camserver.ch/current/': ['c09o.jpg', 'c08o.jpg'],
    'https://www.funiviecampiglio.it/webcam/': [
        'webcam01/foto.jpg?nocache=1', 'webcam02/foto.jpg', 'webcamcampiglio06-ruotata.php', 'webcamcampiglio03-foto.php',
    ],
    'https://panodata.panomax.com/cams/1343/': [
        'sassolungo_e_sella.jpg', 'col_rodella.jpg', 'belvedere_snowpark.jpg', 'col_dei_rossi.jpg',
        'marmoladafedaia.jpg', 'lagofedaia.jpg', 'stazione_funifor.jpg', 'ciampac.jpg',
    ],
    'https://www.mthotham.com.au/Portals/0/webcams/': ['WFwest.jpg'],
    'https://www.sky-cam.ch/skiarena/': ['gurschen_N/gurschen_N.jpg', 'pp_gemsstock/pp_gemsstock.jpg'],
    'https://www.kappl-see.com/var/webcams/': ['104131849.jpg'],
    'https://cervinia-api.devtherocks.it/api/webcam/': [
        'CEWC_AREA_PLANMAISON.jpg', 'CEWC_AREA_CRETAZ.jpg', 'CEWC_AREA_CIMEBIANCHELAGHI.jpg',
        'CEWC_AREA_PLATEAUROSA.jpg', 'CEWC_AREA_PANCHERON.jpg', 'CBWC_AREA_SALETTE.jpg',
        'CBWC_AREA_MOTTA_M.jpg', 'CBWC_AREA_DUCOL_M.jpg', 'CBWC_AREA_SOMETTA.jpg',
    ],
    'https://www.ischgl.com/var/webcams/': [
        '124696581.jpg', '100178345.jpg', '100000136.jpg', '100178353.jpg', '100163839.jpg', '100178341.jpg',
    ],
    'https://thredbo-services-prod-s3-sftp-server-public.s3.ap-southeast-2.amazonaws.com/webcams/': [
        'EaglesNest02.jpg', 'EaglesNest01.jpg', 'Coaster01.jpg', 'KosciuszkoExpress01.jpg', 'FridayFlat01.jpg',
    ],
    'https://www.mtu.edu/mtu_resources/php/webcams/cache/': ['mont-ripley.jpg', 'ski-hill.jpg'],
    'https://www.perisher.com.au/images/snowcams/': [
        'Xfront.jpg', 'Xv8.jpg', 'Xhappy.jpg', 'XSnowstake.jpg', 'Xkosci.jpg', 'Xcv.jpg',
        'Xcowt.jpg', 'Xsmiggin.jpg', 'Xguthegamain.jpg', 'Xbluecow.jpg', 'Xexcelerator.jpg', 'Xmtp.jpg',
    ],
    'https://mtbuller.idnetwork.com.au/cams-mt-buller/': [
        'VillageCam.jpg', 'VillageTobogganCam.jpg', 'LBSCam.jpg', 'BurntHutCam.jpg',
    ],
    'https://www.liveevent.se/webbkamera/stoten/': ['webcam_stoten_4_640.jpg', 'webcam_stoten_5_640.jpg', 'webcam_stoten_2_640.jpg'],
    'https://nes.ehz.no/still/norefjell/': [
        ...alpincoViews([3, 0, 3, 3, 3, 3]), 'cam2view1.jpg', 'cam2view3.jpg', 'cam2view4.jpg',
    ],
    'https://webcams.tramino.net/das-hoechste/': [
        'nebelhorn-berg.jpg', 'nebelhorn-seealpe.jpg', 'fellhorn-mittelstation.jpg', 'fellhorn-gipfelstation.jpg',
        'fellhorn-funpark.jpg', 'heuberg-pumpstation.jpg', 'heuberg-bergstation.jpg',
    ],
    'https://www.foto-webcam.eu/webcam/': [
        'sexten-sued', 'dreizinnenblick',
        'nebelhorn', 'fellhorn', 'st-christina', 'zallinger', 'st-anton', 'ewa', 'stuben', 'braunschweigerhuette',
        'ruefikopf', 'schmelzhof', 'lech', 'annamarialech', 'haldenhof', 'oberlech', 'mohnenfluh',
    ].map(id => id + '/current/1200.jpg').concat([
        'rauris', 'st-johann-in-tirol', 'st-johann-in-tirol-west', 'wilder-kaiser', 'innsbruck', 'mayrhofen',
    ].map(id => id + '/current/1920.jpg')),
    'https://webtvpicture.feratel.com/picture/37/': [
        '3052.jpeg?ap=1&lg=de&design=v5',
        '3002.jpeg?ap=1&lg=de&design=v5',
        '3057.jpeg?ap=1&lg=de&design=v5',
        '3056.jpeg?ap=1&lg=de&design=v5',
        '3050.jpeg?ap=1&lg=de&design=v5',
        '3048.jpeg?ap=1&lg=de&design=v5',
    ],
    'https://eaglecams.ci.juneau.ak.us/': [
        'eagle-ptarm-top-cam-2.jpeg', 'eagle-ptarm-top-cam-1.jpeg', 'eagle-ptarm-top-cam-3.jpeg',
        'eagle-ptarm-bot-cam-3.jpeg', 'eagle-ptarm-bot-cam-2.jpeg',
    ],
    'https://portal.live-panorama.com/': [
        'static_webcam_leogang_asitz_bergstation_hd.jpg', 'webcam_leogang_mittelstation_hd.jpg', 'webcam_leogang_talstation_hd.jpg',
    ],
    'https://wtvpict.feratel.com/picture/37/': [
        6341, 6342, 6343, 6345, 6344, 6340, 6347,
    ].map(id => id + '.jpeg?design=noxdesign'),
    'https://wtvpict.feratel.com/picture/38/': [
        15090, 15065, 15045, 15061, 15060, 15050, 15056, 15055, 15085, 15035, 15031,
        5235, 5234, 5237, 5238, 5239, 5391, 5660, 5662, 5661, 5690, 5691, 5692, 5693, 5694, 5840, 5810, 5814, 5812,
        5297, 5298, 5295, 5604, 5599, 5607, 5600, 5601, 5608, 5602, 5605, 5609, 5603,
        5525, 5687, 5686, 5665, 5685, 5726, 5725, 5520, 5523, 5522, 5521, 5526,
    ].map(id => id + '.jpeg?design=v5&dcsdesign=feratel4'),
    'https://webcams.skiwelt.at/': ['scheffau/image/livebild.jpg', 'westendorf/See/Kreuzjoechlsee.jpg', 'brixen/image/holzalm.jpg'],
    'https://nes.ehz.no/still/kvitfjell/': alpincoViews([3, 4, 3, 3]),
    'https://nes.ehz.no/still/hafjell/': alpincoViews([5, 2, 5, 4]),
    'https://wms.apt9stream.com/ridge/': [
        'crystal-bowl_output/dvr_thumbnail.jpg', 'tower-cam_output/dvr_thumbnail.jpg',
        'whitnall-way_output/dvr_thumbnail.jpg', 'rubblestoke_output/dvr_thumbnail.jpg',
    ],
    'https://storage.googleapis.com/shames_webcam_images/': ['camera1-latest-timestamp.png', 'camera2-latest-timestamp.png'],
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
    'https://www.alyeskaresort.com/webcamsfolder/': [
        'Turnagain.jpg', 'Turnagain6.jpg', 'TramUpper.jpg', 'TopGBX.jpg', 'Base6.jpg', 'Mombo.jpg',
        'NorthFace.jpg', 'Chair4_3.jpg', 'Chair4_4.jpg', 'Chair4_1.jpg', 'CourtYard.jpg', 'Chair4_2.jpg', 'Town.jpg',
    ],
    'https://player.brownrice.com/snapshot/': [
        'Crestedbuttebase', 'crestedbuttepow', 'crestedbuttesnowstake', 'Crestedbuttebar', 'Crestedbuttewarm',
        'sipapu1', 'sipapu2', 'pajarito1', 'apache',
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
        '6526fd5a071b19b5189bb07b/snapshot', '6526ffaa1c3bd6b512d2585d/snapshot',
        '1446cadc-5c06-427a-9b3f-5178b6a96047/snapshot', '839ba6a3-b9e3-4153-a720-222a75898532/snapshot',
        '1fbebe18-f211-4fec-a185-0024cbc0838c/snapshot',
        'bcca39a1-43c0-477f-9389-5b039c797c5d/snapshot',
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
        'e8f5d990-aca1-4d50-9002-8028bcab466c/snapshot',
        'f5145304-44dc-475f-a654-8a7bacee1e81/snapshot',
        'b4e43d2a-4ba6-4f25-8753-1055f95230cb/snapshot',
        '63d44ef27803e58fc2e6d8cd/snapshot',
        '66e069aee2c05fceb65b6688/snapshot',
        '6eb6815f-7f56-40cf-b38f-4ec985956b43/snapshot',
        '390488dd-a758-4dd3-ae95-91c408abbff0/snapshot',
        '4c82abd4-5ef5-4b16-870f-548c2885d3f0/snapshot',
        '5f27e4b8-7c51-4451-bcf5-3ab843f56bc6/snapshot',
        '9d9a56b7-bf9e-4162-be9c-06c42ca208ff/snapshot',
    ],
    'https://cams.jacksonhole.com/webcam/': [
        'codybowl.jpg', 'guncam.jpg', 'tower2.jpg', 'teton_lift_summit.jpg', 'casperchair.jpg',
        'teton_lift_base.jpg', 'AV-base.jpg', 'solitudestation.jpg', 'teewinot.jpg', 'gondi_bottom.jpg',
        'commons.jpg', 'raymersnowstake.jpg', 'trambase.jpg', 'SouthHoback.jpg', 'stilson.jpg',
    ],
    'https://webcam-images.s3-us-west-1.amazonaws.com/': [
        'parking_lot.jpg', 'RidgeParkingLot.jpg', 'quad.jpg', 'apron.jpg', 'alpine_cabin.jpg',
        'bridger_lift.jpg', 'dpc.jpg', 'ridge_east.jpg', 'ridge_south.jpg', 'ridge_west.jpg',
    ],
    'https://pub-7925c8bdc8ac4f9ab378e230f5700977.r2.dev/': [
        'tubing.jpg', 'kellogg_peak.jpg', 'snow_depth_gauge.jpg', 'flags.jpg',
    ],
};
export const approvedFiles = new Set(Object.entries(cameraFiles).flatMap(([base, files]) => files.map(file => base + file)));
export const fixedSnapshots = [
    'https://media.mammothresorts.com/mmsa/mammoth/cams/Village_Stage_1280x720.jpg',
    'https://www.trinum.com/ibox/ftpcam/les-contamines_centre-village.jpg',
    'https://kamori.co.jp/rusutsu-sys/camera/steamB.jpg',
    'https://cam.maverickit.ch/laialv.jpg',
    'https://panodata.panomax.com/cams/1674/roseal.jpg',
    'https://www.panoramawebcam.it/live/folgarida-monte-vigo/foto.jpg',
    'https://www.panoramawebcam.it/live/campiglio-montanara/foto_ritagliata.jpg',
    'https://www.panoramawebcam.it/live/campiglio-hotelvidi/foto.php',
    'https://b15.hdrelay.com/camera/6740b8f61c9d37962340bfc3/snapshot',
    'https://manage.hdrelay.com/snapshot/db2a69c5-66e9-4c48-a713-919eaf191fc1',
    'https://caledonianordic.com/webcams/SG01_000.jpg',
    'https://caledonianordic.com/webcams/OtwayCam1_000.jpg',
    'https://staticcams.borealisbroadband.net/ArcticValleyCam/QXGA',
    'https://www.skiutah.com/files/blob/webcam/1366276999',
    'https://www.skiutah.com/files/blob/webcam/2090891117',
    'https://cams.skiloveland.com/snowcam/snowcam.jpg',
    'https://preview.resortcams.com/thumbnail?application=live&streamname=spiritmtn.stream&size=1280x720',
    'https://backend.roundshot.com/cams/64460a72aa4ef9d439c0737b8d266be5/default',
    'https://mysterypeak.mtseymour.ca/jpg/image.jpg',
    'https://backend.roundshot.com/cams/602/medium',
    'https://backend.roundshot.com/cams/496998291ba301c21ac85888d16169d8/medium',
    'https://backend.roundshot.com/cams/f2572122787963021c4ad2d728d69701/medium',
    ...ipCamWithPreview.map(alias => 'https://g1.ipcamlive.com/player/snapshot.php?alias=' + alias),
    ...sunlightPlayers.map(alias => 'https://g0.ipcamlive.com/player/snapshot.php?alias=' + alias),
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
    'https://storage.googleapis.com/prism-cam-00107/1080-watermark.jpg',
    'https://www.ixnay.net/cams/pm/s3/current.jpg',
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
export const imagePaths = [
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
    skylineImages, bigWhiteImages, sugarBowlImages, youtubeImages, twitchImages, skapingImages, ozolio,
    ...sunPeaksImages, panomaxImages, ...pairedImages,
    'https://nes.ehz.no/snapshots/norefjell/',
    'https://nes.ehz.no/snapshots/kvitfjell/', 'https://nes.ehz.no/snapshots/hafjell/',
    ...fixedSnapshots.map(src => src.split('?')[0]), ...imagePaths, ...Object.keys(cameraFiles),
    'https://s2.ipcamlive.com/streams/',
    'https://s3.ipcamlive.com/streams/',
    'https://s65.ipcamlive.com/streams/',
    'https://s152.ipcamlive.com/streams/',
    'https://s66.ipcamlive.com/streams/',
    'https://s33.ipcamlive.com/streams/',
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
    'https://s111.ipcamlive.com/streams/',
    'https://s155.ipcamlive.com/streams/',
    'https://d1xrbm8v2c14yb.cloudfront.net/8507/',
    'https://d1xrbm8v2c14yb.cloudfront.net/8508/',
    'https://assets12.webcam.io/w12/', 'https://assets13.webcam.io/w13/',
    'https://storage2.roundshot.com/', 'https://storage4.roundshot.com/',
];

// Keep personal previews on loopback when public reuse is unconfirmed.
export const localSnapshots = new Set([
    'https://cache.snow.com/Mtncams/KeySnowStake.jpg',
    'https://cache.snow.com/Mtncams/BreckSnowStake.jpg',
    'https://cams.winterparkresort.com/best-western-cam.jpg',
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
