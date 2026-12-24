import { z } from 'zod';
import { rusutsuFrame, rusutsuLenses } from './skiRusutsuCamera.ts';
import { sugarBowlFrame } from './skiSugarBowlCamera.ts';
import { sunPeaksFrame } from './skiSunPeaksCamera.ts';
import { skapingFrame } from './skiSkapingCameras.ts';
import { httpsUrl, isoTime, skiCoordinates } from '../src/features/ski-status/schemas.ts';

export const drivingProviders = ['wsdot', 'drivebc', 'udot', 'tripcheck', 'caltrans', 'cotrip',
    'itd', 'nvroads', 'alberta511', 'az511', 'newengland511', 'mdt',
    'ontario511', '511wi', '511pa', '511ny', '511mn', 'alaska', 'wydot', 'manitoba511', 'sd511', 'drivenc', 'midrive', 'nmroads',
    'fintraffic', 'mobilitat', 'ctroads', 'nb511', 'ns511', 'nl511', 'sk511', 'yukon511', 'mass511', 'ia511', 'ne511', 'vdot',
    'in511', 'kandrive', 'ak511', 'pei511', 'nddot', 'goky', 'trafficScotland', 'snowgate', 'tirol'] as const;
export const drivingProvider = z.enum(drivingProviders);
export type DrivingProvider = z.infer<typeof drivingProvider>;

export const drivingProviderNames: Record<DrivingProvider, string> = {
    wsdot: 'WSDOT', drivebc: 'DriveBC', udot: 'UDOT', tripcheck: 'ODOT TripCheck', caltrans: 'Caltrans', cotrip: 'CDOT COtrip',
    itd: 'Idaho 511', nvroads: 'Nevada 511', alberta511: '511 Alberta', az511: 'AZ 511', newengland511: 'New England 511', mdt: 'Montana DOT',
    ontario511: 'Ontario 511', '511wi': '511 Wisconsin', '511pa': '511PA', '511ny': '511NY', '511mn': 'Minnesota 511', alaska: 'Alaska DOT&PF',
    wydot: 'WYDOT', manitoba511: 'Manitoba 511', sd511: 'SD511', drivenc: 'DriveNC', midrive: 'MDOT Mi Drive',
    ctroads: 'CTroads', nb511: 'New Brunswick 511', ns511: '511 Nova Scotia',
    yukon511: '511 Yukon', mass511: 'Mass511', ia511: 'Iowa 511', ne511: 'Nebraska 511', vdot: 'Virginia 511',
    nddot: 'ND Roads', goky: 'GoKY', trafficScotland: 'Traffic Scotland', snowgate: 'Snowgate Cameras', tirol: 'Land Tirol',
    in511: 'INDOT TrafficWise', kandrive: 'KanDrive', ak511: 'Alaska 511', pei511: 'PEI 511',
    nl511: '511 Newfoundland and Labrador', sk511: 'Saskatchewan Highway Hotline',
    nmroads: 'NMRoads', fintraffic: 'Fintraffic', mobilitat: 'Mobilitat Andorra',
};
export const drivingDirectory = '.cache/ski-driving';
export const drivingPrefix = 'ski-status/driving/';
export const drivingRefreshMs = 5 * 60_000;
export const drivingStaleMs = 15 * 60_000;
export function drivingCameraRefreshMs(provider: DrivingProvider) {
    if (provider === 'cotrip' || provider === 'mdt' || provider === 'alaska'
        || provider === 'nmroads' || provider === 'fintraffic' || provider === '511mn') return 15 * 60_000;
    return (provider === 'drivebc' ? 30 : 6 * 60) * 60_000;
}
export const drivingManifestLimit = 32 * 1024;
export const drivingSnapshotLimit = 1024 * 1024;

const id = z.string().min(1).max(200);
const text = z.string().trim().min(1).max(6_000);
const mileposts = z.tuple([z.number().nonnegative(), z.number().nonnegative()]);
export const drivingDirection = z.enum(['north', 'south', 'east', 'west', 'both']);
export type DrivingDirection = z.infer<typeof drivingDirection>;
export const drivingPoint = skiCoordinates;
export type DrivingPoint = z.infer<typeof drivingPoint>;
export const drivingLine = z.array(drivingPoint).min(2).max(2_000);

export const drivingSegment = z.strictObject({
    road: text, direction: drivingDirection.optional(), mileposts: mileposts.optional(),
    line: drivingLine.optional(),
}).refine(segment => segment.line || segment.mileposts, 'A road segment needs geometry or mileposts');
export type DrivingSegment = z.infer<typeof drivingSegment>;

