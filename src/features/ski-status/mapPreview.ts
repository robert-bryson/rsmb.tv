import { type Map as MapLibreMap, Point } from '../../maps/maplibre';
import { clamp, containsPoint, expandRect, overlaps, type TooltipPoint, type TooltipRect } from '../../maps/screenGeometry';
import type { SkiArea } from './catalog';
import { competingHits, terrainHits, type TerrainHit } from './resortTerrain';
import type { MountainView } from './mountainView';
import type { PeakHit } from './skiPeakLayers';

export type MapPreview = {
    key: string;
    anchor: TooltipPoint;
    trigger?: HTMLElement;
} & (
    | { kind: 'area'; area: SkiArea }
    | { kind: 'terrain'; hit: TerrainHit | PeakHit }
    | { kind: 'road'; id: string }
    | { kind: 'camera'; index: number }
    | { kind: 'label'; label: string }
);

export const mapObstacles = '.maplibregl-ctrl-group, .ski-map-attribution, .ski-map-notices > *, .ski-map-utilities, .ski-mountain-tools, .ski-mountain-explore';

export function previewPosition(anchor: TooltipPoint, width: number, height: number, w: number, h: number,
    obstacles: TooltipRect[], gap: number, media: boolean | 'compact' = false) {
    const { x, y } = anchor;
    const inset = 8;
    if (w + 2 * inset > width || h + 2 * inset > height) return;
    const rows = [y - h - gap, y + gap];
    const columns = [x + gap, x - gap - w];
    const lefts = [x - w / 2, x - w + 12, x - 12];
    const tops = [y - h / 2, y - h + 12, y - 12];
    const candidates = [
        ...lefts.flatMap(left => rows.map(top => [left, top])),
        ...tops.flatMap(top => columns.map(left => [left, top])),
    ];
    if (media) {
        // Step out by half a pin. After the nearby corners, slide alongside
        // the pin cluster so a toolbar doesn't squeeze the picture offscreen.
        // Narrowing a card shouldn't reduce how far it can slide past a group of pins.
        for (let offset = gap; offset <= gap + 7 * 22; offset += 22) {
            const vertical = offset <= gap + 44 ? offset : gap;
            for (const left of [x + offset, x - offset - w]) {
                candidates.push([left, y - h - vertical], [left, y + vertical]);
            }
            // A row of lift labels or other pins can leave room directly
            // above or below the group, but block both diagonal corners.
            if (offset > gap) for (const left of lefts) {
                candidates.push([left, y - h - offset], [left, y + offset]);
            }
        }
    }
    const trigger = expandRect({ left: x, top: y, right: x, bottom: y }, gap - 1);
    for (const [px, py] of candidates) {
        const left = Math.round(clamp(px, inset, width - w - inset));
        const top = Math.round(clamp(py, inset, height - h - inset));
        const rect = { left, top, right: left + w, bottom: top + h };
        const padded = expandRect(rect, 3);
        if (!overlaps(trigger, rect) && !obstacles.some(box => overlaps(box, padded))) return rect;
    }
    if (media !== 'compact') return;

    // On a dense map the clear space can be between two clusters, beyond the
    // nearby positions. Horizontal gaps change only at the edges of obstacles.
    const blocked = [trigger, ...obstacles.map(box => expandRect(box, 3))].sort((a, b) => a.left - b.left);
    const levels = new Set([inset, height - inset - h, Math.round(y - h / 2)]);
    for (const box of blocked) {
        levels.add(Math.floor(box.top - h));
        levels.add(Math.ceil(box.bottom));
    }
    let best: TooltipRect | undefined;
    let distance = Infinity;
    for (const top of levels) {
        if (top < inset || top + h > height - inset) continue;
        let start = inset;
        const tryGap = (end: number) => {
            if (end - start < w) return;
            const left = clamp(Math.round(x - w / 2), start, end - w);
            const score = (left + w / 2 - x) ** 2 + (top + h / 2 - y) ** 2;
            if (score < distance) {
                best = { left, top, right: left + w, bottom: top + h };
                distance = score;
            }
        };
        for (const box of blocked) {
            if (box.bottom <= top || box.top >= top + h) continue;
            if (box.left >= width - inset) break;
            tryGap(Math.floor(box.left));
            start = Math.max(start, Math.ceil(box.right));
        }
        tryGap(width - inset);
    }
    return best;
}

