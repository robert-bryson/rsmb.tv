import { readFile } from 'node:fs/promises';
import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import { mappedForecastLocation } from '../../../src/features/ski-status/conditions.ts';
import { resortPeaks } from '../../../src/features/ski-status/resortPeaks.ts';
import { digest } from './conditions-publication.ts';
import { pilotAreas, type ForecastPoint } from './conditions-sources.ts';
import { lakeLouiseBase } from './lake-louise-source.ts';
import { mammothBase } from './report-pal-source.ts';
import { skiBig3Areas } from './ski-big3-source.ts';

const timeZones = new Map(skiAreas.map(area => [area.id, area.location.timeZone]));

export async function conditionsCatalogRevision(points: ReturnType<typeof conditionsForecastPoints>) {
    const root = new URL('../data/', import.meta.url);
    const files = await Promise.all(['areas.json', 'locations.json', 'resort-bases.json', 'resort-peaks.json']
        .map(file => readFile(new URL(file, root))));
    return digest(Buffer.concat([...files, Buffer.from(JSON.stringify(points))]));
}

export function conditionsForecastPoints(rockiesPilot = false) {
    const pilotBases = rockiesPilot ? [lakeLouiseBase, ...skiBig3Areas] : [...pilotAreas, lakeLouiseBase, mammothBase];
    const bases: ForecastPoint[] = pilotBases.map(area => ({ ...area, timeZone: timeZones.get(area.areaId) }));
    const summits: ForecastPoint[] = [];
    if (rockiesPilot) return { bases, summits };

    // Vail's winter map gives 3,430 m at Buffalo's, the upper Mountaintop Express terminal.
    // https://assets.vailresorts.com/-/media/vail/files/vail-mountain-grooming-map.ashx?la=en
    // https://www.openstreetmap.org/way/95407543
    summits.push({ areaId: 'vail-mountain', location: 'Mountaintop Express upper terminal',
        latitude: 39.605172, longitude: -106.3569884, elevationM: 3430, timeZone: timeZones.get('vail-mountain') });
    const pilotIds = new Set<string>(pilotBases.map(area => area.areaId));
    const estimated: ForecastPoint[] = [];
    for (const area of skiAreas) {
        const base = area.location.base;
        if (area.skiing === 'indoor' || area.skiing === 'dry-slope' || pilotIds.has(area.id)) continue;
        const [longitude, latitude] = base?.coordinates ?? area.location.coordinates;
        const point = { areaId: area.id, latitude, longitude, timeZone: area.location.timeZone };
        if (base) {
            bases.push({ ...point, location: base.name });
            continue;
        }
        // A mapped center can be high on the mountain. Use the published base elevation when available.
        if (area.baseFt === undefined) bases.push({ ...point, location: mappedForecastLocation });
        else estimated.push({ ...point, location: `${mappedForecastLocation} at published base elevation`,
            elevationM: Math.round(area.baseFt * 0.3048) });
    }
    // Group points with an elevation so the model can batch them in one type of request.
    bases.push(...estimated);
    for (const peak of resortPeaks) {
        if (peak.elevationFt === undefined) continue;
        for (const { areaId, forecast } of peak.trailMaps) {
            if (!forecast) continue;
            const timeZone = timeZones.get(areaId);
            if (!timeZone) throw Error(`Missing local ski time zone for summit forecast at ${areaId}`);
            const [longitude, latitude] = peak.coordinates;
            summits.push({ areaId, location: peak.name, latitude, longitude, timeZone, elevationM: Math.round(peak.elevationFt * 0.3048) });
        }
    }
    return { bases, summits };
}
