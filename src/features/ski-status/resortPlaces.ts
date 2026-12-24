import { useEffect, useState } from 'react';
import { z } from 'zod';
import { fetchValidatedJson } from '../../data/validatedJson';
import { overlaps, type TooltipRect } from '../../maps/screenGeometry';
import type { mountainProjector } from './mountainView';
import { httpsUrl, isoTime, passSeasonId, skiCoordinates } from './schemas';

const nonempty = z.string().trim().min(1);
const imagerySources = {
    'Utah County': 'https://gisaerials.utahcounty.gov/arcgis/rest/services/Imagery_WGS84_WebMercator/2025_Pictometry_WGS84/ImageServer/exportImage?',
    'Queenstown Lakes District Council': 'https://gis.qldc.govt.nz/server/rest/services/Imagery/QLDC_Aerial_Imagery/ImageServer/exportImage?',
    'Lantmäteriet': 'https://minkarta.lantmateriet.se/map/ortofoto?',
    'USDA NAIP': 'https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/',
    USGS: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?',
    Kartverket: 'https://wms.geonorge.no/skwms1/wms.topo?',
    'Province of British Columbia': 'https://openmaps.gov.bc.ca/ecwp/ecw_wms.dll?',
    'Esri World Imagery': 'https://www.arcgis.com/apps/mapviewer/',
    'Esri Clarity': 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/',
    'NLS Finland': 'https://tiles.kartat.kapsi.fi/ortokuva?',
    'Vermont VCGI': 'https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/IMG_VCGI_CLR',
    'GSI Japan': 'https://maps.gsi.go.jp/',
    swisstopo: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/',
    'basemap.at': 'https://maps.wien.gv.at/basemap/bmaporthofoto30cm/',
    'IGN France': 'https://data.geopf.fr/wmts?',
    'South Tyrol 2023': 'https://geoservices.buergernetz.bz.it/mapproxy/p_bz-Orthoimagery/wms?',
    'Trentino 2015': 'https://siat.provincia.tn.it/geoserver/stem/ecw-rgb-2015/wms?',
    'Veneto AGEA 2024': 'https://idt2-geoserver.regione.veneto.it/geoserver/ows?',
    'Fairbanks North Star Borough': 'https://gisportal.fnsb.gov/image/rest/services/Imagery_2023_Pict_Fairbanks/MapServer/export?',
    'Ontario Imagery': 'https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_Imagery/Ontario_Imagery_Web_Map_Service/MapServer/export?',
};
const imagery = z.strictObject({
    provider: z.enum(Object.keys(imagerySources) as (keyof typeof imagerySources)[]),
    url: httpsUrl,
    captured: z.iso.date().optional(),
}).refine(({ provider, url, captured }) =>
    url.startsWith(imagerySources[provider]) && !!captured === (provider === 'USDA NAIP'));
