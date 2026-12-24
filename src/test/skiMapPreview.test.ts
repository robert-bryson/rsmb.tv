import { describe, expect, it, vi } from 'vitest';
import { lineUnderPin, previewPosition, travellingToPreview } from '../features/ski-status/mapPreview';
import { featureChoices } from '../features/ski-status/mapFeatures';
import { areaTerrainGroups } from '../features/ski-status/resortTerrainData';
import { view } from './helpers/skiMountains';
import { competingHits, selectedTerrainHit, terrainHits, terrainLine, terrainReport } from '../features/ski-status/resortTerrain';
import type { Map as MapLibreMap } from '../maps/maplibre';
import { overlaps } from '../maps/screenGeometry';

vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn() }));

describe('map preview placement', () => {
    const size = [640, 480] as const;
    it.each([[20, 20], [620, 20], [20, 460], [620, 460], [320, 240]])('fits wrapped text at %i, %i', (x, y) => {
        const box = previewPosition({ x, y }, ...size, 272, 184, [], 18)!;
        expect(box.left).toBeGreaterThanOrEqual(8);
        expect(box.top).toBeGreaterThanOrEqual(8);
        expect(box.right).toBeLessThanOrEqual(632);
        expect(box.bottom).toBeLessThanOrEqual(472);
        expect(overlaps(box, { left: x - 14, right: x + 14, top: y - 14, bottom: y + 14 })).toBe(false);
    });

    it('avoids controls and skips an obstructed card on a short map', () => {
        const toolbar = { left: 0, top: 0, right: 640, bottom: 125 };
        const anchor = { x: 200, y: 160 };
        expect(previewPosition(anchor, ...size, 240, 100, [toolbar], 20)?.top).toBe(180);
        expect(previewPosition(anchor, 320, 196, 240, 100, [toolbar], 20)).toBeUndefined();
        expect(previewPosition(anchor, 320, 196, 240, 250, [], 20)).toBeUndefined();
    });

    it('fits camera images diagonally above crowded lodge markers near the bottom edge', () => {
        const anchor = { x: 415, y: 715 };
        const obstacles = [
            { left: 240, right: 430, top: 625, bottom: 678 },
            { left: 444, right: 488, top: 693, bottom: 737 },
            { left: 518, right: 562, top: 683, bottom: 727 },
        ];
        const box = previewPosition(anchor, 1030, 790, 304, 260, obstacles, 26, true)!;
        expect(box.left).toBeGreaterThan(anchor.x);
        expect(box.bottom).toBeLessThan(anchor.y);
        expect(obstacles.some(rect => overlaps(rect, box))).toBe(false);
        expect(travellingToPreview(anchor, { x: 455, y: 675 }, box)).toBe(true);
    });

    it('fits an image in the gap between a village label and mid-mountain pins', () => {
        const obstacles = [
            { left: 467, right: 619, top: 714, bottom: 783 },
            { left: 488, right: 532, top: 395, bottom: 439 },
            { left: 679, right: 723, top: 608, bottom: 652 },
        ];
        const box = previewPosition({ x: 696, y: 743 }, 1030, 790, 304, 245, obstacles, 26, true)!;
        expect(box.top).toBeGreaterThan(439);
        expect(box.bottom).toBeLessThan(714);
        expect(obstacles.some(rect => overlaps(rect, box))).toBe(false);
    });

    it('keeps the SR-158 snapshot above the Powder Mountain base cluster', () => {
        const obstacles = [
            [10, 10, 781, 44], [197, 536, 145, 51], [360, 298, 149, 51], [124, 240, 135, 51],
            [6, 567, 157, 51], [485, 495, 44, 44], [308, 444, 44, 44], [358, 425, 44, 44],
            [429, 394, 44, 44], [333, 374, 44, 44], [358, 477, 44, 44], [264, 365, 44, 44], [495, 377, 44, 44],
        ].map(([left, top, w, h]) => ({ left, top, right: left + w, bottom: top + h }));
        const anchor = { x: 355, y: 396 };
        const box = previewPosition(anchor, 1030, 790, 304, 245, obstacles, 26, true)!;
        expect(box.left).toBeGreaterThan(509);
        expect(box.bottom).toBeLessThan(anchor.y);
        expect(obstacles.some(rect => overlaps(rect, box))).toBe(false);
        expect(travellingToPreview(anchor, { x: 462, y: 383 }, box)).toBe(true);
    });

    it('keeps the Breckenridge snow stake image above the nearby camera pins', () => {
        const obstacles = [
            [10, 10, 781, 44], [259, 581, 199, 51], [576, 177, 165, 51], [579, 232, 142, 51],
            [173, 77, 75, 51], [581, 338, 44, 44], [343, 373, 44, 44], [525, 533, 44, 44],
            [474, 521, 44, 44], [665, 421, 44, 44], [494, 294, 44, 44], [326, 322, 44, 44],
            [292, 390, 44, 44], [627, 338, 44, 44], [448, 352, 44, 44],
        ].map(([left, top, w, h]) => ({ left, top, right: left + w, bottom: top + h }));
        const box = previewPosition({ x: 470, y: 374 }, 1030, 790, 200, 234, obstacles, 26, true)!;
        expect(box.bottom).toBeLessThan(322);
        expect(obstacles.some(rect => overlaps(rect, box))).toBe(false);
    });

    it('finds space beyond a dense camera cluster before dropping the compact image', () => {
        const anchor = { x: 659, y: 493 };
        const cluster = { left: 422, top: 187, right: 1078, bottom: 707 };
        const toolbar = { left: 10, top: 10, right: 1142, bottom: 54 };
        const obstacles = [toolbar, cluster];
        expect(previewPosition(anchor, 1152, 910, 200, 220, obstacles, 26, true)).toBeUndefined();
        const card = previewPosition(anchor, 1152, 910, 200, 220, obstacles, 26, 'compact')!;
        expect(card.right).toBe(cluster.left - 3);
        expect(card.top).toBe(anchor.y - 110);
        expect(previewPosition(anchor, 1152, 910, 200, 220, [...obstacles,
            { ...cluster, left: 0, right: 422 }], 26, 'compact')).toBeUndefined();
    });

    it('protects diagonal travel across a gap without swallowing a neighboring marker', () => {
        const origin = { x: 150, y: 230 };
        const card = { left: 50, right: 250, top: 70, bottom: 200 };
        expect(travellingToPreview(origin, { x: 195, y: 215 }, card)).toBe(true);
        expect(travellingToPreview(origin, { x: 235, y: 215 }, card)).toBe(false);
        expect(travellingToPreview(origin, { x: 150, y: 240 }, card)).toBe(false);
    });
});

