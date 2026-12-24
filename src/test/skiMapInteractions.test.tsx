import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import { connectMapPreviews, type MapPreview } from '../features/ski-status/mapPreview';
import { SkiAreaGroups } from '../features/ski-status/SkiAreaGroups';
import type { SkiGroup } from '../features/ski-status/skiGroupLayout';
import type { Map as MapLibreMap } from '../maps/maplibre';

vi.mock('../maps/globe', () => ({ projectVisibleGlobeLocation: () => ({ x: 250, y: 120 }) }));
vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn(), Point: class {} }));

function setup() {
    const root = document.createElement('div');
    root.className = 'ski-map';
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    const pin = document.createElement('button');
    pin.className = 'ski-place-pin';
    pin.dataset.placeKey = 'test';
    pin.setAttribute('aria-label', 'Sky Deck');
    root.append(canvas, pin);
    document.body.append(root);
    vi.spyOn(root, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } });
    const moving = vi.fn(() => false);
    const map = {
        getContainer: () => root, getCanvas: () => canvas, getCanvasContainer: () => root,
        isMoving: moving, getZoom: () => 3, easeTo: vi.fn(), on: vi.fn(), off: vi.fn(),
    } as unknown as MapLibreMap;
    const identify = vi.fn<() => MapPreview | undefined>();
    const show = vi.fn(), highlight = vi.fn();
    const preview = connectMapPreviews(map, { identify, highlight, show });
    const pointer = (target: Element, type: string, init: PointerEventInit = {}) =>
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', ...init }));
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    return { root, canvas, pin, moving, map, identify, show, highlight, preview, pointer, escape };
}

