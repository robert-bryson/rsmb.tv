import { z } from 'zod';
import { alaskaImageTime, cameraListImage, cameraListOrigins, drivingPoint, isMdtImageUrl,
    type CameraListProvider, type DrivingCamera, type DrivingPoint } from '../../../shared/skiDriving.ts';
import { conditionsXmlRoot } from './conditions-xml.ts';
import { cameraDirection, describedView, drivingLocalTime, inCameraRegion } from './driving-parsers.ts';
import { deferredIdahoImages, idahoCameras } from './idaho-camera-views.ts';

// Public camera directories used by the agencies' /list/cameras pages.
const listSite = z.object({
    id: z.number().int().positive(), visible: z.literal(true),
    type: z.unknown().optional(), roadway: z.string(), location: z.string().trim().min(1).max(350),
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
    return label.match(/\b(?:SR|I|US|SH|NH|ME|VT|Hwy|Highway|WIS|PA|NC|RT|Route)[ -]?\d+[A-Z]?\b/i)?.[0] ?? roadway;
}

function cameraListView(provider: CameraListProvider, description?: string | null) {
    const label = description?.trim().replace(/ \((?:road|DMS)\)$/i, '');
    if (!label) return;
    if (/^(?:[NS][EW]?|[EW]|(?:north|south)(?:east|west)?|east|west)$/i.test(label)) return cameraDirection(label);
    // Ontario also has downward views and views spanning two directions.
    if (provider === 'ontario511') return cameraDirection(/^Looking ([a-z]+)$/i.exec(label)?.[1]);
    return describedView(label);
}

// View labels printed on the public /map/Cctv/{lens} frames, checked 2026-12-20.
// Key by site AND lens. Some paired images share a site name ending in the
// opposite compass direction. Do not derive bearings from traffic flow.
const imageHeadings: Partial<Record<CameraListProvider, Record<string, string>>> = {
    pei511: { '1-1': 'E', '2-2': 'E', '3-3': 'SE', '4-4': 'S', '5-5': 'E', '6-6': 'SW' },
    nb511: {
        '2-2': 'S', '3-3': 'E', '4-4': 'S', '5-5': 'W', '6-6': 'S', '6-7': 'N', '7-8': 'N',
        '7-9': 'S', '11-13': 'S', '12-14': 'S', '12-15': 'N', '14-17': 'W', '16-19': 'E', '19-22': 'S',
        '20-23': 'E', '23-26': 'S', '23-27': 'N', '26-30': 'E', '28-32': 'S', '29-33': 'S', '30-34': 'S',
        '30-35': 'N', '31-36': 'N', '32-37': 'S', '33-38': 'S', '34-39': 'S', '35-40': 'N', '35-41': 'S',
        '36-42': 'N', '36-43': 'S', '38-45': 'S', '39-46': 'N', '40-47': 'S', '41-48': 'W', '41-49': 'E',
        '45-53': 'N', '46-54': 'N', '47-55': 'W', '48-56': 'N', '49-57': 'E', '53-62': 'E',
    },
    ns511: {
        '1-1': 'S', '2-2': 'W', '3-3': 'N', '4-4': 'E', '5-5': 'N', '7-7': 'E', '9-9': 'S',
        '10-10': 'N', '11-11': 'N', '13-13': 'E', '14-14': 'E', '15-15': 'W', '18-18': 'N', '19-19': 'S',
        '20-20': 'W', '21-21': 'E', '23-23': 'S', '24-24': 'S', '25-25': 'E', '26-26': 'N', '27-27': 'E',
        '28-28': 'N', '29-29': 'E', '31-31': 'S', '33-33': 'W', '34-34': 'W', '35-35': 'W', '39-39': 'N',
        '40-40': 'E', '41-41': 'S', '43-43': 'S', '44-44': 'N', '45-45': 'W', '46-46': 'E', '47-47': 'W',
        '49-49': 'W', '50-50': 'W', '51-51': 'N', '52-52': 'N', '53-53': 'E', '57-57': 'S',
    },
    sk511: {
        '1-1': 'E', '2-2': 'S', '3-3': 'W', '5-5': 'W', '6-6': 'S', '7-7': 'NW', '8-8': 'S',
        '10-10': 'W', '12-13': 'E', '13-14': 'E', '15-16': 'E', '16-17': 'NW', '17-18': 'N', '19-21': 'NW',
        '20-22': 'S', '21-23': 'W', '24-27': 'S', '27-30': 'SW', '29-33': 'E', '30-34': 'N', '31-35': 'W',
        '32-36': 'N', '33-37': 'NE', '36-40': 'W', '39-43': 'S', '40-44': 'S', '42-48': 'E', '43-49': 'NW',
        '44-50': 'SE', '46-53': 'W', '47-54': 'S', '48-55': 'N', '49-56': 'NE', '50-57': 'S', '52-60': 'S',
        '53-61': 'N', '54-62': 'E', '55-63': 'W', '56-64': 'E', '57-65': 'W',
    },
};

// Keep agency links for failed requests, blank frames and outage notices.
// Recheck these individual images when the agencies update them.
const unavailableImages: Partial<Record<CameraListProvider, Set<string>>> = {
    ak511: new Set(['119-452', '123-456', '140-473']),
    ontario511: new Set(['163-474', '656-1191']),
    ctroads: new Set(['378-378', '546-546', '601-601', '611-611', '616-616']),
    nb511: new Set(['1-1']),
    ns511: new Set(['6-6', '16-16', '36-36', '55-55']),
    nl511: new Set(['2-2']),
};

export function cameraListEntries(provider: CameraListProvider, rows: unknown[]): DrivingCamera[] {
    const origin = cameraListOrigins[provider];
    return rows.flatMap<DrivingCamera>(row => {
        const site = listSite.safeParse(row);
        if (!site.success) return [];
        const { id: station, location: name, roadway, images, latLng } = site.data;
        const wkt = /^POINT \((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)$/.exec(latLng.geography.wellKnownText);
        if (!wkt || /\boffline\b/i.test(name)) return [];
        const point: DrivingPoint = [Number(wkt[1]), Number(wkt[2])];
        // The existing Alaska weather collector supplies the RWIS lenses with capture times.
        if (provider === 'ak511' && (site.data.type === 'RWIS' || /\bDMS\b/i.test(name))) return [];
        const road = cameraRoad(roadway, name);
        if (!inCameraRegion(provider, road, point)) return [];
        return images.flatMap<DrivingCamera>(value => {
            const parsed = listImage.safeParse(value);
            if (!parsed.success || parsed.data.cameraSiteId !== station) return [];
            const lens = parsed.data;
            // These three agencies publish a public /map/Cctv/ still alongside restricted video.
            if (lens.isVideoAuthRequired && provider !== 'drivenc' && provider !== '511pa' && provider !== 'ctroads') return [];
            // Newfoundland includes two electronic wind signs in the camera directory.
            if (provider === 'nl511' && /\bDMS\b/.test(name)) return [];
            const id = station + '-' + lens.id;
            if (provider === 'itd' && (deferredIdahoImages.has(id) || /\boffline\b/i.test(lens.description ?? ''))) return [];
            const image = cameraListImage(provider, id);
            if (!image || image !== origin + lens.imageUrl) return [];
            // The station direction describes a road or carriageway. Only the
            // individual view label can supply the camera's heading.
            const reviewed = provider === 'itd' ? idahoCameras[station] : undefined;
            const view = cameraListView(provider, lens.description) ?? reviewed?.views[lens.id]
                ?? cameraDirection(imageHeadings[provider]?.[id]);
            const unavailable = unavailableImages[provider]?.has(id);
            const label = lens.description?.trim();
            const detail = provider === 'ak511' && label && !/^n\/a$/i.test(label) && label !== name && !view;
            return [{ id, road, name: detail ? name + ' · ' + label : name, point, view, image: unavailable ? undefined : image,
                elevationFt: reviewed?.elevationFt, source: origin + (provider === 'ctroads' ? '/cctv' : '/list/cameras') }];
        });
    });
}

// The public directory caps each page at 100 sites. Limit the larger
// directories to relevant highway searches, and bound the total page count.
// Nevada fits within the cap. Reading its full list covers both I80 and I-80
// (and the other route variants) with fewer requests than separate searches.
const searches: Partial<Record<CameraListProvider, string[]>> = {
    drivenc: ['NC-105', 'US-321', 'US-421', 'I-40', 'I-26', 'US-74', 'I-77', 'I-85', 'I-485', 'US-52'],
    udot: ['SR-190', 'SR-210', 'SR-158', 'SR-39', 'SR-224', 'Parleys', 'I-80', 'US-189', 'US-40', 'SR-92',
        'US-89', 'SR-167', 'SR-248', 'SR-143', 'SR-14 ', 'I-15', 'I-215', 'I-84', 'US-6', 'SR-201', 'SR-65',
        'US-191', 'I-70', 'SR-9'],
    '511pa': ['I-80', 'I-81', 'I-380', 'I-99', 'US 22', 'US 219', 'I-76', 'PA 33', 'US 209', 'US 220', 'PA 31',
        'I-476', 'I-78', 'I-376', 'I-79', 'I-90', 'I-83', 'US 30', 'I-95', 'I-276', 'US 202', 'US 422', 'PA 309', 'US 222'],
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
