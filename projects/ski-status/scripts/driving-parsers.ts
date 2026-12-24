import { z } from 'zod';
import { cameraListImage, drivingLine, drivingPoint, drivingTimeZone, isCotripImageUrl, isDriveBcImageUrl, isTripCheckImageUrl, mobilitatImage,
    normalizeCameraRoad, normalizeDrivingDirection, normalizeDrivingRoad, publicCameraImage,
    type DrivingBulletin, type DrivingCamera, type DrivingPoint, type DrivingProvider } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { rusutsuImage, rusutsuLens, rusutsuLenses } from '../../../shared/skiRusutsuCamera.ts';
import { bigWhiteSites } from '../../../shared/skiBigWhiteCameras.ts';
import { sunPeaksImage } from '../../../shared/skiSunPeaksCamera.ts';
import { skapingId, skapingImage } from '../../../shared/skiSkapingCameras.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { conditionsXmlRoot } from './conditions-xml.ts';

const source = drivingProviderSources;

// These statewide directories must contain a valid station. An empty result
// means the feed changed or failed. Keep the last published inventory.
export function cameraInventory(cameras: ReadonlyMap<string, DrivingCamera>) {
    if (!cameras.size) throw new Error('No valid cameras in agency inventory');
    return [...cameras.values()];
}

// Match each winter caption to the lens that the operator lists for it.
// Only the changing suffix goes in the manifest. Never forward an arbitrary URL.
export function rusutsuFrames(html: string) {
    const frames: Record<string, string> = {};
    for (const panel of html.matchAll(/<li\b[^>]*class="[^"]*\bwinter_only\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)) {
        const label = /<h4>([^<]+)<\/h4>/.exec(panel[1])?.[1].trim();
        const src = /<img\b[^>]*\bsrc="([^"]+)"/.exec(panel[1])?.[1].replaceAll('&amp;', '&');
        if (!src) continue;
        const [url, frame] = src.split('&force=');
        const id = rusutsuLens(url);
        if (id && label === rusutsuLenses.get(id) && rusutsuImage(url, frame) === src) frames[id] = frame;
    }
    return frames;
}

// Publish only the frame numbers, never arbitrary gallery URLs or image bytes.
export function bigWhiteFrames(html: string) {
    const frames: Record<string, string> = {};
    for (const panel of html.matchAll(/<article\b[^>]*\babout="\/mountain-conditions\/webcams\/([\w-]+)"[^>]*>([\s\S]*?)<\/article>/gi)) {
        const stem = bigWhiteSites.get(panel[1]);
        const file = /href="https?:\/\/(?:www|m)\.bigwhite\.com\/sites\/default\/files\/([a-z0-9]+)_(\d{1,10})\.jpg"/.exec(panel[2]);
        if (stem && file?.[1] === stem) frames[stem] = file[2];
    }
    return frames;
}
// The Sun Peaks time-lapse includes yesterday's pictures. Publish just the
// newest recent frame whose two sizes belong to Rusty's archive.
export function sunPeaksCapture(input: unknown, now = Date.now()) {
    const gallery = z.object({ camera: z.literal('rustysnowcam'), frames: z.array(z.unknown()) }).safeParse(input);
    if (!gallery.success) return;
    const photo = z.object({ t: z.number().int().positive(), jpg: z.string(), jpg_small: z.string() });
    let latest = 0;
    let frame: string | undefined;
    for (const row of gallery.data.frames) {
        const result = photo.safeParse(row);
        if (!result.success) continue;
        const { t, jpg, jpg_small } = result.data;
        const age = now - t * 1000;
        if (t <= latest || age < 0 || age >= 30 * 60_000) continue;
        const token = /\/(\d{4}-\d{2}-\d{2}\/\d{6})\.jpg$/.exec(jpg)?.[1];
        if (!token || sunPeaksImage(token, true) !== 'https://www.sunpeaksresort.com' + jpg
            || sunPeaksImage(token, false) !== 'https://www.sunpeaksresort.com' + jpg_small) continue;
        latest = t;
        frame = token;
    }
    return frame;
}

// Reconstruct the entire URL before publishing a frame. A dated picture
// from a different lens, gallery or host must never pass this check.
function skapingCapture(id: string, image: string, size: 'mini' | 'large') {
    const match = /\/(\d{4}\/\d{2}\/\d{2})\/(?:(?:mini|large)\/)?(\d{2}-\d{2})\.jpg$/.exec(image);
    if (!match) return;
    const frame = match[1] + '/' + match[2];
    if (skapingImage(id, frame, size) === image) return frame;
}

export function skapingFrames(gallery: string, html: string) {
    const galleryId = skapingId(gallery);
    if (!galleryId) return;
    // These single-camera galleries have no Explore menu.
    if (['edouard-base', 'norquay', 'cypress-sky', 'pds-les-gets', 'rocdenfer'].includes(galleryId)) {
        const photo = /<meta property="og:image"\s+content="([^"]+)"/.exec(html)?.[1];
        const frame = photo && skapingCapture(galleryId, photo, 'large');
        if (frame) return { [galleryId]: frame };
        return;
    }
    // Les 7 Laux has a subfolder per sector. Its Explore menu spans all three.
    const prefix = gallery.slice(0, gallery.indexOf('/', 'https://www.skaping.com/'.length) + 1);
    const data = /"explore":\{"data":(\[[^\]]*\]),"enable":true/.exec(html)?.[1];
    if (!data) return;
    const frames: Record<string, string> = {};
    const sites = z.array(z.object({ povs: z.record(z.string(), z.unknown()) })).parse(JSON.parse(data));
    const active = z.object({ is_online: z.literal(true), player_url: z.string(), last_media: z.string() });
    for (const site of sites) for (const view of Object.values(site.povs)) {
        const lens = active.safeParse(view);
        if (!lens.success) continue;
        const player = lens.data.player_url.replace(/\/$/, '');
        // Two Chamonix stations use separate URLs in the same Explore menu.
        const chamonix = prefix === 'https://www.skaping.com/chamonix/'
            && (player === 'https://www.skaping.com/chamonix-flegere-G1' || player === 'https://www.skaping.com/les-houches/prarion');
        const menuires = galleryId === 'menuires-clocher'
            && (player === 'https://www.skaping.com/lesmenuires/croisette' || player === 'https://www.skaping.com/saintmartindebelleville/village');
        // These three Explore galleries each link to one regional viewer.
        const portesDuSoleil = (galleryId === 'avoriaz-fornet' && skapingId(player) === 'pds-avoriaz-arare')
            || (galleryId === 'morzine-chamossiere' && skapingId(player) === 'pds-morzine')
            || (galleryId === 'chatel-lac-de-vonnes' && skapingId(player) === 'pds-chatel-torgon-plan-de-croix');
        if (!chamonix && !menuires && !portesDuSoleil && !player.startsWith(prefix)) continue;
        // The regional Explore menu shortens Val-d’Irène's public player URL.
        const id = galleryId === 'val-irene' && player === prefix + 'val-irene' ? galleryId : skapingId(player);
        const frame = id && skapingCapture(id, lens.data.last_media, 'mini');
        if (id && frame) frames[id] = frame;
    }
    if (Object.keys(frames).length) return frames;
}

const highwayPattern = /\b(?:I|US|SR|Interstate|State Route)[ -]*\d+[A-Z]?\b/i;
const idValue = z.union([z.number().int().nonnegative(), z.string().trim().min(1).max(130)]);
type Region = [west: number, south: number, east: number, north: number];
const windows: Partial<Record<DrivingProvider, Region[]>> = {
    wsdot: [[-121.95, 47.27, -121.13, 47.55], [-121.68, 47.57, -120.65, 47.96]],
    drivebc: [[-123.39, 49.36, -122.80, 50.20]],
    udot: [[-111.85, 40.52, -111.53, 40.69]],
    caltrans: [[-120.64, 39.07, -120.01, 39.48]],
};
const roads: Partial<Record<DrivingProvider, string[]>> = {
    wsdot: ['I 90', 'US 2', 'SR 906'], drivebc: ['SR 99'], udot: ['SR 190', 'SR 210'],
    caltrans: ['I 80', 'SR 89'],
};
function inside(region: Region, [lon, lat]: DrivingPoint) {
    const [west, south, east, north] = region;
    return lon >= west && lon <= east && lat >= south && lat <= north;
}

function inRegion(provider: DrivingProvider, road: string, point: DrivingPoint) {
    return roads[provider]?.includes(normalizeDrivingRoad(road))
        && windows[provider]?.some(region => inside(region, point));
}

