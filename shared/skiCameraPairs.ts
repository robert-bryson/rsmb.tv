// Use the viewer's own photo for hover. A different camera on the same
// host must not inherit the preview or a permission to embed.
const panoCloud: [station: string, image: string, kind: 'panorama' | 'photo', path?: string][] = [
    ['ruka7', 'panorama1', 'panorama'],
    ['ruka5', 'panorama1', 'photo'],
    ['ruka1', 'panorama1', 'photo'],
    ['ruka3', 'panorama1', 'photo'],
    ['ruka14', 'panorama1', 'photo', '/'],
    ['ruka2', 'panorama1', 'photo'],
    ['ruka4', 'panorama1', 'photo'],
    ['ruka11', 'panorama1', 'panorama'],
    ['ruka10', 'panorama1', 'photo'],
    ['ruka8', 'panorama1', 'photo'],
    ['ruka9', 'panorama1', 'photo'],
    ['pyha3', 'panorama1', 'photo'],
    ['pyha1', 'big_current1', 'photo'],
    ['pyha2', 'panorama1', 'photo'],
    ['pyha5', 'big_current1', 'photo'],
    ['pyha4', 'panorama1', 'photo'],
];
// These Val Gardena viewers use the same PanoCloud filenames on custom hosts.
const valGardena = [
    ['https://jaegerheim.it-wms.com/it/val-gardena', 'photo'],
    ['https://wolkenstein.it-wms.com/it', 'panorama'],
    ['https://st-ulrich.it-wms.com/it', 'panorama'],
    ['https://stulrich-seiseralm.it-wms.com/it', 'photo'],
    ['https://monte-pana.panocloud.webcam/it', 'panorama'],
] as const;
const roundshot: [viewer: string, id: number][] = [
    ['https://portesdusoleil.roundshot.com/', 215],
    ['https://champery.roundshot.com/', 1226],
    ['https://morgins.roundshot.com/', 1229],
    ['https://pds-ch.roundshot.com/lescrosets/', 667],
    ['https://pds-ch.roundshot.com/champoussin/', 1882],
    ['https://lesmenuires.roundshot.com/montdelachambre/', 902],
    ['https://lesmenuires.roundshot.com/', 207],
    ['https://verbier.roundshot.com/savoleyres/', 1022],
    ['https://verbier.roundshot.com/tzoumaz/', 1311],
    ['https://thyon.roundshot.com/trabanta/', 1336],
    ['https://thyon.roundshot.com/matze/', 1634],
    ['https://thyon.roundshot.com/snowpark/', 1464],
    ['https://hohsaas.roundshot.com/3200/', 336],
    ['https://hohsaas.roundshot.com/kreuzboden/', 705],
    ['https://zuozgemeinde.roundshot.com/', 495],
    ['https://engstligenalp.roundshot.com/', 1555],
    ['https://lecarrefour.roundshot.com/', 50],
    ['https://verbier.roundshot.com/les-attelas/', 1473],
    ['https://verbier.roundshot.com/fontanets/', 1378],
    ['https://verbier.roundshot.com/croix-de-coeur/', 1569],
    ['https://verbier.roundshot.com/bruson/', 1433],
    ['https://verbier.roundshot.com/montfort/', 1132],
    ['https://nendaz.roundshot.com/coldesgentianes/', 1348],
    ['https://nendaz.roundshot.com/plandufou/', 1216],
    ['https://nendaz.roundshot.com/combatseline/', 1214],
    ['https://nendaz.roundshot.com/lacdetracouet/', 1257],
    ['https://nendaz.roundshot.com/siviez/', 1218],
    ['https://andermatt-sedrun-disentis.roundshot.com/bostgas/', 1347],
    ['https://andermatt-sedrun-disentis.roundshot.com/cuolmdavi/', 1076],
    ['https://andermatt-sedrun-disentis.roundshot.com/caischavedra/', 1078],
    ['https://andermatt-sedrun-disentis.roundshot.com/gendusas/', 1077],
    ['https://andermatt-sedrun-disentis.roundshot.com/guetsch/', 1767],
    ['https://andermatt-sedrun-disentis.roundshot.com/schneehuenerstock/', 1768],
    ['https://mthotham.roundshot.com/', 273],
    ['https://andermatt-sedrun-disentis.roundshot.com/gemsstock/', 331],
    ['https://cma.roundshot.com/grandsignal/', 16],
    ['https://lhm.roundshot.com/', 57],
    ['https://zbag.roundshot.com/rothorn/', 1045],
    ['https://zbag.roundshot.com/matterhornglacierparadise/', 964],
    ['https://zbag.roundshot.com/trockener-steg/', 1044],
    ['https://zbag.roundshot.com/hohtaelli/', 1043],
    ['https://zbag.roundshot.com/hirli/', 1047],
    ['https://zbag.roundshot.com/sunnegga/', 1049],
    ['https://zbag.roundshot.com/riffelberg/', 1048],
    ['https://zbag.roundshot.com/schwarzsee/', 2090],
    ['https://zermatt.roundshot.com/gornergrat/', 1042],
    ['https://zermatt.roundshot.com/monterosa/', 1551],
    ['https://zbag.roundshot.com/blauherd/', 2091],
];

