import {
    alaskaImageTime, fintrafficImage, mobilitatImage, cameraListImage, drivingBulletinMatches, drivingBulletinState, drivingCameraRefreshMs, drivingDistanceMeters, drivingProviders, drivingStaleMs,
    isCotripImageUrl, isDriveBcImageUrl, isMdtImageUrl, isMichiganImageUrl, isRoadMapImage, isTripCheckImageUrl, isWyomingImageUrl,
    newMexicoImage, normalizeCameraRoad, normalizeDrivingRoad, publicCameraImage,
    type DrivingBulletin, type DrivingCamera, type DrivingPoint, type DrivingProvider,
} from '../../../shared/skiDriving';
import { scotlandImage } from '../../../shared/skiTrafficScotland';
import { isTirolImage } from '../../../shared/skiTirolCameras';
import { drivingAreaProviders, drivingPassReports, drivingProviderSources, type DrivingApproach, type DrivingArrival, type DrivingPass } from '../../../shared/skiDrivingCatalog';
import { isLocalCameraHost } from './cameraPolicy';
import type { SkiArea } from './catalog';
import type { SkiDriving } from './useSkiDriving';

export type DrivingReportView = {
    entry: DrivingBulletin;
    provider: DrivingProvider;
    state: ReturnType<typeof drivingBulletinState>;
};
export type DrivingCameraView = { entry: DrivingCamera; provider: DrivingProvider; available: boolean };
export type DrivingFeature =
    | { id: string; kind: 'pass'; point: DrivingPoint; label: string; pass: DrivingPass; reports: DrivingReportView[] }
    | { id: string; kind: 'parking'; point: DrivingPoint; label: string; arrival: DrivingArrival }
    | { id: string; kind: 'camera'; point: DrivingPoint; label: string; camera: DrivingCameraView }
    | { id: string; kind: 'report'; point: DrivingPoint; label: string; report: DrivingReportView };

export const drivingDirections = { east: 'Eastbound', west: 'Westbound', south: 'Southbound', north: 'Northbound', both: 'Both directions' };
export const drivingReportLabels = { closure: 'Closure', restriction: 'Restriction', delay: 'Delay', condition: 'Road report' };
export const drivingProviderZones: Record<DrivingProvider, string> = {
    wsdot: 'America/Los_Angeles', drivebc: 'America/Vancouver', udot: 'America/Denver',
    tripcheck: 'America/Los_Angeles', caltrans: 'America/Los_Angeles', cotrip: 'America/Denver',
    itd: 'America/Boise', nvroads: 'America/Los_Angeles', alberta511: 'America/Edmonton',
    az511: 'America/Phoenix', newengland511: 'America/New_York', mdt: 'America/Denver',
    ontario511: 'America/Toronto', '511wi': 'America/Chicago', '511pa': 'America/New_York',
    '511ny': 'America/New_York', '511mn': 'America/Chicago', alaska: 'America/Anchorage',
    wydot: 'America/Denver', manitoba511: 'America/Winnipeg',
    sd511: 'America/Denver', drivenc: 'America/New_York', midrive: 'America/Detroit', nmroads: 'America/Denver',
    ctroads: 'America/New_York', nb511: 'America/Moncton', ns511: 'America/Halifax',
    trafficScotland: 'Europe/London', snowgate: 'Europe/London', tirol: 'Europe/Vienna',
    nddot: 'America/Chicago', goky: 'America/Kentucky/Louisville',
    in511: 'America/Indiana/Indianapolis', kandrive: 'America/Chicago', ak511: 'America/Anchorage', pei511: 'America/Halifax',
    yukon511: 'America/Whitehorse', mass511: 'America/New_York', ia511: 'America/Chicago',
    ne511: 'America/Chicago', vdot: 'America/New_York',
    nl511: 'America/St_Johns', sk511: 'America/Regina',
    fintraffic: 'Europe/Helsinki', mobilitat: 'Europe/Andorra',
};
const nearbyMeters = 35_000;
const sortByKind = { closure: 0, restriction: 1, delay: 2, condition: 3 };
const sortByState = { active: 0, scheduled: 1, advisory: 2, stale: 3 };

export function selectedApproach(routes: readonly DrivingApproach[] | undefined, id?: string) {
    return routes?.find(route => route.id === id) ?? routes?.[0];
}

export function roadReportState(data: SkiDriving, provider: DrivingProvider) {
    if (data.feedStatus === 'unavailable') return 'unavailable';
    if (data.feedStatus === 'checking') return 'checking';
    const feed = data.feed.providers[provider];
    if (feed?.reportsStatus === 'unconfigured') return 'unconfigured';
    if (!feed?.reportsReady || !feed.reports) return 'unavailable';
    const age = data.now - Date.parse(feed.reports.data.checkedAt);
    return age >= 0 && age < drivingStaleMs ? 'current' : 'stale';
}

