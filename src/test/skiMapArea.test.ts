import { expect, it } from 'vitest';
import { skiAreaMapPoint, skiAreas } from '../features/ski-status/catalog';
import { splitInterval } from '../features/ski-status/skiGroupLayout';
import { captureSkiMapArea, encodeSkiMapArea, readSkiMapArea, skiMapAreaContains } from '../features/ski-status/skiMapArea';
import { visibleResortIcons } from '../features/ski-status/skiMapLayers';

it('loads artwork at the start of a group split and keeps independent pins visible inside the viewport', () => {
    const [alta, snowbird, stowe] = ['alta', 'snowbird', 'stowe'].map(id => skiAreas.find(area => area.id === id)!);
    const [lon, lat] = skiAreaMapPoint(alta);
    const view = captureSkiMapArea([lon, lat], 5 - splitInterval, 400, 400,
        ([x, y]) => [lon + (x - 200) / 400, lat + (200 - y) / 400]);
    const appear = new Map([[alta.id, 5]]);
    const areas = [alta, snowbird, stowe];
    expect(visibleResortIcons(areas, { ...view, zoom: view.zoom - 0.01 }, appear)).toEqual(['snowbird']);
    expect(visibleResortIcons(areas, view, appear)).toEqual(['alta', 'snowbird']);
    expect(visibleResortIcons(areas, { ...view, zoom: 1 })).toEqual(['alta', 'snowbird']);
});

it('round-trips a geographic search on both sides of the antimeridian and excludes the back of the globe', () => {
    const captured = captureSkiMapArea([179, -43], 4, 480, 320, ([x, y]) => [179 + (x - 240) / 40, -43 + (160 - y) / 40]);
    const serialized = encodeSkiMapArea(captured);
    const reloaded = readSkiMapArea(new URLSearchParams({ mapArea: serialized }).get('mapArea'))!;
    const includes = skiMapAreaContains(reloaded);
    expect(serialized.length).toBeLessThan(1800);
    expect(reloaded.center).toEqual([179, -43]);
    expect(reloaded.zoom).toBe(4);
    expect(includes([177, -44])).toBe(true);
    expect(includes([-178, -43])).toBe(true);
    expect(includes([1, 43])).toBe(false);
    expect(includes([165, -43])).toBe(false);
    expect(includes([179, -36])).toBe(false);
    expect(readSkiMapArea(serialized.replace(/^1\./, '2.'))).toBeUndefined();
    expect(readSkiMapArea(serialized.replace(/[^.]+$/, 'z'.repeat(7)))).toBeUndefined();
});
