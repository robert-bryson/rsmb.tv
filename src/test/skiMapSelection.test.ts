import { afterEach, expect, it, vi } from 'vitest';
import type { LayerSpecification, Map as MapLibreMap } from '../maps/maplibre';
import { skiAreas } from '../features/ski-status/catalog';
import { addAreaLayers, addPassBadges, areaFeatures, selectionSource, syncAreaSelection } from '../features/ski-status/skiMapLayers';

const empty = areaFeatures([], 'default', new Map());
const selected = areaFeatures([skiAreas[0]], 'default', new Map());

function renderer() {
    const layers = new Map<string, LayerSpecification>();
    const visibility = new Map<string, string>();
    const setData = vi.fn();
    const setLayoutProperty = vi.fn((id: string, _key: string, value: string) => visibility.set(id, value));
    const context = {
        scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), stroke: vi.fn(),
        fill: vi.fn(), getImageData: vi.fn(), clearRect: vi.fn(), roundRect: vi.fn(), save: vi.fn(), restore: vi.fn(),
        clip: vi.fn(), drawImage: vi.fn(), arc: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const map = {
        getStyle: () => ({ layers: [] }),
        getSource: (id: string) => id === selectionSource ? { setData } : undefined,
        addSource: vi.fn(), addImage: vi.fn(), hasImage: () => true,
        addLayer(layer: LayerSpecification) {
            layers.set(layer.id, layer);
            visibility.set(layer.id, layer.layout?.visibility === 'none' ? 'none' : 'visible');
        },
        getLayer: (id: string) => layers.get(id),
        getLayoutProperty: (id: string) => visibility.get(id),
        setLayoutProperty,
    } as unknown as MapLibreMap;
    const selectionLayers = () => [...layers.values()].filter(layer => 'source' in layer && layer.source === selectionSource)
        .map(layer => visibility.get(layer.id));
    return { map, setData, setLayoutProperty, selectionLayers, visibility };
}

afterEach(() => vi.restoreAllMocks());

it('skips empty selection updates and keeps late pass badges in sync with selection changes', () => {
    const { map, setData, setLayoutProperty, selectionLayers, visibility } = renderer();
    addAreaLayers(map, selected, empty);
    addPassBadges(map, [{ family: 'ikon', image: new Image() }]);
    expect(selectionLayers()).toEqual(['none', 'none', 'none', 'none']);
    expect(visibility.get('ski-status-pass-badges')).toBe('visible');
    syncAreaSelection(map, empty);
    expect(setData).not.toHaveBeenCalled();

    syncAreaSelection(map, selected);
    expect(selectionLayers()).toEqual(['visible', 'visible', 'visible', 'visible']);
    const replacement = areaFeatures([skiAreas[1]], 'operatingStatus', new Map());
    setLayoutProperty.mockClear();
    syncAreaSelection(map, replacement);
    expect(setData).toHaveBeenLastCalledWith(replacement);
    expect(setLayoutProperty).not.toHaveBeenCalled();
    syncAreaSelection(map, empty);
    expect(setData).toHaveBeenLastCalledWith(empty);
    expect(selectionLayers()).toEqual(['none', 'none', 'none', 'none']);
});

it('shows late pass badges on a direct resort visit and ignores updates after style removal', () => {
    const { map, selectionLayers } = renderer();
    addAreaLayers(map, selected, selected);
    addPassBadges(map, [{ family: 'ikon', image: new Image() }]);
    expect(selectionLayers()).toEqual(['visible', 'visible', 'visible', 'visible']);
    const removed = { getSource: () => undefined } as unknown as MapLibreMap;
    expect(() => syncAreaSelection(removed, selected)).not.toThrow();
});
