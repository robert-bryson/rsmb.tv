import { afterEach, expect, it, vi } from 'vitest';
import { createSkiMap } from '../features/ski-status/skiMapStartup';
import { getWorkerCount, setWorkerCount } from '../maps/maplibre';

const construct = vi.hoisted(() => vi.fn());
vi.mock('../maps/maplibre', () => {
    let workers = 3;
    return {
        getWorkerCount: () => workers,
        setWorkerCount: vi.fn((count: number) => { workers = count; }),
        Map: class {
            constructor() { construct(workers); }
        },
    };
});

afterEach(() => {
    setWorkerCount(3);
    vi.clearAllMocks();
});

it.each([
    { wide: false, zoom: undefined, expected: 1 },
    { wide: false, zoom: 6.99, expected: 1 },
    { wide: false, zoom: 7, expected: 3 },
    { wide: false, zoom: 9, expected: 3 },
    { wide: true, zoom: 1, expected: 3 },
])('starts $expected workers at zoom $zoom with wide layout $wide', ({ wide, zoom, expected }) => {
    createSkiMap({ container: 'map', zoom }, wide);
    expect(construct).toHaveBeenCalledExactlyOnceWith(expected);
    expect(getWorkerCount()).toBe(3);
});

it('does not change an existing one-worker default', () => {
    setWorkerCount(1);
    vi.mocked(setWorkerCount).mockClear();
    createSkiMap({ container: 'map', zoom: 1 }, false);
    expect(setWorkerCount).not.toHaveBeenCalled();
});

it('restores the shared worker default when WebGL initialization fails', () => {
    construct.mockImplementationOnce(() => { throw new Error('WebGL unavailable'); });
    expect(() => createSkiMap({ container: 'map' }, false)).toThrow('WebGL unavailable');
    expect(construct).toHaveBeenCalledExactlyOnceWith(1);
    expect(getWorkerCount()).toBe(3);
});
