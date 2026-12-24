import type { Map as MapLibreMap } from '../../maps/maplibre';
import { overlaps, type TooltipPoint, type TooltipRect } from '../../maps/screenGeometry';
import type { SkiArea } from './catalog';
import type { MountainView, mountainProjector } from './mountainView';
import { cameraPosition } from '../../../shared/skiCameraPosition';
import { cameraLink, cameraMedia, type CameraMedia, type WebcamRecords } from './resortCameras';

type Point = [number, number];
type Webcam = WebcamRecords['cameras'][number];

export interface CameraPin {
    index: number;
    name: string;
    point: Point;
    site: string;
    elevationM?: number;
    areaOnly?: boolean;
    bearing?: number;
    media?: CameraMedia;
    link: string;
}

const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function publishedDirection(camera: Webcam) {
    const direction = /^(?:facing )?([a-z]+) towards?\b/i.exec(camera.view ?? '')?.[1]
        ?? /\b([a-z]+)-facing\b/i.exec(camera.location ?? camera.name)?.[1];
    const index = directions.indexOf(direction?.toLowerCase() ?? '');
    return index < 0 ? undefined : index * 45;
}

function publishedHeight(location?: string) {
    const height = /(?:^|, | at )([\d,]+) (ft|m)$/i.exec(location ?? '');
    if (height) return Number(height[1].replaceAll(',', '')) * (height[2].toLowerCase() === 'ft' ? 0.3048 : 1);
}

export function resortCameraPins(webcams: WebcamRecords, area: SkiArea, mountain: MountainView): CameraPin[] {
    if (area.id !== mountain.id) return [];
    const pins = webcams.cameras.flatMap<CameraPin>((camera, index) => {
        const { position } = camera;
        const resolved: { point?: Point; site: string; elevationM?: number } | undefined =
            cameraPosition(camera, area.location.lodge, mountain.lifts);
        if (!resolved?.point) return [];
        return [{
            index, name: camera.name, point: resolved.point, site: resolved.site, areaOnly: position?.areaOnly,
            elevationM: camera.elevationFt ? camera.elevationFt * 0.3048
                : publishedHeight(camera.location) ?? (position?.areaOnly ? undefined : resolved.elevationM),
            bearing: position?.areaOnly ? undefined : position?.bearing ?? publishedDirection(camera),
            media: cameraMedia(camera), link: cameraLink(camera, webcams.source),
        }];
    });
    // Prefer known sites when there is limited space around a landmark.
    return pins.sort((a, b) => Number(!!a.areaOnly) - Number(!!b.areaOnly));
}

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const halfWinds = ['NNE', 'ENE', 'ESE', 'SSE', 'SSW', 'WSW', 'WNW', 'NNW'];
export function facingDirection(bearing?: number) {
    if (bearing === undefined) return;
    // Preserve published half-winds without implying more precision for approximate headings.
    if (bearing % 45 === 22.5) return 'Facing ' + halfWinds[Math.floor(bearing / 45)];
    return 'Facing ' + compass[Math.round(bearing / 45) % 8];
}

export function cameraCaption(site: string, bearing?: number) {
    return ['Near ' + site, facingDirection(bearing)].filter(Boolean).join(' · ');
}

export function cameraPinCaption(pin: Pick<CameraPin, 'areaOnly' | 'site' | 'bearing'>) {
    return pin.areaOnly ? pin.site + ' · Approximate area' : cameraCaption(pin.site, pin.bearing);
}

// Project a short sight line through the same terrain transform as the
// marker. Simply subtracting the map rotation makes arrows drift on tilt.
function projectedHeading(map: MapLibreMap, pin: CameraPin, start: TooltipPoint) {
    if (pin.bearing === undefined) return;
    const [lon, lat] = pin.point;
    const radians = Math.PI / 180;
    const theta = pin.bearing * radians;
    const step = 20 / 111195;
    const end = map.project([lon + step * Math.sin(theta) / Math.cos(lat * radians), lat + step * Math.cos(theta)]);
    return Math.atan2(end.x - start.x, start.y - end.y) / radians;
}

export interface CameraMarker extends TooltipPoint {
    pin: CameraPin;
    anchor: TooltipPoint;
    angle?: number;
}

export function layoutCameraPins(map: MapLibreMap, project: ReturnType<typeof mountainProjector>, pins: CameraPin[],
    width: number, height: number, obstacles: TooltipRect[]) {
    const markers: CameraMarker[] = [];
    for (const pin of pins) {
        const anchor = project(pin.point);
        if (anchor.covered || anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height) continue;
        const angle = projectedHeading(map, pin, anchor);
        const neighbors = pins.filter(other => other !== pin && other.point[0] === pin.point[0] && other.point[1] === pin.point[1]);
        let candidates = offsets;
        if (neighbors.length >= 5) {
            // Leave the central slot for the panorama. Prefer the side of the
            // mount matching each detail view, even as the map turns.
            candidates = angle === undefined ? denseOffsets : directionalOffsets[(Math.round(angle / 45) + 8) % 8];
        } else if (neighbors.length) {
            const neighbor = neighbors[0];
            // Fan shared viewpoints outward. For parallel views, put them side by side.
            const parallel = pin.bearing === neighbor.bearing;
            const shift = parallel ? (pin.index < neighbor.index ? 90 : -90) : 0;
            const theta = ((angle ?? 0) + shift) * Math.PI / 180;
            candidates = [[34 * Math.sin(theta), -34 * Math.cos(theta)], ...offsets];
        }
        // Keep each viewpoint individually clickable, even on a shared pole.
        // A leader connects a displaced icon to its geographic anchor.
        for (const [dx, dy] of candidates) {
            const x = anchor.x + dx, y = anchor.y + dy;
            if (x < 23 || x > width - 23 || y < 23 || y > height - 23) continue;
            const box = { left: x - 22, top: y - 22, right: x + 22, bottom: y + 22 };
            if (obstacles.some(rect => overlaps(box, rect))) continue;
            markers.push({ x, y, pin, anchor, angle });
            obstacles.push(box);
            break;
        }
    }
    return markers;
}

// Two nearby panorama stations can share a screen position (19 views
// at Tognola). Pack full-size targets from the center out, allowing for
// lodge and lift markers. Compute the eight directional orders only once.
const denseOffsets: number[][] = [];
for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) {
    if (x * x + y * y <= 10) denseOffsets.push([45 * x, 45 * y]);
}
denseOffsets.sort(([x, y], [u, v]) => x * x + y * y - u * u - v * v);
const directionalOffsets = compass.map((_, i) => {
    const angle = i * Math.PI / 4;
    const distance = ([x, y]: number[]) => (x - 45 * Math.sin(angle)) ** 2 + (y + 45 * Math.cos(angle)) ** 2;
    return [...denseOffsets].sort((a, b) => distance(a) - distance(b));
});

const offsets = [[0, 0], [36, 0], [-36, 0], [0, -36], [0, 36], [34, -34], [-34, -34], [34, 34], [-34, 34],
    [52, 0], [-52, 0], [0, -52], [0, 52],
    [48, -48], [-48, -48], [48, 48], [-48, 48],
    // At busy bases the lodge, parking and several cameras can share one anchor.
    // Try one more row of 44 px targets before hiding a view until the user zooms in.
    [88, 0], [-88, 0], [0, -88], [0, 88],
    [76, -44], [-76, -44], [76, 44], [-76, 44],
    [44, -76], [-44, -76], [44, 76], [-44, 76]];
