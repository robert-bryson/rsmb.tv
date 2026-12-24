import { createContext } from 'react';

// Keep media off until the preview fits. Full viewers outside a preview always display their media.
export const PreviewMedia = createContext(true);
