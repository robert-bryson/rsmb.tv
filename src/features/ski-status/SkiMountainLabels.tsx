import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import { clamp, containsPoint, expandRect, overlaps, type TooltipPoint, type TooltipRect } from '../../maps/screenGeometry';
import { mapObstacles } from './mapPreview';
import { projectTrack, trackPosition } from './mountainMotion';
import type { SkiUnits } from './browse';
import type { MountainStatus } from './mountainStatus';
import { compactMountain, landmarkTitle, mountainProjector, visibleLandmarks, type MountainView } from './mountainView';
import { layoutCameraPins, type CameraPin } from './resortCameraMap';
import { mountainColors } from './resortTerrainData';
import { layoutPlaces, type PlaceOverlay } from './resortPlaces';
import { SkiPlacePins } from './SkiResortPlaces';
import { SkiCameraPins } from './SkiCameraPins';
import type { MountainCameras } from './useMountainCameras';

function rect(left: number, top: number, width: number, height: number): TooltipRect {
    return { left, top, right: left + width, bottom: top + height };
}

function obstructed(box: TooltipRect, obstacles: TooltipRect[]) {
    const padded = expandRect(box, 4);
    return obstacles.some(item => overlaps(padded, item));
}

function labelBox(point: TooltipPoint, w: number, h: number, width: number, height: number, obstacles: TooltipRect[], priority: boolean) {
    const left = point.x < width / 2;
    const above = point.y < height / 2;
    const gap = width < 600 ? 16 : 38;
    const x = (before: boolean) => before ? point.x - w - gap : point.x + gap;
    const y = (before: boolean) => before ? point.y - h - gap : point.y + gap;
    const center = point.x - w / 2;
    const middle = point.y - h / 2;
    const candidates = [
        [x(left), y(above)], [x(left), middle], [center, y(above)], [x(!left), y(above)],
        [x(!left), middle], [x(left), y(!above)], [center, y(!above)], [x(!left), y(!above)],
    ];
    if (priority) {
        // Make room for the arrival and high points even where terminals cluster.
        for (const side of [left, !left]) {
            const px = x(side) + (side ? -10 : 10);
            candidates.push([px, y(true) - 12], [px, y(false) + 12]);
        }
        for (const offset of [h, -h]) {
            for (const px of [x(left), center, x(!left)]) candidates.push([px, y(above) + offset], [px, y(!above) + offset]);
        }
    }
    for (const [px, py] of candidates) {
        const box = rect(clamp(px, 6, width - w - 6), clamp(py, 62, height - h - 7), w, h);
        if (box.bottom <= height && box.right <= width && !obstructed(box, obstacles)) return box;
    }
}

function labelLines(name: string, limit: number, context: CanvasRenderingContext2D) {
    const fits = (text: string) => context.measureText(text).width < limit;
    if (fits(name)) return [name];
    const words = name.split(' ');
    let best: string[] | undefined;
    let width = Infinity;
    for (let i = 1; i < words.length; i++) {
        const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
        const max = Math.max(...lines.map(line => context.measureText(line).width));
        if (max < width && max < limit) {
            best = lines;
            width = max;
        }
    }
    if (best) return best;
    const letters = Array.from(name);
    while (letters.length && !fits(letters.join('') + '…')) letters.pop();
    return [letters.join('').trimEnd() + '…'];
}