// The space between the mark and the facing edge stays traversable even
// with a magnifier or a pause. Do not extend the corridor past the card.
export function travellingToPreview(origin: TooltipPoint, point: TooltipPoint, box: TooltipRect) {
    if (containsPoint(box, point)) return true;
    const vertical = origin.y > box.bottom || origin.y < box.top;
    const start = vertical ? origin.y : origin.x;
    const end = vertical ? clamp(start, box.top, box.bottom) : clamp(start, box.left, box.right);
    if (start === end) return false;
    const fraction = ((vertical ? point.y : point.x) - start) / (end - start);
    if (fraction <= 0 || fraction > 1) return false;
    const from = vertical ? origin.x : origin.y;
    const offset = (vertical ? point.x : point.y) - from;
    return offset >= ((vertical ? box.left : box.top) - from) * fraction - 6
        && offset <= ((vertical ? box.right : box.bottom) - from) * fraction + 6;
}

interface PreviewHandlers {
    identify: (point: Point, pin?: HTMLElement) => MapPreview | undefined;
    highlight: (preview?: MapPreview) => void;
    show: (preview?: MapPreview) => void;
}

const triggerSelector = '.ski-area-group, .ski-camera-pin, .ski-place-pin';

// Pin hit areas are deliberately larger than the painted symbol. Route
// pointer hover and activation through the same padding and stroke test.
export function lineUnderPin(map: MapLibreMap, pin: HTMLElement, point: TooltipPoint, mountain?: MountainView) {
    const rect = pin.getBoundingClientRect();
    const bounds = map.getCanvas().getBoundingClientRect();
    const radius = Math.hypot(point.x + bounds.x - rect.x - rect.width / 2, point.y + bounds.y - rect.y - rect.height / 2);
    if (radius <= 12.5) return;
    const hits = competingHits(terrainHits(map, point, mountain).filter(hit => hit.paths.length && hit.distance <= 3));
    if (hits.length) return { hits, ambiguous: radius <= 16 || hits[0].distance > 2 };
}

function pinPreview(trigger: HTMLElement, root: HTMLElement): MapPreview {
    const pin = trigger.getBoundingClientRect();
    const frame = root.getBoundingClientRect();
    const anchor = { x: pin.x - frame.x + pin.width / 2, y: pin.y - frame.y + pin.height / 2 };
    const name = trigger.getAttribute('aria-label') ?? '';
    const index = trigger.dataset.cameraIndex;
    return index !== undefined ? { kind: 'camera', key: 'camera:' + index, trigger, anchor, index: Number(index) }
        : { kind: 'label', key: 'pin:' + (trigger.dataset.group ?? trigger.dataset.placeKey ?? name), trigger, anchor, label: [name, trigger.dataset.kind].filter(Boolean).join(' · ') };
}