const pairs = new Map<string, { kind: 'panorama' | 'photo' | 'provider'; preview: string }>();
// VRealCam's metadata gives the pan relative to each station's heading.
// Use the resulting compass bearing for both the map and the initial scene.
// Each named close-up has its own JPEG and opens at its own tilt and zoom.
type CloseUp = [name: string, bearing: number, tilt: number, fieldOfView: number];
const vreal: [station: string, views: CloseUp[]][] = [
    ['alpe-lusia', [
        ['catinaccio', 338.2, 3.8, 26.7],
        ['le-cune-arrivo', 347.7, -0.2, 30.3],
        ['laste', 92.6, 4.3, 33.5],
        ['selfie-point', 97, -7.4, 2.6],
        ['cimon-de-la-pala', 122.4, 7, 13.4],
        ['lagorai', 158.3, 3, 22.4],
    ]],
    ['passo-rolle', [
        ['bocche', 345.7, 9.3, 38.4],
        ['castellazzo', 35.9, 12.8, 38.4],
        ['passo-rolle', 48.2, 6.6, 70.7],
        ['passo-rolle-il-cimone', 111.5, 15.5, 55.3],
        ['cimon-della-pala', 112.5, 15.8, 53.4],
        ['passo-rolle-pista-cimon', 140.3, 4.2, 70.7],
        ['punta-ces', 212, 6.3, 11.7],
        ['colbricon', 226.7, 8.6, 44.3],
    ]],
    ['san-martino', [
        ['rampone-delle-malghe', 269.2, -2.4, 38.4],
        ['malga-tognola', 288.6, -8.6, 25.4],
        ['cima-tognola', 302.4, 4.2, 33.6],
        ['pista-cigolera', 306.6, -4.2, 27.9],
        ['malga-valcigolera', 330.4, -3.5, 11.7],
        ['punta-ces', 335.5, 3.1, 11.7],
        ['malga-fosse', 19.4, 0.6, 11.7],
        ['san-martino', 38.7, -9.2, 11.7],
        ['pale-di-san-martino', 39, 5.8, 44.5],
        ['col-verde', 43.9, -0.4, 11.7],
        ['pista-tognola-uno', 111.4, -5.5, 35.7],
    ]],
    ['tognola-rododendro', [
        ['baby-tognola', 139.1, 1.9, 50.9],
        ['seggiovia-scandola', 209.4, -1.1, 23.3],
        ['tognola-pista-rododendro', 238.9, -4.4, 50.9],
        ['rampone-delle-malghe-bivio-scandola', 275.6, -10.7, 26.5],
        ['malghetta-tognola', 293.6, -13.3, 7.7],
        ['seggiovia-cigolera-cima-tognola', 307.5, -1.9, 25.4],
    ]],
    ['malga-col-verde', [
        ['tognola-ski-area', 227.5, -1.9, 26.5],
        ['col-verde-a-monte', 247.3, -5.1, 50.9],
        ['punta-ces', 264.4, 4, 26.8],
    ]],
    ['cima-uomo-chiesetta', [
        ['cima-uomo', 14.3, 13.7, 38.3],
        ['col-margherita', 194.3, 15.1, 33.2],
        ['passo-san-pellegrino', 232.5, -1.9, 50.9],
    ]],
    ['san-pellegrino-costabella', [
        ['monte-civetta', 97.4, -1, 13.9],
        ['costabella-a-monte', 134.5, -4.5, 42.2],
        ['cima-bocche', 201.6, -0.7, 33.4],
    ]],
    ['col-margherita-est', [
        ['pale-di-san-martino', 160.7, -1.5, 50.9],
        ['passo-san-pellegrino-valico', 351.1, -28, 50.7],
        ['seggiovia-cima-uomo', 18.1, 2.2, 26.1],
        ['passo-san-pellegrino', 23.6, -4.4, 30.8],
        ['pelmo-e-civetta', 82.4, 3, 14],
        ['falcade', 106.2, -7, 39],
    ]],
    ['pampeago', []],
];
const vrealImages = 'https://vrealcam.com/c/';
for (const [station, views] of vreal) {
    const viewer = 'https://vrealcam.com/webcam/' + station;
    const base = vrealImages + station;
    pairs.set(viewer, { kind: 'panorama', preview: base + '/panorama.jpg' });
    for (const [name, bearing, tilt, fov] of views) {
        const scene = viewer + `#b=${bearing}&t=${tilt}&fov=${fov}`;
        pairs.set(scene, { kind: 'panorama', preview: base + '/h/' + name + '/latest.jpg' });
    }
}