// Inventories cover additional approaches. Never use these bounds to associate
// a closure, a chain control or a pass report with a ski trip.
const cameraCorridors: Partial<Record<DrivingProvider, [Region, string[]][]>> = {
    // Whitehorse, the Alaska Highway and the Klondike approaches.
    yukon511: [
        [[-141.1, 59.7, -123.75, 69.74], ['ALASKA HIGHWAY', 'ALASKA HWY', 'S.KLONDIKE HWY', 'N. KLONDIKE HWY',
            'N.KLONDIKE/SILVER TRAIL', 'SILVER TRAIL', 'ROBERT CAMPBELL', 'DEMPSTER HIGHWAY', 'NAHANNI RANGE ROAD']],
    ],
    // Connecticut to Mohawk Mountain, Powder Ridge and the I-91 route into Vermont.
    ctroads: [
        [[-73.75, 40.97, -71.78, 42.06], ['I 84', 'I 91', 'I 95', 'I 291', 'I 395', 'I 691', 'I 796',
            'US 7', 'SR 2', 'SR 5', 'SR 8', 'SR 9', 'SR 15', 'SR 66', 'SR 72']],
    ],
    // From Maine and Québec through Moncton and Cape Breton to the Newfoundland ferry.
    nb511: [
        [[-69.06, 44.57, -63.72, 48.12], ['SR 1', 'SR 2', 'SR 3', 'SR 4', 'SR 7', 'SR 8', 'SR 10', 'SR 11',
            'SR 15', 'SR 16', 'SR 17', 'SR 95', 'SR 113', 'SR 148', 'SR 175', 'WELSFORD']],
    ],
    ns511: [
        [[-66.4, 43.4, -59.8, 47.1], ['SR 4', 'SR 6', 'SR 7', 'SR 12', 'SR 16', 'SR 19', 'SR 30', 'SR 101',
            'SR 102', 'SR 103', 'SR 104', 'SR 105', 'SR 106', 'SR 107', 'SR 118', 'SR 125', 'SR 374',
            'CABOT TRAIL', 'TOM JOES HILL RD']],
    ],
    nl511: [
        // Port aux Basques and St. John's to Marble Mountain. Routes 500 and 510 to Labrador City.
        [[-59.76, 46.59, -52.55, 51.66], ['SR 1', 'SR 10', 'SR 74', 'SR 75', 'SR 90', 'SR 100', 'SR 210',
            'SR 220', 'SR 230', 'SR 330', 'SR 340', 'SR 360', 'SR 430', 'SR 460', 'SR 463', 'SR 480']],
        [[-67.05, 51.2, -55.6, 54.13], ['SR 500', 'SR 510']],
    ],
    sk511: [
        // Trans-Canada and Yellowhead routes toward Alberta and the Manitoba border at Asessippi.
        [[-110.02, 48.98, -101.35, 53.94], ['SR 1', 'SR 2', 'SR 3', 'SR 4', 'SR 6', 'SR 7', 'SR 9', 'SR 10',
            'SR 11', 'SR 12', 'SR 13', 'SR 14', 'SR 16', 'SR 21', 'SR 39', 'SR 40', 'SR 46', 'SR 55']],
    ],
    sd511: [
        // I-90 from Sioux Falls to the Black Hills, including I-29 connections to Great Bear.
        [[-104.1, 43.42, -96.4, 44.52], ['I 90']],
        [[-97.15, 42.45, -96.42, 45.99], ['I 29']],
        [[-104.1, 43.35, -102, 44.8], ['I 90', 'US 85', 'US 16', 'US 16A', 'US 16B', 'US 18', 'SR 79']],
    ],
    drivenc: [
        // Triangle and Triad routes to the High Country, including the Charlotte bypass.
        [[-81.04, 35.63, -78.55, 36.44], ['I 40', 'I 85', 'US 421', 'US 52']],
        [[-81.2, 35, -80.53, 35.65], ['I 485', 'I 85', 'I 77', 'US 74']],
        // Charlotte and the Triad to Boone, Banner Elk and the High Country.
        [[-81.35, 35.09, -80.63, 36.27], ['I 77', 'I 85']],
        [[-81.32, 35.66, -79.73, 36.25], ['I 40', 'US 421']],
        [[-84.36, 35.1, -81.2, 36.55], ['SR 105', 'US 321', 'US 421', 'I 40', 'I 26', 'US 74']],
    ],
    manitoba511: [
        // Northern connections into the western ski routes and Winnipeg.
        [[-101.67, 49.8, -97.12, 54.96], ['SR 6', 'SR 10', 'SR 68']],
        // US border and Kenora to the Winnipeg perimeter, then west toward Asessippi.
        [[-97.53, 49, -95.12, 50.05], ['SR 75', 'SR 1', 'SR 101']],
        [[-101.8, 49.21, -99.76, 52.55], ['SR 2', 'SR 10']],
        // Winnipeg perimeter and westbound access to Asessippi.
        [[-98.09, 49.72, -96.98, 50.02], ['SR 1', 'SR 100', 'SR 101']],
        [[-101.42, 51.09, -99.98, 52.31], ['SR 10']],
        [[-101.75, 49.8, -98, 51.1], ['SR 1', 'SR 5', 'SR 10', 'SR 16', 'SR 83']],
    ],
    ontario511: [
        // Lake Erie to the escarpment, the Niagara border approaches and Pearson Airport.
        [[-83.14, 42, -78.86, 43.31], ['SR 3', 'SR 19', 'SR 40', 'SR 77', 'SR 140', 'SR 406', 'SR 420']],
        [[-80.81, 43.39, -79.52, 44.3], ['SR 85', 'SR 89', 'SR 409']],
        // Across the St. Lawrence and the Kawarthas to the eastern Ontario hills.
        [[-78.29, 43.84, -74.37, 45.66], ['SR 17', 'SR 28', 'SR 33', 'SR 37', 'SR 137']],
        // Searchmont, Sudbury and North Bay, and Kenora connections from Manitoba.
        [[-84.89, 45.71, -78.92, 49.42], ['SR 17', 'SR 63', 'SR 65', 'SR 66', 'SR 144', 'SR 522',
            'SR 540', 'SR 542', 'SR 548', 'SR 556', 'SR 631', 'SR 637', 'SR 638']],
        [[-95.22, 48.22, -89.22, 51.63], ['SR 17', 'SR 71', 'SR 105', 'SR 595', 'SR 599', 'SR 621', 'SR 671']],
        // Windsor, Sarnia and London to the escarpment. Continue east to the Ottawa and Québec routes.
        [[-83.17, 42.12, -79.47, 43.73], ['SR 401', 'SR 402', 'SR 403', 'SR 4', 'SR 24']],
        [[-80.51, 42.72, -79.76, 43.4], ['SR 6']],
        [[-79.18, 43.72, -74.32, 45.52], ['SR 401', 'SR 416', 'SR 417', 'SR 15', 'SR 62', 'SR 7', 'SR 7A']],
        // Across the GTA to Highway 400, and through Muskoka and Haliburton.
        [[-80.05, 43.23, -78.45, 44.56], ['SR 407', 'SR 48', 'SR 9', 'SR 7A', 'GARDINER EXPRESSWAY', 'LAKE SHORE BOULEVARD']],
        [[-80.11, 44.60, -76.67, 46.48], ['SR 11', 'SR 17', 'SR 60', 'SR 118', 'SR 35', 'SR 62']],
        [[-82.14, 43.14, -79.19, 45.98], ['SR 6', 'SR 23', 'SR 9', 'SR 10', 'SR 26']],
        // The Niagara border crossings to the QEW, Durham to the Kawarthas and Georgian Bay to Sudbury.
        [[-79.55, 42.86, -78.88, 43.32], ['QEW', 'SR 405', 'SR 58']],
        [[-78.85, 43.81, -78.45, 44.16], ['SR 401', 'SR 418']],
        [[-81.53, 45.24, -79.83, 46.68], ['SR 69', 'SR 144', 'SR 17']],
        // Toronto to the escarpment, Barrie and the Kawarthas.
        [[-80.65, 43.31, -78.13, 44.72], ['SR 403', 'SR 404', 'SR 410', 'SR 412',
            'SR 427', 'SR 7', 'SR 8', 'SR 115', 'SR 35', 'DON VALLEY PARKWAY']],
        [[-79.84, 43.49, -78.81, 44.07], ['SR 401']],
        [[-80.10, 43.21, -79.48, 43.62], ['QEW', 'SR 6', 'SR 403']],
        [[-82.16, 42.88, -80.63, 44.58], ['SR 21', 'SR 8', 'SR 7']],
        // Blue Mountain, Hockley Valley, Barrie and the Ottawa Valley.
        [[-81.15, 43.45, -79.34, 44.93], ['SR 6', 'SR 9', 'SR 10', 'SR 21', 'SR 24', 'SR 400']],
        [[-77.5, 44.78, -75.56, 45.57], ['SR 7', 'SR 15', 'SR 17', 'SR 41', 'SR 417']],
        [[-84.55, 46.2, -79.15, 47.12], ['SR 69', 'SR 108']],
        [[-81.15, 43.92, -79, 45.65], ['SR 10', 'SR 11', 'SR 12', 'SR 26', 'SR 60', 'SR 118', 'SR 400']],
        [[-94.8, 46.2, -79, 50.5], ['SR 11', 'SR 17', 'SR 61', 'SR 101', 'SR 129', 'SR 527']],
        [[-77.5, 45.05, -76, 45.9], ['SR 17', 'SR 41', 'SR 417']],
    ],
    '511wi': [
        // Milwaukee airport and lakeshore connections to the Kettle Moraine and Fox Valley.
        [[-88.28, 42.54, -87.74, 44.06], ['I 41', 'I 43', 'I 94', 'SR 119', 'SR 241', 'SR 794', 'SR 190']],
        [[-89.02, 44.07, -87.82, 44.76], ['US 41', 'US 10', 'SR 54']],
        [[-91.99, 44.65, -91.28, 46.16], ['I 94', 'US 53']],
        // Milwaukee to Alpine Valley and the Kettle Moraine, plus Madison's Beltline.
        [[-88.85, 42.54, -87.84, 43.34], ['I 43', 'I 794', 'SR 100', 'SR 175', 'US 18']],
        [[-89.64, 42.97, -89.22, 43.19], ['US 12', 'US 18', 'US 151']],
        [[-88.29, 44.37, -87.82, 44.62], ['I 43', 'SR 172']],
        // Madison to the Baraboo Hills, Chicago to Wausau, and the Fox Valley.
        [[-89.60, 42.49, -88.88, 43.32], ['I 39', 'I 90', 'I 94', 'US 12', 'US 18', 'US 151']],
        [[-88.62, 44.11, -87.89, 44.62], ['I 41', 'SR 29', 'SR 441']],
        [[-88.06, 42.49, -87.84, 42.90], ['I 41', 'I 94']],
        [[-91.49, 43.26, -89, 45.48], ['I 39', 'I 90', 'I 94', 'US 12', 'US 51', 'US 53', 'SR 29', 'SR 113']],
        [[-88.72, 42.85, -87.94, 44.15], ['I 41', 'I 43', 'I 94', 'US 45', 'SR 60']],
        [[-92.92, 44.8, -91.49, 45.49], ['I 94', 'US 53', 'US 63', 'SR 35']],
    ],
    '511pa': [
        // Philadelphia to the Poconos via the Northeast Extension. Lehigh Valley and Reading approaches.
        [[-75.69, 39.79, -74.72, 40.55], ['I 95', 'I 76', 'I 276', 'I 476', 'US 202', 'SR 309']],
        [[-76.53, 39.88, -75.05, 41.01], ['US 222', 'US 422', 'SR 309', 'I 78']],
        // From Pittsburgh to the Laurel Highlands, and from Erie into western New York.
        [[-80.4, 40.13, -79.34, 40.76], ['I 376', 'I 79', 'I 76', 'US 22', 'US 30']],
        [[-80.48, 40.68, -79.59, 42.3], ['I 79', 'I 80', 'I 90']],
        // Blue Mountain, the Poconos, the Endless Mountains and the Lehigh Valley.
        [[-76.61, 40.17, -74.71, 42.01], ['I 476', 'I 78', 'I 81', 'I 80', 'US 22', 'SR 33']],
        [[-79.63, 40.25, -76.38, 41.35], ['I 80', 'I 99', 'I 81', 'I 83', 'US 22']],
        [[-77.05, 39.7, -76.5, 40.29], ['I 83', 'I 76', 'US 30']],
        [[-79.92, 39.85, -77.97, 40.7], ['I 76', 'I 99', 'US 22', 'US 30', 'US 219', 'US 220', 'SR 31']],
        [[-76.1, 40.55, -74.95, 41.9], ['I 80', 'I 81', 'I 84', 'I 380', 'I 476', 'US 209', 'SR 33', 'SR 309']],
        [[-77.97, 39.78, -76.68, 40.4], ['I 76', 'I 81', 'US 15', 'US 30']],
    ],
    '511ny': [
        // Parkways from Long Island to the Bronx and Westchester, and Hudson Valley approaches.
        [[-74.28, 40.51, -71.83, 40.99], ['SR 24', 'SR 25', 'SR 25A', 'SR 27', 'SR 27A', 'SR 231',
            'SR 347', 'SR 440', 'I 278', '907M', '908G', '908E', '908M', '908T']],
        [[-73.94, 40.85, -73.36, 41.67], ['987D', '987F', '987G', '907W', 'BRONX RIVER PARKWAY']],
        // Long Island to I-87 and I-684 via the Queens and Bronx crossings.
        [[-74.03, 40.68, -72.66, 40.95], ['I 495', 'I 678', 'I 295', 'I 278', 'I 95', 'SR 110']],
        [[-73.97, 40.78, -73.71, 41.13], ['BRONX RIVER PARKWAY', 'SR 9A', 'US 9']],
        // Western New York and Syracuse links to Bristol, Greek Peak and the Adirondacks.
        [[-79.4, 42, -75.12, 43.34], ['I 86', 'I 481', 'SR 104', 'SR 31', 'SR 96', 'SR 5A', 'SR 17']],
        // Join the Thruway sections from Buffalo to Albany and the Adirondack Northway.
        [[-79.04, 42.67, -73.54, 43.26], ['I 90', 'I 490', 'I 690', 'I 790', 'I 890', 'SR 5', 'SR 33', 'SR 198']],
        // Lower Hudson crossings to the Catskills and the Taconic route to the Berkshires.
        [[-74.19, 40.76, -73.61, 41.21], ['I 87', 'I 95', 'I 287', 'US 9', 'SR 9A', 'SR 59', 'BRONX RIVER PARKWAY']],
        [[-73.94, 41, -73.54, 42.55], ['TACONIC STATE PARKWAY', 'US 9', 'SR 22']],
        // Hudson Valley and Catskills approaches from New York City and Connecticut.
        [[-74.81, 41, -73.47, 41.75], ['I 87', 'I 84', 'I 684', 'I 287', 'US 9', 'SR 17']],
        [[-76.66, 41.95, -74.01, 42.96], ['I 81', 'I 88', 'SR 17', 'SR 28']],
        // Niagara crossings to the Buffalo ski routes and Rochester to Bristol.
        [[-79.1, 42.76, -78.63, 43.18], ['I 190', 'I 90', 'I 290']],
        [[-77.87, 42.84, -77.32, 43.17], ['I 390', 'I 590', 'I 90']],
        [[-74.6, 41.66, -73.47, 44.93], ['I 87', 'I 90', 'US 9', 'SR 9N', 'SR 23', 'SR 28', 'SR 73', 'SR 86', 'SR 17']],
        [[-76.55, 42.15, -75.58, 44.09], ['I 81', 'I 90', 'US 11', 'SR 13', 'SR 17']],
        [[-79.54, 42, -77.13, 42.96], ['I 86', 'I 90', 'I 390', 'US 219', 'SR 16', 'SR 240', 'SR 400']],
    ],
    '511mn': [
        // Fargo and St. Cloud to the Twin Cities. Southbound routes to Buck Hill and Mount Kato.
        [[-96.87, 44.86, -93.13, 46.99], ['I 94', 'US 10', 'SR 23', 'SR 15', 'SR 610']],
        [[-95.18, 43.5, -91.25, 44.74], ['US 14', 'US 169', 'US 63', 'I 90', 'I 35', 'US 52']],
        // Airport, west metro and river crossings serving Hyland, Afton and Wild Mountain.
        [[-93.98, 44.62, -92.7, 45.35], ['SR 5', 'SR 7', 'SR 55', 'SR 62', 'SR 100', 'SR 120', 'SR 51',
            'US 12', 'US 212', 'SR 41', 'SR 3', 'SR 65', 'SR 47', 'US 169']],
        [[-93.43, 44.96, -92.65, 45.78], ['US 8', 'I 35W', 'I 35E', 'SR 65', 'SR 95']],
        // Northern ski approaches between Bemidji, Grand Rapids, Duluth and the Iron Range.
        [[-95.02, 46.6, -91.63, 48.74], ['US 2', 'US 53', 'US 169', 'SR 1', 'SR 37', 'SR 194', 'US 71']],
        // Close the I-35 gap between the Twin Cities and Duluth. Connect the ring roads
        // to Afton Alps, Buck Hill, Hyland Hills and the western ski areas.
        [[-93.29, 45.05, -92.66, 46.34], ['I 35', 'I 35W', 'I 35E', 'US 61']],
        [[-93.73, 44.72, -92.73, 45.19], ['I 494', 'I 694', 'I 394', 'SR 36']],
        [[-93.03, 44.72, -92.62, 45.56], ['SR 95']],
        [[-93, 46.2, -89.45, 48.05], ['I 35', 'US 2', 'US 53', 'US 169', 'SR 61']],
        [[-94.44, 44.1, -92.16, 45.07], ['I 35', 'I 35E', 'I 35W', 'I 94', 'US 52', 'US 61', 'US 169', 'SR 13', 'SR 60', 'SR 77']],
        [[-96.15, 45.19, -93.6, 47.02], ['I 94', 'US 10', 'US 59', 'SR 15']],
    ],
    itd: [
        // Chinden Boulevard and Eagle connections to Bogus Basin and ID 55. Snake River crossings to Sun Valley.
        [[-116.64, 43.5, -116.12, 43.82], ['US 20', 'SR 16']],
        [[-114.55, 42.55, -114.19, 43.05], ['US 93', 'SR 50']],
        [[-117.06, 47.66, -116.71, 48.10], ['SR 53']],
        // Nevada to Twin Falls and Pomerelle, and the Lemhi Valley to Lost Trail.
        [[-114.78, 41.98, -113.45, 42.68], ['US 93', 'SR 77']],
        [[-114.09, 43.42, -112.31, 45.25], ['SR 28', 'US 20']],
        // Beaver Mountain via Bear Lake, and the Palouse approach to Silver Mountain.
        [[-112.49, 42, -111.03, 42.95], ['US 30', 'SR 34', 'SR 36', 'SR 38']],
        [[-117.02, 46.23, -116.06, 47.49], ['SR 3', 'SR 5', 'SR 6']],
        // Boise Valley, the I-84 and I-86 approaches to Pomerelle, and the Palouse.
        [[-117.04, 42.02, -111.93, 44.09], ['I 84', 'I 184', 'I 86', 'US 30', 'SR 44', 'SR 69']],
        [[-117.06, 45.76, -115.56, 47.02], ['SR 8', 'SR 13']],
        [[-117.05, 46.1, -114.25, 49], ['I 90', 'US 2', 'US 12', 'US 95', 'SR 11', 'SR 41', 'SR 57', 'SR 200']],
        [[-117.04, 43.55, -115.37, 46.41], ['US 95', 'SR 21', 'SR 55']],
        [[-115.6, 43, -113.4, 45.75], ['US 20', 'US 93', 'SR 21', 'SR 75']],
        [[-112.91, 42, -111, 44.75], ['I 15', 'US 20', 'US 26', 'US 89', 'US 91', 'SR 31', 'SR 33']],
    ],
    alberta511: [
        // Prairie approaches via the Edmonton bypass and Peace River to Grande Prairie.
        [[-114.36, 49, -109.94, 54.7], ['SR 13', 'SR 14', 'SR 21', 'SR 28', 'SR 36', 'SR 38', 'SR 41', 'SR 44',
            'SR 45', 'SR 643', 'SR 830']],
        [[-120.01, 55.3, -115.11, 60], ['SR 35', 'SR 49', 'SR 58', 'SR 88']],
        // Airport and northwest Calgary connections to WinSport and Banff.
        [[-114.36, 50.86, -113.87, 51.21], ['AIRPORT TRAIL', 'AIRPORT TR', 'MCKNIGHT BLVD', 'MCKNIGHT BOULEVARD',
            'COUNTRY HILLS BLVD', 'COUNTRY HILLS BOULEVARD', 'COUNTRY HILLS BV', 'BEDDINGTON TRAIL', 'SARCEE TRAIL',
            'CROWCHILD TRAIL', 'BOW TR', 'MACLEOD TRAIL', 'MACLEOD TRAIL S', 'HERITAGE DRIVE', 'SOUTHLAND DRIVE']],
        // Drumheller to Calgary, Peace River to Grande Prairie and the eastern approach to Vista Ridge.
        [[-113.93, 51.02, -110, 51.84], ['SR 9']],
        [[-119.06, 55.59, -116.68, 56.45], ['SR 2']],
        [[-112.4, 54.32, -110.61, 56.73], ['SR 881']],
        // Calgary approaches to WinSport and the Trans-Canada, and east of Edmonton to Jasper.
        [[-114.27, 50.90, -113.87, 51.13], ['BOW TRAIL', 'GLENMORE TRAIL', 'CROWCHILD TRAIL',
            'MEMORIAL DRIVE', 'ANDERSON ROAD', 'MACLEOD TRAIL', '17 AVENUE', '17 AVE']],
        [[-113.42, 53.19, -110, 53.82], ['SR 16', 'SR 15', 'SR 830']],
        [[-112.4, 49.81, -110, 51.25], ['SR 1', 'SR 3']],
        // Fort McMurray and the Highway 63 approach to Vista Ridge.
        [[-113.8, 53.5, -111, 57.15], ['SR 63', 'SR 28']],
        // Eastern approaches to Castle and the Rockies, and Grande Prairie to Marmot Basin.
        [[-114.05, 49, -111.5, 50.09], ['SR 3', 'SR 4']],
        [[-113.88, 50.78, -111.7, 51.12], ['SR 1', 'GLENMORE TRAIL', 'BOW TRAIL']],
        [[-120, 53.65, -114.10, 55.61], ['SR 43', 'SR 40', 'SR 2']],
        [[-115.61, 51.12, -115.52, 51.2], ['MOUNTAIN AVE']],
        // Calgary and Edmonton connections to the Rockies, QEII and Banff.
        [[-114.8, 49.40, -112.68, 53.88], ['SR 2', 'SR 201', 'SR 216']],
        [[-114.40, 50.85, -113.80, 51.25], ['SR 1', 'SR 1A', 'STONEY TRAIL', '16 AVENUE']],
        [[-113.68, 53.37, -113.30, 53.74], ['SR 16']],
        [[-115.62, 51.15, -115.54, 51.20], ['BANFF AVE', 'BANFF AVENUE']],
        [[-120, 49, -113.6, 54], ['SR 1', 'SR 1A', 'SR 3', 'SR 6', 'SR 11', 'SR 16', 'SR 22', 'SR 40', 'SR 93', 'MT NORQUAY ROAD']],
    ],
    newengland511: [
        // New Brunswick border and Downeast Maine to Bangor, and the Monadnock routes from Massachusetts.
        [[-70.13, 43.69, -66.92, 47.35], ['US 1', 'US 1A', 'I 95', 'SR 6', 'SR 9', 'SR 11', 'SR 161']],
        [[-72.93, 42.69, -71.33, 43.18], ['SR 8', 'SR 101', 'SR 124', 'US 202']],
        // Burke and the Northeast Kingdom, the Lakes Region and Bangor to the northern Maine hills.
        [[-72.23, 44.43, -71.54, 45.02], ['SR 5A', 'SR 102']],
        [[-71.69, 42.98, -70.72, 43.36], ['US 4', 'US 3', 'FE EVERETT TPK']],
        [[-69.13, 44.68, -68.29, 46.19], ['I 95', 'I 395', 'US 2']],
        [[-70.94, 42.86, -70.41, 43.53], ['I 95', 'SR 111', 'US 1', 'US 1A']],
        // Southern New Hampshire to the White Mountains and Maine ski routes.
        [[-71.89, 42.65, -70.70, 43.77], ['I 93', 'I 293', 'SR 101', 'SR 16', 'SPAULDING TURNPIKE', 'F.E. EVERETT TURNPIKE']],
        [[-70.88, 42.91, -68.73, 45.82], ['I 95', 'I 295', 'US 2', 'US 302', 'SR 4', 'SR 17', 'SR 26', 'SR 27']],
        [[-73.42, 43.31, -72.93, 45.08], ['SR 22A', 'SR 314', 'SR 78', 'I 189']],
        [[-73.45, 42.72, -71.5, 45.05], ['I 89', 'I 91', 'I 93', 'US 2', 'US 4', 'US 5', 'US 7', 'US 302', 'SR 9', 'SR 11',
            'SR 14', 'SR 17', 'SR 58', 'SR 100', 'SR 103', 'SR 105', 'SR 108', 'SR 114', 'SR 125', 'SR 242']],
        [[-72.45, 43.23, -69.5, 45.55], ['I 89', 'I 91', 'I 93', 'US 2', 'US 3', 'US 4', 'US 302',
            'SR 4', 'SR 16', 'SR 26', 'SR 27', 'SR 106', 'SR 112', 'SR 115', 'SR 120']],
    ],
    az511: [
        // Tucson and the lower Colorado River approaches to Flagstaff and the White Mountains.
        [[-112.15, 32.01, -110.47, 33.55], ['I 10', 'SR 77', 'SR 24', 'SR 87']],
        [[-114.83, 33.44, -112.51, 35.54], ['I 40', 'US 93', 'SR 95', 'I 10']],
        [[-112.37, 35.46, -109.04, 36.99], ['US 89', 'SR 64', 'US 160', 'SR 264']],
        // Phoenix and Mesa to I-17 for Snowbowl or US 60 for Sunrise Park.
        [[-112.59, 33.25, -111.56, 33.90], ['I 10', 'I 17', 'SR 51', 'SR 101', 'SR 202', 'SR 303', 'SR 143', 'US 60']],
        [[-113.02, 34, -111.96, 35.48], ['SR 69', 'SR 89', 'I 40']],
        // Northbound from Phoenix to Snowbowl, and east toward Sunrise Park.
        [[-112.31, 33.49, -111.84, 34.20], ['I 17', 'SR 101']],
        [[-111.93, 33.30, -110.68, 34.18], ['US 60', 'SR 87']],
        [[-112.65, 34.15, -109.15, 35.75], ['I 17', 'I 40', 'US 60', 'US 89', 'US 180', 'SR 87', 'SR 89A', 'SR 260', 'SR 377']],
    ],
    nvroads: [
        // US 50 from Fallon into Carson City and I-80 across northern Nevada toward the Sierra.
        [[-119.94, 39.1, -118.52, 39.96], ['US 50', 'US 50A', 'SR 439', 'SR 445', 'SR 341', 'US 95']],
        [[-118.76, 39.60, -114.03, 41.24], ['I 80']],
        // Southern Nevada connections to Lee Canyon.
        [[-115.55, 35.87, -114.71, 36.48], ['I 515', 'I 215', 'I 11', 'I 15', 'US 95']],
        // Las Vegas to Lee Canyon and north toward Brian Head.
        [[-115.78, 36.04, -114.02, 36.92], ['I 15', 'I 215', 'I 11', 'US 95', 'SR 156', 'SR 157']],
        [[-119.55, 39.52, -118.67, 39.99], ['I 80', 'US 50']],
        // Reno to Truckee, Mount Rose and Carson City, plus the southern US 395 approach.
        [[-120.02, 39.04, -119.54, 39.74], ['I 80', 'I 580', 'US 395', 'SR 431']],
        [[-119.94, 38.35, -119.29, 39.19], ['US 395', 'SR 88', 'SR 206', 'SR 207']],
        [[-120.01, 38.82, -119.62, 39.5], ['SR 28', 'SR 207', 'SR 431', 'US 50']],
    ],
    udot: [
        // Cross-state approaches to the Wasatch, and I-15 from St. George to Brian Head.
        [[-114.08, 40.49, -110.98, 41.33], ['I 80']],
        [[-113.69, 37, -111.47, 42.01], ['I 15']],
        [[-112.38, 38.35, -109.03, 40.91], ['I 70', 'US 6', 'US 191', 'US 40']],
        [[-112.83, 37.01, -111.45, 40.29], ['US 89', 'SR 9']],
        // The Wasatch Front from Brigham City to Spanish Fork, including the canyon approaches.
        [[-112.10, 40.01, -111.48, 41.55], ['I 15', 'I 215', 'I 84', 'SR 201', 'US 6', 'US 89']],
        [[-111.88, 40.71, -111.37, 41.25], ['I 80', 'I 84', 'SR 65']],
        // Cedar City to Brian Head and Eagle Point.
        [[-113.32, 37.47, -112.52, 38.49], ['I 15']],
        [[-111.88, 40.36, -111.29, 40.84], ['SR 92', 'SR 190', 'SR 210', 'SR 224', 'SR 248', 'I 80', 'US 40', 'US 189']],
        [[-111.98, 41.13, -111.64, 41.4], ['SR 39', 'SR 158', 'SR 167']],
        [[-112.03, 41.48, -111.35, 42], ['US 89']],
        [[-113, 37.5, -112.45, 38.45], ['SR 14', 'SR 143']],
    ],
    cotrip: [
        // I-25 from Wyoming and New Mexico, and I-70 and I-76 into Denver from the plains.
        [[-105.17, 36.97, -104.3, 41.01], ['I 25', 'US 85', 'US 287', 'SR 83', 'SR 115']],
        [[-104.88, 39.2, -102.01, 41.02], ['I 70', 'I 76', 'US 24', 'US 34']],
        [[-105.36, 39.46, -104.77, 40.11], ['SR 72', 'SR 121', 'SR 88']],
        // Northern Front Range to Eldora, I-70 from the airport and C-470 to the foothills.
        [[-105.47, 39.91, -104.79, 40.70], ['US 34', 'US 287', 'US 85', 'SR 7', 'SR 72']],
        [[-105.09, 39.69, -104.64, 39.91], ['I 70', 'I 76', 'I 270', 'US 85']],
        [[-105.36, 39.48, -104.83, 39.71], ['SR 88', 'SR 121', 'C-470', 'C470']],
        // I-25 connects Fort Collins and Colorado Springs to I-70 and US 24.
        [[-105.15, 38.72, -104.65, 40.66], ['I 25', 'I 225', 'SR 470', 'US 24']],
        [[-105.46, 39.52, -104.66, 39.88], ['SR 74', 'SR 121', 'I 70']],
        [[-105.30, 38.22, -104.55, 38.44], ['US 50']],
        // Denver and Boulder approaches to I-70, US 285 and Boulder Canyon.
        [[-105.34, 39.51, -104.94, 40.17], ['I 70', 'US 6', 'US 36', 'US 285', 'SR 93', 'SR 119', 'C-470']],
        [[-105.87, 39.77, -105.16, 40.30], ['SR 7', 'SR 72', 'SR 119']],
        [[-109.06, 38.75, -108.85, 39.46], ['I 70', 'US 50']],
        [[-108.9, 37, -105.15, 40.99], ['I 70', 'US 6', 'US 24', 'US 34', 'US 40', 'US 50', 'US 160', 'US 285', 'US 550',
            'SR 9', 'SR 14', 'SR 17', 'SR 62', 'SR 65', 'SR 72', 'SR 82', 'SR 91', 'SR 119', 'SR 133', 'SR 135', 'SR 145', 'SR 149']],
    ],
    tripcheck: [
        // Coast routes into the Cascades, the Willamette Valley and the eastern approach to Bend.
        [[-124.65, 41.99, -122.61, 46.28], ['US 101', 'US 30', 'US 20', 'SR 18', 'SR 99W', 'SR 126',
            'SR 38', 'SR 42', 'SR 34', 'US 199', 'SR 219', 'SR 8', 'SR 6']],
        [[-121.64, 42, -116.93, 44.68], ['US 20', 'US 395', 'US 95', 'SR 140', 'SR 78']],
        // Walla Walla, Pendleton and the Blue Mountains.
        [[-119.36, 45.47, -117.82, 46.04], ['I 82', 'SR 11', 'US 730', 'US 395']],
        // I-84 from Idaho to Anthony Lakes and the US 26 and I-405 approaches to Mount Hood.
        [[-117.69, 43.81, -116.92, 44.57], ['I 84', 'US 30', 'SR 201']],
        [[-123.91, 45.42, -122.63, 46.06], ['US 26', 'I 405', 'SR 6']],
        [[-122.7, 45.14, -122.15, 45.52], ['SR 213', 'SR 224']],
        // I-5 between the passes, Portland's west side and the Columbia Gorge.
        [[-123.59, 42.48, -122.43, 45.73], ['I 5', 'I 205', 'SR 217', 'SR 569']],
        [[-123.12, 45.41, -122.63, 45.64], ['US 26']],
        [[-121.78, 45.49, -118.75, 46.03], ['I 84', 'US 30']],
        [[-121.34, 42.0, -119.98, 44.92], ['SR 140', 'SR 31', 'US 20']],
        [[-120.42, 44.08, -116.9, 45.17], ['US 26', 'US 395']],
        // Portland to Mt. Hood, valley approaches to the central passes and US 97 through Bend.
        [[-122.69, 45.30, -122.34, 45.62], ['US 26', 'I 84', 'I 205']],
        [[-123.22, 43.80, -122.54, 45.01], ['US 20', 'SR 22', 'SR 58', 'SR 126']],
        [[-121.40, 44.97, -120.40, 45.72], ['US 97', 'US 26', 'I 84']],
        [[-122.98, 42.30, -122.87, 42.58], ['I 5', 'SR 62']],
        [[-122.35, 45.05, -121.35, 45.77], ['US 26', 'SR 35', 'I 84']],
        [[-122.56, 43.38, -121.05, 45.06], ['US 20', 'US 26', 'US 97', 'SR 22', 'SR 58', 'SR 126', 'SR 372']],
        [[-122.90, 41.99, -121.55, 43.4], ['I 5', 'SR 62', 'SR 66', 'SR 138', 'SR 140', 'US 97']],
        [[-118.85, 44.55, -117.05, 45.96], ['I 84', 'SR 82', 'SR 204', 'US 30']],
    ],
    wsdot: [
        // Whidbey and Camano ferry approaches, Everett to US 2 and the Blaine border crossings.
        [[-122.8, 47.84, -122.02, 48.58], ['SR 20', 'SR 96', 'SR 204', 'SR 525', 'SR 526', 'SR 529', 'SR 531', 'SR 532']],
        [[-122.81, 48.86, -122.65, 49.01], ['I 5', 'SR 543']],
        // Tacoma to White Pass, Renton to I-90 and the Snoqualmie Valley to Stevens Pass.
        [[-122.53, 46.47, -122.13, 47.33], ['SR 7', 'SR 99', 'SR 509']],
        [[-122.36, 47.39, -121.82, 47.89], ['SR 181', 'SR 203', 'SR 599', 'SR 900']],
        // Mission Ridge via Wenatchee, north to the Methow and east toward 49 Degrees North.
        [[-120.96, 45.63, -119.07, 49.01], ['SR 17', 'SR 28', 'SR 285', 'US 2', 'US 97']],
        [[-118.35, 47.8, -117.3, 49.01], ['US 395']],
        [[-119.68, 46.1, -119.08, 46.56], ['SR 240']],
        // I-5 to White Pass via US 12, and Vancouver connections to the Mount Hood approaches.
        [[-123.13, 45.52, -122.18, 47.29], ['I 5', 'SR 500', 'SR 502', 'SR 503', 'SR 432', 'US 12']],
        // Sea-Tac to I-90, Everett to US 2 and Olympia to the Olympic Peninsula.
        [[-122.5, 47.25, -122.06, 48.04], ['SR 99', 'SR 509', 'SR 518', 'SR 516', 'SR 527', 'I 5']],
        [[-123.42, 46.94, -122.84, 47.76], ['US 101', 'SR 8']],
        // Pullman to Spokane or the Cascades. US 12 connects the Tri-Cities to Bluewood.
        [[-119.54, 46.38, -117.01, 47.85], ['US 195', 'US 395', 'SR 26', 'SR 27', 'SR 291']],
        [[-119.55, 45.98, -117.06, 46.56], ['US 12', 'US 395', 'I 182', 'I 82']],
        // Redmond to the Snoqualmie Valley, Wenatchee to Mission Ridge and the Yakima Valley to White Pass.
        [[-122.17, 47.46, -121.71, 47.76], ['SR 202']],
        [[-120.47, 47.27, -119.93, 47.56], ['SR 28', 'US 97', 'US 2']],
        [[-120.88, 46.24, -120.07, 46.91], ['I 82', 'US 12']],
        // From the ferry terminals, Tacoma and Seattle to the Cascades, and west to Hurricane Ridge.
        [[-123.08, 47.13, -122.19, 47.93], ['SR 16', 'SR 104', 'SR 525']],
        [[-122.57, 47.18, -122.19, 47.85], ['I 5']],
        [[-123.79, 47.53, -122.5, 48.18], ['US 101', 'SR 3', 'SR 104', 'SR 305']],
        // Portland and Vancouver to Mount Hood and the Gorge.
        [[-123.05, 45.56, -121.43, 46.87], ['I 205', 'SR 14']],
        // Connect the Puget Sound approaches to US 2, I-90, Crystal and Mount Baker.
        [[-122.38, 47.41, -121.93, 47.92], ['I 405', 'SR 520', 'SR 522', 'SR 9']],
        [[-122.59, 47.10, -122.13, 47.51], ['SR 167', 'SR 512', 'SR 161', 'SR 410']],
        [[-122.69, 47.89, -122.07, 49], ['I 5', 'SR 9', 'SR 539']],
        // The Columbia Basin gap between Snoqualmie and Spokane.
        [[-120.62, 46.87, -117.76, 47.62], ['I 90', 'US 395']],
        // Seattle, Everett and SR 18 to the Cascades, and the eastern I-90 approach.
        [[-122.35, 47.42, -122.00, 48.03], ['I 90', 'US 2']],
        [[-122.32, 47.28, -121.78, 47.56], ['SR 18', 'SR 169']],
        [[-122.31, 47.04, -121.72, 47.29], ['SR 410']],
        [[-120.24, 46.87, -119.93, 47.60], ['I 90', 'US 2', 'US 97']],
        [[-117.79, 47.42, -117.03, 47.87], ['I 90', 'SR 27']],
        [[-122.5, 48.32, -120.51, 48.76], ['SR 20']],
        [[-122.02, 47.04, -120.22, 48.03], ['I 90', 'US 2', 'US 97', 'SR 906']],
        [[-122.29, 46.46, -120.61, 47.26], ['US 12', 'SR 410']],
        [[-122.5, 48.72, -121.63, 49], ['SR 542']],
        [[-120.52, 48.12, -117.45, 48.85], ['SR 20']],
        [[-118.04, 47.61, -117.04, 48.6], ['US 2', 'US 395', 'SR 206']],
    ],
    drivebc: [
        // Sooke to Mount Washington and the Sunshine Coast ferry route to the North Shore.
        [[-124.54, 48.24, -123.38, 48.67], ['SR 14']],
        [[-124.91, 49.34, -123.38, 50.09], ['SR 101']],
        // Central Interior and northwest links to Troll, Powder King, Hudson Bay and Shames.
        [[-125.8, 51.74, -120.91, 53.52], ['SR 20', 'SR 26']],
        [[-130.5, 54.12, -119.69, 59.99], ['SR 37', 'SR 37A', 'SR 118', 'SR 97', 'SR 52']],
        // West coast and Campbell River feeders to Mount Washington. BC 35 meets BC 16 at Burns Lake.
        [[-125.98, 48.68, -123.6, 50.12], ['SR 4', 'SR 18', 'SR 28']],
        [[-126.05, 53.94, -125.62, 54.28], ['SR 35']],
        // Highways into the Peace region, the northern end of Vancouver Island and the Cariboo.
        [[-122.57, 55.33, -120, 56.56], ['SR 2', 'SR 29', 'SR 97']],
        [[-127.69, 50.55, -126.5, 50.83], ['SR 19']],
        [[-122.57, 51.48, -121.53, 52.42], ['SR 97', 'SR 20']],
        [[-118.7, 51.64, -118.23, 52.18], ['SR 23']],
        // Border and ferry connections to the Fraser Valley and Sea to Sky.
        [[-123.26, 48.97, -121.59, 49.38], ['SR 1', 'SR 9', 'SR 10', 'SR 11', 'SR 13', 'SR 15',
            'SR 17', 'SR 17A', 'SR 91', 'SR 91A', 'GOLDEN EARS WAY', 'KNIGHT STREET']],
        // Victoria to Mount Washington, Lillooet, the Cariboo and northwest approaches to Shames.
        [[-123.68, 48.38, -123.34, 48.76], ['SR 17']],
        [[-122.34, 50.53, -119.68, 51.98], ['SR 24', 'SR 99']],
        [[-130.37, 53.84, -127.05, 55.33], ['SR 16', 'SR 37', 'SR 113']],
        [[-125.10, 48.40, -123.31, 49.50], ['SR 1', 'SR 19', 'SR 19A', 'SR 4']],
        [[-123.25, 49.00, -122.43, 49.33], ['SR 1', 'SR 7', 'SR 7B', 'SR 11', 'SR 99']],
        [[-122.15, 51.72, -118.00, 54.12], ['SR 16', 'SR 5']],
        [[-123.02, 54.08, -120.10, 55.85], ['SR 97']],
        [[-123.36, 49.29, -122.58, 50.54], ['SR 1', 'SR 99']],
        [[-122.47, 49.08, -121.26, 49.59], ['SR 1', 'SR 7', 'SR 11']],
        [[-121.59, 48.98, -114.01, 51.75], ['SR 1', 'SR 3', 'SR 3A', 'SR 3B', 'SR 5', 'SR 5A', 'SR 6',
            'SR 23', 'SR 31', 'SR 33', 'SR 43', 'SR 93', 'SR 95', 'SR 95A', 'SR 97', 'SR 97A', 'SR 97C', 'TOBY CREEK ROAD']],
        [[-127.34, 49.43, -124.74, 50.64], ['SR 19', 'SR 19A']],
        [[-129.37, 51.75, -122.11, 55.66], ['SR 16', 'SR 27', 'SR 97']],
    ],
    caltrans: [
        // North Coast to Shasta and the Sierra via Redding, Clear Lake and the Sacramento Valley.
        [[-124.45, 38.95, -121.95, 42.04], ['US 101', 'US 199', 'SR 299', 'SR 20', 'SR 29', 'SR 53', 'SR 36']],
        [[-122.73, 38.39, -121.07, 40.62], ['I 5', 'SR 99', 'SR 20', 'SR 70', 'SR 32']],
        // Peninsula and South Bay connections to I-80, I-580, US 50 and CA 120.
        [[-123.02, 36.92, -121.46, 38.64], ['US 101', 'I 280', 'I 380', 'I 880', 'I 980', 'SR 17', 'SR 92',
            'SR 84', 'SR 85', 'SR 87', 'SR 123', 'SR 237', 'SR 13', 'SR 238', 'I 680', 'SR 152']],
        // Central Coast to Tahoe, Dodge Ridge and China Peak, plus Bakersfield to the eastern Sierra.
        [[-122.14, 35.49, -120.18, 37.22], ['US 101', 'SR 156', 'SR 46', 'SR 68']],
        [[-121.58, 35.21, -118.7, 38.66], ['I 5', 'SR 99', 'SR 46', 'SR 152', 'SR 58', 'SR 178']],
        // San Diego and Orange County to Big Bear via I-15, I-215 and CA 91.
        [[-118.29, 32.66, -116.89, 34.10], ['I 5', 'I 15', 'I 215', 'I 805', 'SR 163', 'SR 56', 'SR 52',
            'SR 78', 'SR 76', 'SR 241', 'SR 55', 'SR 91', 'SR 60', 'SR 71', 'I 405', 'I 605']],
        // San Fernando Valley to CA 14 for Mountain High and Mammoth.
        [[-118.89, 34.09, -118.14, 34.87], ['I 5', 'I 405', 'SR 118', 'SR 170', 'SR 14', 'US 101']],
        // Southern California to Mountain High, Baldy and Big Bear.
        [[-118.52, 34.03, -117.68, 34.40], ['I 210', 'SR 134', 'SR 2', 'SR 14']],
        [[-117.90, 33.85, -116.97, 34.18], ['I 10', 'I 15', 'SR 57', 'SR 91']],
        // Fresno to China Peak and central Sierra approaches.
        [[-120.18, 36.6, -119.52, 37.17], ['SR 99', 'SR 41', 'SR 168', 'SR 180']],
        // Tahoe and the central Sierra via the Bay Area, Sacramento and Stockton.
        [[-122.52, 37.73, -121.10, 38.82], ['I 80', 'I 680', 'SR 24', 'SR 242', 'SR 37', 'I 780']],
        [[-122.31, 37.51, -120.51, 38.10], ['I 580', 'I 205', 'SR 120', 'SR 4', 'SR 108']],
        [[-121.85, 38.34, -121.11, 39.16], ['US 50', 'I 5', 'SR 51', 'SR 65']],
        // Red Bluff to Mount Shasta, eastern Sierra and San Bernardino connections.
        [[-122.61, 39.96, -121.93, 40.56], ['I 5', 'SR 36']],
        [[-118.65, 34.83, -117.36, 37.30], ['SR 14', 'SR 58', 'US 395']],
        [[-117.76, 33.86, -116.85, 34.19], ['I 215', 'SR 210', 'SR 330']],
        [[-122.7, 40.55, -121.75, 42], ['I 5', 'US 97', 'SR 89']],
        [[-121.15, 38.61, -119.86, 39.55], ['I 80', 'US 50', 'SR 28', 'SR 89', 'SR 267']],
        [[-119.8, 36.8, -119, 37.6], ['SR 41', 'SR 168']],
        [[-120.85, 37.7, -119.55, 37.94], ['SR 120']],
        [[-120.72, 37.94, -119.95, 38.73], ['SR 4', 'SR 88', 'SR 108']],
        [[-119.62, 37.3, -118.38, 38.59], ['SR 203', 'US 395']],
        [[-117.73, 34.16, -116.75, 34.49], ['I 15', 'SR 2', 'SR 18', 'SR 38', 'SR 138', 'SR 330']],
    ],
};