export function connectMapPreviews(map: MapLibreMap, { identify, highlight, show }: PreviewHandlers) {
    const canvas = map.getCanvas();
    const root = map.getContainer().closest<HTMLElement>('.ski-map')!;
    let current: MapPreview | undefined;
    let dismissed: string | undefined;
    let dwell: number | undefined;
    let leave: number | undefined;
    let frame: number | undefined;
    let visible = false;
    const keep = () => {
        window.clearTimeout(leave);
        leave = undefined;
    };
    const captionChange = new MutationObserver(() => {
        if (current?.kind !== 'label' || !current.trigger) return;
        current = pinPreview(current.trigger, root);
        if (visible) show(current);
    });
    function clear() {
        captionChange.disconnect();
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        keep();
        window.clearTimeout(dwell);
        canvas.style.cursor = '';
        if (current) {
            if (current.trigger) delete current.trigger.dataset.preview;
            highlight();
            show();
            current = undefined;
        }
        visible = false;
    }
    function leaveTarget() {
        dismissed = undefined;
        if (!current || current.trigger?.matches(':focus-visible')) return;
        if (!visible) clear();
        else leave ??= window.setTimeout(clear, 170);
    }
    function enter(next: MapPreview, immediate = false) {
        keep();
        if (dismissed === next.key) return;
        dismissed = undefined;
        if (current?.key === next.key) return;
        clear();
        current = next;
        if (next.trigger) {
            next.trigger.dataset.preview = 'true';
            if (next.kind === 'label') captionChange.observe(next.trigger, { attributeFilter: ['aria-label'] });
        }
        canvas.style.cursor = 'pointer';
        highlight(next);
        const media = next.kind === 'camera' || (next.kind === 'road' && next.id.startsWith('camera:'));
        dwell = window.setTimeout(() => {
            visible = true;
            show(current);
        }, media ? 400 : immediate ? 0 : 180);
    }
    function move(event: PointerEvent) {
        if (event.pointerType === 'touch' || event.buttons || map.isMoving()) return;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            frame = undefined;
            if (map.isMoving() || !(event.target instanceof Element) || root.querySelector('.ski-layer-panel, dialog[open]')) return;
            if (event.target.closest('.ski-preview')) return keep();
            const rect = root.getBoundingClientRect();
            const x = event.clientX - rect.left, y = event.clientY - rect.top;
            const trigger = event.target.closest<HTMLElement>(triggerSelector);
            // A displaced card can put a neighboring camera in the path to it.
            // Let that pin start its own hover delay instead of keeping the old image.
            const anotherCamera = trigger?.matches('.ski-camera-pin') && trigger !== current?.trigger;
            if (visible && current && !anotherCamera) {
                const card = root.querySelector<HTMLElement>('.ski-preview');
                if (card && card.style.visibility !== 'hidden' && travellingToPreview(
                    { x: current.anchor.x + rect.left, y: current.anchor.y + rect.top },
                    { x: event.clientX, y: event.clientY }, card.getBoundingClientRect())) return keep();
            }
            if (trigger) {
                const line = trigger.matches('.ski-area-group') ? undefined : identify(new Point(x, y), trigger);
                return enter(line ?? pinPreview(trigger, root));
            }
            if (event.target !== canvas) return leaveTarget();
            const next = identify(new Point(x, y));
            if (next) enter(next);
            else leaveTarget();
        });
    }
    function focus(event: FocusEvent) {
        const trigger = event.target instanceof Element && event.target.closest<HTMLElement>(triggerSelector);
        if (trigger && trigger.matches(':focus-visible')) enter(pinPreview(trigger, root), true);
    }
    function blur(event: FocusEvent) {
        if (event.target === current?.trigger && !current.trigger.matches(':hover')) leaveTarget();
        dismissed = undefined;
    }
    function escape(event: KeyboardEvent) {
        if (event.key !== 'Escape' || event.defaultPrevented || !root.getClientRects().length ||
            root.querySelector('.ski-layer-panel') || document.querySelector('dialog[open]')) return;
        const panel = root.querySelector<HTMLDetailsElement>('.ski-map-status-key[open], .ski-map-attribution[open]');
        if (panel) {
            event.preventDefault();
            event.stopPropagation();
            panel.open = false;
            if (panel.contains(document.activeElement)) panel.querySelector('summary')?.focus({ preventScroll: true });
            return;
        }
        if (!current) return;
        const visibleBefore = visible && root.querySelector('.ski-preview')?.checkVisibility({ visibilityProperty: true });
        dismissed = current.key;
        clear();
        if (!visibleBefore) return;
        event.preventDefault();
        event.stopPropagation();
    }
    function exit() {
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        leaveTarget();
    }
    // MapLibre can emit movement events on an unchanged resize. A late
    // terrain update also invalidates canvas picks, but a stationary DOM
    // pin under the mouse or keyboard still owns its original dwell timer.
    function invalidate() {
        if (!current) return;
        if (!current.trigger || map.isMoving()) return clear();
        const pin = current.trigger;
        if (frame !== undefined) return;
        frame = requestAnimationFrame(() => {
            frame = undefined;
            if (current?.trigger !== pin) return;
            const { anchor } = pinPreview(pin, root);
            if (!pin.isConnected || !pin.matches(':hover, :focus-visible') ||
                Math.hypot(anchor.x - current.anchor.x, anchor.y - current.anchor.y) > 1) clear();
        });
    }
    const abort = new AbortController();
    const options = { signal: abort.signal };
    root.addEventListener('pointermove', move, options);
    root.addEventListener('pointerleave', exit, options);
    root.addEventListener('focusin', focus, options);
    root.addEventListener('focusout', blur, options);
    // A native button can still receive a click when a drag ends inside its
    // hit box. Track the full excursion, including a return to the start.
    let press: { id: number; x: number; y: number; tolerance: number } | undefined;
    let cancelled = false;
    function trackPress(event: PointerEvent) {
        if (!press || event.pointerId !== press.id) return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > press.tolerance) cancelled = true;
    }
    root.addEventListener('pointerdown', event => {
        if (!(event.target instanceof Element && event.target.closest('.ski-preview'))) clear();
        if (!event.isPrimary) {
            cancelled = true;
            return;
        }
        cancelled = false;
        press = event.target instanceof Element && event.target.closest(triggerSelector)
            ? { id: event.pointerId, x: event.clientX, y: event.clientY, tolerance: event.pointerType === 'touch' ? 10 : 5 }
            : undefined;
    }, options);
    document.addEventListener('pointermove', trackPress, options);
    document.addEventListener('pointerup', event => {
        trackPress(event);
        if (event.pointerId === press?.id) press = undefined;
    }, options);
    document.addEventListener('pointercancel', event => {
        if (event.pointerId !== press?.id) return;
        press = undefined;
        cancelled = true;
    }, options);
    document.addEventListener('keydown', escape, { ...options, capture: true });
    map.on('movestart', invalidate);
    map.on('resize', invalidate);
    return { clear, invalidate, cancelledPress: () => cancelled, dispose() {
        abort.abort();
        map.off('movestart', invalidate);
        map.off('resize', invalidate);
        clear();
    } };
}
