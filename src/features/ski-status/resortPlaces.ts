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
    'Esri World Imagery': 'https://www.arcgis.com/apps/mapviewer/',
    'Esri Clarity': 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/',
    'NLS Finland': 'https://tiles.kartat.kapsi.fi/ortokuva?',
    'Vermont VCGI': 'https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/IMG_VCGI_CLR',
    'GSI Japan': 'https://maps.gsi.go.jp/',
    swisstopo: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/',
    'basemap.at': 'https://maps.wien.gv.at/basemap/bmaporthofoto30cm/',
    'IGN France': 'https://data.geopf.fr/wmts?',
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
    parkingPoint: z.enum(['entrance', 'garage']).optional(),
    aerial: imagery.safeExtend({
        result: z.enum(['aligned', 'edge', 'unclear', 'conflict', 'corrected', 'site']),
        method: z.enum(['lidar', 'footprint', 'construction', 'plan']).optional(),
        checkedOn: z.iso.date().optional(),
        observation: nonempty.optional(),
        support: httpsUrl.optional(),
    }).refine(check => !!check.observation || (check.result !== 'site' && !check.support && !check.method))
        .refine(check => {
            if (check.method === 'plan') return check.result === 'corrected' && !!check.support;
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
}).refine(({ positionCheck: check, point }) => {
    if (!check) return true;
    if (check.outcome !== 'corrected') return !check.previous && !check.view && !check.previousName && !check.previousKind;
    return check.previous?.some((value, i) => value !== point[i]) === true;
}, 'A correction needs a distinct previous position').refine(({
    kind, precision, outline, osm, osmTimestamp, overture, aerialPoint, parkingPoint, buildings, buildingSource,
}) => {
    if (!!buildings !== !!buildingSource) return false;
    if (buildings && (kind !== 'Lodging' || !osm || precision !== 'site'
        || new Set(buildings.map(b => b.label)).size !== buildings.length
        || new Set(buildings.map(b => b.osm)).size !== buildings.length)) return false;
    if (osmTimestamp && !osm) return false;
    if ([osm, overture, aerialPoint].filter(Boolean).length !== 1) return false;
    if (parkingPoint) return kind === 'Parking' && precision === 'point' && !!osm?.startsWith('node/') && !outline;
    if (aerialPoint) return kind === 'Parking' && precision === 'site' && !outline;
    if (overture) return kind !== 'Parking' && precision === 'site' && !outline;
    if (kind !== 'Parking') return !outline && precision !== 'lot';
    return precision === 'lot' && outline && outline[0].every((value, i) => outline.at(-1)![i] === value);
}, 'Each place needs one location source and matching precision');

export function placeKey(item: z.infer<typeof place>) {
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
    if (places.some(p => p.aerial) && (imagery || places.some(p => !p.aerial || !p.osm))) return false;
    if (places.some(p => (p.aerialPoint && imagery?.provider !== 'USDA NAIP') || (p.overture && !imagery))) return false;
    for (const place of places) {
        const target = place.positionCheck?.checkIn;
        if (target && (place.kind !== 'Lodging' || target === place.name
            || places.filter(p => p.name === target).length !== 1)) return false;
    }
    const backed = (sheet: string) => Object.hasOwn(sources, sheet)
        && (!sourceLabels || Object.hasOwn(sourceLabels, sheet));
    return places.every(p => backed(p.sheet) && Object.entries(p.tenantSheets ?? {}).every(([name, sheet]) =>
        (p.food?.includes(name) || p.services?.includes(name)) && backed(sheet)))
        && new Set(places.map(placeKey)).size === places.length;
}, 'Each site needs a unique map feature and each destination needs a source');

export type Places = z.infer<typeof placesSchema>;
export type ResortPlace = Places['places'][number];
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
