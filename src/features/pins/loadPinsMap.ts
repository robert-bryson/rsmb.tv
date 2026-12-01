import { moduleLoader } from '../../navigation/moduleLoader';

export const loadPinsMap = moduleLoader(() => import('./PinsExplorer'));
