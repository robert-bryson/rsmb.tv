import raw from '../../../projects/ski-status/data/resort-mountains.json?raw';
import { skiAreas } from '../../features/ski-status/catalog';
import type { ResortReport } from '../../features/ski-status/conditions';
import type { MountainNetwork } from '../../features/ski-status/mountainNetwork';
import { mountainOperations } from '../../features/ski-status/mountainStatus';
import { mountainView, type MountainView } from '../../features/ski-status/mountainView';

export const networks: Record<string, MountainNetwork> = JSON.parse(raw);

export function view(id: string) {
    return mountainView(skiAreas.find(area => area.id === id)!, networks[id]);
}

export function mountainStatus(mountain: MountainView, report: ResortReport | undefined, now: number, planning = false) {
    return mountainOperations(mountain, { reports: new Map(report ? [[report.areaId, report]] : []), now }, planning);
}
