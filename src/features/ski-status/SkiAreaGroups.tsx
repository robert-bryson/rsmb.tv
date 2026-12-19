import { useLayoutEffect, useRef, type RefObject } from 'react';
import { projectVisibleGlobeLocation } from '../../maps/globe';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import { skiAreaMapPoint, type SkiArea } from './catalog';
import { isSkiingStatus, type ResortStatus } from './conditions';
import type { AccessStatus } from './regionComparison';
import { groupWeight, splitInterval, type SkiGroup } from './skiGroupLayout';

interface Props {
    mapRef: RefObject<MapLibreMap | null>;
    groups: readonly SkiGroup[];
    selected?: SkiArea;
    statuses?: ReadonlyMap<string, ResortStatus>;
    coverage?: ReadonlyMap<string, AccessStatus>;
    duration: number;
}

function badge(areas: SkiArea[], coverage?: Props['coverage'], statuses?: Props['statuses']) {
    if (coverage) {
        const included = areas.filter(area => coverage.get(area.id) === 'included').length;
        return { text: `${included}/${areas.length}`, label: `${included} included of ${areas.length} partners` };
    }
    if (statuses) {
        const reporting = areas.filter(area => (statuses.get(area.id) ?? 'unknown') !== 'unknown');
        const skiing = reporting.filter(area => isSkiingStatus(statuses.get(area.id)!)).length;
        return {
            text: reporting.length ? `${skiing}/${reporting.length}` : `${areas.length} ?`,
            label: `${skiing} reporting skiing, ${reporting.length} current reports among ${areas.length} resorts`,
        };
    }
    return { text: String(areas.length), label: `${areas.length} ski areas` };
}

// A screen-space button works with the globe and the offline background,
// which has no glyph service. Keep zoom frames out of React's render loop.
export function SkiAreaGroups({ mapRef, groups, selected, coverage, statuses, duration }: Props) {
    const nodes = useRef(new Map<string, HTMLButtonElement>());
    useLayoutEffect(() => {
        const buttons = nodes.current;
        return () => {
            for (const button of buttons.values()) button.remove();
            buttons.clear();
        };
    }, []);
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const container = map.getCanvasContainer();
        const buttons = nodes.current;
        const zoomIn = (event: MouseEvent, group: SkiGroup) => {
            event.stopPropagation();
            map.getCanvas().focus({ preventScroll: true });
            const zoom = Math.max(map.getZoom() + 1, group.split + 0.15);
            map.easeTo({ center: group.center, zoom, duration: duration * Math.min(2, Math.sqrt(zoom - map.getZoom())) });
        };
        // Preserve focus across the minute clock, even when a filter rebuilds
        // equivalent group objects. Only a membership change replaces a pin.
        const largestFirst = groups.slice().sort((a, b) => b.areas.length - a.areas.length).map(group => {
            const key = group.areas.map(area => area.id).sort().join(',');
            const { text, label } = badge(group.areas, coverage, statuses);
            const action = `Zoom to ${label} near ${group.areas[0].name}`;
            const caption = label.startsWith(text) ? action : `${text} · ${action}`;
            const existing = buttons.get(key);
            if (existing) {
                existing.onclick = event => zoomIn(event, group);
                if (existing.textContent !== text) existing.textContent = text;
                if (existing.getAttribute('aria-label') !== caption) existing.setAttribute('aria-label', caption);
            }
            return { group, key, text, caption };
        });
        const keys = new Set(largestFirst.map(row => row.key));
        for (const [key, button] of buttons) {
            if (!keys.has(key)) {
                button.remove();
                buttons.delete(key);
            }
        }
        const update = () => {
            const zoom = map.getZoom();
            const { clientWidth, clientHeight } = map.getContainer();
            const pin = selected && projectVisibleGlobeLocation(map, skiAreaMapPoint(selected));
            const occupied = pin ? [{ x: pin.x, y: pin.y, halfWidth: 22 }] : [];
            for (const { group, key, text, caption } of largestFirst) {
                const weight = groupWeight(group, zoom);
                const point = weight > 0 && projectVisibleGlobeLocation(map, group.center);
                let button = buttons.get(key);
                if (!point || point.x < 0 || point.y < 0 || point.x > clientWidth || point.y > clientHeight) {
                    if (button) button.hidden = true;
                    continue;
                }
                if (!button) {
                    button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'ski-area-group';
                    button.textContent = text;
                    button.setAttribute('aria-label', caption);
                    button.dataset.group = key;
                    button.onclick = event => zoomIn(event, group);
                    button.addEventListener('dblclick', event => event.stopPropagation());
                    buttons.set(key, button);
                    container.append(button);
                }
                // The globe compresses distances near the horizon. Nudge a
                // smaller count clear without changing which areas it covers.
                const active = zoom >= group.appear - splitInterval / 2 && zoom < group.split - splitInterval / 2;
                const halfWidth = Math.max(18, 9 + button.textContent!.length * 4);
                let y = point.y;
                if (active) {
                    const neighbors = occupied.filter(other => Math.abs(other.x - point.x) < other.halfWidth + halfWidth + 3);
                    if (neighbors.some(other => Math.abs(other.y - y) < 37)) {
                        const edges = neighbors.flatMap(other => [other.y - 38, other.y + 38]);
                        y = edges.sort((a, b) => Math.abs(a - point.y) - Math.abs(b - point.y))
                            .find(edge => edge > 17 && edge < clientHeight - 17 && Math.abs(edge - point.y) < 54
                                && neighbors.every(other => Math.abs(other.y - edge) >= 37)) ?? y;
                    }
                    occupied.push({ x: point.x, y, halfWidth });
                }
                button.hidden = false;
                button.inert = !active;
                button.style.opacity = String(weight);
                button.style.transform = `translate(${point.x}px,${y}px) translate(-50%,-50%) scale(${0.82 + 0.18 * weight})`;
            }
        };
        update();
        map.on('move', update);
        map.on('resize', update);
        return () => {
            map.off('move', update);
            map.off('resize', update);
        };
    }, [mapRef, groups, selected, coverage, statuses, duration]);
    return null;
}
