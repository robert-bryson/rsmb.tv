import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import { sentinelCaptures, sentinelImagery, type ImageryMode } from '../features/ski-status/resortImagery';
import { useResortImagery } from '../features/ski-status/useResortImagery';

const heavenly = skiAreas.find(area => area.id === 'heavenly')!;
const whistler = skiAreas.find(area => area.id === 'whistler-blackcomb')!;
const latest = {
    id: 'S2C_MSIL2A_20261216T184801_R070_T11SKD_20261216T213317',
    bbox: [-120.49, 38.71, -119.19, 39.73],
    properties: { datetime: '2026-12-16T18:48:01.025000Z', 'eo:cloud_cover': 2.43 },
};
const older = {
    ...latest, id: 'S2B_MSIL2A_20260204T184801_R070_T11SKD_20260204T213317',
    properties: { datetime: '2026-02-04T18:48:01.025000Z', 'eo:cloud_cover': 0.1 },
};
const catalog = (...features: unknown[]) => Response.json({ features });

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('resort imagery', () => {
    it('uses one low-cloud scene per day, with the newest first, and pins all tiles to its acquisition', () => {
        const captures = sentinelCaptures({ features: [
            older,
            { ...latest, id: 'S2C_MSIL2A_EDGE', bbox: [-119.92, 38.71, -119.19, 39.73],
                properties: { ...latest.properties, 'eo:cloud_cover': 0 } },
            latest,
            { ...latest, id: 'S2C_MSIL2A_OVERLAP', properties: { ...latest.properties, 'eo:cloud_cover': 7 } },
        ] }, heavenly.location);
        expect(captures.map(scene => scene.id)).toEqual([latest.id, older.id]);
        const source = sentinelImagery(captures[0]);
        expect(source.tiles?.[0]).toContain('WebMercatorQuad/{z}/{x}/{y}@2x.png');
        expect(source.tiles?.[0]).toContain('item=' + latest.id);
        expect(source.bounds).toEqual(latest.bbox);
        expect(source.attribution).toContain('Contains modified Copernicus Sentinel data 2026');
    });

    it('formats the capture in the resort time zone and rejects invalid or off-mountain records', () => {
        const local = { ...heavenly.location, timeZone: 'Pacific/Auckland' };
        expect(sentinelCaptures({ features: [latest] }, local)[0].date).toBe('Dec 17, 2026');
        expect(sentinelCaptures({ features: [
            { ...latest, id: latest.id + '&assets=other' },
            { ...latest, properties: { ...latest.properties, datetime: 'invalid' } },
            { ...latest, properties: { ...latest.properties, 'eo:cloud_cover': 21 } },
            { ...latest, properties: { ...latest.properties, 's2:nodata_pixel_percentage': 100 } },
            { ...latest, properties: { ...latest.properties, 's2:nodata_pixel_percentage': -1 } },
            { ...latest, bbox: [0, 0, 1, 1] },
        ] }, heavenly.location)).toEqual([]);
    });

    it('rejects impossible scene bounds and oversized identifiers before creating raster sources', () => {
        expect(sentinelCaptures({ features: [
            { ...latest, bbox: [...heavenly.location.coordinates, ...heavenly.location.coordinates] },
            { ...latest, bbox: [-250, 36, -118, 40] },
            { ...latest, bbox: [-121, 36, -118, 91] },
            { ...latest, bbox: [-121, 36, 350, 40] },
            { ...latest, bbox: [-121, -101, -118, 40] },
            { ...latest, id: latest.id + 'A'.repeat(2048) },
        ] }, heavenly.location)).toEqual([]);
    });

    it('only queries on demand, ignores late responses and never borrows another resort’s date', async () => {
        let finish!: (response: Response) => void;
        const request = vi.fn<typeof fetch>()
            .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
            .mockResolvedValueOnce(catalog());
        vi.stubGlobal('fetch', request);
        const initialProps: { area: typeof heavenly; mode: ImageryMode } = { area: heavenly, mode: 'terrain' };
        const { result, rerender } = renderHook(({ area, mode }) => useResortImagery(area, mode), { initialProps });
        expect(request).not.toHaveBeenCalled();
        rerender({ area: heavenly, mode: 'sentinel-2' });
        expect(String(request.mock.calls[0][0])).toContain('collections=sentinel-2-l2a');
        rerender({ area: whistler, mode: 'sentinel-2' });
        expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
        await waitFor(() => expect(result.current.notice).toContain('No low-cloud'));
        await act(async () => finish(catalog(latest)));
        expect(result.current.source).toBeUndefined();
        expect(result.current.capture).toBeUndefined();
    });

    it('retries failed searches and rejects a saved scene outside the catalog', async () => {
        const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 }))
            .mockResolvedValueOnce(catalog(older, latest));
        vi.stubGlobal('fetch', request);
        const { result, rerender } = renderHook((id: string) => useResortImagery(heavenly, 'sentinel-2', id), { initialProps: 'unknown' });
        await waitFor(() => expect(result.current.notice).toContain('search unavailable'));
        act(() => result.current.retry?.());
        await waitFor(() => expect(result.current.notice).toContain('Saved capture unavailable'));
        expect(result.current.source).toBeUndefined();
        rerender(older.id);
        expect(result.current.capture?.date).toBe('Feb 4, 2026');
        expect(result.current.source?.tiles?.[0]).toContain(older.id);
        expect(result.current.notice).toContain('Loading imagery');
        act(() => result.current.onTileStatus('visible'));
        expect(result.current.notice).toBeUndefined();
        act(() => result.current.onTileStatus('outside'));
        expect(result.current.notice).toContain('Outside');
        rerender(latest.id);
        expect(result.current.notice).toContain('Loading imagery');
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('removes failed tiles and retries the same capture without a second catalog request', async () => {
        const request = vi.fn<typeof fetch>().mockResolvedValueOnce(catalog(older, latest));
        vi.stubGlobal('fetch', request);
        const { result } = renderHook(() => useResortImagery(heavenly, 'sentinel-2', older.id));
        await waitFor(() => expect(result.current.source).toBeDefined());
        const source = result.current.source;
        act(() => result.current.onTileStatus('failed'));
        expect(result.current.source).toBeUndefined();
        expect(result.current.notice).toBe('Image tiles unavailable.');
        act(() => result.current.retry?.());
        expect(result.current.source).toBe(source);
        expect(result.current.capture?.id).toBe(older.id);
        expect(request).toHaveBeenCalledOnce();
    });

    it('only enables the authenticated Esri service with a browser key and uses ArcGIS row/column order', async () => {
        vi.stubEnv('VITE_ARCGIS_API_KEY', '  ');
        vi.resetModules();
        expect((await import('../features/ski-status/resortImagery')).esriImagery).toBeUndefined();
        vi.stubEnv('VITE_ARCGIS_API_KEY', ' fixture/+& ');
        vi.resetModules();
        const { esriImagery } = await import('../features/ski-status/resortImagery');
        expect(esriImagery?.tiles).toEqual([
            'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=fixture%2F%2B%26',
        ]);
        expect(esriImagery?.tileSize).toBe(256);
        vi.resetModules();
    });
});
