import { z } from 'zod';
import { alaskaImageTime, cameraListImage, cameraListOrigins, drivingPoint, isMdtImageUrl,
    type CameraListProvider, type DrivingCamera, type DrivingPoint } from '../../../shared/skiDriving.ts';
import { conditionsXmlRoot } from './conditions-xml.ts';
import { cameraDirection, describedView, drivingLocalTime, inCameraRegion } from './driving-parsers.ts';
import { idahoCameras } from './idaho-camera-views.ts';

// Public camera directories used by the agencies' /list/cameras pages.
const listSite = z.object({
    id: z.number().int().positive(), visible: z.literal(true),
    roadway: z.string(), location: z.string().trim().min(1).max(350),
    latLng: z.object({ geography: z.object({ coordinateSystemId: z.literal(4326), wellKnownText: z.string() }) }),
    images: z.array(z.unknown()),
});
const listImage = z.object({
    id: z.number().int().positive(), cameraSiteId: z.number().int().positive(),
    imageUrl: z.string(), description: z.string().nullish(), disabled: z.literal(false), blocked: z.literal(false),
    isVideoAuthRequired: z.boolean(),
});
const listPage = z.object({ recordsFiltered: z.number().int().min(0).max(1000), data: z.array(z.unknown()).max(100) });

function cameraRoad(roadway: string, location: string) {
    // NV includes the station name with the route. Some Utah sites only
    // name the highway in their location, e.g. Silver Fork on SR-190.
    const label = roadway === 'Unknown' ? location : roadway;
    return label.match(/\b(?:SR|I|US|SH|NH|ME|VT|Hwy|Highway|WIS|PA|NC)[ -]?\d+[A-Z]?\b/i)?.[0] ?? roadway;
}

function cameraListView(provider: CameraListProvider, description?: string | null) {
    const label = description?.trim().replace(/ \((?:road|DMS)\)$/i, '');
    if (!label) return;
    if (/^(?:[NS][EW]?|[EW]|(?:north|south)(?:east|west)?|east|west)$/i.test(label)) return cameraDirection(label);
    // Ontario also has downward views and views spanning two directions.
    if (provider === 'ontario511') return cameraDirection(/^Looking ([a-z]+)$/i.exec(label)?.[1]);
    return describedView(label);
}

