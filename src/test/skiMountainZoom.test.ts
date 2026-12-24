import { describe, expect, it } from 'vitest';
import { mountainZoom } from '../features/ski-status/mountainZoom';
import { LngLat, type Map as MapLibreMap } from '../maps/maplibre';

type Update = Parameters<MapLibreMap['setTransformCameraUpdate']>[0];

function camera({ bearing = 160, pitch = 40, scale = 1 } = {}) {
    const events = new Map<string, (event: unknown) => void>();
    const state = { moving: false, maxPitch: 60 };
    let update: Update = null;
    const control = mountainZoom({
        on: (event: string, handler: (event: unknown) => void) => events.set(event, handler),
        setTransformCameraUpdate: (handler: Update) => { update = handler; },
        getContainer: () => ({ clientWidth: 800, clientHeight: 600 }),
        getCanvas: () => ({ getBoundingClientRect: () => ({ left: 30, top: 20, width: 800 * scale, height: 600 * scale }) }),
        getZoom: () => 11, getPitch: () => pitch, getBearing: () => bearing,
        getVerticalFieldOfView: () => 36.87, getMaxPitch: () => state.maxPitch, isMoving: () => state.moving,
    } as unknown as MapLibreMap);
    return {
        ...control, state,
        fire: (type: string, event: object = {}) => events.get(type)!(event),
        zoom: (zoom: number) => update?.({ zoom, bearing, pitch, center: new LngLat(-120, 39), elevation: 0, roll: 0 }),
    };
}

describe('mountain zoom gestures', () => {
    it('eases both axes through the transition and leaves detailed views alone', () => {
        const map = camera();
        map.follow(11, 160, true);
        expect(map.zoom(12)).toEqual({});
        expect(map.zoom(11)).toEqual({});
        expect(map.zoom(10.25)).toEqual({ bearing: 80, pitch: 20 });
        expect(map.zoom(9.5)).toEqual({ bearing: 0, pitch: 0 });
        expect(map.zoom(10.25)).toEqual({ bearing: 80, pitch: 20 });
        map.reset();
        expect(map.zoom(10)).toBeUndefined();
    });

    it('treats both south bearings as equivalent and respects off-curve shared angles', () => {
        const flat = camera({ bearing: -180, pitch: 0 });
        flat.follow(11, 180, false);
        expect(flat.zoom(10.25)).toEqual({ bearing: 90, pitch: 0 });
        const shared = camera({ bearing: 35, pitch: 20 });
        shared.follow(11, 160, true);
        expect(shared.zoom(10)).toBeUndefined();
        shared.follow(11, 35, true);
        expect(shared.zoom(9)).toEqual({ bearing: 0, pitch: 20 });
    });

    it('yields each axis to the user independently, including during a pinch', () => {
        const map = camera();
        map.follow(11, 160, true);
        map.fire('rotatestart');
        map.fire('pitchstart');
        map.state.moving = true;
        map.follow(11, 0, false);
        expect(map.zoom(9)).toEqual({ bearing: 0, pitch: 0 });
        map.fire('pitchstart', { originalEvent: {} });
        expect(map.zoom(9)).toEqual({ bearing: 0, pitch: 40 });
        map.fire('touchmove', { points: [{}, {}], point: { x: 660, y: 100 } });
        map.fire('rotatestart', { originalEvent: {} });
        expect(map.zoom(9)).toEqual({ bearing: 160, pitch: 40 });
        map.fire('moveend');
        map.resetTilt();
        expect(map.zoom(9)).toEqual({ bearing: 160, pitch: 0 });
        map.reset();
        map.state.moving = false;
        map.state.maxPitch = 0;
        map.fire('pitchstart', { originalEvent: {} });
        map.follow(11, 0, true);
        expect(map.zoom(9)).toEqual({ bearing: 160, pitch: 0 });
    });

    it('anchors wheel and pinch at the same map pixel, even on a scaled canvas', () => {
        const map = camera({ scale: 0.5 });
        map.follow(11, 160, true);
        map.fire('touchmove', { points: [{}, {}], point: { x: 660, y: 100 } });
        const pinch = map.zoom(10)?.center;
        expect(pinch?.lng).toBeLessThan(-120);
        expect(pinch?.lat).toBeLessThan(39);
        map.fire('touchmove', { points: [{}] });
        expect(map.zoom(10)?.center).toBeUndefined();
        map.fire('wheel', { originalEvent: { clientX: 360, clientY: 70 } });
        expect(map.zoom(10)?.center).toEqual(pinch);
        map.fire('moveend');
        expect(map.zoom(10)?.center).toBeUndefined();
    });

    it('skips the pointer adjustment while a hidden map has no canvas bounds', () => {
        const map = camera({ scale: 0 });
        map.follow(11, 160, true);
        map.fire('wheel', { originalEvent: { clientX: 150, clientY: 120 } });
        expect(map.zoom(10.25)).toEqual({ bearing: 80, pitch: 20 });
    });
});