export const drivingBulletin = z.strictObject({
    id, road: text, direction: drivingDirection.optional(), mileposts: mileposts.optional(),
    point: drivingPoint, line: drivingLine.optional(),
    kind: z.enum(['closure', 'restriction', 'delay', 'condition']),
    title: text, description: text.optional(), source: httpsUrl,
    observedAt: isoTime.optional(), startsAt: isoTime.optional(), endsAt: isoTime.optional(),
    advisory: z.literal(true).optional(),
    awaitingStart: z.literal(true).optional(),
});
export type DrivingBulletin = z.infer<typeof drivingBulletin>;

export const drivingCamera = z.strictObject({
    id, name: text, road: text, view: text.optional(), point: drivingPoint, source: httpsUrl,
    image: httpsUrl.optional(), imageUpdatedAt: isoTime.optional(), credit: text.optional(),
    elevationFt: z.number().positive().max(15000).optional(),
});
export type DrivingCamera = z.infer<typeof drivingCamera>;

export function isDriveBcImageUrl(id: string, url: string) {
    const match = /^https:\/\/www\.drivebc\.ca\/images\/([1-9]\d*)\.jpg(?:\?t=\d+)?$/.exec(url);
    return match !== null && match[0] === url && match[1] === id;
}

// Restrict both collection and display to the agencies' public still images.
export const cameraListOrigins = {
    itd: 'https://511.idaho.gov',
    nvroads: 'https://www.nvroads.com',
    udot: 'https://www.udottraffic.utah.gov',
    alberta511: 'https://511.alberta.ca',
    az511: 'https://www.az511.gov',
    newengland511: 'https://newengland511.org',
    ontario511: 'https://511on.ca',
    manitoba511: 'https://www.manitoba511.ca',
    ctroads: 'https://ctroads.org',
    nb511: 'https://511.gnb.ca',
    ns511: 'https://511.novascotia.ca',
    nl511: 'https://511nl.ca',
    yukon511: 'https://511yukon.ca',
    ak511: 'https://511.alaska.gov',
    pei511: 'https://511.gov.pe.ca',
    sk511: 'https://hotline.gov.sk.ca',
    drivenc: 'https://www.drivenc.gov',
    '511wi': 'https://511wi.gov',
    '511pa': 'https://www.511pa.com',
} as const;
export type CameraListProvider = keyof typeof cameraListOrigins;

export function cameraListImage(provider: DrivingProvider, id: string) {
    if (!Object.hasOwn(cameraListOrigins, provider)) return;
    const lens = /^\d+-(\d+)$/.exec(id)?.[1];
    if (lens) return cameraListOrigins[provider as CameraListProvider] + '/map/Cctv/' + lens;
}

export const publicCameraRoots = {
    '511ny': 'https://public.carsprogram.org/cameras/NYSDOT/',
    '511mn': 'https://public.carsprogram.org/cameras/MN/',
    sd511: 'https://sd.cdn.iteris-atis.com/camera_images/',
};

export function publicCameraImage(provider: DrivingProvider, id: string) {
    if (provider === 'sd511') {
        const lens = /^(CSD[A-Z0-9]{3})-(\d+)$/.exec(id);
        if (lens) return publicCameraRoots.sd511 + lens[1] + '/' + lens[2] + '/latest.jpg';
        return;
    }
    if (provider !== '511ny' && provider !== '511mn') return;
    const file = /^\d+-([\w-]+(?:\.flv\.png)?)$/.exec(id)?.[1];
    if (file) return publicCameraRoots[provider] + file;
}

export const roadMapImageRoots = {
    mass511: 'https://public.carsprogram.org/cameras/MA/',
    iaMetro: 'https://atmsqf.iowadot.gov/SNAPSHOTS/PUBLIC/',
    iaRwis: 'https://atmsqf.iowadot.gov/snapshots/public/',
    iaRural: 'https://atmsqf.iowadot.gov/snapshots/Public/',
    ne511: 'https://dot511.nebraska.gov/images/',
    ne511Alternate: 'https://public.carsprogram.org/cameras/NE/Snapshots/',
    vdot: 'https://snapshot.vdotcameras.com/thumbs/',
    nddot: 'https://www.dot.nd.gov/travel-info/cameras/',
    trimarc: 'https://www.trimarc.org/images/milestone/',
    lexington: 'https://6855e4345af72.streamlock.net:1935/thumbnail',
    in511: 'https://public.carsprogram.org/cameras/IN/',
    kandrive: 'https://kscam.carsprogram.org/',
    kcScout: 'https://www.kcscout.net/TransSuite.VCS.CameraSnapshots/',
};

