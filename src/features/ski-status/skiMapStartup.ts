import * as maplibre from '../../maps/maplibre';
import { regionZoom } from './skiGroupLayout';

export function createSkiMap(options: maplibre.MapOptions, wide: boolean) {
    // WebKit can start three copies of the worker for a phone-sized globe.
    // MapLibre acquires the pool synchronously when it constructs the style.
    const workers = maplibre.getWorkerCount();
    if (workers <= 1 || (options.zoom ?? 0) >= regionZoom || wide) {
        return new maplibre.Map(options);
    }
    maplibre.setWorkerCount(1);
    try {
        return new maplibre.Map(options);
    } finally {
        maplibre.setWorkerCount(workers);
    }
}