export function inCameraRegion(provider: DrivingProvider, road: string, point: DrivingPoint) {
    const normalized = normalizeCameraRoad(road);
    // The two 511 lists also cover named local roads and junctions.
    if (provider === 'ak511') return inside([-152.4, 58.1, -133.9, 65.3], point);
    if (provider === 'pei511') return inside([-64.5, 45.9, -61.9, 47.1], point);
    return inRegion(provider, road, point)
        || cameraCorridors[provider]?.some(([bounds, routes]) => routes.includes(normalized) && inside(bounds, point));
}

function pointOnLineInRegion(provider: DrivingProvider, road: string, points: DrivingPoint[]) {
    if (!roads[provider]?.includes(normalizeDrivingRoad(road))) return;
    for (const region of windows[provider] ?? []) {
        const vertex = points.find(point => inside(region, point));
        if (vertex) return vertex;
        for (let index = 1; index < points.length; index++) {
            const [lon, lat] = points[index - 1];
            const dx = points[index][0] - lon;
            const dy = points[index][1] - lat;
            const [west, south, east, north] = region;
            // Intersect the reported edge with the window borders when both vertices are outside.
            const crossings = [dx && (west - lon) / dx, dx && (east - lon) / dx,
                dy && (south - lat) / dy, dy && (north - lat) / dy];
            for (const fraction of crossings) {
                const candidate: DrivingPoint = [lon + fraction * dx, lat + fraction * dy];
                if (fraction > 0 && fraction < 1 && inside(region, candidate)) return candidate;
            }
        }
    }
}

