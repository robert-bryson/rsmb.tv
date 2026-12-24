import { useEffect, useState } from 'react';
import { z } from 'zod';
import { readResponseBytes } from '../../../shared/readResponseBytes';
import { createExpiryCache } from '../../data/expiryCache';
import { formatElevation, formatTemperature, type SkiUnits } from './browse';
import { decodeConditionsJson } from './conditions-response';

const current = z.object({
    elevation: z.number().min(-500).max(9000).nullish(),
    current_units: z.object({ time: z.literal('unixtime'), temperature_2m: z.literal('°C') }),
    current: z.object({ time: z.number(), temperature_2m: z.number().min(-100).max(65).nullable() }),
});
const interval = 15 * 60_000;
type Estimate = { elevationM?: number; temperatureC?: number; expiresAt: number };
// The request belongs to the visible preview. Only completed estimates can
// be reused because leaving the camera must abort its network request.
const cache = createExpiryCache<Estimate>();
let retryAfter = 0;

// Query only the hovered camera. The day's high/low and the first hour of
// the resort forecast are not current conditions at this point.
async function cameraWeather(url: string, signal: AbortSignal): Promise<Estimate> {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) });
    if (response.status === 429) retryAfter = Date.now() + interval;
    const data = current.parse(decodeConditionsJson(await readResponseBytes(response, 8192, 'Camera weather')));
    const now = Date.now();
    const time = data.current.time * 1000;
    const fresh = time <= now && now < time + 2 * interval;
    return {
        elevationM: data.elevation ?? undefined,
        temperatureC: fresh ? data.current.temperature_2m ?? undefined : undefined,
        expiresAt: fresh ? Math.min(now + interval, time + 2 * interval) : now + interval,
    };
}

interface Props {
    point: [number, number];
    elevationM?: number;
    units: SkiUnits;
    direction?: string;
    approximate?: boolean;
}

export function SkiCameraConditions({ point: [lon, lat], elevationM, units, direction, approximate }: Props) {
    const params = new URLSearchParams({ latitude: lat.toFixed(5), longitude: lon.toFixed(5),
        current: 'temperature_2m', timeformat: 'unixtime' });
    // Published heights and lift endpoints are independent of 3D exaggeration.
    if (elevationM !== undefined) params.set('elevation', String(Math.round(elevationM)));
    const url = 'https://api.open-meteo.com/v1/forecast?' + params;
    const [result, setResult] = useState<{ url: string; data: Estimate }>();
    useEffect(() => {
        const controller = new AbortController();
        let timer: number;
        async function update() {
            let data = cache.get(url);
            if (!data) {
                setResult(undefined);
                try {
                    data = Date.now() < retryAfter ? { expiresAt: retryAfter } : await cameraWeather(url, controller.signal);
                } catch {
                    if (controller.signal.aborted) return;
                    data = { expiresAt: Math.max(retryAfter, Date.now() + 60_000) };
                }
                if (controller.signal.aborted) return;
                cache.set(url, data);
            }
            setResult({ url, data });
            timer = window.setTimeout(() => { void update(); }, data.expiresAt - Date.now());
        }
        void update();
        return () => { controller.abort(); window.clearTimeout(timer); };
    }, [url]);
    const data = result?.url === url ? result.data : undefined;
    const height = elevationM ?? data?.elevationM;
    const fields = [
        height !== undefined && formatElevation(height, units, 'metric'),
        data?.temperatureC !== undefined && '≈' + formatTemperature(data.temperatureC, units),
        direction, approximate && 'Approximate area',
    ].filter(Boolean);
    return <p className="ski-camera-conditions ski-driving-note" aria-live="polite">
        <span>{fields.join(' · ') || (data ? 'Conditions unavailable' : 'Checking conditions…')}</span>
        {(data?.temperatureC !== undefined || (elevationM === undefined && height !== undefined)) &&
            <small title="Current weather model estimate at the mapped camera location">Open-Meteo</small>}
    </p>;
}
