import { useMemo, useState } from 'react';
import { usePageModule } from '../../hooks/usePageModule';
import type { SkiArea } from './catalog';
import type { MountainView } from './mountainView';
import { useResortAccess } from './useResortAccess';

async function loadCameraTools() {
    try {
        const [{ resortCameraPins, layoutCameraPins }, { SkiCameraPins, MountainCameraPreview }] = await Promise.all([
            import('./resortCameraMap'), import('./SkiCameraPins'),
        ]);
        return { resortCameraPins, layoutCameraPins, SkiCameraPins, MountainCameraPreview };
    } catch {
        // Keep the mountain map usable if the optional viewer is offline.
        return undefined;
    }
}

export function useMountainCameras(area?: SkiArea, view?: MountainView) {
    const webcams = useResortAccess(area?.id)?.webcams;
    // Start the viewer alongside the visitor directory for a focused mountain.
    // A globe or a regional preview does not need any camera providers.
    const tools = usePageModule(area ? loadCameraTools : undefined);
    const [selected, select] = useState<{ id: string; index: number }>();
    if (selected && selected.id !== area?.id) select(undefined);
    // Opening the player does not change the pins or the map's layout listeners.
    const overlay = useMemo(() => {
        if (!tools || !area || !webcams || !view) return;
        const pins = tools.resortCameraPins(webcams, area, view);
        if (!pins.length) return;
        return {
            webcams, pins, resort: area.name, layoutPins: tools.layoutCameraPins.bind(null, pins),
            Pins: tools.SkiCameraPins, Preview: tools.MountainCameraPreview,
            open: (index?: number) => select(index !== undefined ? { id: area.id, index } : undefined),
        };
    }, [tools, area, webcams, view]);
    return overlay && { ...overlay, opened: selected?.index };
}

export type MountainCameras = NonNullable<ReturnType<typeof useMountainCameras>>;