export function drivingReports(data: SkiDriving, provider: DrivingProvider): DrivingReportView[] {
    const feed = data.feed.providers[provider];
    const reports = feed?.reports?.data;
    if (!reports) return [];
    const available = roadReportState(data, provider) === 'current';
    return reports.entries.map(entry => ({ entry, provider, state: drivingBulletinState(entry, reports, data.now, available) }));
}

export function drivingCameras(data: SkiDriving, provider: DrivingProvider): DrivingCameraView[] {
    const feed = data.feed.providers[provider];
    const cameras = feed?.cameras?.data;
    if (!cameras) return [];
    const age = data.now - Date.parse(cameras.checkedAt);
    const available = data.feedStatus === 'available' && feed.camerasReady && age >= 0 && age < 2 * drivingCameraRefreshMs(provider);
    return cameras.entries.map(entry => ({ entry, provider, available }));
}

export function drivingApproachReports(data: SkiDriving, areaId: string, areaPoint: DrivingPoint, approach?: DrivingApproach) {
    const provider = drivingAreaProviders[areaId];
    const selectedRoads = approach?.roads.map(normalizeDrivingRoad) ?? [];
    const exact: DrivingReportView[] = [];
    const nearby: DrivingReportView[] = [];
    if (!provider) return { exact, nearby };
    const arrival = approach?.arrivalId && data.catalog?.arrivals[approach.arrivalId];
    const destination = arrival ? arrival.point : areaPoint;
    for (const report of drivingReports(data, provider)) {
        const { entry, state } = report;
        if (!selectedRoads.includes(normalizeDrivingRoad(entry.road))) continue;
        const passReport = approach?.passIds?.some(id => {
            const pass = drivingPassReports[id];
            return pass?.provider === provider && pass.reportId === entry.id;
        });
        if (passReport || (state !== 'advisory' && !entry.advisory && approach?.segments?.some(segment => drivingBulletinMatches(entry, segment)))) {
            exact.push(report);
        } else if (drivingDistanceMeters(destination, entry.point) <= nearbyMeters) {
            nearby.push(report);
        }
    }
    const sort = (a: DrivingReportView, b: DrivingReportView) =>
        sortByState[a.state] - sortByState[b.state] || sortByKind[a.entry.kind] - sortByKind[b.entry.kind]
        || drivingDistanceMeters(a.entry.point, destination) - drivingDistanceMeters(b.entry.point, destination);
    return { exact: exact.sort(sort), nearby: nearby.sort(sort) };
}

// A road camera can be useful even without verified pass reports for this resort.
const cameraProviders: Partial<Record<string, DrivingProvider>> = {
    WA: 'wsdot', CO: 'cotrip', OR: 'tripcheck', CA: 'caltrans', NV: 'nvroads', AZ: 'az511', UT: 'udot',
    ID: 'itd', MT: 'mdt', VT: 'newengland511', NH: 'newengland511', ME: 'newengland511',
    AK: 'alaska', NY: '511ny', MN: '511mn', PA: '511pa', WI: '511wi',
    ND: 'nddot', KY: 'goky',
    MA: 'mass511', IA: 'ia511', NE: 'ne511', VA: 'vdot', IN: 'in511', KS: 'kandrive',
    CT: 'ctroads', WY: 'wydot', SD: 'sd511', NC: 'drivenc', MI: 'midrive', NM: 'nmroads',
};

export function drivingCameraProvider(area: Pick<SkiArea, 'id' | 'country' | 'region'>): DrivingProvider | undefined {
    if (area.id === 'glenshee-ski-centre') return 'snowgate';
    if (area.id === 'glencoe-mountain-resort') return 'trafficScotland';
    if (area.id === 'snow-creek') return 'kandrive';
    if (area.country === 'CA' && area.region === 'PE') return 'pei511';
    if (area.country === 'AD') return 'mobilitat';
    if (area.country === 'AT') return 'tirol';
    if (area.country === 'FI') return 'fintraffic';
    if (area.country === 'CA' && area.region === 'BC') return 'drivebc';
    if (area.country === 'CA' && area.region === 'AB') return 'alberta511';
    if (area.country === 'CA' && area.region === 'ON') return 'ontario511';
    if (area.country === 'CA' && area.region === 'MB') return 'manitoba511';
    if (area.country === 'CA' && area.region === 'NB') return 'nb511';
    if (area.country === 'CA' && area.region === 'NS') return 'ns511';
    if (area.country === 'CA' && area.region === 'NL') return 'nl511';
    if (area.country === 'CA' && area.region === 'YT') return 'yukon511';
    if (area.country === 'CA' && area.region === 'SK') return 'sk511';
    if (area.country === 'US' && area.region) {
        const states = area.region.split('/');
        if (states.includes('CA')) return 'caltrans';
        return cameraProviders[states[0]] ?? drivingAreaProviders[area.id];
    }
    return drivingAreaProviders[area.id];
}

