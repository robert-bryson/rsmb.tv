import type { MapCamera } from '../../maps/mapCamera';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import { formatElevation, normalizeSkiSearch, type SkiUnits } from './browse';
import { skiAreaMapPoint, type SkiArea } from './catalog';
import type { MountainLift, MountainNetwork, MountainRun } from './mountainNetwork';
import { resortPeaks } from './resortPeaks';
import { mountainZoomTransition, resortDetailMinZoom } from './resortTerrainData';
import { skiMapMaxZoom } from './skiMapArea';

type Point = [number, number];
export type MountainMode = '2d' | '3d';
export const mountainPitch = 40;

// Ease back to the overhead map over the last part of a zoom out. A wide
// mountain must still get the full tilt at its fitted zoom on a small screen.
export function mountainWeight(zoom: number, detailZoom: number) {
    const t = Math.min(1, Math.max(0, 1 + (zoom - detailZoom) / mountainZoomTransition));
    return t * t * (3 - 2 * t);
}

export function zoomPitch(zoom: number, detailZoom: number) {
    return mountainPitch * mountainWeight(zoom, detailZoom);
}

export interface MountainLandmark {
    kind: 'base' | 'peak' | 'lift';
    title: string;
    name: string;
    point: Point;
    elevationFt?: number;
    estimatedM?: number;
}

export interface MountainView {
    id: string;
    bearing: number;
    range: Point;
    outline: Point[];
    landmarks: MountainLandmark[];
    lifts: MountainLift[];
    runs: MountainRun[];
    trails: NonNullable<MountainNetwork['trails']>;
    liftNames: string[];
    trailNames: string[];
    mapped: boolean;
}

export function landmarkTitle(item: MountainLandmark, units: SkiUnits) {
    if (item.elevationFt !== undefined) return item.title + ' ' + formatElevation(item.elevationFt, units);
    if (item.estimatedM !== undefined) return item.title + ' ≈' + formatElevation(item.estimatedM, units, 'metric');
    return item.title;
}

export function visibleLandmarks(view: MountainView, peaks: boolean, network: boolean) {
    return view.landmarks.filter((item, index) => item.kind === 'peak' ? peaks : index === 0 || network);
}

export interface MountainLine {
    type: 'lift' | 'trail';
    name: string;
    paths: Point[][];
}

export type MountainTarget = MountainLine | { name: string; landmark: MountainLandmark };

const featureNames = new Intl.Collator('en', { numeric: true });

// Maps can split one named run into many sections. Frame the whole named
// feature without drawing fictitious connections between its parts.
function namedTargets(type: MountainLine['type'], lines: { name: string; path: Point[] }[]) {
    const byName = new Map<string, MountainLine>();
    for (const { name, path } of lines) {
        if (!normalizeSkiSearch(name)) continue;
        const existing = byName.get(name);
        if (existing) existing.paths.push(path);
        else byName.set(name, { type, name, paths: [path] });
    }
    return [...byName.values()].sort((a, b) => featureNames.compare(a.name, b.name));
}

export function mountainTargets(view: MountainView, peaks: boolean, network: boolean): { name: string; items: MountainTarget[] }[] {
    const landmarks = visibleLandmarks(view, peaks, network).map(landmark => ({ name: landmark.name, landmark }));
    return [
        { name: 'Landmarks', items: landmarks },
        { name: 'Lifts', items: network ? namedTargets('lift', view.lifts) : [] },
        { name: 'Runs and trails', items: network ? namedTargets('trail', [...view.runs, ...view.trails]) : [] },
    ];
}

const radians = Math.PI / 180;

