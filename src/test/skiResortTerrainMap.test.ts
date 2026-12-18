import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import type { MountainLift } from '../features/ski-status/mountainNetwork';
import { mountainView } from '../features/ski-status/mountainView';
import { resortFootprintLayer, resortTerrainLabel, resortTerrainSource, syncResortTerrain, visibleTerrainConventions } from '../features/ski-status/resortTerrain';
import { resortTerrainGroups, resortTerrainMinZoom } from '../features/ski-status/resortTerrainData';
import type { FilterSpecification, LayerSpecification, Map as MapLibreMap, SourceSpecification } from '../maps/maplibre';

vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn() }));

const markers = 'resort-markers';
const pointer = { x: 10, y: 20 };

function mockMap(zoom = 13) {
    const layers = new Map<string, FilterSpecification | undefined>([[markers, undefined]]);
    const sources = new Set<string>();
    const renderer = {
        getZoom: vi.fn(() => zoom),
        getLayer: vi.fn((id: string) => layers.has(id)),
        getSource: vi.fn((id: string) => sources.has(id)),
        addSource: vi.fn<(id: string, source: SourceSpecification) => void>(id => { sources.add(id); }),
        addLayer: vi.fn<(layer: LayerSpecification, before: string) => void>(layer => {
            layers.set(layer.id, 'filter' in layer ? layer.filter : undefined);
        }),
        setFilter: vi.fn((id: string, filter: FilterSpecification) => { layers.set(id, filter); }),
        getFilter: (id: string) => layers.get(id),
        removeSource: vi.fn((id: string) => { sources.delete(id); }),
        removeLayer: vi.fn((id: string) => { layers.delete(id); }),
        queryRenderedFeatures: vi.fn((): object[] => []),
    };
    return { map: renderer as unknown as MapLibreMap, renderer };
}

