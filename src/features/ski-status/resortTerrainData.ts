import manifest from '../../../projects/ski-status/data/resort-terrain.json' with { type: 'json' };
import { skiAssetUrl, skiTerrainFile } from '../../../shared/skiAssets';
import type { SkiArea } from './catalog';

export const skiTerrainArchiveUrl = skiAssetUrl(skiTerrainFile(manifest.archiveSha256));
export const resortTerrainMinZoom = manifest.minZoom;
export const resortDetailMinZoom = manifest.detailMinZoom;
export const mountainZoomTransition = 1.5;
export const resortPreviewMinZoom = resortDetailMinZoom - mountainZoomTransition;
export const resortStationMinZoom = manifest.stationMinZoom;
const groupsByArea = new Map(Object.entries(manifest.groupsByArea));
const areasByGroup = new Map<number, string[]>();
for (const [id, groups] of groupsByArea) {
    for (const group of groups) {
        const ids = areasByGroup.get(group) ?? [];
        ids.push(id);
        areasByGroup.set(group, ids);
    }
}

export function terrainAreaIds(group: number): readonly string[] {
    return areasByGroup.get(group) ?? [];
}

export function areaTerrainGroups(id: string): readonly number[] {
    return groupsByArea.get(id) ?? [];
}

export type TerrainConvention = 'default' | 'europe' | 'japan';

export const terrainColors = {
    lift: '#fbbf24', nordic: '#22d3ee', touring: '#c084fc', park: '#fb923c', connector: '#a1a1aa',
    novice: '#86efac', easy: '#4ade80', blue: '#60a5fa', red: '#fb7185', advanced: '#18181b', freeride: '#fde047', unknown: '#d4d4d8',
};

export const mountainColors = { ...terrainColors, blue: '#60b7ff', easy: '#61f6a3', advanced: '#101926', lift: '#ffd46a', closed: '#9da7b0' };

export function resortTerrainGroups(areas: readonly SkiArea[]) {
    return [...new Set(areas.flatMap(area => areaTerrainGroups(area.id)))];
}

export function runPalette(convention: string, colors = terrainColors) {
    return {
        novice: colors.novice,
        easy: convention === 'europe' ? colors.blue : colors.easy,
        intermediate: convention === 'europe' || convention === 'japan' ? colors.red : colors.blue,
        advanced: colors.advanced,
    };
}

export function skiRunLegend(convention: TerrainConvention, colors = terrainColors) {
    const palette = runPalette(convention, colors);
    return [
        { label: 'Novice', color: palette.novice },
        { label: 'Easy', color: palette.easy },
        { label: 'Intermediate', color: palette.intermediate },
        { label: 'Advanced and harder', color: palette.advanced },
    ];
}

export function skiTerrainLegend(colors = terrainColors) {
    return [
        { label: 'Lift', color: colors.lift, dashed: true }, { label: 'Nordic', color: colors.nordic },
        { label: 'Ski touring', color: colors.touring }, { label: 'Terrain park', color: colors.park },
        { label: 'Freeride', color: colors.freeride }, { label: 'Connector', color: colors.connector },
        { label: 'Unrated run', color: colors.unknown },
    ];
}