function point(input: unknown) {
    const result = drivingPoint.safeParse(input);
    return result.success ? result.data : undefined;
}

function clean(value: string) {
    return value.replace(/<(?:br\s*\/?|\/div|\/p|\/li)>/gi, '\n').replace(/<[^>]*>/g, '')
        .replace(/&(?:amp|nbsp|quot|apos|deg|lt|gt|#39);/gi, entity => ({
            '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&apos;': "'", '&deg;': '°', '&lt;': '<', '&gt;': '>', '&#39;': "'",
        })[entity.toLowerCase()] ?? entity)
        .split('\n').map(line => line.trim()).filter(Boolean).join('\n').slice(0, 6_000);
}

function timestamp(value: unknown) {
    if (!isoTime.safeParse(value).success) return;
    const date = new Date(value as string);
    if (Number.isFinite(+date)) return date.toISOString();
}

export function drivingLocalTime(value: string, zone: string) {
    const explicit = timestamp(value);
    if (explicit) return explicit;
    const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)
        ? value.padEnd(19, ':00') : undefined;
    if (!local) return;
    const utc = Date.parse(`${local}Z`);
    if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 19) !== local) return;
    const formatter = (timeZone: string) => new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const regional = formatter(zone);
    const current = drivingTimeZone(zone, utc + 86_400_000);
    const fixed = current === zone ? regional : formatter(current);
    const shown = (instant: number) => (drivingTimeZone(zone, instant) === zone ? regional : fixed).format(instant).replace(' ', 'T');
    // Test offsets on both sides of the date so skipped and repeated local times have no inferred timestamp.
    const day = 86_400_000;
    const offsets = new Set([utc - day, utc + day].map(instant => Date.parse(`${shown(instant)}Z`) - instant));
    const candidates = [...offsets].map(offset => utc - offset).filter(instant => shown(instant) === local);
    if (candidates.length === 1) return new Date(candidates[0]).toISOString();
}