it('keeps a pin center, offers a choice on its rim and lets a lift win in the transparent padding', () => {
    const pin = document.createElement('button');
    pin.getBoundingClientRect = () => new DOMRect(100, 200, 44, 44);
    const map = {
        getCanvas: () => ({ getBoundingClientRect: () => new DOMRect(100, 200, 600, 500) }),
        getZoom: () => 13, getSource: () => true, getLayer: () => true,
        queryRenderedFeatures: () => [{
            layer: { id: 'ski-resort-lifts' }, properties: { name: 'Sky Express' },
            geometry: { type: 'LineString', coordinates: [[0, 22], [44, 22]] },
        }],
        project: ([x, y]: number[]) => ({ x, y }),
    } as unknown as MapLibreMap;
    expect(lineUnderPin(map, pin, { x: 22, y: 22 })).toBeUndefined();
    expect(lineUnderPin(map, pin, { x: 8, y: 22 })).toMatchObject({ ambiguous: true, hits: [{ title: 'Sky Express' }] });
    expect(lineUnderPin(map, pin, { x: 2, y: 22 })).toMatchObject({ ambiguous: false, hits: [{ title: 'Sky Express' }] });
});

it('ranks crossing lines by screen distance, merging tile copies and preserving separately identified runs', () => {
    const line = (id: number, name: string, coordinates: number[][]) => ({
        layer: { id: 'ski-resort-runs' }, properties: { name, group: 1 }, id, geometry: { type: 'LineString', coordinates },
    });
    const across = line(2, 'Crossing', [[0, 10], [30, 10]]);
    const north = line(3, 'North', [[10, 0], [10, 30]]);
    const parallel = line(4, 'North', [[14, 0], [14, 30]]);
    const map = {
        getZoom: () => 13, getSource: () => true, getLayer: () => true,
        queryRenderedFeatures: () => [parallel, across, { ...north }, north],
        project: ([x, y]: number[]) => ({ x, y }),
    } as unknown as MapLibreMap;
    const hits = terrainHits(map, { x: 10, y: 10 });
    expect(hits).toHaveLength(3);
    expect(competingHits(hits).map(hit => hit.title)).toEqual(['Crossing', 'North']);
    expect(competingHits(terrainHits(map, { x: 10, y: 16 })).map(hit => hit.title)).toEqual(['North']);
});

