import { useEffect, useMemo, useState } from 'react';
import type { SkiArea } from './catalog';
import { esriImagery, findSentinelCaptures, mapterhornImagery, sentinelImagery, type ImageryMode, type SentinelCapture } from './resortImagery';
import { hasNaip, naipImagery } from './usgsImagery';
import type { ImageryTileStatus } from './skiMapOverlays';

export function useResortImagery(area: SkiArea | undefined, mode: ImageryMode, captureId?: string) {
    const search = mode === 'sentinel-2' ? area : undefined;
    const [result, setResult] = useState<{ area: SkiArea; captures: SentinelCapture[] | null }>();
    if (result && result.area !== search) setResult(undefined);
    useEffect(() => {
        if (!search || result) return;
        const controller = new AbortController();
        void findSentinelCaptures(search.location, controller.signal).then(captures => {
            if (!controller.signal.aborted) setResult({ area: search, captures });
        }, () => {
            if (!controller.signal.aborted) setResult({ area: search, captures: null });
        });
        return () => controller.abort();
    }, [search, result]);

    const captures = result?.area === search ? result?.captures : undefined;
    // Only a scene returned for this mountain can supply a tile URL.
    const capture = captureId ? captures?.find(scene => scene.id === captureId) : captures?.[0];
    const missingCapture = Boolean(captures?.length && !capture);
    const naip = area && hasNaip(area);
    const source = useMemo(() => {
        if (!area) return;
        if (mode === 'naip') return naip ? naipImagery : undefined;
        if (mode === 'mapterhorn') return mapterhornImagery;
        if (mode === 'esri') return esriImagery;
        if (capture) return sentinelImagery(capture);
    }, [area, mode, capture, naip]);
    const [tiles, setTiles] = useState<{ source: NonNullable<typeof source>; status: ImageryTileStatus }>();
    if (tiles && tiles.source !== source) setTiles(undefined);
    const failed = tiles?.status === 'failed';
    const unavailable = mode === 'esri' && !esriImagery ? 'Esri imagery isn’t configured.' :
        mode === 'naip' && !naip ? 'NAIP covers the contiguous U.S. Choose another source in Layers.' : undefined;
    const error = unavailable ?? (failed ? 'Image tiles unavailable.' :
        captures === null ? 'Sentinel-2 search unavailable.' :
        captures?.length === 0 ? 'No low-cloud Sentinel-2 captures in the past year.' :
        missingCapture ? 'Saved capture unavailable. Choose another date in Layers.' : undefined);
    const notice = error ?? (tiles?.status === 'outside' ? 'Outside the selected image.' :
        mode === 'sentinel-2' && !capture ? 'Finding Sentinel-2 captures…' :
        source && !tiles ? 'Loading imagery…' : undefined);
    return {
        mode, captures, capture, notice,
        source: failed ? undefined : source,
        onTileStatus(status: ImageryTileStatus) {
            if (source && !failed && status !== tiles?.status) setTiles({ source, status });
        },
        retry: !error || unavailable || missingCapture ? undefined : () => {
            if (failed) setTiles(undefined);
            else setResult(undefined);
        },
    };
}

export type ResortImagery = ReturnType<typeof useResortImagery>;
