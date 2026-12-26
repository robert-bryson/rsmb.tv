import areaData from '../../../projects/ski-status/data/areas.json' with { type: 'json' };
import locationData from '../../../projects/ski-status/data/locations.json' with { type: 'json' };
import passData from '../../../projects/ski-status/data/passes-2026-27.json' with { type: 'json' };
import baseData from '../../../projects/ski-status/data/resort-bases.json' with { type: 'json' };
import lodgeData from '../../../projects/ski-status/data/resort-lodges.json' with { type: 'json' };
import { readSkiCatalog } from './catalogSchema.ts';

export default readSkiCatalog(areaData, locationData, passData, baseData, lodgeData);