export function cameraListEntries(provider: CameraListProvider, rows: unknown[]): DrivingCamera[] {
    const origin = cameraListOrigins[provider];
    return rows.flatMap<DrivingCamera>(row => {
        const site = listSite.safeParse(row);
        if (!site.success) return [];
        const { id: station, location: name, roadway, images, latLng } = site.data;
        const wkt = /^POINT \((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)$/.exec(latLng.geography.wellKnownText);
        if (!wkt || /\boffline\b/i.test(name)) return [];
        const point: DrivingPoint = [Number(wkt[1]), Number(wkt[2])];
        const road = cameraRoad(roadway, name);
        if (!inCameraRegion(provider, road, point)) return [];
        return images.flatMap<DrivingCamera>(value => {
            const parsed = listImage.safeParse(value);
            if (!parsed.success || parsed.data.cameraSiteId !== station) return [];
            const lens = parsed.data;
            // DriveNC lists a public JPEG separately from its sign-in-only
            // video. Only accept the station's canonical /map/Cctv/ still.
            if (lens.isVideoAuthRequired && provider !== 'drivenc') return [];
            const id = station + '-' + lens.id;
            const image = cameraListImage(provider, id);
            if (!image || image !== origin + lens.imageUrl) return [];
            // The station direction describes a road or carriageway. Only the
            // individual view label can supply the camera's heading.
            const reviewed = provider === 'itd' ? idahoCameras[station] : undefined;
            const view = cameraListView(provider, lens.description) ?? reviewed?.views[lens.id];
            return [{ id, road, name, point, view, image, elevationFt: reviewed?.elevationFt, source: origin + '/list/cameras' }];
        });
    });
}

// The public directory caps each page at 100 sites. Limit the larger
// directories to relevant highway searches, and bound the total page count.
const searches: Partial<Record<CameraListProvider, string[]>> = {
    drivenc: ['NC-105', 'US-321', 'US-421', 'I-40', 'I-26', 'US-74'],
    udot: ['SR-190', 'SR-210', 'SR-158', 'SR-39', 'SR-224', 'Parleys', 'I-80', 'US-189', 'US-40', 'SR-92',
        'US-89', 'SR-167', 'SR-248', 'SR-143', 'SR-14 '],
    nvroads: ['SR431', 'SR-431', 'SR28', 'US50', 'SR207'],
    '511pa': ['I-80', 'I-81', 'I-380', 'I-99', 'US 22', 'US 219', 'I-76', 'PA 33', 'US 209', 'US 220', 'PA 31'],
};

export async function collectCameraList(provider: CameraListProvider, json: (url: URL) => Promise<unknown>) {
    const entries: DrivingCamera[] = [];
    for (const value of searches[provider] ?? ['']) {
        for (let start = 0; start < 1000; start += 100) {
            const url = new URL('/List/GetData/Cameras', cameraListOrigins[provider]);
            url.searchParams.set('query', JSON.stringify({ columns: [], order: [], start, length: 100, search: { value } }));
            url.searchParams.set('lang', 'en');
            const page = listPage.parse(await json(url));
            entries.push(...cameraListEntries(provider, page.data));
            if (start + page.data.length >= page.recordsFiltered) break;
            if (page.data.length !== 100) throw Error('Incomplete 511 camera page');
        }
    }
    if (!entries.length) throw Error('No 511 cameras found on mountain approaches');
    return entries;
}

const alaskaStation = z.object({
    geometry: z.object({ type: z.literal('Point'), coordinates: drivingPoint }),
    properties: z.object({
        isDotCamera: z.literal(true), rpuid: z.number().int(), description: z.string(), siteNotice: z.string().nullish(),
        cameras: z.record(z.string(), z.unknown()),
    }),
});
const alaskaView = z.object({
    viewName: z.string(), viewNumber: z.number().int(),
    latestImage: z.object({ rpuid: z.number().int(), viewNumber: z.number().int(), downloadUrl: z.string() }),
});

export function alaskaCameras(input: unknown) {
    const entries = z.array(z.unknown()).parse(input).flatMap<DrivingCamera>(feature => {
        const station = alaskaStation.safeParse(feature);
        if (!station.success) return [];
        const { properties: site, geometry: { coordinates: point } } = station.data;
        if (/camera.*unavailable/i.test(site.siteNotice ?? '')) return [];
        const road = /^(?:(?:Seward|Glenn|Steese|Parks|Richardson|Sterling|North Douglas) Highway|Hatcher Pass Road|Goldstream Road|Egan Drive)\b/i.exec(site.description)?.[0];
        if (!road) return [];
        const location = site.description.replace(/\s*\(#\d+\)$/, '');
        return Object.values(site.cameras).flatMap<DrivingCamera>(item => {
            const parsed = alaskaView.safeParse(item);
            if (!parsed.success) return [];
            const { viewNumber, viewName, latestImage } = parsed.data;
            if (latestImage.rpuid !== site.rpuid || latestImage.viewNumber !== viewNumber) return [];
            const id = site.rpuid + '-' + viewNumber;
            const image = latestImage.downloadUrl;
            const imageUpdatedAt = alaskaImageTime(id, image);
            if (!imageUpdatedAt) return [];
            // A northbound lane can be seen from either end. Use explicit
            // viewing directions, and keep labels such as snow stake or zoom.
            const label = viewName.startsWith(road + ' - ') ? viewName.slice(road.length + 3) : viewName;
            const view = cameraDirection(/\b((?:North|South)(?:east|west)?|East|West) (?:Curve )?View\b/i.exec(label)?.[1]);
            return [{ id, road, point, image, imageUpdatedAt, view, name: location + ' · ' + label,
                source: 'https://roadweather.alaska.gov/' }];
        });
    });
    if (!entries.length) throw Error('No Alaska road weather images');
    return entries;
}

export function montanaCameras(xml: string, gallery: string) {
    const sites = new Map<string, DrivingPoint>();
    const root = conditionsXmlRoot(xml, 'Montana DOT');
    if (root?.nodeName !== 'markers') throw Error('Missing Montana DOT camera map');
    for (const site of Array.from(root.getElementsByTagName('marker'))) {
        const id = site.getAttribute('id');
        if (!id || site.getAttribute('icontype') !== 'camera') continue;
        const point = drivingPoint.safeParse([Number(site.getAttribute('lng')), Number(site.getAttribute('lat'))]);
        if (point.success && point.data[0] >= -116.1 && point.data[0] <= -108.2 && point.data[1] >= 44.3 && point.data[1] <= 49) {
            sites.set(id, point.data);
        }
    }
    const entries: DrivingCamera[] = [];
    for (const card of gallery.split('<!-- camera images -->').slice(1)) {
        const name = /<h1 class="modal-title">([^<]+)<\/h1>/.exec(card)?.[1]?.trim();
        const road = /<div class="small">((?:I|MT|US|S)-\d+)\b/.exec(card)?.[1];
        if (!name || !road) continue;
        // The full-size slides carry a position ID distinct from the station
        // number. Join the station and lens from the dated filename to the map.
        for (const tag of card.matchAll(/<img\b[^>]*\bdata-positionId="\d{6}"[^>]*>/g)) {
            const image = /\bsrc="([^"]+)"/.exec(tag[0])?.[1];
            const lens = image?.match(/-(\d{6}-\d{2})-\d{1,2}-\d{1,2}-\d{4}-/)?.[1];
            if (!image || !lens || !isMdtImageUrl(lens, image)) continue;
            const station = lens.slice(0, 6);
            const point = sites.get(station);
            const info = /\balt="([^"]+?) Elev (\d+) - (\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}) (AM|PM)"/.exec(tag[0]);
            if (!point || !info) continue;
            const [, label, height, month, day, year, hours, minutes, half] = info;
            if (Number(hours) < 1 || Number(hours) > 12) continue;
            const hour = Number(hours) % 12 + (half === 'PM' ? 12 : 0);
            const imageUpdatedAt = drivingLocalTime(year + '-' + month + '-' + day + 'T' + String(hour).padStart(2, '0') + ':' + minutes, 'America/Denver');
            const elevationFt = Number(height);
            if (!imageUpdatedAt || !elevationFt || elevationFt > 15000) continue;
            const view = /^(?:north|south|east|west|northeast|northwest|southeast|southwest)(?: horizon)?$/i.test(label)
                ? cameraDirection(label.split(' ')[0]) : label;
            entries.push({ id: lens, road, name, point, image, imageUpdatedAt, elevationFt, view,
                source: 'https://app.mdt.mt.gov/atms/public/rwis/' + station });
        }
    }
    if (!entries.length) throw Error('No matching Montana DOT cameras');
    return entries;
}