export function mountainProjector(map: MapLibreMap) {
    const checkSurface = map.getPitch() > 0 && map.getTerrain();
    const { clientWidth, clientHeight } = map.getContainer();
    const worldPixels = 512 * 2 ** map.getZoom();
    return (point: Point) => {
        const { x, y } = map.project(point);
        if (!checkSurface || x < 0 || y < 0 || x >= clientWidth || y >= clientHeight) return { x, y, covered: false };
        // Unproject hits the nearest hillside along the line of sight. Allow
        // three pixels for differences between the DEM and the rendered mesh.
        const metersPerPixel = 40_075_017 * Math.cos(point[1] * radians) / worldPixels;
        return { x, y, covered: separation(point, map.unproject([x, y]).toArray()) > 3 * metersPerPixel };
    };
}

function displacement([west, south]: Point, [east, north]: Point): Point {
    return [(east - west) * Math.cos(south * radians), north - south];
}

function separation(a: Point, b: Point) {
    return Math.hypot(...displacement(a, b)) * 111195;
}

function uphillBearing(id: string, lifts: MountainLift[]) {
    // Reviewed views for a multi-base resort and a ridge-top arrival.
    if (id === 'heavenly') return 160;
    if (id === 'snowshoe-mountain') return 0;
    let east = 0, north = 0, total = 0;
    for (const { path, high, low } of lifts) {
        const [x, y] = displacement(path[0], path.at(-1)!);
        const length = Math.hypot(x, y);
        if (!length) continue;
        const rise = high - low;
        east += x * rise / length;
        north += y * rise / length;
        total += rise;
    }
    // Keep north up when the lifts climb opposing faces.
    return total && Math.hypot(east, north) / total >= 0.55 ? Math.round(Math.atan2(east, north) / radians) : 0;
}

export function mountainView(area: SkiArea, network?: MountainNetwork): MountainView {
    const { lodge, base, coordinates, mappedTerrain } = area.location;
    const arrival = skiAreaMapPoint(area);
    const lifts = network?.lifts ?? [];
    const highest = lifts[0];
    const lowest = lifts.reduce<MountainLift | undefined>((best, lift) => !best || lift.low < best.low ? lift : best, undefined);
    const outdoor = area.skiing !== 'indoor';
    const lodgeAtBase = lodge && area.id !== 'snowshoe-mountain' &&
        ((base && separation(base.coordinates, arrival) < 250) || (lowest && separation(lowest.path[0], arrival) < 150));
    const name = lodge?.name ?? base?.name ?? area.name;
    const title = area.skiing === 'cross-country' && base ? 'Trailhead' : lodgeAtBase ? 'Base' :
        lodge ? 'Lodge' : base?.kind === 'lift-base' ? 'Lift base' : base ? 'Entrance' : 'Ski area';
    const landmarks: MountainLandmark[] = [{
        kind: 'base', name: name.startsWith(area.name + ' ') ? name.slice(area.name.length + 1) : name,
        title: lodge?.approximate ? 'Approx. ' + title : title, point: arrival,
    }];
    if (highest && outdoor) {
        const point = highest.path.at(-1)!;
        landmarks.push({ kind: 'lift', title: 'Lift top', name: highest.name || 'Upper station', point,
            ...(area.id === 'heavenly' && highest.name === 'Sky Express'
                ? { elevationFt: area.highestLiftTerminalFt } : { estimatedM: highest.high }) });
    }
    const outline = network?.outline ?? [coordinates];
    const reach = Math.max(500, ...outline.map(point => separation(arrival, point)));
    const peaks = resortPeaks.filter(peak => peak.trailMaps.some(link => link.areaId === area.id)
        && separation(arrival, peak.coordinates) <= reach * 1.25 + 300);
    for (const peak of peaks.sort((a, b) => (b.elevationFt ?? 0) - (a.elevationFt ?? 0)).slice(0, 3)) {
        landmarks.push({ kind: 'peak', title: 'Summit', name: peak.name, point: peak.coordinates, elevationFt: peak.elevationFt });
    }
    if (lowest && outdoor) {
        const point = lowest.path[0];
        const heavenly = area.id === 'heavenly' && lowest.name === 'Heavenly Gondola';
        if (separation(arrival, point) > 250) {
            landmarks.push({ kind: 'base', title: heavenly ? 'Base' : 'Lift base', name: heavenly ? 'Village Gondola' : lowest.name || 'Lower station',
                point, ...(heavenly ? { elevationFt: area.lowestLiftTerminalFt } : { estimatedM: lowest.low }) });
        } else if (separation(arrival, point) < 100 && lodgeAtBase) {
            landmarks[0].estimatedM = lowest.low;
        }
    }
    if (base && landmarks.every(item => separation(item.point, base.coordinates) > 250)) {
        landmarks.push({ kind: 'base', title: base.kind === 'entrance' ? 'Entrance' : 'Lift base', name: base.name, point: base.coordinates });
    }
    if (area.id === 'heavenly') {
        landmarks[0].name = 'California Lodge';
        for (const lift of lifts.filter(lift => ['Stagecoach Express', 'Boulder'].includes(lift.name))) {
            landmarks.push({ kind: 'base', title: 'Base', name: lift.name.replace(' Express', ''), point: lift.path[0] });
        }
    }
    const low = (area.baseFt ?? 0) * 0.3048;
    const high = area.summitFt === undefined ? low + (area.baseFt === undefined ? 3200 : 400) : area.summitFt * 0.3048;
    const range: Point = network?.range ?? mappedTerrain?.elevationM ?? [low, Math.max(low + 1, high)];
    return {
        id: area.id, outline: [...outline, ...landmarks.map(label => label.point)], range, landmarks,
        bearing: outdoor ? uphillBearing(area.id, lifts) : 0, lifts: outdoor ? lifts : [], trails: network?.trails ?? [],
        runs: outdoor ? network?.runs ?? [] : [], mapped: Boolean(network),
        liftNames: network?.liftNames ?? [], trailNames: network?.trailNames ?? [],
    };
}