// The published gallery route and the image directory occasionally differ.
const webcamHD: [path: string, config: number, directory?: string][] = [
    ['ski-scotland/glenshee', 600],
    ['ot-peva/tc-essert', 556],
    ['chatel/lac-de-la-mouille-2', 8677],
    ['chatel/morclan', 301],
    ['chatel/rochassons', 8726],
    ['chatel/ts-echo-alpin', 304],
    ['chatel/lac-de-la-mouille', 751],
    ['chatel/village', 302],
    ['la-chapelle/braitaz', 414],
    ['ot-peva/tsd-cret-beni', 557, 'ot-peva_la-chapelle-d-abondance-tsd-cret-beni'],
    ['vallee-d-aulps/plateau-st-jean-d-aulps', 702],
    ['chatel/torgon', 305],
    ['lesgets/front-de-neige-panoramique', 471, 'lesgets_panoramique-front-de-neige'],
    ['lesgets/route-des-metrallins', 8678],
    ['lesgets/plateau-des-chavannes', 465],
    ['lesgets/depart-ranfoilly', 467],
    ['lesgets/les_gets_sommet-chery', 468, 'les_gets_sommet-chery'],
    ['lesgets/lac', 8708],
    ['lesgets/depart-perrieres', 464],
];
const webcamHDImages = webcamHD.map(([path, config, directory = path.replace('/', '_')]) => {
    const host = 'https://app.webcam-hd.com/';
    const file = host + 'api/webcam-image/panorama/' + directory + '/mega_' + directory + '.jpg';
    pairs.set(host + path, { kind: 'panorama', preview: file + '?config=' + config });
    return file;
});
pairs.set('https://st-johann.panocloud.webcam/', { kind: 'photo', preview: 'https://st-johann.panocloud.webcam/current1.jpg' });

