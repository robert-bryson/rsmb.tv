import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResortAccess } from '../shared/skiResortAccess.ts';
import type { DrivingCatalog } from '../shared/skiDrivingCatalog.ts';
import type { FeatureDirectory, FeatureKind, FeatureRow, PlaceKind } from '../shared/skiFeatureDirectory.ts';
import { cameraPosition, type CameraLift } from '../shared/skiCameraPosition.ts';
import { normalizeSearch } from '../src/utils/search.ts';

type Network = {
    lifts?: (CameraLift & { kind: string })[];
    runs?: { name: string }[];
    trails?: { name: string; use: string }[];
    liftNames?: string[];
    trailNames?: string[];
};
type Place = {
    kind: PlaceKind;
    name: string;
    sector?: string;
    precision: string;
    food?: string[];
    services?: string[];
    buildings?: { label: string }[];
};
type Point = [number, number];
type Landmark = { name: string; coordinates: Point; approximate?: boolean };
type Peak = Landmark & { trailMaps: { areaId: string }[] };

// Build a lazy label index. Line geometry, lot outlines, evidence and camera feeds
// still load through the existing per-resort map and visitor data paths.
export async function skiFeatureDirectory(root: string, areas: { id: string }[], access: ReadonlyMap<string, ResortAccess>,
    watch: (file: string) => void) {
    async function read<T>(name: string): Promise<T> {
        const file = resolve(root, name);
        watch(file);
        return JSON.parse(await readFile(file, 'utf8'));
    }
    const folder = resolve(root, 'resort-places');
    const [networks, peaks, { bases }, { lodges }, { approachesByArea, mountainPasses }, { arrivals }, files] = await Promise.all([
        read<Record<string, Network>>('resort-mountains.json'), read<Peak[]>('resort-peaks.json'),
        read<{ bases: Record<string, Landmark> }>('resort-bases.json'),
        read<{ lodges: Record<string, Landmark & { kind: string }> }>('resort-lodges.json'),
        read<{ approachesByArea: DrivingCatalog['approaches']; mountainPasses: DrivingCatalog['passes'] }>('../research/road-approaches.json'),
        read<Pick<DrivingCatalog, 'arrivals'>>('driving-corridors.json'), readdir(folder),
    ]);
    const places = new Map(await Promise.all(files.filter(name => name.endsWith('.json')).map(async file =>
        [file.slice(0, -5), (await read<{ places: Place[] }>('resort-places/' + file)).places] as const)));
    const result: FeatureDirectory = {};
    for (const { id } of areas) {
        const rows: FeatureRow[] = [];
        result[id] = rows;
        const network = networks[id];
        const info = access.get(id);
        function lines(kind: 'Lift' | 'Run', paths: { name: string; kind?: string; use?: string }[], labels: string[] = []) {
            const mapped = new Set<string>();
            const counters = new Map<string, number>();
            function unnamed(label: string) {
                const number = (counters.get(label) ?? 0) + 1;
                counters.set(label, number);
                return `Unnamed ${label} ${number}`;
            }
            paths.forEach((path, segment) => {
                mapped.add(path.name);
                if (normalizeSearch(path.name)) return;
                // Blank and punctuation-only labels cannot identify a group of segments.
                const label = path.kind?.replaceAll('_', ' ') ?? (path.use === 'nordic' ? 'Nordic trail' : 'downhill run');
                rows.push([kind, unnamed(label), { segment }]);
            });
            for (const name of mapped) if (normalizeSearch(name)) rows.push([kind, name]);
            for (const name of new Set(labels)) {
                if (!mapped.has(name)) rows.push([kind, normalizeSearch(name) ? name : unnamed(kind.toLowerCase()), { listed: true }]);
            }
        }
        lines('Lift', network?.lifts ?? [], network?.liftNames);
        lines('Run', [...network?.runs ?? [], ...network?.trails ?? []], network?.trailNames);
        places.get(id)?.forEach((p, place) => {
            const site = { place, sector: p.sector, approximate: p.precision === 'site' ? true as const : undefined };
            rows.push([p.kind, p.name, site]);
            for (const name of p.food ?? []) rows.push(['Dining', name, { ...site, host: p.name }]);
            for (const name of p.services ?? []) rows.push(['Services', name, { ...site, host: p.name }]);
            p.buildings?.forEach(({ label }, building) => rows.push([p.kind, label, { place, building, host: p.name, sector: p.sector }]));
        });
        info?.webcams?.cameras.forEach((cam, camera) => {
            const position = cameraPosition(cam, lodges[id], network?.lifts ?? []);
            rows.push(['Camera', cam.name, { camera, host: position?.site ?? cam.location,
                listed: position?.point ? undefined : true, approximate: cam.position?.areaOnly }]);
        });
        function landmark(kind: FeatureKind, name: string, point?: Point, approximate?: boolean) {
            if (rows.some(([k, n, site]) => k === kind && n === name &&
                (site?.place !== undefined || !point || site?.point?.join() === point.join()))) return;
            rows.push([kind, name, point ? { point, approximate: approximate || undefined } : { listed: true }]);
        }
        const lodge = lodges[id];
        const upper = network?.lifts?.[0];
        const lower = network?.lifts?.reduce<CameraLift | undefined>((best, lift) =>
            !best || lift.low < best.low ? lift : best, undefined);
        if (upper && !upper.name.trim()) landmark('Access', 'Upper station', upper.path.at(-1));
        if (lower && !lower.name.trim()) landmark('Access', 'Lower station', lower.path[0]);
        if (lodge) landmark('Lodges', lodge.name, lodge.coordinates, lodge.approximate);
        if (bases[id]) landmark('Base', bases[id].name, bases[id].coordinates);
        for (const peak of peaks) if (peak.trailMaps.some(link => link.areaId === id)) landmark('Peak', peak.name, peak.coordinates);
        if (info?.mapPin) landmark('Access', info.mapPin.base, info.mapPin.coordinates);
        for (const arrival of Object.values(arrivals)) if (arrival.areaId === id) landmark('Access', arrival.name, arrival.point);
        for (const route of approachesByArea[id] ?? []) {
            for (const passId of route.passIds ?? []) {
                const pass = mountainPasses[passId];
                landmark('Mountain pass', pass.name, pass.coordinates);
            }
        }
        for (const item of info?.lodges ?? []) landmark('Lodges', item.name, item.coordinates);
        for (const item of info?.parking ?? []) landmark('Parking', item.name, item.coordinates);
    }
    return result;
}
