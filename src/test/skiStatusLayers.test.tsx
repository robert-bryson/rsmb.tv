import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from '../maps/maplibre';
import { SkiLayerPanel } from '../features/ski-status/SkiLayerPanel';
import {
    elevationLayer, imagerySource, naipDetailSource, reliefLayer, reliefSource, revealSkiMapOverlay, snowDepthLayer, snowDepthSource, surfaceSource,
    syncSkiMapOverlays, watchImagery,
} from '../features/ski-status/skiMapOverlays';
import { highwayShieldLayer, regionalRoadLayer, skiGlobeStyle } from '../features/ski-status/skiMapStyle';
import type { ResortImagery } from '../features/ski-status/useResortImagery';
import { naipImagery } from '../features/ski-status/usgsImagery';
import { view } from './helpers/skiMountains';

function mountainPanel() {
    return {
        colors: 'default', units: 'metric', indyDiscounts: false, terrain: true, snowDepth: false,
        resortTerrain: true, peaks: false, conventions: [], mountain: view('heavenly'),
        onChange: vi.fn(), onClose: vi.fn(),
    } as const;
}

function overlayMap() {
    const sources = new Map<string, { serialize: () => unknown }>();
    const layers = new Map<string, { paint?: Record<string, unknown> }>();
    const renderer = {
        setTerrain: vi.fn(),
        getTerrain: () => sources.has(surfaceSource) ? { source: surfaceSource } : null,
        getSource: (id: string) => sources.get(id),
        getLayer: (id: string) => layers.get(id),
        addSource: vi.fn((id: string, source: unknown) => { sources.set(id, { serialize: () => source }); }),
        addLayer: vi.fn<(layer: LayerSpecification, before: string) => void>(layer => { layers.set(layer.id, layer); }),
        removeLayer: vi.fn((id: string) => { layers.delete(id); }),
        removeSource: vi.fn((id: string) => { sources.delete(id); }),
        getPaintProperty: (id: string, key: string) => layers.get(id)?.paint?.[key],
        setPaintProperty: vi.fn((id: string, key: string, value: unknown) => {
            const layer = layers.get(id);
            if (layer) layer.paint = { ...layer.paint, [key]: value };
        }),
    };
    const map = renderer as unknown as MapLibreMap;
    return { renderer, map, sources, layers };
}

