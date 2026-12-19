import type { Map as MapLibreMap } from '../../maps/maplibre';
import { overlaps, type TooltipPoint, type TooltipRect } from '../../maps/screenGeometry';
import type { SkiArea } from './catalog';
import type { MountainView, mountainProjector } from './mountainView';
import { cameraLink, cameraMedia, type CameraMedia, type WebcamRecords } from './resortCameras';

type Point = [number, number];
type Webcam = WebcamRecords['cameras'][number];
type Position = NonNullable<Webcam['position']>;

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

function liftName(name: string) {
    return name.toLowerCase().replace(/^(?:the|chair) /, '').replace(/ #\d+$/, '')
        .replace(/(?:\s+(?:chairlift|lift|chair|quad|triple|express))+$/, '').trim();
}

// A scene description on its own cannot locate a camera. Only use the
// location field (or a title if the location is just an elevation).
function siteLabel(camera: Webcam) {
    const place = camera.location?.replace(/(?:,? at |, )?[\d,]+ (?:ft|m)$/i, '').trim();
    return (place || camera.name).replace(/ (?:live )?(?:webcam|cam|camera)$/i, '').trim();
}

function namedTerminal(camera: Webcam, mountain: MountainView) {
    const label = siteLabel(camera).split(/,| toward /i)[0].trim();
    const prefix = /^(top|bottom|base) of (.+)$/i.exec(label) ?? /^(upper|lower) (.+) terminal$/i.exec(label);
    const suffix = /^(.+?) (top|bottom|base|summit|unload|load|upper terminal|lower terminal|upper station|summit station|valley station)$/i.exec(label);
    const end = prefix?.[1] ?? suffix?.[2];
    const elevation = /^([\d,]+) (ft|m)$/i.exec(camera.location ?? '');
    if (!end && !elevation) return;
    const raw = prefix?.[2] ?? suffix?.[1] ?? label;
    const name = liftName(raw);
    if (!name || /^(?:quad|chair|lift|mountain|gondola|summit)$/.test(name)) return;
    const number = /^lift (\d+)$/i.exec(raw)?.[1];
    const matches = mountain.lifts.filter(lift => number ? lift.name.endsWith(' #' + number) : liftName(lift.name) === name);
    if (matches.length !== 1) return;
    const [lift] = matches;
    let lower = /^(?:bottom|base|lower|lower terminal|load|valley station)$/i.test(end ?? '');
    if (!end && elevation) {
        // A lift name plus a published height can identify a terminal.
        // The mapped heights are estimates. Reject short or ambiguous lifts.
        const meters = Number(elevation[1].replaceAll(',', '')) * (elevation[2].toLowerCase() === 'ft' ? 0.3048 : 1);
        lower = Math.abs(lift.low - meters) <= 10;
        if (lower === (Math.abs(lift.high - meters) <= 10)) return;
    }
    return { point: lift.path.at(lower ? 0 : -1)!, elevationM: lower ? lift.low : lift.high,
        site: lift.name + (lower ? ' · lower terminal' : ' · upper terminal') };
}

const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function publishedDirection(camera: Webcam) {
    const direction = /^(?:facing )?([a-z]+) towards?\b/i.exec(camera.view ?? '')?.[1]
        ?? /\b([a-z]+)-facing\b/i.exec(camera.location ?? camera.name)?.[1];
    const index = directions.indexOf(direction?.toLowerCase() ?? '');
    return index < 0 ? undefined : index * 45;
}

function namedLodge(camera: Webcam, area: SkiArea) {
    const lodge = area.location.lodge;
    if (!lodge) return;
    const normalize = (s: string) => s.toLowerCase().replace(/\b(?:the|webcam|live cam|cam|camera)\b/g, '').replace(/[.\s]/g, '');
    const site = normalize(siteLabel(camera).replace(/ [a-z]+-facing$/i, ''));
    const named = normalize(lodge.name);
    const base = lodge.kind === 'lodge' && (/^(?:baselodge|lodgeroof|mainbase|mainlodge|lodge)$/.test(site)
        || (site === 'daylodgefront' && named.includes('daylodge'))
        || (site === 'basearea' && /(?:base|main)lodge$/.test(named))
        || (site.endsWith('base') && named === site + 'lodge')
        || (site.endsWith('basearea') && named === site.slice(0, -4) + 'lodge')
        || (site.endsWith('base') && named === site.slice(0, -4) + 'lodge'));
    if (site === named || base) return { point: lodge.coordinates, site: lodge.name };
}

function resolveAnchor(anchor: Position['anchor'], area: SkiArea, mountain: MountainView) {
    if ('coordinates' in anchor) return { point: anchor.coordinates };
    if ('lodge' in anchor) return { point: area.location.lodge?.coordinates };
    const matches = mountain.lifts.filter(lift => lift.name === anchor.lift);
    if (matches.length === 1) {
        const lower = anchor.terminal === 'lower';
        return { point: matches[0].path.at(lower ? 0 : -1), elevationM: lower ? matches[0].low : matches[0].high };
    }
}

function publishedHeight(location?: string) {
    const height = /(?:^|, | at )([\d,]+) (ft|m)$/i.exec(location ?? '');
    if (height) return Number(height[1].replaceAll(',', '')) * (height[2].toLowerCase() === 'ft' ? 0.3048 : 1);
}

export function resortCameraPins(webcams: WebcamRecords, area: SkiArea, mountain: MountainView): CameraPin[] {
    if (area.id !== mountain.id) return [];
    const pins = webcams.cameras.flatMap<CameraPin>((camera, index) => {
        const { position } = camera;
        const resolved: { point?: Point; site: string; elevationM?: number } | undefined = position
            ? { ...resolveAnchor(position.anchor, area, mountain), site: position.site }
            : namedTerminal(camera, mountain) ?? namedLodge(camera, area);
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
        const neighbor = pins.find(other => other !== pin && other.point[0] === pin.point[0] && other.point[1] === pin.point[1]);
        let candidates = offsets;
        if (neighbor) {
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

const offsets = [[0, 0], [36, 0], [-36, 0], [0, -36], [0, 36], [34, -34], [-34, -34], [34, 34], [-34, 34],
    [52, 0], [-52, 0], [0, -52], [0, 52],
    // A final ring leaves enough space for several 44 px targets around a shared terminal.
    [48, -48], [-48, -48], [48, 48], [-48, 48]];
