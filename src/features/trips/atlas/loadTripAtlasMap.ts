import { moduleLoader } from '../../../navigation/moduleLoader';

export const loadTripAtlasMap = moduleLoader(() => import('./TripAtlasMap'));
