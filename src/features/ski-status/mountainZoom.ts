import { MercatorCoordinate, type Map as MapLibreMap } from '../../maps/maplibre';
import type { TooltipPoint } from '../../maps/screenGeometry';
import { mountainPitch, mountainWeight } from './mountainView';

// MapLibre has already zoomed and panned around the pointer when the camera
// transform runs. Offset the center by just the change in the pointer's
// projection onto the Mercator plane as the camera turns and flattens.
function groundOffset(point: TooltipPoint, distance: number, bearing: number, pitch: number) {
    const a = bearing * Math.PI / 180, p = pitch * Math.PI / 180;
    const scale = 1 / (1 + point.y * Math.tan(p) / distance);
    const x = point.x * scale, y = point.y * scale / Math.cos(p);
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

export function mountainZoom(map: MapLibreMap) {
    let manualHeading = false;
    let manualTilt = false;
    let pivot: TooltipPoint | undefined;
    map.on('wheel', ({ originalEvent }) => {
        const rect = map.getCanvas().getBoundingClientRect();
        // Touch points are in map pixels. Wheel events use viewport pixels,
        // which can differ when a parent scales the canvas.
        const { clientWidth, clientHeight } = map.getContainer();
        pivot = rect.width && rect.height ? {
            x: ((originalEvent.clientX - rect.left) / rect.width - 0.5) * clientWidth,
            y: ((originalEvent.clientY - rect.top) / rect.height - 0.5) * clientHeight,
        } : undefined;
    });
    map.on('touchmove', ({ point, points }) => {
        const { clientWidth, clientHeight } = map.getContainer();
        pivot = points.length === 2 ? { x: point.x - clientWidth / 2, y: point.y - clientHeight / 2 } : undefined;
    });
    map.on('moveend', () => { pivot = undefined; });
    map.on('rotatestart', event => { if (event.originalEvent) manualHeading = true; });
    map.on('pitchstart', event => { if (event.originalEvent && map.getMaxPitch()) manualTilt = true; });

    function reset() {
        manualHeading = false;
        manualTilt = false;
        pivot = undefined;
        map.setTransformCameraUpdate(null);
    }

    // Bind each axis to the last settled camera. Respect a shared angle off
    // the curve, and yield to a twist or tilt even in the middle of a pinch.
    function follow(full: number, uphill: number, tilted: boolean) {
        if (map.isMoving()) return;
        const zoom = map.getZoom();
        const weight = mountainWeight(zoom, full);
        // MapLibre can wrap due south to either +180 or -180.
        const difference = Math.abs(map.getBearing() - uphill * weight);
        const heading = uphill !== 0 && Math.min(difference, 360 - difference) < 0.05;
        const tilt = tilted && Math.abs(map.getPitch() - mountainPitch * weight) < 0.05;
        if (!heading && !tilt) {
            map.setTransformCameraUpdate(null);
            return;
        }
        const distance = map.getContainer().clientHeight / (2 * Math.tan(map.getVerticalFieldOfView() * Math.PI / 360));
        map.setTransformCameraUpdate(next => {
            if (next.zoom === zoom || (next.zoom >= full && zoom >= full)) return {};
            const t = mountainWeight(next.zoom, full);
            const bearing = heading && !manualHeading ? uphill * t : next.bearing;
            const pitch = tilt && !manualTilt ? mountainPitch * t : next.pitch;
            if (!pivot || !distance || (bearing === next.bearing && pitch === next.pitch)) return { bearing, pitch };
            const from = groundOffset(pivot, distance, next.bearing, next.pitch);
            const to = groundOffset(pivot, distance, bearing, pitch);
            const center = MercatorCoordinate.fromLngLat(next.center);
            const size = 512 * 2 ** next.zoom;
            center.x += (from.x - to.x) / size;
            center.y += (from.y - to.y) / size;
            return { bearing, pitch, center: center.toLngLat() };
        });
    }
    return { follow, reset, resetTilt: () => { manualTilt = false; } };
}
