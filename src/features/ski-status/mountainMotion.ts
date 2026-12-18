import { clipSegment, type TooltipRect } from '../../maps/screenGeometry';
import type { MountainRun } from './mountainNetwork';
import { mountainColors, runPalette } from './resortTerrainData';

type Point = { x: number; y: number; covered?: boolean };
type Vertex = Point & { distance: number };
export type Track = { vertices: Vertex[]; length: number };

export function skierColor({ grade, convention, reportedColor }: MountainRun & { reportedColor?: string }) {
    if (reportedColor) return reportedColor;
    const palette = runPalette(convention, mountainColors);
    return palette[grade === 'extreme' || grade === 'expert' ? 'advanced' : grade];
}

// Paths are already ordered by elevation. Measure in screen pixels so a
// change in vertex density or camera pitch doesn't make a marker race ahead.
export function projectTrack(path: [number, number][], project: (p: [number, number]) => Point, tilted: boolean): Track {
    const vertices: Vertex[] = [];
    let length = 0;
    function append({ x, y, covered = false }: Point) {
        const last = vertices.at(-1);
        if (last) {
            const step = Math.hypot(last.x - x, last.y - y);
            if (step < 0.01) return;
            length += step;
        }
        vertices.push({ x, y, covered, distance: length });
    }
    append(project(path[0]));
    for (let i = 1; i < path.length; i++) {
        const target = project(path[i]);
        if (tilted) {
            // The terrain bends even a straight lift cable in the pitched map.
            const last = vertices.at(-1)!;
            const steps = Math.min(64, Math.ceil(Math.hypot(target.x - last.x, target.y - last.y) / 16));
            const [lon, lat] = path[i - 1];
            for (let j = 1; j < steps; j++) {
                append(project([lon + (path[i][0] - lon) * j / steps, lat + (path[i][1] - lat) * j / steps]));
            }
        }
        append(target);
    }
    return { vertices, length };
}

type Span = { start: number; end: number };

// A terminal near the camera plane can project millions of pixels away.
// Keep distances along the original path so clipping never resets the motion.
export function visibleTrackSpans({ vertices, length }: Track, screen: TooltipRect) {
    const spans: Span[] = [];
    if (!(length > 0 && length <= Number.MAX_SAFE_INTEGER)) return spans;
    const margin = 20; // Include the chair width, turns and skier trail at the edge.
    for (let i = 1; i < vertices.length; i++) {
        const a = vertices[i - 1], b = vertices[i];
        if (a.covered || b.covered) continue;
        const clip = clipSegment(a, b, screen);
        if (!clip) continue;
        const start = Math.max(0, a.distance + Math.hypot(clip[0].x - a.x, clip[0].y - a.y) - margin);
        const end = Math.min(length, b.distance - Math.hypot(clip[1].x - b.x, clip[1].y - b.y) + margin);
        const last = spans.at(-1);
        if (last && last.end >= start) last.end = Math.max(last.end, end);
        else spans.push({ start, end });
    }
    return spans;
}

// Use a continuous sequence in both directions. The skier's offset stays
// with that skier as the sequence advances past the end of the track.
export function* markerDistances(spans: Span[], spacing: number, progress: number, runIndex?: number) {
    const variation = runIndex === undefined ? 0 : 0.16;
    for (const { start, end } of spans) {
        const first = Math.ceil((start - progress) / spacing - variation);
        const last = Math.floor((end - progress) / spacing + variation);
        for (let i = first; i <= last; i++) {
            const stagger = runIndex === undefined ? 0 : Math.sin(i * 2.4 + runIndex) * variation;
            const distance = progress + spacing * (i + stagger);
            if (distance >= start && distance <= end) yield distance;
        }
    }
}

function at({ vertices, length }: Track, distance: number) {
    if (distance <= 0) return vertices[0];
    if (distance >= length) return vertices.at(-1)!;
    let lo = 0, hi = vertices.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (vertices[mid].distance < distance) lo = mid;
        else hi = mid;
    }
    const a = vertices[lo], b = vertices[hi];
    const t = (distance - a.distance) / (b.distance - a.distance);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, covered: a.covered || b.covered };
}

export function trackPosition(track: Track, distance: number, carve = 0) {
    const point = at(track, distance);
    const before = at(track, distance - 4), after = at(track, distance + 4);
    const angle = Math.atan2(after.y - before.y, after.x - before.x);
    const offset = carve * Math.sin(distance * 2 * Math.PI / 38);
    return { x: point.x - offset * Math.sin(angle), y: point.y + offset * Math.cos(angle), angle, covered: point.covered };
}
