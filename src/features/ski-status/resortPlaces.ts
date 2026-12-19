import { useEffect, useState } from 'react';
import { z } from 'zod';
import { fetchValidatedJson } from '../../data/validatedJson';
import { overlaps, type TooltipRect } from '../../maps/screenGeometry';
import type { mountainProjector } from './mountainView';
import { httpsUrl, isoTime, passSeasonId, skiCoordinates } from './schemas';

const nonempty = z.string().trim().min(1);
const imagery = z.strictObject({
    provider: z.enum(['USDA NAIP', 'GSI Japan', 'Esri World Imagery']),
    url: httpsUrl,
    captured: z.iso.date().optional(),
}).refine(({ provider, url, captured }) => {
    if (provider === 'USDA NAIP') return !!captured && url.startsWith('https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/');
    return !captured && url.startsWith(provider === 'GSI Japan' ? 'https://maps.gsi.go.jp/' : 'https://www.arcgis.com/');
});
const place = z.strictObject({
    name: nonempty,
    kind: z.enum(['Lodges', 'Parking', 'Dining', 'Services', 'Access', 'Shelters', 'Lodging']),
    precision: z.enum(['point', 'junction', 'lot', 'building', 'site']),
    point: skiCoordinates,
    osm: z.string().regex(/^(node|way|relation)\/[1-9]\d*$/).optional(),
    overture: httpsUrl.refine(url => url.startsWith('https://explore.overturemaps.org/?mode=inspect&feature=buildings.building.')).optional(),
    aerialPoint: z.literal(true).optional(),
    sheet: nonempty,
    food: nonempty.array().min(1).optional(),
    services: nonempty.array().min(1).optional(),
    tenantSheets: z.record(nonempty, nonempty).optional(),
    note: nonempty.optional(),
    outline: skiCoordinates.array().min(4).optional(),
}).refine(({ kind, precision, outline, osm, overture, aerialPoint }) => {
    if ([osm, overture, aerialPoint].filter(Boolean).length !== 1) return false;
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
    if (places.some(p => (p.aerialPoint && imagery?.provider !== 'USDA NAIP') || (p.overture && !imagery))) return false;
    const backed = (sheet: string) => Object.hasOwn(sources, sheet)
        && (!sourceLabels || Object.hasOwn(sourceLabels, sheet));
    return places.every(p => backed(p.sheet) && Object.entries(p.tenantSheets ?? {}).every(([name, sheet]) =>
        (p.food?.includes(name) || p.services?.includes(name)) && backed(sheet)))
        && new Set(places.map(placeKey)).size === places.length;
}, 'Each site needs a unique map feature and each destination needs a source');

export type Places = z.infer<typeof placesSchema>;
export type ResortPlace = Places['places'][number];
export interface PlaceTarget { place: ResortPlace; name: string }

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
    width: number, height: number, obstacles: TooltipRect[]) {
    const ordered = selected ? [selected, ...places.filter(p => p !== selected)] : places;
    return ordered.flatMap(place => {
        const { x, y, covered } = project(place.point);
        if (covered || x < 22 || x > width - 22 || y < 22 || y > height - 22) return [];
        const box = { left: x - 22, right: x + 22, top: y - 22, bottom: y + 22 };
        if (place !== selected && obstacles.some(other => overlaps(box, other))) return [];
        obstacles.push(box);
        return [{ place, x, y }];
    });
}

export interface PlaceOverlay {
    sites: ResortPlace[];
    selected?: ResortPlace;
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
