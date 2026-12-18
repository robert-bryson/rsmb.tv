import { useEffect, useMemo, useState } from 'react';
import { skiingSuspension, type SkiArea } from './catalog';
import { loadMountainNetwork, type MountainNetwork } from './mountainNetwork';
import { mountainMotion, mountainOperations } from './mountainStatus';
import { mountainView } from './mountainView';
import { areaTerrainGroups } from './resortTerrainData';
import type { SkiConditions } from './useSkiConditions';

export type MountainConditions = Pick<SkiConditions, 'reports' | 'now' | 'reportsLoading' | 'feed'>;

// Both a close zoom and an explicit mountain view need the same paths.
// Keep the last network for a zoom back in. A late reply must never move
// symbols or apply a report to the next resort under the camera.
export function useMountainView(area: SkiArea | undefined, conditions: MountainConditions,
    { detail, planning }: { detail: boolean; planning: boolean }) {
    const id = area && areaTerrainGroups(area.id).length ? area.id : undefined;
    const [loaded, setLoaded] = useState<{ id: string; data: MountainNetwork | null }>();
    // Keep successful downloads. A failed preview can recover on reentry.
    if (loaded?.data === null && loaded.id !== id) setLoaded(undefined);
    const network = loaded?.id === id ? loaded?.data : undefined;
    useEffect(() => {
        if (!id || network !== undefined) return;
        let canceled = false;
        void loadMountainNetwork(id).then(data => {
            if (!canceled) setLoaded({ id, data });
        }, () => {
            if (!canceled) setLoaded({ id, data: null });
        });
        return () => { canceled = true; };
    }, [id, network]);

    const view = useMemo(() => area && (!id || network !== undefined)
        ? mountainView(area, network ?? undefined) : undefined, [area, id, network]);
    const { reports, now, reportsLoading, feed } = conditions;
    const operations = useMemo(() => view && mountainOperations(view, { reports, now }), [view, reports, now]);
    // The overview omits trail records, but includes every reporting area.
    const allowExamples = planning && !reportsLoading && !(feed.reports?.overview && operations?.hasReport);
    const activePaths = useMemo(() => {
        if (!area || !view || !operations || skiingSuspension(area)) return;
        return mountainMotion(view, operations, allowExamples);
    }, [area, view, operations, allowExamples]);
    const hasClosures = useMemo(() => {
        if (!operations || !view) return false;
        if (detail) return [...operations.lift.values(), ...operations.trail.values()].some(item => item.status === 'closed');
        return view.lifts.length
            ? view.lifts.some(lift => operations.lift.get(lift.name)?.status === 'closed')
            : view.trails.some(trail => operations.trail.get(trail.name)?.status === 'closed');
    }, [detail, operations, view]);

    return { view, operations, activePaths, hasClosures, networkFailed: network === null, retryNetwork: () => setLoaded(undefined) };
}