describe('ski-status map layers', () => {
    it('shows instructions, map keys, and independent overlay controls', () => {
        const onChange = vi.fn();
        const onClose = vi.fn();
        render(<SkiLayerPanel colors="pass" units="metric" indyDiscounts={false} terrain={false} snowDepth
            resortTerrain peaks conventions={['europe']} onChange={onChange} onClose={onClose} />);
        const markers = screen.getByLabelText('Map markers');
        expect(markers).toHaveFocus();
        expect(screen.getByRole('list', { name: 'Resort map key' })).toHaveTextContent('Multiple passes');
        expect(screen.getByRole('region', { name: 'Estimated snow depth (cm)' })).toHaveTextContent('1–5.1');
        expect(screen.getByRole('region', { name: 'Mapped runs and lifts' })).toHaveTextContent('European convention');
        fireEvent.change(markers, { target: { value: 'operatingStatus' } });
        fireEvent.click(screen.getByRole('checkbox', { name: 'Terrain relief' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Snow depth' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Ski terrain' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Mountain peaks' }));
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onChange.mock.calls).toEqual([['color', 'operatingStatus'], ['terrain', '1'], ['snowDepth', undefined], ['skiTerrain', '0'], ['peaks', '0']]);
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('explains the type of motion and does not present examples as current service', () => {
        const onMotionChange = vi.fn();
        const props = { ...mountainPanel(), onMotionChange };
        const { rerender } = render(<SkiLayerPanel {...props} motionEnabled illustrative />);
        const motion = screen.getByRole('checkbox', { name: 'Animate lifts and runs' });
        expect(motion).toBeChecked();
        expect(motion).toHaveAccessibleDescription(/Scheduled lifts can move before opening/);
        expect(screen.getByText(/Gold dots count seats/)).toBeVisible();
        expect(screen.getByRole('region', { name: 'Mountain landmarks' })).toHaveTextContent('No current status matches');
        expect(screen.queryByLabelText('Map markers')).toBeNull();
        fireEvent.click(motion);
        expect(onMotionChange).toHaveBeenCalledWith(false);

        rerender(<SkiLayerPanel {...props} motionEnabled={false} illustrative={false}
            operations={{ lift: new Map([['Sky Express', { status: 'closed', source: 'Operator' }]]), trail: new Map() }} />);
        const verified = screen.getByRole('checkbox', { name: 'Animate open lifts and runs' });
        expect(verified).not.toBeChecked();
        expect(verified).toHaveAccessibleDescription(/current open report/);
        expect(screen.queryByText(/Gold dots count seats/)).toBeNull();
        expect(screen.getByRole('region', { name: 'Mountain landmarks' })).toHaveTextContent('Gray marks reported closures');
    });

    it('keeps relief controls and offers a replacement when a saved image leaves the catalog', () => {
        const props = mountainPanel();
        const imagery: ResortImagery = {
            mode: 'sentinel-2', source: undefined, capture: undefined, retry: undefined, onTileStatus: vi.fn(),
            notice: 'Saved capture unavailable. Choose another date in Layers.',
            captures: [{
                id: 'S2B_MSIL2A_TEST', bounds: [-120, 38, -119, 39], datetime: '2026-02-04T18:48:01Z',
                date: 'Feb 4, 2026', cloud: 2.4,
            }],
        };
        const { rerender } = render(<SkiLayerPanel {...props} imagery={imagery} />);
        expect(screen.getByRole('status')).toHaveTextContent('Saved capture unavailable');
        const dates = screen.getByLabelText('Capture date');
        expect(dates).toHaveValue('');
        expect(screen.getByRole('option', { name: 'Choose a date' })).toBeDisabled();
        const capture = imagery.captures![0];
        fireEvent.change(dates, { target: { value: capture.id } });
        expect(props.onChange).toHaveBeenCalledWith('capture', capture.id);
        rerender(<SkiLayerPanel {...props} imagery={{ ...imagery, capture, notice: undefined, source: { type: 'raster' } }} />);
        expect(dates).toHaveDisplayValue('Feb 4, 2026 · 2% cloud');
        const relief = screen.getByRole('checkbox', { name: 'Terrain relief' });
        expect(relief).toHaveAccessibleDescription('Shown beneath imagery.');
        fireEvent.click(relief);
        expect(props.onChange).toHaveBeenCalledWith('terrain', '0');
        fireEvent.change(screen.getByLabelText('Resort imagery'), { target: { value: 'terrain' } });
        expect(props.onChange).toHaveBeenCalledWith('imagery', undefined);
    });

    it('installs hidden overlays below labels, reveals them once, and removes them cleanly', () => {
        const { renderer, map, sources, layers } = overlayMap();
        syncSkiMapOverlays(map, 'labels', false, true, 280);
        syncSkiMapOverlays(map, 'labels', true, true, 0);
        expect(renderer.addLayer.mock.calls.map(([layer, before]) => [layer.id, before])).toEqual([
            [snowDepthLayer, 'labels'], [reliefLayer, snowDepthLayer],
        ]);
        expect(renderer.getPaintProperty(snowDepthLayer, 'raster-opacity')).toBe(0);
        expect(renderer.getPaintProperty(snowDepthLayer, 'raster-fade-duration')).toBe(0);
        revealSkiMapOverlay(map, reliefSource, 280);
        revealSkiMapOverlay(map, reliefSource, 280);
        revealSkiMapOverlay(map, snowDepthSource, 0);
        expect(renderer.setPaintProperty.mock.calls.filter(([, key]) => key.endsWith('-transition'))).toEqual([
            [reliefLayer, 'hillshade-exaggeration-transition', { duration: 280 }], [snowDepthLayer, 'raster-opacity-transition', { duration: 0 }],
        ]);
        syncSkiMapOverlays(map, 'labels', false, false, 0);
        expect(layers.size).toBe(0);
        expect(sources.size).toBe(0);
    });

    it('changes photographs without replacing the elevation surface or dropping relief', () => {
        const { renderer, map, sources } = overlayMap();
        const show = (id?: string) => syncSkiMapOverlays(map, 'labels', true, true, 0, {
            range: [1500, 2500], tilted: true,
            imagery: id ? { type: 'raster', tiles: [`https://example.test/${id}/{z}/{x}/{y}`] } : undefined,
        });
        show();
        show('winter');
        show('winter');
        expect(renderer.addLayer).toHaveBeenCalledWith(expect.objectContaining({ id: imagerySource }), snowDepthLayer);
        expect(renderer.removeSource).not.toHaveBeenCalled();
        show('summer');
        expect(renderer.removeSource.mock.calls).toEqual([[imagerySource]]);
        expect(renderer.addSource.mock.calls.filter(([id]) => id === imagerySource)).toHaveLength(2);
        show();
        expect(sources.has(imagerySource)).toBe(false);
        expect(sources.has(reliefSource)).toBe(true);
        expect(renderer.setTerrain).toHaveBeenCalledOnce();
    });

    it('detects missing imagery without a final map event and stops checking when the layer changes', () => {
        vi.useFakeTimers();
        try {
            const events = new Map<string, () => void>();
            const tiles = { loaded: vi.fn().mockReturnValue(false), getRenderableIds: vi.fn().mockReturnValue([]) };
            const intersects = vi.fn().mockReturnValue(true);
            const map = {
                style: { tileManagers: { [imagerySource]: tiles } },
                isMoving: () => false, getBounds: () => ({ intersects }),
                on: (event: string, callback: () => void) => events.set(event, callback),
                off: (event: string) => events.delete(event),
            } as unknown as MapLibreMap;
            const report = vi.fn();
            const stop = watchImagery(map, { type: 'raster', bounds: [-120, 38, -119, 39] }, report);
            vi.advanceTimersToNextTimer();
            expect(report).not.toHaveBeenCalled();
            tiles.loaded.mockReturnValue(true);
            vi.advanceTimersToNextTimer();
            expect(report).toHaveBeenLastCalledWith('failed');
            tiles.getRenderableIds.mockReturnValue(['tile']);
            events.get('idle')!();
            expect(report).toHaveBeenLastCalledWith('visible');
            intersects.mockReturnValue(false);
            events.get('moveend')!();
            vi.advanceTimersToNextTimer();
            expect(report).toHaveBeenLastCalledWith('outside');
            // A single stalled request must not leave an unlimited polling loop.
            intersects.mockReturnValue(true);
            tiles.loaded.mockReturnValue(false);
            tiles.getRenderableIds.mockReturnValue([]);
            events.get('moveend')!();
            vi.advanceTimersByTime(15_000);
            expect(report).toHaveBeenLastCalledWith('failed');
            expect(vi.getTimerCount()).toBe(0);
            tiles.getRenderableIds.mockReturnValue(['partial']);
            events.get('moveend')!();
            vi.advanceTimersToNextTimer();
            expect(report).toHaveBeenLastCalledWith('visible');
            expect(vi.getTimerCount()).toBe(0);
            events.get('moveend')!();
            stop();
            expect(events.size).toBe(0);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('blends the aerial overview and close-up over relief without reloading the images', () => {
        const { map, sources, renderer } = overlayMap();
        const options = { imagery: naipImagery, tilted: true };
        syncSkiMapOverlays(map, 'labels', true, false, 0, options);
        const overview = sources.get(imagerySource);
        const detail = sources.get(naipDetailSource);
        expect(overview).toBeDefined();
        expect(detail).toBeDefined();
        syncSkiMapOverlays(map, 'labels', true, false, 0, { ...options, photoOpacity: 0.75, exaggeration: 1.25 });
        expect(sources.get(imagerySource)).toBe(overview);
        expect(sources.get(naipDetailSource)).toBe(detail);
        expect(renderer.getPaintProperty(imagerySource, 'raster-opacity')).toEqual([
            'interpolate', expect.any(Array), ['zoom'], 9.5, 0, 11, 0.75, 14, 0.75, 14.5, 0.5,
        ]);
        expect(renderer.getPaintProperty(naipDetailSource, 'raster-opacity')).toEqual(['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 0.5]);
        expect(renderer.setTerrain).toHaveBeenLastCalledWith({ source: surfaceSource, exaggeration: 1.25 });
        syncSkiMapOverlays(map, 'labels', true, false, 0);
        expect([...sources.keys()]).toEqual([reliefSource]);
    });

    it('updates the elevation range without rebuilding the surface and restores ordinary relief on exit', () => {
        const { renderer, map, sources, layers } = overlayMap();
        syncSkiMapOverlays(map, 'labels', true, true, 0, { range: [2000, 3000], tilted: true });
        const palette = renderer.getPaintProperty(elevationLayer, 'color-relief-color');
        expect(new Set(sources.keys())).toEqual(new Set([snowDepthSource, reliefSource, surfaceSource]));
        expect(renderer.setTerrain).toHaveBeenCalledWith({ source: surfaceSource, exaggeration: 1 });
        syncSkiMapOverlays(map, 'labels', true, true, 0, { range: [400, 420], tilted: true });
        expect(renderer.getPaintProperty(elevationLayer, 'color-relief-color')).not.toEqual(palette);
        expect(renderer.setTerrain).toHaveBeenCalledOnce();

        syncSkiMapOverlays(map, 'labels', true, true, 0);
        expect(renderer.setTerrain).toHaveBeenLastCalledWith(null);
        expect(new Set(sources.keys())).toEqual(new Set([snowDepthSource, reliefSource]));
        expect(layers.has(elevationLayer)).toBe(false);
        expect(renderer.addLayer).toHaveBeenLastCalledWith(expect.objectContaining({ id: reliefLayer }), snowDepthLayer);
    });

    it('can switch off hillshade while keeping a 3D surface and remove it later', () => {
        const { map, sources, layers } = overlayMap();
        syncSkiMapOverlays(map, 'labels', true, false, 0, { range: [500, 900], tilted: true });
        syncSkiMapOverlays(map, 'labels', false, false, 0, { range: [500, 900], tilted: true });
        expect([...sources.keys()]).toEqual([surfaceSource]);
        expect(layers.size).toBe(0);
        syncSkiMapOverlays(map, 'labels', false, false, 0);
        expect(sources.size).toBe(0);
    });

    it('blends a zoom preview without dimming a wide mountain that needs the same zoom', () => {
        const { map, renderer } = overlayMap();
        const range: [number, number] = [500, 900];
        syncSkiMapOverlays(map, 'labels', true, false, 0, { range });
        revealSkiMapOverlay(map, reliefSource, 0);
        const opacity = () => renderer.getPaintProperty(elevationLayer, 'color-relief-opacity');
        expect(opacity()).toEqual(['interpolate', expect.any(Array), ['zoom'], 9.5, 0, 11, 1]);
        syncSkiMapOverlays(map, 'labels', true, false, 0, { range, detailZoom: 9 });
        expect(opacity()).toEqual(['interpolate', expect.any(Array), ['zoom'], 7.5, 0, 9, 1]);
        syncSkiMapOverlays(map, 'labels', true, false, 0, { range });
        expect(opacity()).toEqual(['interpolate', expect.any(Array), ['zoom'], 9.5, 0, 11, 1]);
        expect(renderer.addSource).toHaveBeenCalledOnce();
    });

    it('paints the first shaded 3D frame at full strength even when motion is enabled', () => {
        const renderer = {
            getLayer: (id: string) => id === elevationLayer || id === reliefLayer,
            getPaintProperty: () => 0,
            getTerrain: () => ({ source: 'ski-surface-dem' }),
            setPaintProperty: vi.fn(),
        };
        revealSkiMapOverlay(renderer as unknown as MapLibreMap, reliefSource, 280);
        expect(renderer.setPaintProperty).toHaveBeenCalledWith(elevationLayer, 'color-relief-opacity-transition', { duration: 0 });
        expect(renderer.setPaintProperty).toHaveBeenCalledWith(elevationLayer, 'color-relief-opacity', expect.any(Array));
        expect(renderer.setPaintProperty).toHaveBeenCalledWith(reliefLayer, 'hillshade-exaggeration-transition', { duration: 0 });
    });

    it('adds roads to vector basemaps and includes shields only when glyphs are present', () => {
        const base: StyleSpecification = {
            version: 8,
            sources: { basemap: { type: 'vector', tiles: ['https://example.test/{z}/{x}/{y}.pbf'] } },
            layers: [
                { id: 'landuse', type: 'fill', source: 'basemap', 'source-layer': 'landuse', minzoom: 1 },
                { id: 'roads', type: 'line', source: 'basemap', 'source-layer': 'roads' },
                { id: 'places', type: 'symbol', source: 'basemap', 'source-layer': 'places' },
            ],
        };
        const layerIds = (style: StyleSpecification) => style.layers.map(layer => layer.id);
        expect(layerIds(skiGlobeStyle(undefined, base))).toEqual(['landuse', 'roads', regionalRoadLayer, 'places']);
        const result = skiGlobeStyle(undefined, { ...base, glyphs: 'https://example.test/{fontstack}/{range}.pbf' });
        expect(layerIds(result)).toEqual(['landuse', 'roads', regionalRoadLayer, highwayShieldLayer, 'places']);
        expect(result.layers[0].minzoom).toBe(3);
        expect(base.layers[0].minzoom).toBe(1);
        expect(skiGlobeStyle(undefined, { ...base, sources: {}, layers: [] })).toMatchObject({
            layers: [],
            projection: { type: ['interpolate', ['linear'], ['zoom'], 7.5, 'vertical-perspective', 8.5, 'mercator'] },
        });
    });

    it('keeps the basemap boundary colors and dashes when applying the state fade', () => {
        const base: StyleSpecification = {
            version: 8,
            sources: { basemap: { type: 'vector', tiles: ['https://example.test/{z}/{x}/{y}.pbf'] } },
            layers: [
                { id: 'boundary_state', type: 'line', source: 'basemap', 'source-layer': 'boundaries', minzoom: 4,
                    paint: { 'line-color': '#676772', 'line-dasharray': [1, 2, 3] },
                },
                { id: 'boundary_country_inner', type: 'line', source: 'basemap', 'source-layer': 'boundaries', minzoom: 0,
                    paint: { 'line-opacity': 1 },
                },
            ],
        };
        const [state, country] = skiGlobeStyle(undefined, base).layers;
        expect(state).toMatchObject({ minzoom: 3, paint: { 'line-color': '#676772', 'line-dasharray': [1, 2, 3] } });
        expect(country).toEqual(base.layers[1]);
        expect(base.layers[0].minzoom).toBe(4);
    });
});