const bigBlue = 'https://video.skyfiberinternet.com/memfs/a60yholb.jpg';
// The permanent Stranda player URLs resolved to these YouTube broadcasts
// on 2026-12-23. Keep the permanent player when the broadcast restarts.
pairs.set('https://camstreamer.com/embed/8DOdW2j91AeaNZIdfJixyGODNoVFTMjhgsMTq1zr', {
    kind: 'provider', preview: 'https://i.ytimg.com/vi/te7eMDSWKP0/hqdefault_live.jpg',
});
pairs.set('https://camstreamer.com/embed/adiqxlEdvF30UuKPsh0gUyphxrshWkdLWzTV4lEz', {
    kind: 'provider', preview: 'https://i.ytimg.com/vi/9EE7UOpvN9U/hqdefault_live.jpg',
});
pairs.set('https://player.livespotting.com/?alias=7njvla68&ch=a60yholb', { kind: 'provider', preview: bigBlue });
for (const [station, image, kind, path = '/en'] of panoCloud) {
    const host = 'https://' + station + '.panocloud.webcam';
    pairs.set(host + path, { kind, preview: host + '/' + image + '.jpg' });
}
for (const [viewer, kind] of valGardena) {
    pairs.set(viewer, { kind, preview: new URL('/panorama1.jpg', viewer).href });
}
const panoramaWebcam = [
    ['https://panoramawebcam.it/live/pinzolo-lago-grual/', 'anteprima.jpg?v=2'],
    ['https://www.panoramawebcam.it/live/folgarida-montespolverino/', 'anteprima.jpg?v=2'],
    ['https://panoramawebcam.it/live/pinzolo-tulot180/', 'anteprima.jpg?v=2'],
    ['https://panoramawebcam.it/live/pinzolo-prarodont180/', 'anteprima.jpg?v=2'],
    ['https://panoramawebcam.it/live/pinzolo-grual180/', 'anteprima.jpg?v=2'],
    ['https://panoramawebcam.it/live/pinzolo-prarodont-forest-zip-line/', 'anteprima.jpg?v=2'],
    ['https://www.panoramawebcam.it/live/folgarida-doss-della-pesa/', '1920.jpg?nocache=1'],
    ['https://www.funiviecampiglio.it/panoramawebcam/spinale2/', 'Final.jpg'],
].map(([viewer, file]) => [viewer, new URL(file, viewer).href]);
for (const [viewer, preview] of panoramaWebcam) pairs.set(viewer, { kind: 'panorama', preview });

// Roundshot redirects both sizes to the current dated frame.
const enlarged = new Map<string, string>();
for (const [viewer, id] of roundshot) {
    const src = new URL('/cams/' + id, viewer).href;
    const preview = src + '/thumbnail';
    pairs.set(viewer, { kind: 'panorama', preview });
    enlarged.set(preview, src);
}
const skapingLive = [
    ['https://www.skaping.com/grouse-mountain-gravity-cam/live', 'https://skaping.quanteec.com/contents/encodings/live/58295649-cbe6-4a09-746c-7561-6665-64-9127-e834bc7f6bccd/thumbnail.jpg'],
    ['https://www.skaping.com/grouse-mountain/zips-cam/live', 'https://skaping.quanteec.com/contents/encodings/live/02964f66-3354-4e3c-746c-7561-6665-64-847f-6f575613c132d/thumbnail.jpg'],
];
for (const [player, preview] of skapingLive) pairs.set(player, { kind: 'provider', preview });

export function expandedCameraImage(src: string) {
    return enlarged.get(src) ?? src;
}

