import { useEffect, useRef, type RefObject } from 'react';
import type { Map as MapLibreMap, MapSourceDataEvent } from '../../maps/maplibre';
import { markerDistances, projectTrack, skierColor, trackPosition, visibleTrackSpans, type Track } from './mountainMotion';
import type { MountainLift } from './mountainNetwork';
import { compactMountain, mountainProjector, type MountainView } from './mountainView';
import { overviewSource, resortTerrainSource } from './resortTerrain';
import { mountainColors, resortDetailMinZoom } from './resortTerrainData';

type Context = CanvasRenderingContext2D;
const ink = '#071b2b';
const gold = mountainColors.lift;

function disc(ctx: Context, x: number, y: number, radius: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
}

function carrier(ctx: Context, { kind, seats }: MountainLift, angle: number) {
    ctx.fillStyle = ink;
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (kind === 'gondola' || kind === 'cable_car' || kind === 'mixed_lift' || kind === 'funicular' || kind === 'railway') {
        ctx.roundRect(-5.5, -4.5, 11, 9, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.fillRect(-3.5, -2.5, 3, 3.5);
        ctx.fillRect(0.5, -2.5, 3, 3.5);
        return;
    }
    ctx.rotate(angle + Math.PI / 2);
    if (seats) {
        const step = seats > 6 ? 4 : 4.6;
        const half = (seats - 1) * step / 2;
        ctx.roundRect(-half - 3.5, -3.5, 2 * half + 7, 7, 3.5);
        ctx.fill();
        for (let i = 0; i < seats; i++) disc(ctx, i * step - half, 0, 1.6, gold);
    } else if (kind === 'chair_lift') {
        ctx.roundRect(-5, -2.5, 10, 5, 2);
        ctx.fill();
        ctx.stroke();
    } else if (kind === 'magic_carpet') {
        ctx.fillRect(-4, -5, 8, 10);
        ctx.fillStyle = gold;
        for (const y of [-3.5, -0.5, 2.5]) ctx.fillRect(-3, y, 6, 1.2);
    } else {
        // A tow bar for surface lifts, without suggesting a seat count.
        ctx.moveTo(0, -4);
        ctx.lineTo(0, 2);
        ctx.moveTo(-4, 2);
        ctx.lineTo(4, 2);
        ctx.lineCap = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = gold;
        ctx.stroke();
    }
}

function skier(ctx: Context, track: Track, distance: number, color: string, carve: number, position: ReturnType<typeof trackPosition>) {
    const rim = color === mountainColors.advanced ? '#f5fbff' : ink;
    const opacity = ctx.globalAlpha;
    // Trace the last turn with a fading wake in the same path as the dot.
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f5fbff';
    let previous = position;
    for (let i = 1; i <= 6 && distance > i * 2; i++) {
        const p = trackPosition(track, distance - i * 2, carve);
        if (p.covered) break;
        ctx.globalAlpha = opacity * (7 - i) / 12;
        ctx.lineWidth = 1.9 - i * 0.2;
        ctx.beginPath();
        ctx.moveTo(previous.x, previous.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        previous = p;
    }
    ctx.globalAlpha = opacity;
    disc(ctx, position.x, position.y, 3, rim);
    disc(ctx, position.x, position.y, 2.1, color);
}

export type MotionKey = 'illustrative' | 'reported' | 'zoom';

function scene(map: MapLibreMap, paths: Props['paths'], runsVisible: boolean, width: number, height: number) {
    const small = compactMountain(width, height);
    const tilted = map.getPitch() > 0;
    const detail = map.getZoom() >= resortDetailMinZoom;
    const source = detail ? resortTerrainSource : overviewSource;
    if (!map.getSource(source) || !map.isSourceLoaded(source)) return;
    const project = mountainProjector(map);
    const screen = { left: 0, top: 0, right: width, bottom: height };
    const trackFor = (path: [number, number][]) => {
        const track = projectTrack(path, project, tilted);
        return { track, spans: visibleTrackSpans(track, screen) };
    };
    let tooShort = false;
    const visible = ({ track, spans }: ReturnType<typeof trackFor>) => {
        if (!spans.length) return false;
        if (track.length > (small ? 32 : 46)) return true;
        tooShort = true;
        return false;
    };
    const lifts = paths.lifts.map((lift, index) => ({ ...trackFor(lift.path), lift, index }))
        .filter(visible).sort((a, b) => b.track.length - a.track.length).slice(0, small ? 8 : 18);
    // Pick one of each difficulty color before repeating a color.
    const counts = new Map<string, number>();
    const runs = (detail && runsVisible ? paths.runs : []).map((run, index) => ({ ...trackFor(run.path), color: skierColor(run), name: run.name, index }))
        .filter(visible).map(item => {
            const rank = counts.get(item.color) ?? 0;
            counts.set(item.color, rank + 1);
            return { ...item, rank };
        }).sort((a, b) => a.rank - b.rank).slice(0, small ? 8 : 16);
    const illustrative = lifts.some(({ lift }) => paths.examples?.lifts.has(lift.name))
        || runs.some(({ name }) => paths.examples?.runs.has(name));
    const key: MotionKey | undefined = illustrative ? 'illustrative' : lifts.length || runs.length ? 'reported' : tooShort ? 'zoom' : undefined;
    // Use screen distances so a lift keeps a readable, evenly spaced
    // sequence of chairs at every scale. Skiers leave less uniform gaps.
    const items = [...runs, ...lifts].map(item => {
        const lift = 'lift' in item;
        const length = item.track.length;
        const count = Math.ceil(length / (lift ? 60 : 125));
        const spacing = length / count;
        const phase = spacing * (0.25 + item.index * 0.618);
        const speed = lift ? 6 : 11 + item.index % 4;
        return { ...item, spacing, phase, speed };
    });
    return { items, key };
}

function draw(ctx: Context, items: NonNullable<ReturnType<typeof scene>>['items'], time: number, width: number, height: number) {
    ctx.clearRect(0, 0, width, height);
    const small = compactMountain(width, height);
    const scale = small ? 0.72 : 0.82;
    for (const item of items) {
        const { track, spans, spacing, phase, speed } = item;
        const carve = 'lift' in item ? 0 : small ? 2 : 3.4;
        const progress = time * speed + phase;
        for (const d of markerDistances(spans, spacing, progress, 'lift' in item ? undefined : item.index)) {
            const position = trackPosition(track, d, carve);
            if (position.covered) continue;
            ctx.save();
            ctx.globalAlpha = 0.82 * Math.min(1, d / 12, (track.length - d) / 12);
            if ('lift' in item) {
                ctx.translate(position.x, position.y);
                ctx.scale(scale, scale);
                carrier(ctx, item.lift, position.angle);
            } else {
                skier(ctx, track, d, item.color, carve, position);
            }
            ctx.restore();
        }
    }
}

interface Props {
    mapRef: RefObject<MapLibreMap | null>;
    paths: Pick<MountainView, 'lifts' | 'runs'> & { examples?: { lifts: ReadonlySet<string>; runs: ReadonlySet<string> } };
    onSceneChange?: (key?: MotionKey) => void;
    runsVisible: boolean;
}

export function SkiMountainMotion({ mapRef, paths, runsVisible, onSceneChange }: Props) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const map = mapRef.current;
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!map || !canvas || !ctx) return;
        let frame = 0;
        const stop = () => {
            cancelAnimationFrame(frame);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        };
        // Reproject when the camera settles or DEM tiles arrive. Ordinary
        // animation frames need neither a map render nor a React update.
        const refresh = () => {
            stop();
            if (document.hidden || map.isMoving()) return;
            const { clientWidth: width, clientHeight: height } = canvas;
            if (!width || !height) return;
            const projected = scene(map, paths, runsVisible, width, height);
            onSceneChange?.(projected?.key);
            if (!projected?.items.length) return;
            const { items } = projected;
            const scale = Math.min(window.devicePixelRatio, 2);
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            ctx.scale(scale, scale);
            let last = 0;
            const animate = (now: number) => {
                if (now - last >= 1000 / 30 - 1) {
                    draw(ctx, items, now / 1000, width, height);
                    last = now;
                }
                frame = requestAnimationFrame(animate);
            };
            frame = requestAnimationFrame(animate);
        };
        const sourceReady = (event: MapSourceDataEvent) => {
            if (event.isSourceLoaded && (event.sourceId === resortTerrainSource || event.sourceId === overviewSource)) refresh();
        };
        refresh();
        map.on('sourcedata', sourceReady);
        map.on('movestart', stop);
        map.on('moveend', refresh);
        map.on('idle', refresh);
        map.on('resize', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            stop();
            onSceneChange?.();
            map.off('sourcedata', sourceReady);
            map.off('movestart', stop);
            map.off('moveend', refresh);
            map.off('idle', refresh);
            map.off('resize', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [mapRef, paths, runsVisible, onSceneChange]);
    return <canvas className="ski-mountain-motion" ref={ref} aria-hidden="true" />;
}
