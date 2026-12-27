import { createContext, useCallback, useContext } from 'react';

/** Report the vertical distance moved by a layout correction, in pixels. */
export const ScrollCorrectionContext = createContext<((delta: number) => void) | null>(null);

/** Keep the header responsive to the jump, even if the page later reflows. */
export function useFragmentScroll() {
    const accountForCorrection = useContext(ScrollCorrectionContext);
    return useCallback((target: HTMLElement, repeated: boolean) => {
        // The browser already jumped to :target. For a late-mounted heading
        // the first scroll here can be the jump itself.
        const correcting = repeated || target.matches(':target');
        const before = window.scrollY;
        target.scrollIntoView();
        if (correcting) accountForCorrection?.(window.scrollY - before);
    }, [accountForCorrection]);
}
