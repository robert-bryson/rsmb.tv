import { useMemo, useState } from 'react';
import type { SkiArea } from './catalog';
import type { MountainView } from './mountainView';
import { resortCameraPins } from './resortCameraMap';
import { useResortAccess } from './useResortAccess';

export function useMountainCameras(area?: SkiArea, view?: MountainView) {
    const webcams = useResortAccess(area?.id)?.webcams;
    const [selected, select] = useState<{ id: string; index: number }>();
    if (selected && selected.id !== area?.id) select(undefined);
    const cameras = useMemo(() => {
        if (!area || !webcams || !view) return;
        const pins = resortCameraPins(webcams, area, view);
        if (pins.length) return { webcams, pins, resort: area.name };
    }, [area, view, webcams]);
    return cameras && {
        ...cameras, opened: selected?.index,
        open: (index?: number) => select(area && index !== undefined ? { id: area.id, index } : undefined),
    };
}

export type MountainCameras = NonNullable<ReturnType<typeof useMountainCameras>>;