describe('terrain identity and geometry', () => {
    const group = areaTerrainGroups('heavenly')[0];
    const mountain = view('heavenly');
    const run = (start: number, extra = {}) => ({
        layer: { id: 'ski-resort-runs' }, properties: { name: "Liz's", group, difficulty: 'easy', use: 'downhill', ...extra },
        geometry: { type: 'LineString', coordinates: [[start, 0], [start + 10, 0]] },
    });
    function terrain(rendered: unknown[], source: unknown[] = []) {
        return {
            getZoom: () => 13, getSource: () => true, getLayer: (id: string) => id !== 'ski-lift-rail',
            queryRenderedFeatures: () => rendered, querySourceFeatures: vi.fn(() => source),
            project: ([x, y]: number[]) => ({ x, y }),
        } as unknown as MapLibreMap;
    }

    it('retains all distinct selected fragments and never substitutes the animation descent', () => {
        const map = terrain([run(10), run(0), run(10)], [run(20), run(10), run(30, { use: 'nordic' }), run(40, { difficulty: 'advanced' })]);
        const hits = terrainHits(map, { x: 1, y: 1 }, view('snowbird'));
        expect(hits).toHaveLength(1);
        expect(hits[0]).toMatchObject({ areaId: 'heavenly', distance: 1 });
        expect(hits[0].paths).toHaveLength(2);
        expect(map.querySourceFeatures).not.toHaveBeenCalled();
        const selected = selectedTerrainHit(map, hits[0]);
        expect(selected.paths).toHaveLength(3);
        expect(selected.paths).toContainEqual(run(20).geometry.coordinates);
        expect(terrainLine(selected, mountain)?.paths).toEqual(selected.paths);
        expect(hits[0].paths).toHaveLength(2);
    });

    it('keeps separate IDs, activities and grades while resolving loaded tiles by the original identifier', () => {
        const map = terrain([run(0), run(1, { difficulty: 'advanced' }), run(2, { use: 'nordic' }),
            run(3, { sourceId: 'runs:3' }), run(4, { sourceId: 'runs:4' }), { ...run(5), id: 0 }]);
        const hits = terrainHits(map, undefined);
        expect(hits).toHaveLength(6);
        const labels = featureChoices(hits).map(choice => choice.label);
        expect(new Set(labels).size).toBe(6);
        expect(labels[1]).toContain('downhill · advanced');
        expect(labels[2]).toContain('nordic');
        selectedTerrainHit(map, hits[3]);
        expect(map.querySourceFeatures).toHaveBeenLastCalledWith('ski-resort-terrain', {
            sourceLayer: 'runs', filter: ['all', ['==', ['get', 'group'], group], ['==', ['get', 'sourceId'], 'runs:3']],
        });
        selectedTerrainHit(map, hits[5]);
        expect(map.querySourceFeatures).toHaveBeenLastCalledWith('ski-resort-terrain', expect.objectContaining({
            filter: expect.arrayContaining([['==', ['id'], 0]]),
        }));
    });

    it('picks visible stations without assigning the status of a same-name lift or picking a hidden terminal', () => {
        const map = terrain([{ layer: { id: 'ski-resort-lift-stations' }, properties: { group, name: 'Sky Express' },
            geometry: { type: 'Point', coordinates: [8, 12] } }]);
        const point = { x: 8, y: 12 };
        const status = { lift: new Map([['Sky Express', { status: 'closed' as const, source: 'Operator' }]]), trail: new Map() };
        const [station] = terrainHits(map, point, mountain);
        expect(station).toMatchObject({ type: 'station', areaId: mountain.id, distance: 0 });
        expect(terrainReport(station, mountain, status).reported).toBeUndefined();
        expect(terrainLine(station, mountain)).toBeUndefined();
        expect(selectedTerrainHit(map, station)).toBe(station);
        expect(terrainHits(map, point, mountain, { status })).toEqual([]);
        expect(terrainHits(map, point, view('snowbird'), { status })).toHaveLength(1);
    });
});
