import { useEffect, useState } from 'react';

// The visitor directory covers every resort. A map only needs it for
// the focused mountain's cameras or an open parking card.
export function useResortAccess(areaId?: string) {
    const [access, setAccess] = useState<typeof import('./resortAccessData').skiResortAccess>();
    const load = !!areaId && !access;
    useEffect(() => {
        if (!load) return;
        let cancelled = false;
        void import('./resortAccessData').then(({ skiResortAccess }) => {
            if (!cancelled) setAccess(skiResortAccess);
        }, () => { /* Keep directions and the map usable when visitor data is offline. */ });
        return () => { cancelled = true; };
    }, [load]);
    return areaId ? access?.get(areaId) : undefined;
}