// Nearby road cameras can come from multiple agencies.
export function drivingCameraProviders(area: Pick<SkiArea, 'id' | 'country' | 'region'>): DrivingProvider[] {
    const primary = drivingCameraProvider(area);
    if (!primary) return [];
    if (primary === 'snowgate') return [primary, 'trafficScotland'];
    return primary === 'alaska' ? [primary, 'ak511'] : [primary];
}

function approachCameraRoads(road: string, provider: DrivingProvider) {
    if (provider === 'fintraffic') {
        if (road === 'Kittilä–Levi main road') return ['ROAD 79'];
        const route = /^(?:Highway|Route) (\d+)\b/.exec(road);
        if (route) return ['ROAD ' + route[1]];
    }
    // Some highway names also include a street name, or two signed numbers.
    const alaska = /^AK \d+ \(([^)]+ Highway)\)$/.exec(road);
    if (alaska) return [normalizeCameraRoad(alaska[1])];
    const label = road.replace(/\s+\([^)]*\)$/, '').replace(/^BC Highway /, 'BC ');
    if (provider === 'tirol') return [label.replace(/^([ABLS])\s+(?=\d)/, '$1')];
    const shared = /^BC (\d+)\s*\/\s*(?:BC )?(\d+)$/.exec(label);
    if (shared) return [normalizeCameraRoad('BC ' + shared[1]), normalizeCameraRoad('BC ' + shared[2])];
    return label.split(/\s+\/\s+/).map(normalizeCameraRoad);
}

function approachCameras(data: SkiDriving, area: SkiArea, destination: DrivingPoint, approach?: DrivingApproach) {
    const providers = drivingCameraProviders(area);
    if (!providers.length) return [];
    const selectedRoads = new Set(approach?.roads.flatMap(road => approachCameraRoads(road, providers[0])));
    return providers.flatMap(provider => drivingCameras(data, provider))
        .map(camera => ({ camera, distance: drivingDistanceMeters(destination, camera.entry.point) }))
        .filter(({ camera, distance }) => distance <= nearbyMeters && (!selectedRoads.size || selectedRoads.has(normalizeCameraRoad(camera.entry.road))))
        // One pole can include a pavement close-up, a stale frame and a
        // current view down the road. Prefer the latter at equal distances.
        .sort((a, b) => a.distance - b.distance
            || Number(!!drivingCameraImage(b.camera, data.now)) - Number(!!drivingCameraImage(a.camera, data.now))
            || Number(isCompassView(b.camera.entry.view)) - Number(isCompassView(a.camera.entry.view)))
        .map(({ camera }) => camera);
}

export function nearestDrivingCameras(...args: Parameters<typeof approachCameras>) {
    return approachCameras(...args).slice(0, 8);
}

export function shortlistCamera(data: SkiDriving, area: SkiArea, destination: DrivingPoint, approach: DrivingApproach) {
    const cameras = approachCameras(data, area, destination, approach);
    return cameras.find(camera => drivingCameraImage(camera, data.now)) ?? cameras[0];
}

export function drivingMapFeatures(data: SkiDriving): DrivingFeature[] {
    if (!data.catalog) return [];
    const reportsByProvider = new Map(drivingProviders.map(provider => [provider, drivingReports(data, provider)]));
    const linkedPassReports = new Set<string>();
    const features: DrivingFeature[] = Object.entries(data.catalog.passes).map(([id, pass]) => {
        const match = drivingPassReports[id];
        if (match) linkedPassReports.add(`${match.provider}:${match.reportId}`);
        const reports = match ? reportsByProvider.get(match.provider)?.filter(({ entry }) => entry.id === match.reportId) ?? [] : [];
        return { id: `pass:${id}`, kind: 'pass', point: pass.coordinates, label: pass.name, pass, reports };
    });
    for (const [id, arrival] of Object.entries(data.catalog.arrivals)) {
        features.push({ id: `parking:${id}`, kind: 'parking', point: arrival.point, label: arrival.name, arrival });
    }
    for (const [provider, reports] of reportsByProvider) {
        for (const report of reports) {
            const id = `${provider}:${report.entry.id}`;
            if (linkedPassReports.has(id) || report.state === 'stale') continue;
            features.push({ id: `report:${id}`, kind: 'report', point: report.entry.point, label: report.entry.title, report });
        }
        for (const camera of drivingCameras(data, provider)) {
            features.push({ id: `camera:${provider}:${camera.entry.id}`, kind: 'camera', point: camera.entry.point, label: camera.entry.name, camera });
        }
    }
    return features;
}