const placeKind = z.enum(['Lodges', 'Parking', 'Dining', 'Services', 'Access', 'Shelters', 'Lodging']);
const place = z.strictObject({
    name: nonempty,
    sector: nonempty.optional(),
    kind: placeKind,
    precision: z.enum(['point', 'junction', 'lot', 'building', 'site']),
    point: skiCoordinates,
    positionCheck: z.strictObject({
        checkedOn: z.iso.date(),
        outcome: z.enum(['confirmed', 'corrected', 'deferred']),
        note: nonempty,
        source: httpsUrl.optional(),
        previous: skiCoordinates.optional(),
        previousName: nonempty.optional(),
        previousKind: placeKind.optional(),
        checkIn: nonempty.optional(),
        view: imagery.optional(),
    }).optional(),
    osm: z.string().regex(/^(node|way|relation)\/[1-9]\d*$/).optional(),
    osmTimestamp: isoTime.optional(),
    overture: httpsUrl.refine(url => url.startsWith('https://explore.overturemaps.org/?mode=inspect&feature=buildings.building.')).optional(),
    aerialPoint: z.literal(true).optional(),
    parkingPoint: z.enum(['entrance', 'garage', 'area']).optional(),
    parkingAccess: z.strictObject({
        checkedOn: z.iso.date(),
        note: nonempty,
        source: httpsUrl,
        target: nonempty,
    }).optional(),
    aerial: imagery.safeExtend({
        result: z.enum(['aligned', 'edge', 'unclear', 'conflict', 'corrected', 'site']),
        method: z.enum(['lidar', 'footprint', 'construction', 'plan', 'winter']).optional(),
        checkedOn: z.iso.date().optional(),
        observation: nonempty.optional(),
        support: httpsUrl.optional(),
        photo: imagery.optional(),
    }).refine(check => !!check.observation || (check.result !== 'site' && !check.support && !check.method))
        .refine(check => {
            if (check.provider === 'Kartverket') {
                if (check.method !== 'winter' || check.photo?.provider !== 'Esri World Imagery') return false;
            } else if (check.photo) return false;
            if (check.method === 'plan') return check.result === 'corrected' && !!check.support;
            if (check.method === 'winter') return !!check.checkedOn && ['aligned', 'site'].includes(check.result);
            return !check.method || check.result === 'aligned' || (check.method === 'lidar' && check.result === 'corrected');
        }).optional(),
    sheet: nonempty,
    food: nonempty.array().min(1).optional(),
    services: nonempty.array().min(1).optional(),
    tenantSheets: z.record(nonempty, nonempty).optional(),
    note: nonempty.optional(),
    buildings: z.array(z.strictObject({
        label: nonempty,
        osm: z.string().regex(/^way\/\d+$/),
        point: skiCoordinates,
        outline: skiCoordinates.array().min(4).refine(ring => ring[0].every((v, i) => v === ring.at(-1)![i])),
    })).min(1).optional(),
    buildingSource: httpsUrl.optional(),
    outline: skiCoordinates.array().min(4).optional(),
    parkingHoles: skiCoordinates.array().min(4).refine(ring => ring[0].every((v, i) => v === ring.at(-1)![i]))
        .array().min(1).optional(),
}).refine(({ positionCheck: check, point }) => {
    if (!check) return true;
    if (check.outcome !== 'corrected') return !check.previous && !check.view && !check.previousName && !check.previousKind;
    return check.previous?.some((value, i) => value !== point[i]) === true;
}, 'A correction needs a distinct previous position').refine(({
    kind, precision, outline, osm, osmTimestamp, overture, aerialPoint, parkingPoint, parkingHoles, buildings, buildingSource,
}) => {
    if (!!buildings !== !!buildingSource) return false;
    if (buildings && (kind !== 'Lodging' || !osm || precision !== 'site'
        || new Set(buildings.map(b => b.label)).size !== buildings.length
        || new Set(buildings.map(b => b.osm)).size !== buildings.length)) return false;
    if (osmTimestamp && !osm) return false;
    if ([osm, overture, aerialPoint].filter(Boolean).length !== 1) return false;
    if (parkingHoles && (kind !== 'Parking' || !outline || precision !== 'lot')) return false;
    if (parkingPoint === 'area') return kind === 'Parking' && precision === 'site' && !!osm?.match(/^(way|node)\//) && !outline;
    if (parkingPoint) return kind === 'Parking' && precision === 'point' && !outline
        && (!!osm?.startsWith('node/') || (parkingPoint === 'garage' && !!osm?.startsWith('way/')));
    if (aerialPoint && precision === 'site') return kind === 'Parking' && !outline;
    if (overture) return kind !== 'Parking' && precision === 'site' && !outline;
    if (kind !== 'Parking') return !outline && precision !== 'lot';
    return precision === 'lot' && outline && outline[0].every((value, i) => outline.at(-1)![i] === value);
}, 'Each place needs one location source and matching precision');

export type ResortPlace = z.infer<typeof place>;
type Imagery = z.infer<typeof imagery>;

const sectionSources = new Set<Imagery['provider']>([
    'USDA NAIP', 'GSI Japan', 'swisstopo', 'basemap.at', 'IGN France', 'South Tyrol 2023', 'Trentino 2015',
    'Veneto AGEA 2024', 'Ontario Imagery', 'USGS', 'Kartverket', 'Province of British Columbia',
]);

function validEvidence(site: ResortPlace, shared?: Imagery) {
    const { aerial, aerialPoint, kind, precision, sheet } = site;
    if (aerial?.method === 'winter') {
        if (kind !== 'Parking' || (!sheet.startsWith('large-') && shared?.provider !== 'USDA NAIP')) return false;
        if (precision === 'site') return aerial.result === 'site';
        return precision === 'lot' && aerial.result === 'aligned' && (!aerialPoint || sectionSources.has(aerial.provider));
    }
    // New lots have individual evidence even where the original pins share a lodge view.
    if (sheet.startsWith('large-area-parking-')) {
        if (kind !== 'Parking' || !aerial) return false;
        if (!aerialPoint) return !!site.osm;
        if (!aerial.checkedOn || !aerial.observation) return false;
        return precision === 'lot' ? aerial.provider === 'USDA NAIP' && aerial.result === 'aligned'
            : precision === 'site' && aerial.result === 'site';
    }
    if (shared) return !aerial && (!aerialPoint || (precision === 'site' && shared.provider === 'USDA NAIP'));
    if (!aerial || site.overture) return false;
    return !aerialPoint || (precision === 'site' && aerial.result === 'site' && aerial.provider === 'GSI Japan');
}

function validParkingAccess(site: ResortPlace, places: ResortPlace[]) {
    const access = site.parkingAccess;
    if (!access) return true;
    const matches = places.filter(p => p.name === access.target);
    if (matches.length !== 1 || !site.sector) return false;
    const [linked] = matches;
    if (!linked.sector || linked.point.every((v, i) => v === site.point[i])) return false;
    if (site.parkingPoint !== 'garage') {
        return site.kind !== 'Parking' && linked.kind === 'Parking' && linked.sector !== site.sector;
    }
    // The approach card has one return link. Two garages cannot claim the same junction.
    return linked.kind === 'Access' && linked.precision === 'junction' && !!linked.osm?.startsWith('node/')
        && linked.sector === site.sector && !linked.parkingAccess
        && !places.some(p => p !== site && p.parkingPoint === 'garage' && p.parkingAccess?.target === access.target);
}

export function placeKey(item: ResortPlace) {
    return item.osm ?? item.overture ?? 'aerial/' + item.point.join(',');
}

export const placesSchema = z.strictObject({
    season: z.union([passSeasonId, z.string().regex(/^\d{4}$/)]),
    checkedOn: z.iso.date(),
    osmTimestamp: isoTime.optional(),
    attribution: z.literal('© OpenStreetMap contributors').optional(),
    license: z.literal('https://opendatacommons.org/licenses/odbl/1-0/').optional(),
    imagery: imagery.optional(),
    sources: z.record(nonempty, httpsUrl),
    sourceLabels: z.record(nonempty, nonempty).optional(),
    places: place.array().min(1),
}).refine(({ sources, sourceLabels, places, osmTimestamp, attribution, license, imagery }) => {
    const hasOsm = places.some(p => p.osm);
    if ([osmTimestamp, attribution, license].some(value => Boolean(value) !== hasOsm)) return false;
    for (const site of places) {
        if (!validEvidence(site, imagery) || !validParkingAccess(site, places)) return false;
        const target = site.positionCheck?.checkIn;
        if (target && (site.kind !== 'Lodging' || target === site.name
            || places.filter(p => p.name === target).length !== 1)) return false;
    }
    const backed = (sheet: string) => Object.hasOwn(sources, sheet)
        && (!sourceLabels || Object.hasOwn(sourceLabels, sheet));
    return places.every(p => backed(p.sheet) && Object.entries(p.tenantSheets ?? {}).every(([name, sheet]) =>
        (p.food?.includes(name) || p.services?.includes(name)) && backed(sheet)))
        && new Set(places.map(placeKey)).size === places.length;
}, 'Each site needs a unique map feature and each destination needs a source');

export type Places = z.infer<typeof placesSchema>;
export interface PlaceTarget {
    place: ResortPlace;
    name: string;
    building?: NonNullable<ResortPlace['buildings']>[number];
}

export function placeGroups(places: ResortPlace[]) {
    const byKind = new Map<string, PlaceTarget[]>();
    function add(kind: string, item: PlaceTarget) {
        const group = byKind.get(kind) ?? [];
        group.push(item);
        byKind.set(kind, group);
    }
    for (const place of places) {
        add(place.kind, { place, name: place.name });
        for (const name of place.food ?? []) add('Dining', { place, name });
        for (const name of place.services ?? []) add('Services', { place, name });
    }
    return Array.from(byKind, ([kind, items]) => ({ kind, items: items.sort((a, b) => a.name.localeCompare(b.name)) }));
}

// Keep markers at their actual locations. Crowded sites remain reachable in Go to.
export function layoutPlaces(places: ResortPlace[], selected: ResortPlace | undefined, project: ReturnType<typeof mountainProjector>,
    width: number, height: number, obstacles: TooltipRect[], building?: PlaceTarget['building']) {
    const ordered = selected ? [selected, ...places.filter(p => p !== selected)] : places;
    return ordered.flatMap(place => {
        const { x, y, covered } = project(place === selected && building ? building.point : place.point);
        if (covered || x < 22 || x > width - 22 || y < 22 || y > height - 22) return [];
        const box = { left: x - 22, right: x + 22, top: y - 22, bottom: y + 22 };
        if (place !== selected && obstacles.some(other => overlaps(box, other))) return [];
        obstacles.push(box);
        return [{ place, x, y }];
    });
}

export interface PlaceOverlay {
    sites: ResortPlace[];
    selected?: PlaceTarget;
    onChoose: (target: PlaceTarget, opener: HTMLButtonElement) => void;
}

// Only URLs enter the main bundle. The map and the local ODbL download use the same checked file.
const files = import.meta.glob('../../../projects/ski-status/data/resort-places/*.json',
    { eager: true, query: '?url&no-inline', import: 'default' }) as Record<string, string>;

export function placeFile(id: string) {
    return files['../../../projects/ski-status/data/resort-places/' + id + '.json'];
}

export function useResortPlaces(id?: string) {
    const url = id && placeFile(id);
    const [loaded, setLoaded] = useState<{ url: string; data: Places | null }>();
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!url) return;
        let canceled = false;
        void fetchValidatedJson(url, placesSchema.parse, { timeout: 12000 }).then(data => {
            if (!canceled) setLoaded({ url, data });
        }, () => {
            if (!canceled) setLoaded({ url, data: null });
        });
        return () => { canceled = true; };
    }, [url, attempt]);
    return { data: url && loaded?.url === url ? loaded.data : undefined, retry: () => {
        setLoaded(undefined);
        retry(n => n + 1);
    } };
}