function placemarks(xml: string, allowIncomplete = false) {
    const root = conditionsXmlRoot(xml.replace(/^\uFEFF/, ''), 'WSDOT');
    if (root?.localName !== 'kml' || !root.getElementsByTagNameNS('*', 'Document').length) throw Error('Expected a WSDOT KML document');
    return Array.from(root.getElementsByTagNameNS('*', 'Placemark')).flatMap(marker => {
        const name = marker.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim();
        const rawId = marker.getAttribute('id')?.match(/^ID (\d+)$/)?.[1];
        const location = marker.getElementsByTagNameNS('*', 'Point')[0]?.getElementsByTagNameNS('*', 'coordinates')[0];
        const locationText = location?.textContent?.trim();
        const coordinates = locationText && point(locationText.split(',').slice(0, 2).map(value => value.trim() ? Number(value) : NaN));
        const description = marker.getElementsByTagNameNS('*', 'description')[0]?.textContent ?? '';
        if (rawId && name && coordinates) return [{ id: rawId, name, point: coordinates, description }];
        if (allowIncomplete) return [];
        throw Error('WSDOT report is missing a valid placemark ID, name, or point');
    });
}

export function wsdotAlerts(xml: string): DrivingBulletin[] {
    return placemarks(xml).flatMap(({ id, name, point, description }) => {
        const road = highwayPattern.exec(name)?.[0];
        if (!road || !inRegion('wsdot', road, point)) return [];
        const direction = normalizeDrivingDirection(/\b(both directions|northbound|southbound|eastbound|westbound)\b/i.exec(name)?.[0]);
        return [{ id: `alert-${id}`, road, point, direction, kind: 'condition', title: clean(name),
            description: clean(description) || undefined, source: source.wsdot, advisory: true }];
    });
}