// Match the same public image paths in both the collector and the map.
// Reject directory URLs, arbitrary query strings and player or video links.
export function isRoadMapImage(provider: DrivingProvider, url: string) {
    const roots = roadMapImageRoots;
    const matches = (root: string, path: RegExp) => url.startsWith(root) && path.test(url.slice(root.length));
    switch (provider) {
        case 'nddot': return matches(roots.nddot, /^[\w@-]+(?:\.[\w@-]+)?\.jpg$/i);
        case 'goky': return matches(roots.trimarc, /^CCTV_[\w&-]+\.jpg$/)
            || matches(roots.lexington, /^\?application=lexington-live&streamname=lex-cam-\d{3}\.stream&fitmode=stretch&size=600x400$/);
        case 'in511': return matches(roots.in511, /^InDOT_\d+_[\w-]+\.flv\.png$/i);
        case 'kandrive': return matches(roots.kandrive, /^(?:snapshots\/)?[\w&-]+(?:\.[\w&-]+)?\.(?:jpe?g|png)$/i)
            || matches(roots.kcScout, /^[\w-]+\.jpg$/);
        case 'mass511': return matches(roots.mass511, /^\d+-fullJpeg\.jpg$/);
        case 'ia511': return matches(roots.iaMetro, /^(?:Metro|Rural)\/[\w-]+\.jpe?g$/)
            || matches(roots.iaRwis, /^(?:RWIS|Rural)\/[\w-]+\.jpe?g$/)
            || matches(roots.iaRural, /^(?:RestAreas|RWIS|WWD|Rural)\/[\w-]+\.jpe?g$/);
        case 'ne511': {
            const file = /^(?:vid|VID)-[\w-]+(?:\.\d[\w-]*)?\.jpg$/;
            return matches(roots.ne511, file) || matches(roots.ne511Alternate, file);
        }
        case 'vdot': return matches(roots.vdot, /^[a-zA-Z0-9_-]{5,64}\.flv\.png$/);
        default: return false;
    }
}

export const wyomingImagePath = 'https://www.wyoroad.info/web-cam/cache';
export const wyomingStationPage = 'https://www.wyoroad.info/highway/webcameras/view?site=';

export const mobilitatImages = 'https://imgs.mobilitat.ad/prod/';
export function mobilitatImage(id: string) {
    if (/^[A-Za-z0-9_]{1,64}$/.test(id)) return mobilitatImages + id + '.gif';
}

export const fintrafficImages = 'https://weathercam.digitraffic.fi/';
export function fintrafficImage(id: string) {
    if (/^C\d{7}$/.test(id)) return fintrafficImages + id + '.jpg';
}

export const newMexicoImagePath = 'https://nmroads.com/RealMapWAR/GetCameraImage';
export function newMexicoImage(id: string) {
    if (/^[a-z0-9][\w@ /-]{0,79}$/i.test(id)) return newMexicoImagePath + '?ts=0&cameraName=' + encodeURIComponent(id);
}

export const michiganImages = 'https://micamerasimages.net/';
export const michiganRwis = 'https://mdotjboss.state.mi.us/docs/drive/camfiles/rwis/';
export function isMichiganImageUrl(id: string, url: string) {
    if (!/^\d+$/.test(id)) return false;
    if (url === michiganRwis + id + '.jpg') return true;
    return url.startsWith(michiganImages)
        && /^(?:image-000705\d{3}-00-\d{2}\.jpg\?bucket=ftp|thumbs\/internet_cam_\d{3}\.flv\.jpg\?item=1)$/.test(url.slice(michiganImages.length));
}

// WYDOT supplies an opaque image reference in each station's HTML. Keep it
// intact, and only accept that one parameter on the public image endpoint.
export function isWyomingImageUrl(url: string) {
    return url.startsWith(wyomingImagePath) && /^\?ref=[A-Za-z0-9]{100,200}={0,2}$/.test(url.slice(wyomingImagePath.length));
}

export const alaskaImageRoot = 'https://dotdeswus2prodrwissto01.blob.core.windows.net/images/';

// The Alaska RWIS filename encodes the station, lens and UTC capture minute.
export function alaskaImageTime(id: string, url: string) {
    if (!url.startsWith(alaskaImageRoot)) return;
    const match = /^Vid-000351(\d{3})-00-(\d{2})-(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})\.jpg$/.exec(url.slice(alaskaImageRoot.length));
    if (!match || id !== Number(match[1]) + '-' + Number(match[2])) return;
    const stamp = match[3] + 'T' + match[4] + ':' + match[5] + ':00.000Z';
    if (Number.isFinite(Date.parse(stamp)) && new Date(stamp).toISOString() === stamp) return stamp;
}