describe('map interactions', () => {
    let ui: ReturnType<typeof setup>;
    beforeEach(() => {
        vi.useFakeTimers();
        ui = setup();
    });
    afterEach(() => {
        ui.preview.dispose();
        ui.root.remove();
        vi.useRealTimers();
    });

    it('highlights on the next frame, delays the label, and cancels the leave timer on reentry', () => {
        const { pin, pointer, show, highlight, root, preview, moving } = ui;
        pointer(pin, 'pointermove');
        vi.advanceTimersToNextFrame();
        expect(highlight).toHaveBeenCalledWith(expect.objectContaining({ label: 'Sky Deck' }));
        vi.advanceTimersByTime(179);
        expect(show).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(show).toHaveBeenCalledWith(expect.objectContaining({ key: 'pin:test' }));
        pointer(root, 'pointerleave');
        vi.advanceTimersByTime(145);
        pointer(pin, 'pointermove');
        vi.advanceTimersByTime(300);
        expect(show).toHaveBeenCalledTimes(1);
        moving.mockReturnValue(true);
        preview.invalidate();
        expect(pin.dataset.preview).toBeUndefined();
        expect(show).toHaveBeenLastCalledWith();
    });

    it('suppresses media during touch and drag, cancels fast passes, and waits 400 ms on stable camera pins', () => {
        const { pin, pointer, show, root, identify } = ui;
        pin.className = 'ski-camera-pin';
        pin.dataset.cameraIndex = '7';
        pointer(pin, 'pointermove', { pointerType: 'touch' });
        pointer(pin, 'pointermove', { buttons: 1 });
        vi.advanceTimersByTime(500);
        expect(identify).not.toHaveBeenCalled();
        pointer(pin, 'pointermove');
        vi.advanceTimersByTime(100);
        pointer(root, 'pointerleave');
        vi.advanceTimersByTime(500);
        expect(show).toHaveBeenCalledExactlyOnceWith();
        pointer(pin, 'pointermove');
        vi.advanceTimersToNextFrame();
        vi.advanceTimersByTime(399);
        expect(show).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ index: 7 }));
        pointer(root, 'pointerleave');
        vi.advanceTimersByTime(170);
        expect(show).toHaveBeenLastCalledWith();
    });

    it('switches cameras when the next pin lies between the first pin and its preview', () => {
        const { pin, pointer, root, show } = ui;
        pin.className = 'ski-camera-pin';
        pin.dataset.cameraIndex = '6';
        const next = document.createElement('a');
        next.className = 'ski-camera-pin';
        next.dataset.cameraIndex = '3';
        const card = document.createElement('div');
        card.className = 'ski-preview';
        root.append(next, card);
        vi.spyOn(pin, 'getBoundingClientRect').mockReturnValue(new DOMRect(28, 28, 44, 44));
        vi.spyOn(next, 'getBoundingClientRect').mockReturnValue(new DOMRect(87, 57, 44, 44));
        vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(120, 120, 304, 162));
        pointer(pin, 'pointermove', { clientX: 50, clientY: 50 });
        vi.advanceTimersByTime(450);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ index: 6 }));
        pointer(next, 'pointermove', { clientX: 109, clientY: 79 });
        vi.advanceTimersByTime(450);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ index: 3 }));
    });

    it('dismisses the top overlay first and leaves focus outside the map alone', () => {
        const { pin, pointer, root, escape, show } = ui;
        const card = document.createElement('div');
        card.className = 'ski-preview';
        card.checkVisibility = () => true;
        const key = document.createElement('details');
        key.className = 'ski-map-status-key';
        key.append(document.createElement('summary'));
        const layers = document.createElement('div');
        layers.className = 'ski-layer-panel';
        pointer(pin, 'pointermove');
        vi.advanceTimersByTime(220);
        key.open = true;
        root.append(card, key, layers);
        expect(escape()).toBe(true);
        expect(key.open).toBe(true);
        layers.remove();
        expect(escape()).toBe(false);
        expect(key.open).toBe(false);
        expect(pin.dataset.preview).toBe('true');
        expect(escape()).toBe(false);
        expect(document.activeElement).toBe(document.body);
        pointer(pin, 'pointermove');
        vi.advanceTimersByTime(250);
        expect(show).toHaveBeenCalledTimes(2);
        expect(escape()).toBe(true);
        pointer(root, 'pointerleave');
        pointer(pin, 'pointermove');
        vi.advanceTimersByTime(250);
        expect(pin.dataset.preview).toBe('true');
    });

    it.each([['mouse', 5], ['touch', 10]] as const)('cancels a %s drag even if it returns to the starting point', (pointerType, tolerance) => {
        const { pointer, pin, preview } = ui;
        pointer(pin, 'pointerdown', { pointerType });
        pointer(pin, 'pointerup', { clientX: tolerance });
        expect(preview.cancelledPress()).toBe(false);
        pointer(pin, 'pointerdown', { pointerType });
        pointer(document.body, 'pointermove', { clientX: tolerance + 1 });
        pointer(pin, 'pointerup');
        expect(preview.cancelledPress()).toBe(true);
        pointer(pin, 'pointerdown');
        pointer(pin, 'pointercancel');
        expect(preview.cancelledPress()).toBe(true);
        pointer(pin, 'pointerdown');
        pointer(pin, 'pointerdown', { isPrimary: false, pointerId: 2 });
        pointer(pin, 'pointerup');
        expect(preview.cancelledPress()).toBe(true);
        pointer(pin, 'pointerdown');
        expect(preview.cancelledPress()).toBe(false);
    });

    it('updates the caption of a focused resort group in place and zooms to its latest center', async () => {
        const { map, root, show, canvas, preview } = ui;
        const group: SkiGroup = { areas: skiAreas.slice(0, 2), appear: 0, split: 5, center: [0, 1] };
        const props = { mapRef: { current: map }, duration: 0 };
        const { rerender, unmount } = render(<SkiAreaGroups {...props} groups={[group]} />);
        const button = root.querySelector<HTMLButtonElement>('.ski-area-group')!;
        button.focus();
        vi.advanceTimersByTime(0);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ label: expect.stringContaining('2 ski areas') }));
        const updated: SkiGroup = { ...group, areas: [...group.areas].reverse(), center: [4, 5] };
        rerender(<SkiAreaGroups {...props} groups={[updated]} coverage={new Map([[group.areas[0].id, 'included']])} />);
        await Promise.resolve();
        expect(button).toHaveFocus();
        expect(button).toHaveTextContent('1/2');
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ label: expect.stringContaining('1 included') }));
        preview.invalidate();
        vi.advanceTimersToNextFrame();
        expect(button.dataset.preview).toBe('true');
        button.click();
        expect(canvas).toHaveFocus();
        expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [4, 5] }));
        rerender(<SkiAreaGroups {...props} groups={[]} />);
        expect(button.isConnected).toBe(false);
        unmount();
    });
});