export function wsdotPasses(xml: string): DrivingBulletin[] {
    const passes: Record<string, { slug: string; name: string; road: string }> = {
        '11': { slug: 'snoqualmie', name: 'Snoqualmie Pass', road: 'I-90' },
        '10': { slug: 'stevens', name: 'Stevens Pass', road: 'US 2' },
    };
    return placemarks(xml).flatMap(({ id, name, point, description }) => {
        const pass = passes[id];
        if (!pass || !name.startsWith(pass.name)) return [];
        const value = clean(description);
        const match = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)\b/i.exec(value);
        let observedAt: string | undefined;
        if (match && Number(match[4]) >= 1 && Number(match[4]) <= 12) {
            const [, month, day, year, hour, minute, half] = match;
            const localHour = Number(hour) % 12 + (half.toUpperCase() === 'PM' ? 12 : 0);
            observedAt = drivingLocalTime(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${String(localHour).padStart(2, '0')}:${minute}`, 'America/Los_Angeles');
        }
        return [{ id: `pass-${pass.slug}-conditions`, road: pass.road, point, direction: 'both', kind: 'condition',
            title: pass.name, description: value.split('\n').slice(match ? 2 : 1).join('\n') || undefined,
            observedAt, source: `https://wsdot.com/travel/real-time/mountainpasses/${pass.name.split(' ')[0]}` }];
    });
}

function agencyLink(value: string | undefined, host: string, fallback: string) {
    if (!value?.trim()) return fallback;
    const origin = `https://${host}`;
    try {
        const url = new URL(value, origin);
        if (url.origin === origin && !url.username && !url.password) return url.href;
    } catch { /* The agency page is still available. */ }
    return fallback;
}

export function cameraDirection(value?: string | null) {
    const direction = value?.trim().toLowerCase().replace(/[. -]/g, '');
    switch (direction) {
        case 'ne': case 'northeast': return 'northeast';
        case 'nw': case 'northwest': return 'northwest';
        case 'se': case 'southeast': return 'southeast';
        case 'sw': case 'southwest': return 'southwest';
    }
    const cardinal = normalizeDrivingDirection(direction);
    return cardinal === 'both' ? undefined : cardinal;
}

export function describedView(description?: string) {
    return cameraDirection(/\b(?:look(?:ing)?|facing|view)\s+([a-z.]+(?:[ -](?:east|west))?)/i.exec(description ?? '')?.[1]);
}

const publicFeatures = z.object({ features: z.array(z.unknown()).min(1) });

// The directory's query string changes for every camera at once. It is a
// cache token, not an observation time. Use the stable, unique GIF stem.
const mobilitatStation = z.object({
    title: z.string().trim().min(1).max(240),
    lat: z.string().regex(/^\d+\.\d+$/).transform(Number).pipe(z.number().min(42.4).max(42.7)),
    lng: z.string().regex(/^\d+\.\d+$/).transform(Number).pipe(z.number().min(1.4).max(1.8)),
    url_gif: z.string(),
});

export function mobilitatCameras(input: unknown): DrivingCamera[] {
    const directory = z.object({ success: z.literal(true), result: z.array(z.unknown()) }).parse(input);
    const cameras: DrivingCamera[] = [];
    for (const item of directory.result) {
        const station = mobilitatStation.safeParse(item);
        if (!station.success) continue;
        const { title, lat, lng, url_gif } = station.data;
        const [image, token, extra] = url_gif.split('?');
        const id = image.slice(image.lastIndexOf('/') + 1, -4);
        if (mobilitatImage(id) !== image || extra !== undefined || (token !== undefined && !/^t=\d{14}$/.test(token))) continue;

        const height = /\s*\/?\s*(\d{3}|\d\.?\d{3})\s+metres$/i.exec(title);
        const elevationFt = height && Math.round(Number(height[1].replace('.', '')) / 0.3048);
        const name = title.slice(0, height?.index).replace(/\s+/g, ' ').replace(/^(CG|CS)(\d+)/, '$1-$2');
        const road = name.split(/\s*\/|\s+PK\b/i)[0].trim();
        // Nord and Sud designate locations (including tunnel portals), not lens directions.
        if (road) cameras.push({ id, point: [lng, lat], name, road, image, source: source.mobilitat,
            elevationFt: elevationFt && elevationFt > 0 && elevationFt <= 15000 ? elevationFt : undefined });
    }
    if (!cameras.length) throw Error('No Mobilitat cameras found');
    return cameras;
}

const sdLens = z.object({ id: z.string(), name: z.string(), image: z.string() });
const sdStation = z.object({
    id: z.string(), geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({ name: z.string().trim().min(1), route: z.string(), cameras: z.array(z.unknown()) }),
});

export function southDakotaCameras(input: unknown): DrivingCamera[] {
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const station = sdStation.safeParse(feature);
        if (!station.success) return [];
        const { id: site, geometry: { coordinates: point }, properties: { route: road, name, cameras } } = station.data;
        if (!inCameraRegion('sd511', road, point)) return [];
        return cameras.flatMap<DrivingCamera>(value => {
            const lens = sdLens.safeParse(value);
            if (!lens.success) return [];
            const { id: number, name: label, image } = lens.data;
            const id = site + '-' + number;
            // Offline lenses share a placeholder instead of their own latest.jpg.
            if (publicCameraImage('sd511', id) !== image) return [];
            const detail = /zoom/i.test(label) ? ' · zoom ' + number : /surface|illuminator/i.test(label) ? ' · road surface' : '';
            return [{ id, name: name + detail, point, road, image, source: source.sd511, view: describedView(label) }];
        });
    });
    if (!entries.length) throw Error('No SD511 cameras on Black Hills approaches');
    return entries;
}

const cameraFeature = z.object({
    geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({
        id: idValue, name: z.string().trim().min(1), public: z.literal(true), route: z.string(),
        cameraOwner: z.string(), views: z.array(z.unknown()),
    }),
});
const publicView = z.object({
    name: z.string(), broken: z.literal(false), type: z.enum(['STILL_IMAGE', 'WMP']),
    url: z.string().optional(), videoPreviewUrl: z.string().optional(),
});
const captureTime = z.number().int().positive().max(8640000000000000);
const coloradoView = publicView.extend({ imageTimestamp: captureTime });
const minnesotaView = publicView.extend({ imageTimestamp: captureTime.nullish() });

const cameraOwners = { '511ny': ['NYSDOT'], '511mn': ['Iris'], cotrip: ['Colorado DOT', 'CDOT Cellular'] };
// The public map still lists these lenses, but their own preview URLs
// returned 403 on December 20. Keep the agency link until a preview works.
const unavailableMinnesotaPreviews = new Set([
    '527106-C30041', '526427-C646', '527233-C051', '527471-C1729', '527352-C052', '527769-C9081',
    '526312-C30298-v5', '526471-C30060', '526509-C30733', '526510-C30573', '526787-C30149', '527013-C915',
    '527114-C351', '527341-C30732', '527416-C30818', '527509-C30702', '527521-C30815', '527548-C30244',
    '527568-C30216', '527591-C1493', '527690-C30215', '527699-C30741', '527822-C30819', '527890-C1543',
]);

function agencyMapCameras(provider: keyof typeof cameraOwners, input: unknown): DrivingCamera[] {
    const schema = provider === 'cotrip' ? coloradoView : provider === '511mn' ? minnesotaView : publicView;
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const site = cameraFeature.safeParse(feature);
        if (!site.success || !cameraOwners[provider].includes(site.data.properties.cameraOwner)) return [];
        const { geometry: { coordinates: point }, properties: { id, route: road, name, views } } = site.data;
        if (!inCameraRegion(provider, road, point)) return [];
        return views.flatMap<DrivingCamera>(value => {
            const result = schema.safeParse(value);
            if (!result.success) return [];
            const row = result.data;
            const image = row.type === 'STILL_IMAGE' ? row.url : row.videoPreviewUrl;
            if (!image) return [];
            const key = id + '-' + image.split('/').at(-1);
            const camera = { id: key, name, point, road, image, source: source[provider] };
            if (provider !== 'cotrip') {
                if (publicCameraImage(provider, key) !== image) return [];
                const previewUnavailable = provider === '511mn' && unavailableMinnesotaPreviews.has(key);
                return [{ ...camera, image: previewUnavailable ? undefined : image,
                    imageUpdatedAt: 'imageTimestamp' in row && typeof row.imageTimestamp === 'number' ? new Date(row.imageTimestamp).toISOString() : undefined,
                    view: describedView(row.name) ?? (row.name !== name ? clean(row.name) : undefined) }];
            }
            if (!('imageTimestamp' in row) || typeof row.imageTimestamp !== 'number' || !isCotripImageUrl(image)) return [];
            // A site name's WB/EB suffix describes a carriageway, not the lens.
            const label = clean(row.name);
            const direction = /^(?:looking )?((?:north|south)(?:east|west)?|east|west)$/i.exec(label);
            const view = direction ? cameraDirection(direction[1]) : label === name ? undefined : label;
            return [{ ...camera, view, imageUpdatedAt: new Date(row.imageTimestamp).toISOString(), credit: 'Camera courtesy of CDOT' }];
        });
    });
    if (!entries.length) throw Error('No ' + provider + ' cameras on ski approaches');
    return entries;
}

export function publicMapCameras(provider: '511ny' | '511mn', input: unknown) {
    return agencyMapCameras(provider, input);
}

export function cotripCameras(input: unknown) {
    return agencyMapCameras('cotrip', input);
}