export const mdtImageRoot = 'https://mdt.mt.gov/other/WebAppData/External/RRS/RWIS/';
export function isMdtImageUrl(id: string, url: string) {
    if (!url.startsWith(mdtImageRoot)) return false;
    // The agency omits leading zeroes in filenames, including the minute at the top of the hour.
    const match = /^[a-zA-Z][a-zA-Z0-9.-]*-(\d{6}-\d{2})-\d{1,2}-\d{1,2}-\d{4}-\d{1,2}-\d{1,2}-\d+\.jpg$/.exec(url.slice(mdtImageRoot.length));
    return match?.[1] === id;
}

export function isCotripImageUrl(url: string) {
    return /^https:\/\/cocam\.carsprogram\.org\/(?:Snapshots\/[A-Za-z0-9_-]+\.flv\.png|Cellular\/[A-Za-z0-9_-]+\.jpg)$/.test(url);
}

export function isTripCheckImageUrl(id: string, url: string) {
    const match = /^https:\/\/www\.tripcheck\.com\/roadcams\/cams\/(?:[a-zA-Z0-9_.()-]|%20|%40)+_pid(\d+)\.(?:jpg|JPG)$/.exec(url);
    return match?.[1] === id;
}

const snapshot = { version: z.literal(1), provider: drivingProvider, checkedAt: isoTime };
function uniqueEntries(entries: { id: string }[]) {
    return new Set(entries.map(entry => entry.id)).size === entries.length;
}
export const drivingReportsSchema = z.strictObject({
    ...snapshot, entries: z.array(drivingBulletin).max(1_000).refine(uniqueEntries, 'Duplicate road bulletin ID'),
});
export const drivingCamerasSchema = z.strictObject({
    ...snapshot, entries: z.array(drivingCamera).max(3_000).refine(uniqueEntries, 'Duplicate road camera ID'),
});
export type DrivingReports = z.infer<typeof drivingReportsSchema>;
export type DrivingCameras = z.infer<typeof drivingCamerasSchema>;

function drivingFeed(kind: 'reports' | 'cameras') {
    return z.strictObject({
        file: z.string().regex(new RegExp(`^${kind}-[a-f0-9]{64}\\.json$`)).optional(),
        status: z.enum(['available', 'unavailable', 'unconfigured']),
    }).refine(feed => feed.status !== 'available' || feed.file !== undefined, 'An available feed needs a snapshot file');
}
export const drivingManifestSchema = z.strictObject({
    version: z.literal(1), updatedAt: isoTime,
    rusutsuFrames: z.record(z.string().refine(id => rusutsuLenses.has(id)), z.string().regex(rusutsuFrame)).optional(),
    sugarBowlFrame: z.string().regex(sugarBowlFrame).optional(),
    sunPeaksFrame: z.string().regex(sunPeaksFrame).optional(),
    bigWhiteFrames: z.record(z.string().regex(/^[a-z0-9]+$/), z.string().regex(/^\d{1,10}$/)).optional(),
    // Retain the v1 field name for existing clients of the Skaping gallery.
    bromontFrames: z.record(z.string().regex(/^[a-z0-9-]+$/), z.string().regex(skapingFrame)).optional(),
    providers: z.partialRecord(drivingProvider, z.strictObject({ reports: drivingFeed('reports'), cameras: drivingFeed('cameras') })),
});
export type DrivingManifest = z.infer<typeof drivingManifestSchema>;

export { skiTimeZone as drivingTimeZone } from './skiTimeZone.ts';

export function normalizeDrivingRoad(value: string) {
    const road = value.trim().toUpperCase();
    const numbered = /^(INTERSTATE|I|US|SR|STATE ROUTE|STATE HIGHWAY|HIGHWAY|HWY|WA|UT|OR|BC|CA|CO)[ -]*(\d+)([A-Z]?)$/.exec(road);
    if (!numbered) return road;
    const [, prefix, number, suffix] = numbered;
    const family = prefix === 'I' || prefix === 'INTERSTATE' ? 'I' : prefix === 'US' ? 'US' : 'SR';
    return `${family} ${Number(number)}${suffix}`;
}

// Match signed routes in the camera inventories without widening bulletin matching.
export function normalizeCameraRoad(value: string) {
    return normalizeDrivingRoad(value.replace(/^(?:ID|SH|NV|MT|AZ|AB|VT|ME|NH|ON|WI|WIS|PA|NY|MN|WY|MB|SD|NC|MI|NM|M|CT|RT|NL|NB|NS|SK|MA|IA|NE|VA|IN|MO|K|ROUTE)[ -]?(?=\d)/i, 'SR '));
}

