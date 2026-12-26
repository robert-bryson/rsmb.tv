import { useLayoutEffect, useState } from 'react';

type Loader<T> = () => Promise<T>;

// For the two imports on the ski map's first frame. A Suspense fallback can
// stay on screen after a fast import resolves. Keep errors in the same boundary.
export function usePageModule<T>(load: Loader<T> | undefined) {
    const [result, setResult] = useState<{ load: Loader<T> } & ({ value: T } | { error: unknown })>();
    useLayoutEffect(() => {
        if (!load) return;
        let active = true;
        void load().then(value => {
            if (active) setResult({ load, value });
        }, error => {
            if (active) setResult({ load, error });
        });
        return () => { active = false; };
    }, [load]);
    if (!result || result.load !== load) return;
    if ('error' in result) throw result.error;
    return result.value;
}