const oregonCamera = z.object({ attributes: z.object({
    publishedImageId: z.number().int().positive(), filename: z.string(), latitude: z.number(), longitude: z.number(),
    route: z.string().trim(), title: z.string().trim().min(1),
}) });

export function tripCheckCameras(input: unknown): DrivingCamera[] {
    // TripCheck serves this map layer as JSON despite its .js extension.
    const entries = publicFeatures.parse(input).features.flatMap<DrivingCamera>(feature => {
        const parsed = oregonCamera.safeParse(feature);
        if (!parsed.success) return [];
        const { attributes: { publishedImageId, filename, latitude, longitude, route, title } } = parsed.data;
        const id = String(publishedImageId);
        // The two Century Drive views by Mt. Bachelor are listed under CITY.
        const century = (id === '3545' || id === '3557') && title === 'Century Drive at MP 21.11';
        const road = century ? 'OR 372' : route.toUpperCase().replace(/^(US|OR)(\d)/, '$1 $2');
        const location: DrivingPoint = [longitude, latitude];
        if (!inCameraRegion('tripcheck', road, location)) return [];
        const image = 'https://www.tripcheck.com/roadcams/cams/' + encodeURIComponent(filename);
        if (!isTripCheckImageUrl(id, image)) return [];
        // Use explicit compass suffixes. NB/SB and ramp labels describe traffic.
        const view = describedView(title) ?? cameraDirection(/ (N|NE|E|SE|S|SW|W|NW)_pid/.exec(filename)?.[1]);
        return [{ id, name: title, road, point: location, source: 'https://www.tripcheck.com/DynamicReports/Report/Cameras',
            image, view, credit: 'Camera courtesy of ODOT' }];
    });
    if (!entries.length) throw Error('No TripCheck cameras found on mountain approaches');
    return entries;
}

// Fallback for a directory outage, reviewed against WSDOT Camera Direction on
// https://wsdot.com/travel/real-time/cameras/road/ (2026-12-18).
const wsdotViews: Readonly<Partial<Record<string, string>>> = {
    // US 2, Monroe through Stevens Pass to Wenatchee
    5000: 'south', 5001: 'south', 5002: 'south', 5003: 'south', 9050: 'east', 9051: 'east', 9052: 'east',
    9145: 'east', 9437: 'west', 8062: 'west', 8063: 'west', 9303: 'west', 9032: 'west', 9758: 'west', 8072: 'west',
    // US 12, US 97 and I-90
    9464: 'east', 8100: 'east', 1138: 'north', 8068: 'north', 9013: 'east',
    1454: 'west', 1455: 'east', 9429: 'west', 9028: 'east', 1105: 'east',
    // Sherman Pass (https://wsdot.com/travel/real-time/weather/2249) and Colville
    1161: 'east', 4034: 'north', 4035: 'north',
    // Tiger Mountain, SR 20, US 2 and I-90. Leave multi-view and bidirectional sites unassigned.
    5010: 'east', 9096: 'west', 9687: 'west', 9962: 'east', 1131: 'west', 9245: 'west',
    1088: 'north', 1094: 'east', 9686: 'east', 1109: 'west',
};

const wsdotCamera = z.object({ cameraId: z.number().int().positive(), cameraUrl: z.string(), direction: z.string() });

export function wsdotCameras(xml: string, directory?: unknown): DrivingCamera[] {
    // Only pair the separately published Camera Direction with the same camera and image.
    const cameras = new Map<string, z.infer<typeof wsdotCamera>>();
    if (Array.isArray(directory)) for (const row of directory) {
        const result = wsdotCamera.safeParse(row);
        if (result.success) cameras.set(String(result.data.cameraId), result.data);
    }
    return placemarks(xml, true).flatMap(({ id, name, point, description }) => {
        const road = highwayPattern.exec(name)?.[0];
        if (!road || !inCameraRegion('wsdot', road, point)) return [];
        const image = /\bsrc="([^"]+)"/i.exec(description)?.[1];
        const station = cameras.get(id);
        // A named view is more specific, e.g. the Vantage Bridge "View East" camera.
        const view = describedView(name) ?? (station && station.cameraUrl === image ? cameraDirection(station.direction)
            : cameras.size === 0 ? wsdotViews[id] : undefined);
        // The SR 516 station remained listed but its image returned 404 on December 19.
        const link = image === 'https://images.wsdot.wa.gov/nw/516vc00198.jpg' ? source.wsdot
            : agencyLink(image, 'images.wsdot.wa.gov', source.wsdot);
        return [{ id, road, point, name: clean(name), view, source: link }];
    });
}

const bcEvent = z.object({
    id: idValue, url: z.string().optional(), headline: z.string(), description: z.string().optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']), updated: z.string().optional(), event_type: z.string().optional(),
    timezone: z.string().optional(),
    geography: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
        z.object({ type: z.literal('LineString'), coordinates: drivingLine }),
    ]),
    schedule: z.object({ intervals: z.array(z.string()).optional() }).passthrough().optional(),
    roads: z.array(z.object({ name: z.string(), direction: z.string().optional(), state: z.string().optional(),
        from: z.string().optional(), to: z.string().optional(), '+delay': z.union([z.number(), z.string()]).nullish() })).min(1),
});

function driveBcWindow(event: z.infer<typeof bcEvent>) {
    const { schedule, timezone = 'UTC' } = event;
    if (schedule?.intervals?.length !== 1 || Object.keys(schedule).length !== 1) return;
    if (/\b(?:weekdays|weekends|daily|nightly|every day|intermittent(?:ly)?|alternating days)\b/i.test(event.description ?? '')) return;
    // The reviewed Highway 99 feed uses UTC when it omits the zone.
    if (timezone !== 'UTC' && timezone !== 'America/Vancouver') return;
    const [first, last, ...extra] = schedule.intervals[0].split('/');
    if (!first || last === undefined || extra.length) return;
    const startsAt = drivingLocalTime(first, timezone);
    const endsAt = last ? drivingLocalTime(last, timezone) : undefined;
    if (!startsAt || (last && (!endsAt || endsAt <= startsAt))) return;
    return { startsAt, endsAt };
}

export function driveBcEvents(input: unknown): DrivingBulletin[] {
    const { events, pagination } = z.object({ events: z.array(z.unknown()),
        pagination: z.object({ next_url: z.string().nullish() }).optional() }).parse(input);
    if (pagination?.next_url) throw Error('DriveBC event result is incomplete');
    return events.flatMap(row => {
        if (z.object({ status: z.literal('ARCHIVED') }).safeParse(row).success) return [];
        const event = bcEvent.parse(row);
        const title = clean(event.headline);
        if (!title) throw Error('DriveBC event is missing a headline');
        const { geography } = event;
        const line = geography.type === 'LineString' ? geography.coordinates : undefined;
        const coordinates = geography.type === 'Point' ? [geography.coordinates] : geography.coordinates;
        const window = driveBcWindow(event);
        const observation = event.event_type === 'ROAD_CONDITION' || event.event_type === 'WEATHER_CONDITION';
        return event.roads.flatMap((affected, index): DrivingBulletin[] => {
            const road = affected.name;
            const regionalPoint = pointOnLineInRegion('drivebc', road, coordinates);
            if (!regionalPoint) return [];
            const direction = normalizeDrivingDirection(affected.direction);
            const minutes = Number(affected['+delay']);
            const delay = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
            const kind = affected.state === 'ALL_LANES_CLOSED' || affected.state === 'CLOSED' ? 'closure'
                : affected.state === 'SOME_LANES_CLOSED' ? 'restriction' : delay ? 'delay' : 'condition';
            const section = [affected.from, affected.to].filter(Boolean).join(' to ');
            const description = clean([section, event.description, delay ? `Reported delay ${delay} minutes.` : undefined].filter(Boolean).join('\n'));
            return [{ id: `${event.id}-${index}`, road, direction, point: regionalPoint, line, kind, title,
                description: description || undefined, observedAt: timestamp(event.updated), ...window,
                advisory: (!direction || (!window && !(observation && kind === 'condition' && !event.schedule))) ? true : undefined,
                source: agencyLink(event.url, 'api.open511.gov.bc.ca', source.drivebc) }];
        });
    });
}

const bcCamera = z.object({
    elevation: z.number().nullish(),
    id: z.number().int().positive(), name: z.string(), highway: z.string(), highway_display: z.string().nullish(),
    orientation: z.string().nullish(),
    location: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    links: z.object({ imageDisplay: z.string().optional() }).optional(), last_update_modified: z.string().nullish(),
    marked_stale: z.boolean().optional(), marked_delayed: z.boolean().optional(), https_cam: z.boolean().optional(),
    credit: z.string().nullish(), is_on: z.boolean(), should_appear: z.boolean(),
});

// DriveBC also uses its credit field for transmission notices. Recognize only
// these exact notices. Separate flags indicate an actual stale or delayed frame.
const remoteNotices = new Set(['solar power', 'solar power and satellite communications', 'satellite for communications']
    .map(link => `This camera is located in a remote area and relies on ${link}. As a result, transmission delays may occur. Thank you for your understanding.`));

export function driveBcCameras(input: unknown): DrivingCamera[] {
    return z.array(z.unknown()).parse(input).flatMap(row => {
        const parsed = bcCamera.safeParse(row);
        if (!parsed.success) return [];
        const camera = parsed.data;
        const location = camera.location.coordinates;
        const road = camera.highway === '0' ? camera.highway_display?.trim() : `BC ${camera.highway}`;
        if (!road || !camera.is_on || !camera.should_appear || !inCameraRegion('drivebc', road, location)) return [];
        const credit = camera.credit?.trim();
        const remote = remoteNotices.has(credit ?? '');
        const view = credit?.includes('Views may switch') ? undefined : cameraDirection(camera.orientation);
        const imageUpdatedAt = timestamp(camera.last_update_modified);
        const path = camera.links?.imageDisplay;
        const url = path && `https://www.drivebc.ca${path}`;
        const image = camera.marked_stale === false && camera.marked_delayed === false && camera.https_cam
            && (!credit || remote) && imageUpdatedAt && url && isDriveBcImageUrl(String(camera.id), url) ? url : undefined;
        const agency = 'DriveBC, Province of British Columbia';
        return [{ id: String(camera.id), name: clean(camera.name), road, point: location, view,
            elevationFt: camera.elevation && camera.elevation > 0 && camera.elevation < 4500 ? Math.round(camera.elevation / 0.3048) : undefined,
            source: `https://www.drivebc.ca/cameras/${camera.id}`, image, imageUpdatedAt,
            credit: remote ? agency + ' · Remote camera, updates may be delayed' : credit || agency }];
    });
}

const caltransLocation = z.object({
    route: z.string(), routeSuffix: z.string().optional(), locationName: z.string(), direction: z.string(),
    longitude: z.string(), latitude: z.string(),
});
const caltransRecord = z.object({ index: idValue, location: caltransLocation, inService: z.string() });
const chainRecord = caltransRecord.extend({
    statusData: z.object({ statusTimestamp: z.object({ statusDate: z.string(), statusTime: z.string() }),
        status: z.string(), statusDescription: z.string() }),
});
const caRows = z.object({ data: z.array(z.unknown()) });

export function caltransChains(input: unknown): DrivingBulletin[] {
    const { data } = z.object({ data: z.array(z.object({ cc: chainRecord })) }).parse(input);
    return data.flatMap(({ cc: { index, location, statusData, inService } }): DrivingBulletin[] => {
        if (inService !== 'true') return [];
        const { status, statusDescription, statusTimestamp: { statusDate, statusTime } } = statusData;
        const coordinates = point([Number(location.longitude || NaN), Number(location.latitude || NaN)]);
        const road = `${location.route}${location.routeSuffix ?? ''}`;
        if (!coordinates || !inRegion('caltrans', road, coordinates) || !/^R-[0-3]$/.test(status)) return [];
        return [{ id: `chains-${index}`, title: `${clean(location.locationName)} (${status})`, road, point: coordinates,
            kind: 'condition', direction: normalizeDrivingDirection(location.direction), description: clean(statusDescription) || undefined,
            observedAt: drivingLocalTime(`${statusDate}T${statusTime}`, 'America/Los_Angeles'), source: source.caltrans }];
    });
}