// Match the complete player URL published by each operator. Feratel's stills
// use the same camera number, in a separate directory for each service area.
const feratel = 'https://webtv.feratel.com/webtv/';
const feratelImages = 'https://wtvpict.feratel.com/picture/';
function addFeratel(directory: number, ids: number[], query: (id: number) => string) {
    for (const id of ids) {
        const preview = `${feratelImages}${directory}/${id}.jpeg?design=v5&dcsdesign=feratel4`;
        pairs.set(feratel + '?' + query(id), { kind: 'provider', preview });
    }
}
const innsbruck = (id: number) => `design=v5&pg=DA8CE344-D798-4137-A914-95A0B097CE7E&cam=${id}`;
addFeratel(35, [5511, 5647, 5646, 75645, 5670, 5671, 5710, 5711, 5712, 5736, 5737, 75710], innsbruck);
addFeratel(36, [75510], innsbruck);
addFeratel(44, [5510, 5645], innsbruck);
const mayrhofen = (id: number) => `design=v5&cam=${id}&c2=0&c1=0`;
addFeratel(35, [5635, 5638, 5639], mayrhofen);
addFeratel(36, [5636, 75635], mayrhofen);
addFeratel(35, [5811, 5813], id => `design=v5&pg=ECA0794E-0FB5-4514-B818-73937CC442AC&cam=${id}`);
addFeratel(35, [5300], id => `design=v5&cam=${id}`);
addFeratel(35, [6419, 6415], id => `design=v5&c1=0&pg=5EB12424-7C2D-428A-BEFF-0C9140CD772F&cam=${id}`);
addFeratel(35, [6414], id => `design=v5&cam=${id}&c1=0&c42=1`);
addFeratel(35, [5550, 5549, 5548, 5547, 75547], id => `design=v5&cam=${id}&c1=0&c2=0&c3=0&lg=de`);
addFeratel(35, [6060], id => `cam=${id}&t=1&lg=it&design=v5&c0=0&c1=0&c2=1&c39=0&c40=0&lg=en&s=0`);
addFeratel(35, [5545], id => `design=v5&cam=${id}&c1=0`);
addFeratel(35, [5722, 5723, 75721], id => `design=v5&cam=${id}&c27=1`);
addFeratel(35, [5724], id => `design=v5&cam=${id}`);
addFeratel(35, [6391, 6392], id => `cam=${id}&design=v3&c0=0&c2=1&lg=it&s=0`);
addFeratel(35, [6394], id => `cam=${id}&t=1&design=v3&c0=0&c2=1&lg=it&s=0`);
addFeratel(35, [6390, 6210, 6211, 6212], id => `design=v3&cam=${id}&bgcolor=#508cc8&c2=0&c3=0&c6=0&lg=it`);
pairs.set('https://webtvfc.feratel.com/webtv/?cam=6425&t=1&design=v5&c0=0&c2=1&c45=1&sound=0&lg=it&pg=DA7D2F22-8600-464D-9D4F-CDB04014A6C5&s=0', {
    kind: 'provider', preview: feratelImages + '35/6425.jpeg?design=v5&dcsdesign=feratel4',
});
addFeratel(38, [5590, 5591], id => `pg=5EB12424-7C2D-428A-BEFF-0C9140CD772F&design=v5&cam=${id}&c1=0&c2=1&c27=1&c19=0&c37=0`);
addFeratel(35, [6107, 6109, 6110, 6111, 6112], id => `design=v5&cam=${id}&c1=0`);
addFeratel(36, [4210, 4211, 4212, 4213], id => `design=v5&cam=${id}&lg=de&c1=0&c32=0`);
addFeratel(38, [6416], id => `c1=0&cam=${id}&design=v5`);
addFeratel(38, [6417], id => `cam=${id}&design=v5&c1=0`);
addFeratel(38, [6100], id => `design=v3&cam=${id}&lg=it`);
addFeratel(38, [6240, 6241, 6242, 6243], id => `design=v3&cam=${id}&c11=0&c3=0&c4=0&c2=0&c13=0`);
addFeratel(42, [6200, 6198, 6203, 6207, 6208, 6209, 6199, 6204, 6206], id => `design=v5&cam=${id}&c1=0&c45=1`);
addFeratel(42, [6201], id => `design=v5&cam=${id}&c1=0`);
addFeratel(37, [6321, 6320, 6329, 6323], id => `design=v5&cam=${id}&c27=1&c8=0&lg=it`);
addFeratel(37, [6324], id => `cam=${id}&t=9&design=v5&c8=0&lg=it`);
addFeratel(37, [6326], id => `design=v5&cam=${id}&c1=0`);
addFeratel(37, [6325], id => `cam=${id}&design=v5&c8=0&lg=it`);
addFeratel(37, [6350], id => `design=v5&cam=${id}&lg=it`);
addFeratel(37, [6351], id => `cam=${id}&t=1&design=v5&c0=0&c2=1&lg=it&s=0`);
addFeratel(38, [5586, 5556, 5584, 5557, 5558, 5585, 5589, 5555], id => `design=v5&cam=${id}&c1=0&c2=0&c3=0&lg=en`);

// CSP matches the path. The player lookup above also checks the full query.
export const pairedPlayers = [...new Set([...pairs.keys()].map(url => url.split(/[?#]/)[0]))];
export const pairedImages = [
    ...webcamHDImages, 'https://st-johann.panocloud.webcam/current1.jpg',
    ...vreal.map(([station]) => vrealImages + station + '/'),
    bigBlue,
    ...panoCloud.map(([station]) => 'https://' + station + '.panocloud.webcam/'),
    ...valGardena.map(([viewer]) => new URL('/panorama1.jpg', viewer).href),
    ...new Set(roundshot.map(([viewer]) => new URL('/cams/', viewer).href)),
    feratelImages + '35/', feratelImages + '36/', feratelImages + '42/', feratelImages + '44/',
    ...panoramaWebcam.map(([, preview]) => preview.split('?')[0]),
    ...skapingLive.map(([, preview]) => preview),
];

export function pairedCamera(player: string) {
    return pairs.get(player);
}
