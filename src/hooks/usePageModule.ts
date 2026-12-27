import { useLayoutEffect, useState } from 'react';

type Loader<T> = {
    (): Promise<T>;
    peek?: () => T | undefined;
};

// A Suspense fallback can stay on screen after a fast import resolves.
// Load only while requested and keep errors in the caller's boundary.
export function usePageModule<T>(load: Loader<T> | undefined) {
    // A parallel import can finish before the first render. In that case,
    // mount the prepared component without committing a loading placeholder.
    const prepared = load?.peek?.();
    const [result, setResult] = useState<{ load: Loader<T> } & ({ value: T } | { error: unknown })>();
    useLayoutEffect(() => {
        if (!load || prepared !== undefined) return;
        let active = true;
        void load().then(value => {
            if (active) setResult({ load, value });
        }, error => {
            if (active) setResult({ load, error });
        });
        return () => { active = false; };
    }, [load, prepared]);
    if (prepared !== undefined) return prepared;
    if (!result || result.load !== load) return;
    if ('error' in result) throw result.error;
    return result.value;
}