describe('ski-status terrain overlay', () => {
    it('gathers each shared terrain group once and skips areas without data', () => {
        const area = skiAreas.find(item => item.id === 'heavenly')!;
        expect(resortTerrainGroups([area, area, { ...area, id: 'unknown-terrain' }])).toEqual(resortTerrainGroups([area]));
        expect(resortTerrainGroups([area]).length).toBeGreaterThan(0);
    });

    it('fills only mapped run polygons when adding terrain or changing resort groups', () => {
        const { map, renderer } = mockMap(resortTerrainMinZoom - 0.1);
        syncResortTerrain(map, 'missing-markers', [1]);
        syncResortTerrain(map, markers, [1]);
        expect(renderer.addSource).not.toHaveBeenCalled();

        renderer.getZoom.mockReturnValue(resortTerrainMinZoom);
        syncResortTerrain(map, markers, [1]);
        expect(renderer.addSource).toHaveBeenCalledWith(resortTerrainSource, expect.objectContaining({
            minzoom: resortTerrainMinZoom, url: expect.stringMatching(/^pmtiles:\/\/http/),
        }));
        const installed = [...renderer.addLayer.mock.calls];
        expect(installed.some(([layer]) => layer.id === resortFootprintLayer)).toBe(true);
        for (const [, before] of installed) expect(before).toBe(markers);

        const checkFilters = (groups: number[]) => {
            for (const [layer] of installed) {
                const filter = renderer.getFilter(layer.id);
                if (layer.id !== 'ski-resort-run-areas') expect(filter).toEqual(['in', ['get', 'group'], ['literal', groups]]);
            }
            const { filter: fills } = featureFilter(renderer.getFilter('ski-resort-run-areas'), 'filter');
            for (const group of [1, 2, 3]) {
                expect(fills({ zoom: 13 }, { type: 'LineString', properties: { group } })).toBe(false);
                expect(fills({ zoom: 13 }, { type: 'Polygon', properties: { group } })).toBe(groups.includes(group));
            }
        };
        checkFilters([1]);
        syncResortTerrain(map, markers, [2, 3]);
        expect(renderer.addSource).toHaveBeenCalledOnce();
        checkFilters([2, 3]);
        syncResortTerrain(map, markers, [3], true);
        checkFilters([3]);
    });

    it('collects the local difficulty keys from visible runs only while the run layer is active', () => {
        const { map, renderer } = mockMap();
        expect(visibleTerrainConventions(map)).toEqual([]);
        syncResortTerrain(map, markers, [1]);
        renderer.getZoom.mockReturnValue(resortTerrainMinZoom);
        expect(visibleTerrainConventions(map)).toEqual([]);
        expect(renderer.queryRenderedFeatures).not.toHaveBeenCalled();
        renderer.getZoom.mockReturnValue(13);
        renderer.queryRenderedFeatures.mockReturnValue(['japan', 'europe', undefined, 'japan'].map(convention => ({ properties: { convention } })));
        expect(visibleTerrainConventions(map)).toEqual(['default', 'europe', 'japan']);
        expect(renderer.queryRenderedFeatures).toHaveBeenCalledWith({ layers: ['ski-resort-runs'] });
    });

    it('keeps marker layers when it replaces or disables terrain', () => {
        const { map, renderer } = mockMap();
        syncResortTerrain(map, markers, [1]);
        syncResortTerrain(map, markers, [1], true);
        expect(renderer.removeSource).toHaveBeenCalledExactlyOnceWith(resortTerrainSource);
        expect(renderer.addSource).toHaveBeenCalledTimes(2);

        renderer.removeLayer(resortFootprintLayer);
        renderer.removeLayer.mockClear();
        syncResortTerrain(map, markers, []);
        expect(renderer.removeLayer).not.toHaveBeenCalledWith(resortFootprintLayer);
        expect(renderer.removeLayer).not.toHaveBeenCalledWith(markers);
        expect(renderer.removeSource).toHaveBeenCalledTimes(2);
        expect(map.getSource(resortTerrainSource)).toBeFalsy();
        expect(map.getLayer(markers)).toBeTruthy();
    });

    it('does not inspect terrain before it is available and returns no label at an empty point', () => {
        const { map, renderer } = mockMap();
        expect(resortTerrainLabel(map, pointer)).toBeUndefined();
        renderer.addSource(resortTerrainSource, { type: 'vector' });
        expect(resortTerrainLabel(map, pointer)).toBeUndefined();
        expect(renderer.queryRenderedFeatures).not.toHaveBeenCalled();

        syncResortTerrain(map, markers, []);
        syncResortTerrain(map, markers, [1]);
        expect(resortTerrainLabel(map, pointer)).toBeUndefined();
        expect(renderer.queryRenderedFeatures).toHaveBeenCalledOnce();
        renderer.getZoom.mockReturnValue(resortTerrainMinZoom - 1);
        expect(resortTerrainLabel(map, pointer)).toBeUndefined();
        expect(renderer.queryRenderedFeatures).toHaveBeenCalledOnce();
    });

    it('shows a seat count only when the inspected chair is unambiguous', () => {
        const { map, renderer } = mockMap();
        syncResortTerrain(map, markers, [1]);
        renderer.queryRenderedFeatures.mockReturnValue([{
            layer: { id: 'ski-resort-lifts' }, properties: { name: 'Top Lift', liftType: 'chair_lift' },
        }]);
        const view = mountainView(skiAreas.find(area => area.id === 'heavenly')!);
        const chair: MountainLift = { name: 'Top Lift', kind: 'chair_lift', seats: 4, low: 2000, high: 2200, path: [[0, 0], [0, 1]] };
        const states = { lift: new Map([['Top Lift', { status: 'on-hold' as const }]]), trail: new Map() };
        expect(resortTerrainLabel(map, pointer, { ...view, lifts: [chair] }, states)).toBe('Top Lift · 4-seat chair · On hold');
        expect(resortTerrainLabel(map, pointer, view, { ...states, lift: new Map() })).toBe('Top Lift · chair lift · Status unknown');
        expect(resortTerrainLabel(map, pointer, { ...view, lifts: [chair] })).toBe('Top Lift · 4-seat chair');
        expect(resortTerrainLabel(map, pointer, { ...view, lifts: [chair, { ...chair, seats: 2 }] })).toBe('Top Lift · chair lift');
    });

    it.each([
        ['ski-resort-lift-stations', { name: 'Summit' }, 'Summit · Lift station'],
        ['ski-resort-lifts', { name: 'Top Lift', liftType: 'chair_lift' }, 'Top Lift · chair lift'],
        ['ski-resort-lifts', {}, 'Lift'],
        ['ski-resort-runs', { ref: '7B', use: 'nordic', difficulty: 'easy' }, '7B · Nordic trail · easy'],
        ['ski-resort-runs', { use: 'unmapped', difficulty: 'other' }, 'Ski run'],
        ['ski-resort-runs', {}, 'Ski run'],
    ])('reads the mapped feature label from %s', (layer, properties, label) => {
        const { map, renderer } = mockMap();
        syncResortTerrain(map, markers, [1]);
        renderer.queryRenderedFeatures.mockReturnValue([{ layer: { id: layer }, properties }]);
        expect(resortTerrainLabel(map, pointer)).toBe(label);
    });
});
