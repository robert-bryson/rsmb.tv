import type { ResortAccess } from './skiResortAccess';

type Point = [number, number];
type Lodge = { name: string; kind: string; coordinates: Point } | undefined;
export type CameraLift = { name: string; path: Point[]; high: number; low: number };
type Webcam = NonNullable<ResortAccess['webcams']>['cameras'][number];
type Position = NonNullable<Webcam['position']>;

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

function namedTerminal(camera: Webcam, lifts: CameraLift[]) {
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
    const matches = lifts.filter(lift => number ? lift.name.endsWith(' #' + number) : liftName(lift.name) === name);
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

function namedLodge(camera: Webcam, lodge: Lodge) {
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

function resolveAnchor(anchor: Position['anchor'], lodge: Lodge, lifts: CameraLift[]) {
    if ('coordinates' in anchor) return { point: anchor.coordinates };
    if ('lodge' in anchor) return { point: lodge?.coordinates };
    const matches = lifts.filter(lift => lift.name === anchor.lift);
    if (matches.length === 1) {
        const lower = anchor.terminal === 'lower';
        return { point: matches[0].path.at(lower ? 0 : -1), elevationM: lower ? matches[0].low : matches[0].high };
    }
}

// Keep search and the camera layer in agreement, including inferred terminals.
export function cameraPosition(camera: Webcam, lodge: Lodge, lifts: CameraLift[]):
    { point?: Point; site: string; elevationM?: number } | undefined {
    const { position } = camera;
    return position ? { ...resolveAnchor(position.anchor, lodge, lifts), site: position.site }
        : namedTerminal(camera, lifts) ?? namedLodge(camera, lodge);
}