function layout(map: MapLibreMap, view: MountainView, units: SkiUnits, peaks: boolean, network: boolean,
    context: CanvasRenderingContext2D, preview: boolean, pins?: CameraPin[], sitesData?: PlaceOverlay['sites'], selected?: PlaceOverlay['selected']) {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const small = preview || compactMountain(width, height);
    const screen = rect(0, 0, width, height);
    const onMap = (point: TooltipPoint) => containsPoint(screen, point);
    const project = mountainProjector(map);
    // The normal map already has peak names and a clickable arrival marker.
    const landmarks = visibleLandmarks(view, peaks && !preview, network)
        .map(item => ({ ...item, ...project(item.point), marker: preview && item === view.landmarks[0] }))
        .filter(item => !item.covered && onMap(item));
    // The day lodge can also be the base landmark. Let the place button
    // share that exact anchor so its directory is reachable by touch.
    const obstacles = landmarks.filter(item => item.kind !== 'base' || !sitesData?.some(place =>
        place.point[0] === item.point[0] && place.point[1] === item.point[1]))
        .map(p => rect(p.x - 10, p.y - 10, 20, 20));
    const marker = landmarks.find(item => item.marker);
    if (marker) obstacles.push(rect(marker.x - 90, marker.y - 18, 180, 60));
    const container = map.getContainer();
    const canvas = container.getBoundingClientRect();
    const root = container.closest('.ski-map') ?? container;
    for (const element of root.querySelectorAll(mapObstacles)) {
        const box = element.getBoundingClientRect();
        obstacles.push(rect(box.x - canvas.x, box.y - canvas.y, box.width, box.height));
    }
    const sites = sitesData ? layoutPlaces(sitesData, selected?.place, project, width, height, obstacles, selected?.building) : [];
    const markers = pins ? layoutCameraPins(map, project, pins, width, height, obstacles) : [];
    const labels = landmarks.map((item, index) => {
        const title = landmarkTitle(item, units).toUpperCase();
        context.font = 'bold ' + (small ? 10 : 12) + 'px system-ui';
        const heading = context.measureText(title).width + title.length * 0.6;
        context.font = 'bold ' + (small ? 12 : 15) + 'px system-ui';
        const limit = Math.min(width * 0.46, small ? 157 : 244);
        const lines = preview ? [] : labelLines(item.name, limit - 18, context);
        const w = Math.ceil(Math.max(heading, ...lines.map(line => context.measureText(line).width)) + 18);
        const h = preview ? 24 : (small ? 40 : 51) + (lines.length - 1) * (small ? 14 : 18);
        const box = labelBox(item, w, h, width, height, obstacles, index < 3);
        if (box) obstacles.push(box);
        return { ...item, title, lines, box };
    });
    const arrows: { x: number; y: number; angle: number; name: string }[] = [];
    const tilted = map.getPitch() > 0;
    if (network && !(tilted && map.isMoving())) {
        for (const lift of view.lifts) {
            const track = projectTrack(lift.path, project, tilted);
            if (track.length < (small ? 34 : 54)) continue;
            const { x, y, angle, covered } = trackPosition(track, track.length * 0.55);
            const box = rect(x - 8, y - 8, 16, 16);
            if (covered || y <= 60 || !onMap({ x, y }) || obstructed(box, obstacles)) continue;
            obstacles.push(box);
            arrows.push({ x, y, angle: angle * 180 / Math.PI + 90, name: lift.name });
        }
    }
    return { labels, arrows, small, markers, sites, width, height };
}

interface Props {
    mapRef: RefObject<MapLibreMap | null>;
    view: MountainView;
    units: SkiUnits;
    peaks: boolean;
    network: boolean;
    preview?: boolean;
    cameras?: MountainCameras;
    places?: PlaceOverlay;
    operations?: MountainStatus;
}

export function SkiMountainCompass({ mapRef }: Pick<Props, 'mapRef'>) {
    const compass = useRef<SVGGElement>(null);
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const update = () => compass.current?.setAttribute('transform', 'rotate(' + -map.getBearing() + ' 14 14)');
        update();
        map.on('move', update);
        return () => { map.off('move', update); };
    }, [mapRef]);
    return <svg width="23" height="23" viewBox="0 0 28 28" aria-hidden="true">
        <g ref={compass}><path fill="#91edfa" d="M14 1 21 24 14 19 7 24Z" /><path fill="#4084a3" d="M14 1 21 24 14 19Z" /></g>
    </svg>;
}