export function normalizeDrivingDirection(value: string | undefined): DrivingDirection | undefined {
    const clean = value?.trim().toLowerCase().replace(/\s*bound$/, '');
    switch (clean) {
        case 'n': case 'nb': case 'north': return 'north';
        case 's': case 'sb': case 'south': return 'south';
        case 'e': case 'eb': case 'east': return 'east';
        case 'w': case 'wb': case 'west': return 'west';
        case 'both': case 'all': case 'both directions': case 'all directions': return 'both';
    }
    if (clean && /^(?:north\s*\/\s*south|east\s*\/\s*west)$/.test(clean)) return 'both';
}

export function drivingDistanceMeters([fromLon, fromLat]: DrivingPoint, [toLon, toLat]: DrivingPoint) {
    const rad = Math.PI / 180;
    const latitude = Math.sin((toLat - fromLat) * rad / 2);
    const longitude = Math.sin((toLon - fromLon) * rad / 2);
    const x = latitude ** 2 + Math.cos(fromLat * rad) * Math.cos(toLat * rad) * longitude ** 2;
    return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, x)));
}

const roadToleranceMeters = 30;

function overlapsRoadSection(bulletin: DrivingBulletin, section: DrivingPoint[]) {
    // Project each report point onto the direction of a short, reviewed road edge.
    for (let i = 1; i < section.length; i++) {
        const [lon, lat] = section[i - 1];
        const lonScale = Math.cos(lat * Math.PI / 180) * 111_195;
        const dx = (section[i][0] - lon) * lonScale;
        const dy = (section[i][1] - lat) * 111_195;
        const length = Math.hypot(dx, dy);
        if (length === 0) continue;
        const project = (point: DrivingPoint) => {
            const x = (point[0] - lon) * lonScale;
            const y = (point[1] - lat) * 111_195;
            return { along: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
        };
        if (!bulletin.line) {
            const { along, across } = project(bulletin.point);
            if (along >= 0 && along <= length + 1e-6 && Math.abs(across) <= roadToleranceMeters) return true;
            continue;
        }
        let start = project(bulletin.line[0]);
        for (const point of bulletin.line.slice(1)) {
            const end = project(point);
            const overlapStart = Math.max(0, Math.min(start.along, end.along));
            const overlapEnd = Math.min(length, Math.max(start.along, end.along));
            const along = end.along - start.along;
            const across = end.across - start.across;
            // Require shared distance and alignment. A crossing or an endpoint at the exit is insufficient.
            if (overlapEnd - overlapStart >= 1 && Math.abs(along) >= Math.abs(across)) {
                const offsetAt = (distance: number) => start.across + (distance - start.along) * across / along;
                if (Math.max(Math.abs(offsetAt(overlapStart)), Math.abs(offsetAt(overlapEnd))) <= roadToleranceMeters) return true;
            }
            start = end;
        }
    }
    return false;
}

export function drivingBulletinMatches(bulletin: DrivingBulletin, segment: DrivingSegment) {
    if (normalizeDrivingRoad(bulletin.road) !== normalizeDrivingRoad(segment.road)) return false;
    if (bulletin.direction !== 'both' && (!bulletin.direction || bulletin.direction !== segment.direction)) return false;
    if (bulletin.mileposts && segment.mileposts) {
        return Math.min(...bulletin.mileposts) <= Math.max(...segment.mileposts)
            && Math.min(...segment.mileposts) <= Math.max(...bulletin.mileposts);
    }
    return Boolean(segment.line && overlapsRoadSection(bulletin, segment.line));
}

export function drivingBulletinState(bulletin: DrivingBulletin, feed: Pick<DrivingReports, 'provider' | 'checkedAt'>, now: number, available: boolean) {
    const age = now - Date.parse(feed.checkedAt);
    if (!available || age < 0 || age >= drivingStaleMs) return 'stale';
    // Caltrans publishes actual closure status separately from the planned end time.
    const confirmedCaltransWork = feed.provider === 'caltrans' && bulletin.kind !== 'condition' && !bulletin.awaitingStart;
    if (bulletin.advisory || (!confirmedCaltransWork && bulletin.endsAt && Date.parse(bulletin.endsAt) <= now)) return 'advisory';
    if (bulletin.startsAt && Date.parse(bulletin.startsAt) > now) return 'scheduled';
    if (bulletin.awaitingStart) return 'advisory';
    if (bulletin.kind === 'condition') {
        const observedAge = bulletin.observedAt ? now - Date.parse(bulletin.observedAt) : Infinity;
        if (observedAge < 0 || observedAge > 6 * 60 * 60_000) return 'stale';
    }
    return 'active';
}
