import { createContext } from 'react';

/** Report the vertical distance moved by a layout correction, in pixels. */
export const ScrollCorrectionContext = createContext<((delta: number) => void) | null>(null);
