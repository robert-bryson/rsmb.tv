import catalog from './catalogData';
import type { SkiArea } from './catalogSchema';

export * from './catalogSchema';

export function skiAreaAccessPoint(area: SkiArea) {
    return area.location.base?.coordinates ?? area.location.coordinates;
}

export function skiAreaMapPoint(area: SkiArea) {
    return area.location.lodge?.coordinates ?? skiAreaAccessPoint(area);
}

export const { areas: skiAreas, passSeason, locationAttribution, lodgeAttribution, locationLicense } = catalog;

export function skiingSuspension(area: SkiArea) {
    const notice = area.skiingSuspension;
    return notice?.season === passSeason ? `${notice.reason} · ${notice.season}` : undefined;
}
