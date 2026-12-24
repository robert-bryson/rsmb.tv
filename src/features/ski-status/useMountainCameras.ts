import { useEffect, useMemo, useState } from 'react';
import type { SkiArea } from './catalog';
import type { MountainView } from './mountainView';
import { resortCameraPins } from './resortCameraMap';

export function useMountainCameras(area?: SkiArea, view?: MountainView) {
    const [access, setAccess] = useState<typeof import('./resortAccessData').skiResortAccess>();
    const load = !!area && !access;
    useEffect(() => {
        if (!load) return;
        let cancelled = false;
        void import('./resortAccessData').then(({ skiResortAccess }) => {
            if (!cancelled) setAccess(skiResortAccess);
        }, () => { /* Keep the mountain usable if optional visitor data is offline. */ });
        return () => { cancelled = true; };
    }, [load]);
    const [selected, select] = useState<{ id: string; index: number }>();
    if (selected && selected.id !== area?.id) select(undefined);
    const cameras = useMemo(() => {
        const webcams = area && access?.get(area.id)?.webcams;
        if (!area || !webcams || !view) return;
        const pins = resortCameraPins(webcams, area, view);
        if (pins.length) return { webcams, pins, resort: area.name };
    }, [access, area, view]);
    return cameras && {
        ...cameras, opened: selected?.index,
        open: (index?: number) => select(area && index !== undefined ? { id: area.id, index } : undefined),
    };
}

export type MountainCameras = NonNullable<ReturnType<typeof useMountainCameras>>;
