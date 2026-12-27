import { act, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkiMountainCompass, SkiMountainLabels } from '../features/ski-status/SkiMountainLabels';
import { SkiMountainMotion } from '../features/ski-status/SkiMountainMotion';
import { skiAreas } from '../features/ski-status/catalog';
import * as motion from '../features/ski-status/mountainMotion';
import type { MountainLift, MountainRun } from '../features/ski-status/mountainNetwork';
import { mountainView } from '../features/ski-status/mountainView';
import { mountainColors } from '../features/ski-status/resortTerrainData';
import { useMountainCameras } from '../features/ski-status/useMountainCameras';
import { view as resortView } from './helpers/skiMountains';
import type { Map as MapLibreMap } from '../maps/maplibre';

vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn() }));
vi.mock('../features/ski-status/SkiCameraPins', () => ({ SkiCameraPins: () => null, MountainCameraPreview: () => null }));

const chair: MountainLift = {
    name: 'Top', kind: 'chair_lift', seats: 4, low: 1200, high: 1400,
    path: [[1, 1], [1, 3]],
};
const run: MountainRun = { name: 'Return', grade: 'easy', convention: 'europe', path: [[2, 3], [2, 1]] };

function renderer() {
    const container = document.createElement('div');
    Object.defineProperties(container, { clientWidth: { value: 500 }, clientHeight: { value: 440 } });
    const map = {
        on: vi.fn(), off: vi.fn(), getContainer: () => container,
        getBearing: () => 35, getPitch: () => 0, getZoom: () => 13,
        project: ([lon, lat]: number[]) => ({ x: lon * 100, y: 420 - lat * 100 }),
        getSource: () => ({}), isSourceLoaded: vi.fn(() => true), isMoving: vi.fn(() => false),
    };
    const context = {
        measureText: (value: string) => ({ width: 7 * value.length }),
        save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clearRect: vi.fn(),
        fill: vi.fn(), fillRect: vi.fn(), roundRect: vi.fn(), arc: vi.fn(),
        stroke: vi.fn(), lineTo: vi.fn(), moveTo: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
    vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(440);
    const frame = vi.fn<(callback: FrameRequestCallback) => number>(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', frame);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    return { map, mapRef: { current: map as unknown as MapLibreMap }, context, frame, cancel };
}

describe('mountain overlays', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('keeps the layout listeners when a camera opens and clears the player on exit', async () => {
        const area = skiAreas.find(item => item.id === 'fernie-alpine-resort')!;
        const view = resortView(area.id);
        const hook = renderHook((focused: boolean) => useMountainCameras(focused ? area : undefined, view),
            { initialProps: true });
        await waitFor(() => expect(hook.result.current?.pins.length).toBeGreaterThan(0));
        const { map, mapRef } = renderer();
        const labels = () => <SkiMountainLabels mapRef={mapRef} view={view} units="metric" network peaks cameras={hook.result.current} />;
        const overlay = render(labels());
        expect(map.on).toHaveBeenCalled();
        act(() => hook.result.current!.open(0));
        expect(hook.result.current?.opened).toBe(0);
        overlay.rerender(labels());
        expect(map.off).not.toHaveBeenCalled();
        hook.rerender(false);
        expect(hook.result.current).toBeUndefined();
        hook.rerender(true);
        expect(hook.result.current?.pins.length).toBeGreaterThan(0);
        expect(hook.result.current?.opened).toBeUndefined();
    });

    it('checks label space again when status notices resize without a camera move', () => {
        const { map, mapRef } = renderer();
        const root = document.createElement('div');
        root.className = 'ski-map';
        const notices = document.createElement('div');
        notices.className = 'ski-map-notices';
        const key = document.createElement('div');
        notices.append(key);
        root.append(map.getContainer(), notices);
        const measure = vi.spyOn(key, 'getBoundingClientRect');
        const observe = vi.fn(), disconnect = vi.fn();
        let resize: () => void;
        vi.stubGlobal('ResizeObserver', class {
            constructor(update: () => void) { resize = update; }
            observe = observe;
            disconnect = disconnect;
        });
        const view = mountainView(skiAreas[0], { outline: chair.path, lifts: [chair] });
        const { unmount } = render(<SkiMountainLabels mapRef={mapRef} view={view} units="metric" network peaks />);
        expect(observe).toHaveBeenCalledWith(notices);
        measure.mockClear();
        act(() => resize());
        expect(measure).toHaveBeenCalledOnce();
        unmount();
        expect(disconnect).toHaveBeenCalledOnce();
    });

    it('marks the closed terminal in gray, places a long label, and releases all map listeners', () => {
        const { map, mapRef } = renderer();
        const view = mountainView(skiAreas[0], { outline: chair.path, lifts: [chair] });
        view.landmarks = [
            { kind: 'lift', point: [1, 3], title: 'Lift top', name: chair.name, estimatedM: chair.high },
            { kind: 'base', point: [3, 1], title: 'Base', name: 'Long Mountain Visitor Lodge' },
            { kind: 'peak', point: [4, 3], title: 'Summit', name: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
        ];
        const operations = { lift: new Map([[chair.name, { status: 'closed' as const, source: 'Operator' }]]), trail: new Map() };
        const { container, unmount } = render(<>
            <SkiMountainLabels mapRef={mapRef} view={view} units="metric" network peaks operations={operations} />
            <SkiMountainCompass mapRef={mapRef} />
        </>);
        const terminal = container.querySelector('[data-landmark="lift"]');
        expect(terminal?.querySelector('circle')?.parentElement).toHaveAttribute('fill', mountainColors.closed);
        expect(terminal?.textContent).toContain('Top');
        expect(container.querySelector('[data-landmark="base"]')?.querySelectorAll('text')).toHaveLength(3);
        expect(container.querySelector('[data-landmark="peak"]')?.textContent).toContain('…');
        expect(container.querySelector('g[transform="rotate(-35 14 14)"]')).toBeTruthy();
        unmount();
        expect(map.off.mock.calls).toEqual(map.on.mock.calls);
    });

    it('spaces chairs evenly uphill, draws smaller skiers downhill and stops on movement and unmount', () => {
        const { map, mapRef, context, frame, cancel } = renderer();
        const { unmount } = render(<SkiMountainMotion mapRef={mapRef} paths={{ lifts: [chair], runs: [run] }} runsVisible />);
        frame.mock.calls[0][0](1000);
        // Four quad chairs follow each other along a 200 px cable.
        const chairs = () => context.translate.mock.calls.map(([, y]) => y);
        const skiers = () => context.arc.mock.calls.filter(([, , radius]) => radius === 2.1).map(([, y]) => y);
        expect(context.arc.mock.calls.filter(args => args[2] === 1.6)).toHaveLength(4 * 4);
        expect(chairs()).toEqual([301.5, 251.5, 201.5, 151.5]);
        const downhill = skiers();
        expect(downhill).toHaveLength(2);
        expect(context.lineTo).toHaveBeenCalled();
        context.translate.mockClear();
        context.arc.mockClear();
        frame.mock.calls[1][0](2000);
        expect(chairs()).toEqual([295.5, 245.5, 195.5, 145.5]);
        expect(skiers()).toEqual(downhill.map(y => y + 11));
        map.on.mock.calls.find(([event]) => event === 'movestart')![1]();
        expect(cancel).toHaveBeenLastCalledWith(7);
        map.isMoving.mockReturnValue(true);
        frame.mockClear();
        document.dispatchEvent(new Event('visibilitychange'));
        expect(frame).not.toHaveBeenCalled();
        unmount();
        expect(map.off.mock.calls).toEqual(map.on.mock.calls);
    });

    it('samples only visible chairs when a tilted lift extends far beyond the camera', () => {
        const { map, mapRef, context, frame } = renderer();
        map.getPitch = () => 40;
        Object.assign(map, { getTerrain: () => null });
        // A terminal near the camera plane can project millions of pixels away.
        map.project = ([, lat]) => ({ x: 110, y: 130 + (3 - lat) * 30_000_000 });
        const position = vi.spyOn(motion, 'trackPosition');
        render(<SkiMountainMotion mapRef={mapRef} paths={{ lifts: [chair], runs: [] }} runsVisible />);
        frame.mock.calls[0][0](1000);
        expect(context.translate.mock.calls.length).toBeGreaterThanOrEqual(5);
        expect(position.mock.calls.length).toBeLessThan(10);
    });

    it('labels only visible motion and offers a closer zoom for short tracks', () => {
        const { mapRef, frame } = renderer();
        const change = vi.fn();
        const renderPaths = (lift: MountainLift, showRuns = false) =>
            <SkiMountainMotion mapRef={mapRef} onSceneChange={change} runsVisible={showRuns}
                paths={{ lifts: [lift], runs: [run], examples: { lifts: new Set(), runs: new Set([run.name]) } }} />;
        const { rerender } = render(renderPaths({ ...chair, path: [[1, 1], [1, 1.2]] }));
        expect(change).toHaveBeenLastCalledWith('zoom');
        expect(frame).not.toHaveBeenCalled();
        rerender(renderPaths({ ...chair, path: [[7, 1], [7, 3]] }));
        expect(change).toHaveBeenLastCalledWith(undefined);
        rerender(renderPaths(chair));
        expect(change).toHaveBeenLastCalledWith('reported');
        rerender(renderPaths(chair, true));
        expect(change).toHaveBeenLastCalledWith('illustrative');
    });

    it('shows examples only when a visible track survives the phone display limit', () => {
        const { mapRef } = renderer();
        const change = vi.fn();
        const runs = Array.from({ length: 9 }, (_, i) => ({ ...run, name: `Run ${i}` }));
        const renderRuns = (last: MountainRun) =>
            <SkiMountainMotion mapRef={mapRef} onSceneChange={change} runsVisible
                paths={{ lifts: [], runs: [...runs.slice(0, -1), last], examples: { lifts: new Set(), runs: new Set([last.name]) } }} />;
        const { rerender } = render(renderRuns(runs[8]));
        expect(change).toHaveBeenLastCalledWith('reported');
        // The only black run takes precedence over repeat colors.
        rerender(renderRuns({ ...runs[8], grade: 'expert' }));
        expect(change).toHaveBeenLastCalledWith('illustrative');
    });

    it('waits for the correct tile source and draws no skier in a wide overview', () => {
        const { map, mapRef, frame, context } = renderer();
        map.isSourceLoaded.mockReturnValue(false);
        map.getZoom = () => 10;
        const lifts = ['gondola', 'chair_lift', 'magic_carpet', 'rope_tow'].map(kind => ({ ...chair, seats: undefined, kind }));
        const { unmount } = render(<SkiMountainMotion mapRef={mapRef} paths={{ lifts, runs: [run] }} runsVisible />);
        expect(frame).not.toHaveBeenCalled();
        map.isSourceLoaded.mockReturnValue(true);
        const sourceReady = map.on.mock.calls.find(([event]) => event === 'sourcedata')![1];
        sourceReady({ isSourceLoaded: true, sourceId: 'unrelated-source' });
        sourceReady({ isSourceLoaded: false, sourceId: 'ski-mountain-overview' });
        expect(frame).not.toHaveBeenCalled();
        sourceReady({ isSourceLoaded: true, sourceId: 'ski-mountain-overview' });
        frame.mock.calls[0][0](1000);
        expect(context.arc).not.toHaveBeenCalled();
        expect(context.roundRect).toHaveBeenCalledTimes(8);
        expect(context.fillRect).toHaveBeenCalled();
        expect(context.lineTo).toHaveBeenCalled();
        unmount();
    });
});
