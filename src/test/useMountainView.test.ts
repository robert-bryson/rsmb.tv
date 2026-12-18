import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { skiAreas, type SkiArea } from '../features/ski-status/catalog';
import type { ResortReport } from '../features/ski-status/conditions';
import { loadMountainNetwork, type MountainNetwork } from '../features/ski-status/mountainNetwork';
import { useMountainView } from '../features/ski-status/useMountainView';

vi.mock('../features/ski-status/mountainNetwork', () => ({ loadMountainNetwork: vi.fn() }));

const load = vi.mocked(loadMountainNetwork);
const conditions = { reports: new Map(), feed: {}, reportsLoading: false, now: Date.parse('2026-12-17T18:00:00Z') };
const heavenly = skiAreas.find(area => area.id === 'heavenly')!;
const sunlight = skiAreas.find(area => area.id === 'sunlight-mountain-resort')!;
const network: MountainNetwork = {
    outline: [[-107.336, 39.4], [-107.337, 39.39]],
    lifts: [{ name: 'Example', kind: 'chair_lift', seats: 2, low: 2400, high: 2550, path: [[-107.336, 39.4], [-107.337, 39.39]] }],
};

beforeEach(() => { load.mockReset(); });

it('ignores a late response after a pan and reuses the last mountain on a return zoom', async () => {
    let finish!: (value: MountainNetwork) => void;
    const first = new Promise<MountainNetwork>(resolve => { finish = resolve; });
    load.mockReturnValueOnce(first).mockResolvedValueOnce(network);
    const initialProps: { area?: SkiArea } = { area: heavenly };
    const { result, rerender } = renderHook(({ area }) => useMountainView(area, conditions, { detail: true, planning: true }), { initialProps });
    expect(result.current.view).toBeUndefined();
    rerender({ area: sunlight });
    await waitFor(() => expect(result.current.view?.id).toBe(sunlight.id));
    const view = result.current.view;
    await act(async () => { finish({ ...network, lifts: [] }); });
    expect(result.current.view).toBe(view);
    expect(result.current.activePaths?.lifts).toEqual(network.lifts);
    rerender({});
    expect(result.current.activePaths).toBeUndefined();
    rerender({ area: sunlight });
    expect(result.current.activePaths?.lifts).toEqual(network.lifts);
    expect(load.mock.calls).toEqual([[heavenly.id], [sunlight.id]]);
});

it('keeps the same camera and network while the example preference changes', async () => {
    load.mockResolvedValueOnce(network);
    const { result, rerender } = renderHook((planning: boolean) => useMountainView(sunlight, conditions, { detail: true, planning }),
        { initialProps: false });
    await waitFor(() => expect(result.current.view?.mapped).toBe(true));
    const view = result.current.view;
    expect(result.current.activePaths).toBeUndefined();
    rerender(true);
    expect(result.current.activePaths?.examples.lifts).toBe(true);
    rerender(false);
    expect(result.current.activePaths).toBeUndefined();
    expect(result.current.view).toBe(view);
    expect(load).toHaveBeenCalledOnce();
});

it('retries a failed network on a return zoom and allows examples for a missing overview row', async () => {
    load.mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(network);
    const initialProps: { area?: SkiArea } = { area: sunlight };
    const overview = { file: 'test.json', overview: true, data: { version: 1 as const, generatedAt: '2026-12-17T18:00:00Z', reports: [] } };
    const snapshot = { ...conditions, feed: { reports: overview } };
    const { result, rerender } = renderHook(({ area }) =>
        useMountainView(area, snapshot, { detail: true, planning: true }), { initialProps });
    await waitFor(() => expect(result.current.networkFailed).toBe(true));
    expect(result.current.activePaths).toBeUndefined();
    rerender({});
    rerender({ area: sunlight });
    await waitFor(() => expect(result.current.activePaths?.examples.lifts).toBe(true));
    expect(load).toHaveBeenCalledTimes(2);
});

it.each([true, false])('limits the closure key to the paths in the overview with lifts = %s', async withLifts => {
    const at = '2026-12-17T18:00:00Z';
    const report: ResortReport = {
        areaId: sunlight.id, reportedAt: at, retrievedAt: at, status: 'limited',
        source: { name: 'Operator', url: 'https://example.test/mountain', exportable: false },
        terrain: { items: [{ kind: 'trail', id: 'run', name: 'Return', updatedAt: at, status: 'closed' }] },
    };
    load.mockResolvedValueOnce({
        ...network, lifts: withLifts ? network.lifts : undefined, trailNames: ['Return'],
        trails: [{ name: 'Return', use: 'downhill', path: network.outline }],
    });
    const snapshot = { ...conditions, reports: new Map([[report.areaId, report]]) };
    const { result, rerender } = renderHook((detail: boolean) => useMountainView(sunlight, snapshot, { detail, planning: true }),
        { initialProps: true });
    await waitFor(() => expect(result.current.hasClosures).toBe(true));
    rerender(false);
    expect(result.current.hasClosures).toBe(!withLifts);
    expect(load).toHaveBeenCalledOnce();
});