export function compactMountain(width: number, height: number) {
    return width < 600 || height < 480;
}

export function mountainCamera(view: MountainView, width: number, height: number, mode: MountainMode, bearing = view.bearing): MapCamera {
    const fit = fitMountainOutline(view.outline, width, height, bearing, view.mapped ? skiMapMaxZoom : 13);
    return { ...fit, bearing, pitch: mode === '3d' ? mountainPitch : 0 };
}

// Fit the rotated hull at z0. A known lot can use full detail even when the resort has no trail network.
export function fitMountainOutline(outline: Point[], width: number, height: number, bearing: number,
    maxZoom = skiMapMaxZoom): Pick<MapCamera, 'center' | 'zoom'> {
    const cos = Math.cos(bearing * radians), sin = Math.sin(bearing * radians);
    const projected = outline.map(([lon, lat]) => {
        const x = lon / 360, y = -Math.asinh(Math.tan(lat * radians)) / (2 * Math.PI);
        return [x * cos + y * sin, y * cos - x * sin];
    });
    const xs = projected.map(p => p[0]), ys = projected.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const compact = compactMountain(width, height);
    const padX = Math.min(width / 4, compact ? 35 : 80);
    const padTop = Math.min(height / 3, compact ? 86 : 126);
    const padBottom = Math.min(height / 4, compact ? 36 : 82);
    const fitted = Math.min(maxZoom, Math.log2(Math.min(
        (width - 2 * padX) / ((right - left) * 512),
        (height - padTop - padBottom) / ((bottom - top) * 512),
    )));
    // Spend a few pixels of padding if this keeps the detailed trail tiles in view.
    const zoom = fitted >= resortDetailMinZoom - 0.08 && fitted < resortDetailMinZoom ? resortDetailMinZoom : fitted;
    const x = (left + right) / 2;
    const y = (top + bottom) / 2 - (padTop - padBottom) / (1024 * 2 ** zoom);
    return {
        center: [(x * cos - y * sin) * 360, Math.atan(Math.sinh(-2 * Math.PI * (x * sin + y * cos))) / radians],
        zoom,
    };
}
