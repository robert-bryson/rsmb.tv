import { useEffect, useMemo, useState } from 'react';
import { skiAreas } from './catalog';
import { buildSkiIndex, readFeatureDirectory, searchSkiIndex } from './featureSearch';

let indexPromise: Promise<ReturnType<typeof buildSkiIndex>> | undefined;
function loadIndex() {
    return indexPromise ??= import('virtual:ski-feature-directory')
        .then(({ default: source }) => readFeatureDirectory(source))
        .then(directory => buildSkiIndex(skiAreas, directory))
        .catch(error => { indexPromise = undefined; throw error; });
}

export function useSkiSearch(query: string, selected?: string) {
    const [index, setIndex] = useState<Awaited<ReturnType<typeof loadIndex>> | null>();
    const searching = !!query.trim();
    function requestIndex() {
        void loadIndex().then(setIndex, () => setIndex(null));
    }
    // A restored URL can start a search without focus. Refocusing retries a failed fetch.
    useEffect(() => {
        if (searching) requestIndex();
    }, [searching]);
    const { results, featureAreas } = useMemo(() => searchSkiIndex(index ?? [], query, selected), [index, query, selected]);
    // Keep the existing area results for place-name queries. A feature-only
    // query also filters the main table and map to its matching resorts.
    const hasAreas = results.some(hit => !hit.feature);
    return { results, hasAreas, requestIndex, featureAreas: hasAreas || !featureAreas.size ? undefined : featureAreas,
        loading: searching && index === undefined, offline: searching && index === null };
}