export function approachLine(approach: DrivingApproach | undefined, arrivals: Record<string, DrivingArrival> | undefined) {
    const local = approach?.arrivalId && arrivals?.[approach.arrivalId]?.connector.line;
    return [...(approach?.segments ?? []).flatMap(({ line }) => line ? [line] : []), ...(local ? [local] : [])];
}

function isCompassView(view?: string) {
    return /^(?:(?:north|south)(?:east|west)?|east|west)$/.test(view ?? '');
}

export function cameraViewLabel(view: string) {
    return isCompassView(view) ? 'Facing ' + view : view;
}

// Only image routes from reviewed agency inventories may be requested automatically.
// The collector also supplies ordinary agency pages as fallbacks in the same field.
export function drivingCameraImage({ entry, provider, available }: DrivingCameraView, now: number) {
    if (!available) return;
    // The inventory check is not evidence of when a frame was captured.
    const updated = Date.parse(entry.imageUpdatedAt ?? '');
    if (entry.imageUpdatedAt === undefined) {
        if (!isLocalCameraHost()) return;
    } else if (!Number.isFinite(updated) || updated > now || now - updated > 60 * 60_000) return;
    if (provider === 'tirol') {
        if (isLocalCameraHost() && entry.source === drivingProviderSources.tirol && entry.image && isTirolImage(entry.image)) {
            return entry.image + (entry.image.includes('?') ? '&t=' : '?t=') + Math.floor(now / 60_000);
        }
        return;
    }
    if (provider === 'trafficScotland') {
        if (isLocalCameraHost() && entry.source === drivingProviderSources.trafficScotland) return scotlandImage(entry.id, now);
        return;
    }
    if (provider === 'snowgate') {
        const file = entry.id === 'glenshee' ? 'image00003.jpg' : 'image.jpg';
        if (isLocalCameraHost() && ['braemar', 'glenshee', 'strathdon'].includes(entry.id)
            && entry.image === drivingProviderSources.snowgate + entry.id + '/' + file) {
            return entry.image + '?t=' + Math.floor(now / 60_000);
        }
        return;
    }
    if (entry.image && provider === 'mobilitat' && entry.image === mobilitatImage(entry.id)) {
        return entry.image + '?t=' + Math.floor(now / 60_000);
    }
    if (entry.image && ((provider === 'wydot' && isWyomingImageUrl(entry.image))
        || (provider === 'midrive' && isMichiganImageUrl(entry.id, entry.image)))) {
        return entry.image + (entry.image.includes('?') ? '&t=' : '?t=') + Math.floor(now / 60_000);
    }
    if (provider === 'fintraffic') {
        if (entry.imageUpdatedAt && entry.image && entry.image === fintrafficImage(entry.id)) return entry.image + '?t=' + updated;
        return;
    }
    if (provider === 'nmroads') {
        if (entry.imageUpdatedAt && entry.image && entry.image === newMexicoImage(entry.id)) return entry.image + '&' + updated;
        return;
    }
    if (provider === 'drivebc' || provider === 'cotrip' || provider === 'mdt' || provider === 'alaska') {
        if (!entry.imageUpdatedAt || !entry.image) return;
        if (provider === 'drivebc' && isDriveBcImageUrl(entry.id, entry.image)) return entry.image;
        if (provider === 'mdt' && isMdtImageUrl(entry.id, entry.image)) return entry.image;
        if (provider === 'alaska' && alaskaImageTime(entry.id, entry.image) === entry.imageUpdatedAt) return entry.image;
        if (provider === 'cotrip' && isCotripImageUrl(entry.image)) return entry.image + '?t=' + updated;
        return;
    }
    if (entry.image && (entry.image === cameraListImage(provider, entry.id)
        || isRoadMapImage(provider, entry.image)
        || entry.image === publicCameraImage(provider, entry.id)
        || (provider === 'tripcheck' && isTripCheckImageUrl(entry.id, entry.image)))) {
        return entry.image + (entry.image.includes('?') ? '&t=' : '?t=') + Math.floor(now / 60_000);
    }
    const wa = provider === 'wsdot' && /^https:\/\/images\.wsdot\.wa\.gov\/(?:(?:nc|nw|sc|SC|sw|orflow|ORFlow)\/\d{3}(?:vc|VC)\d{5}|spokane\/wsdot_[a-z\d_]+|wsf\/clinton\/clint(?:east|west)|rweather\/[\w-]+(?:@[\w-]+)?)\.jpg$/.test(entry.source);
    const ca = provider === 'caltrans' && /^https:\/\/cwwp2\.dot\.ca\.gov\/data\/d(?:[1-9]|1[0-2])\/cctv\/image\/([a-z\d]+)\/\1\.jpg$/.test(entry.source);
    // These cameras always publish to the same filename. Reuse a preview when
    // opening it, then request a new frame each minute on the driving clock.
    if (wa || ca) return `${entry.source}?t=${Math.floor(now / 60_000)}`;
}