// These public stills repeatedly returned HTTP 500 on December 19, 2026.
// Retain the map location and agency link. A replacement URL can work immediately.
const unavailableCaltransImages = new Set([
    'https://cwwp2.dot.ca.gov/data/d1/cctv/image/us101eureka4thhlookingnorthcxxx/us101eureka4thhlookingnorthcxxx.jpg',
    'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy99ateeatonrd1/hwy99ateeatonrd1.jpg',
    'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy99ateeatonrd2/hwy99ateeatonrd2.jpg',
    'https://cwwp2.dot.ca.gov/data/d8/cctv/image/sr60496wowlcparkway/sr60496wowlcparkway.jpg',
]);

export function caltransCameras(input: unknown, district = 3): DrivingCamera[] {
    return caRows.parse(input).data.flatMap(row => {
        const parsed = z.object({ cctv: caltransRecord.extend({
            imageData: z.object({ imageDescription: z.string().optional(),
                static: z.object({ currentImageURL: z.string().optional() }).optional() }).optional(),
        }) }).safeParse(row);
        if (!parsed.success || parsed.data.cctv.inService !== 'true') return [];
        const { index, location, imageData } = parsed.data.cctv;
        const coordinates = point([Number(location.longitude || NaN), Number(location.latitude || NaN)]);
        const road = `${location.route}${location.routeSuffix ?? ''}`;
        // Some lens labels end with a station ID, e.g. "Looking East (C020)".
        // The separate location.direction describes traffic, even for cameras facing across the road.
        const view = describedView(imageData?.imageDescription)
            ?? cameraDirection(/\b(?:looking|facing) ([a-z. -]+?)\)?(?: \(C[\dX]*\))?$/i.exec(location.locationName)?.[1]);
        const id = district === 3 ? String(index) : `d${district}-${index}`;
        const image = agencyLink(imageData?.static?.currentImageURL, 'cwwp2.dot.ca.gov', source.caltrans);
        return coordinates && inCameraRegion('caltrans', road, coordinates) ? [{ id, point: coordinates, road, view,
            name: clean(location.locationName), source: unavailableCaltransImages.has(image) ? source.caltrans : image }] : [];
    });
}

function unixSeconds(value: number | null | undefined) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 32_503_680_000
        ? new Date(value * 1000).toISOString() : undefined;
}

function readMilepost(value: string | null | undefined) {
    const match = /^(?:MP\s+)?(\d+(?:\.\d+)?)$/i.exec(value?.trim() ?? '');
    return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : undefined;
}

function udotLine(encoded: string) {
    // Google encodes latitude and longitude deltas in five-bit groups.
    let cursor = 0;
    function delta() {
        let value = 0;
        for (let shift = 0; shift <= 25 && cursor < encoded.length; shift += 5) {
            const group = encoded.charCodeAt(cursor++) - 63;
            if (group < 0 || group > 63) break;
            value += (group & 31) * 2 ** shift;
            if (group < 32) return value % 2 ? -(value + 1) / 2 : value / 2;
        }
        throw Error('Invalid UDOT road geometry');
    }
    const coordinates: DrivingPoint[] = [];
    let lat = 0;
    let lon = 0;
    while (cursor < encoded.length && coordinates.length < 2_000) {
        lat += delta();
        lon += delta();
        coordinates.push([lon / 100_000, lat / 100_000]);
    }
    if (cursor < encoded.length) throw Error('UDOT road geometry exceeds the point limit');
    return drivingLine.parse(coordinates);
}

const udotEvent = z.object({
    ID: idValue, RoadwayName: z.string(), DirectionOfTravel: z.string().nullish(), Description: z.string(),
    Name: z.string().nullish(), Latitude: z.number(), Longitude: z.number(), StartDate: z.number().nullish(),
    PlannedEndDate: z.number().nullish(), LastUpdated: z.number().nullish(), Reported: z.number().nullish(),
    IsFullClosure: z.boolean(), Recurrence: z.string().nullish(), RecurrenceSchedules: z.string().nullish(),
    MPStart: z.string().nullish(), MPEnd: z.string().nullish(), EncodedPolyline: z.string().nullish(),
    NumberOfAffectedLanes: z.number().nullish(),
});
export function udotEvents(input: unknown): DrivingBulletin[] {
    return z.array(udotEvent).parse(input).flatMap((event): DrivingBulletin[] => {
        const road = event.RoadwayName;
        if (!roads.udot?.includes(normalizeDrivingRoad(road))) return [];
        const coordinates = drivingPoint.parse([event.Longitude, event.Latitude]);
        const line = event.EncodedPolyline ? udotLine(event.EncodedPolyline) : undefined;
        const location = pointOnLineInRegion('udot', road, line ?? [coordinates]);
        if (!location) return [];
        const description = clean(event.Description);
        const direction = normalizeDrivingDirection(event.DirectionOfTravel ?? undefined);
        const startsAt = unixSeconds(event.StartDate);
        const endsAt = unixSeconds(event.PlannedEndDate);
        const recurrence = Boolean(event.Recurrence?.trim() || event.RecurrenceSchedules?.trim());
        const start = readMilepost(event.MPStart);
        const end = readMilepost(event.MPEnd);
        const mileposts: [number, number] | undefined = start !== undefined && end !== undefined ? [start, end] : undefined;
        const kind = event.IsFullClosure ? 'closure' : (event.NumberOfAffectedLanes ?? 0) > 0 ? 'restriction' : 'condition';
        return [{ id: String(event.ID), road, point: location, line, direction, startsAt, endsAt, mileposts, kind,
            title: clean(event.Name ?? '') || `${road} traffic report`, description: description || undefined,
            advisory: (!direction || !startsAt || recurrence || (endsAt && endsAt <= startsAt)) ? true : undefined,
            observedAt: unixSeconds(event.LastUpdated) ?? unixSeconds(event.Reported), source: source.udot }];
    });
}

const agencyFlag = z.enum(['true', 'false']);
const caClosure = z.object({
    index: idValue,
    location: z.object({
        travelFlowDirection: z.string(),
        begin: z.object({
            beginRoute: z.string(), beginRouteSuffix: z.string().optional(), beginMilepost: z.string(),
            beginLocationName: z.string(), beginLongitude: z.string(), beginLatitude: z.string(),
        }),
        end: z.object({
            endRoute: z.string(), endRouteSuffix: z.string().optional(), endMilepost: z.string(), endLocationName: z.string(),
            endLongitude: z.string().optional(), endLatitude: z.string().optional(),
        }),
    }),
    closure: z.object({
        facility: z.string(), typeOfClosure: z.string(), typeOfWork: z.string(), lanesClosed: z.string(),
        durationOfClosure: z.string().optional(),
        closureTimestamp: z.object({ closureStartEpoch: z.string(), closureEndEpoch: z.string(), isClosureEndIndefinite: agencyFlag }),
        code1097: z.object({ isCode1097: agencyFlag, code1097Timestamp: z.object({ code1097Epoch: z.string() }).optional() }),
        code1098: z.object({ isCode1098: agencyFlag }), code1022: z.object({ isCode1022: agencyFlag }),
    }),
});
export function caltransClosures(input: unknown, now = Date.now()): DrivingBulletin[] {
    const { data } = z.object({ data: z.array(z.object({ lcs: caClosure })) }).parse(input);
    return data.flatMap(({ lcs: { index, location: { begin, end, travelFlowDirection }, closure } }): DrivingBulletin[] => {
        const { closureTimestamp, code1097, code1098, code1022 } = closure;
        if (code1022.isCode1022 !== 'false' || code1098.isCode1098 !== 'false') return [];
        const road = `${begin.beginRoute}${begin.beginRouteSuffix ?? ''}`;
        const sameRoad = normalizeDrivingRoad(road) === normalizeDrivingRoad(end.endRoute + (end.endRouteSuffix ?? ''));
        const beginPoint = point([Number(begin.beginLongitude || NaN), Number(begin.beginLatitude || NaN)]);
        const endPoint = sameRoad && point([Number(end.endLongitude || NaN), Number(end.endLatitude || NaN)]);
        const coordinates = [beginPoint, endPoint].find(point => point && inRegion('caltrans', road, point));
        if (!coordinates) return [];
        const direction = normalizeDrivingDirection(travelFlowDirection);
        const started = code1097.isCode1097 === 'true';
        const observedAt = started ? unixSeconds(Number(code1097.code1097Timestamp?.code1097Epoch)) : undefined;
        const scheduledStart = unixSeconds(Number(closureTimestamp.closureStartEpoch));
        const indefinite = closureTimestamp.isClosureEndIndefinite === 'true';
        const endsAt = indefinite ? undefined : unixSeconds(Number(closureTimestamp.closureEndEpoch));
        if (!started && (!scheduledStart || (endsAt && Date.parse(endsAt) <= now))) return [];
        const validSchedule = indefinite || (endsAt && scheduledStart && endsAt > scheduledStart);
        const first = readMilepost(begin.beginMilepost);
        const last = readMilepost(end.endMilepost);
        const mileposts: [number, number] | undefined = sameRoad && first !== undefined && last !== undefined ? [first, last] : undefined;
        const throughLanes = sameRoad && (closure.facility === 'Mainline' || closure.facility === 'Conventional Hwy');
        const kind = throughLanes && closure.typeOfClosure === 'Full' ? 'closure' : 'restriction';
        const description = clean([begin.beginLocationName, end.endLocationName].filter(Boolean).join(' to ')
            + `\n${closure.facility} · ${closure.typeOfWork}\nLanes affected: ${closure.lanesClosed}`);
        const unclearTime = started ? observedAt && Date.parse(observedAt) > now : !validSchedule;
        return [{
            id: `lcs-${index}`, road, point: coordinates, mileposts, direction, kind,
            title: `${road} ${closure.facility.toLowerCase()} work`,
            description, observedAt, startsAt: started ? observedAt : scheduledStart, endsAt, source: source.caltrans,
            awaitingStart: started ? undefined : true,
            advisory: (!throughLanes || !direction || closure.durationOfClosure === 'Intermittent' || unclearTime) ? true : undefined,
        }];
    });
}

const udotCamera = z.object({
    Id: idValue, Roadway: z.string(), Location: z.string(), Direction: z.string().nullish(),
    Latitude: z.number(), Longitude: z.number(),
    Views: z.array(z.object({ Id: idValue, Status: z.string(), Url: z.string(), Description: z.string().nullish() })),
});
export function udotCameras(input: unknown): DrivingCamera[] {
    return z.array(z.unknown()).parse(input).flatMap(row => {
        const parsed = udotCamera.safeParse(row);
        if (!parsed.success) return [];
        const camera = parsed.data;
        const location = point([camera.Longitude, camera.Latitude]);
        if (!location || !inCameraRegion('udot', camera.Roadway, location)) return [];
        return camera.Views.filter(view => view.Status === 'Enabled').map(view => {
            const id = `${camera.Id}-${view.Id}`;
            const sourceUrl = agencyLink(view.Url, 'www.udottraffic.utah.gov', source.udot);
            const label = clean(view.Description ?? '');
            return { id, road: camera.Roadway, point: location, name: clean(camera.Location) || camera.Roadway,
                view: describedView(label) ?? (label || undefined), source: sourceUrl,
                image: sourceUrl === cameraListImage('udot', id) ? sourceUrl : undefined };
        });
    });
}