export function SkiMountainLabels({ mapRef, view, units, peaks, network, operations, cameras, places, preview = false }: Props) {
    const [frame, setFrame] = useState<ReturnType<typeof layout>>();
    useLayoutEffect(() => {
        const map = mapRef.current;
        const context = document.createElement('canvas').getContext('2d');
        if (!map || !context) return;
        const update = () => setFrame(layout(map, view, units, peaks, network, context, preview, cameras?.pins, places?.sites, places?.selected));
        update();
        // Refresh after terrain tiles settle, without measuring every repaint.
        const events = ['move', 'moveend', 'resize', 'idle'] as const;
        for (const event of events) map.on(event, update);
        // Warnings and the status key can change while the camera is still.
        const notices = map.getContainer().closest('.ski-map')?.querySelector('.ski-map-notices');
        const observer = notices && new ResizeObserver(update);
        if (notices) observer?.observe(notices);
        return () => {
            observer?.disconnect();
            for (const event of events) map.off(event, update);
        };
    }, [mapRef, view, units, peaks, network, preview, cameras?.pins, places?.sites, places?.selected]);
    const liftColor = (name: string) => operations?.lift.get(name)?.status === 'closed' ? mountainColors.closed : mountainColors.lift;
    return <>
        <svg className="ski-mountain-labels" role="img" aria-label={frame?.labels.map(item => item.title + ' ' + item.name).join(', ')}>
            {frame?.arrows.map(({ x, y, angle, name }, index) => <path key={index} transform={`translate(${x} ${y}) rotate(${angle})`}
                d="M-5 3 0 -3 5 3" fill="none" stroke={liftColor(name)}
                strokeWidth="3" strokeLinejoin="round"
                style={{ filter: 'drop-shadow(0 1px 1px #061929) drop-shadow(0 -1px 1px #061929)' }} />)}
            {frame?.labels.map(({ kind, x, y, box, title, lines, name, marker }, index) => {
                const color = kind === 'base' ? '#91edfa' : kind === 'lift' ? liftColor(name) : '#e5f5ff';
                const end = box && [clamp(x, box.left, box.right), clamp(y, box.top, box.bottom)];
                return <g key={index} data-landmark={kind}>
                    <title>{title} · {name}</title>
                    {box && end && <>
                        <path d={`M${x} ${y}L${end[0]} ${end[1]}`} stroke="#041522" strokeWidth="3" />
                        <path d={`M${x} ${y}L${end[0]} ${end[1]}`} stroke={color} strokeWidth="1.3" />
                        <g transform={`translate(${box.left} ${box.top})`} fontFamily="system-ui" fontWeight="700">
                            <rect width={box.right - box.left} height={box.bottom - box.top} rx="6" fill="#081c2bec" stroke="#b0d8ed66" />
                            <text x="9" y={frame.small ? 15 : 19} fill={color} fontSize={frame.small ? 10 : 12} letterSpacing=".6">{title}</text>
                            {lines.map((line, i) => <text key={i} x="9" y={frame.small ? 31 + i * 14 : 39 + i * 18}
                                fill="white" fontSize={frame.small ? 12 : 15}>{line}</text>)}
                        </g>
                    </>}
                    {!marker && <g transform={`translate(${x} ${y})`} fill={color} stroke="#071b2b" strokeWidth="2.2" strokeLinejoin="round">
                        {kind === 'peak' ? <path d="M0 -8 8 6H-8Z M0 -1 -2 3H2Z" fillRule="evenodd" /> :
                            kind === 'lift' ? <><circle r="7" /><circle r="2" fill="#071b2b" /></> :
                                <path d="M-7 -1 0 -7 7 -1V6H2V1H-2V6H-7Z" />}
                    </g>}
                </g>;
            })}
        </svg>
        {places && frame && <SkiPlacePins key={'places-' + view.id} overlay={places} markers={frame.sites} />}
        {cameras && frame && <SkiCameraPins key={view.id} cameras={cameras} markers={frame.markers} />}
    </>;
}
