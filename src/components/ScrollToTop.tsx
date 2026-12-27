import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useFragmentScroll } from '../navigation/ScrollCorrectionContext';
import { getSiteSearchQuery } from '../navigation/siteSearchMatch';

const positions = new Map<string, { offset: number; isPostList: boolean }>();
const listPositions = new Map<string, number>();
const LAYOUT_SETTLE_MS = 3000;

export function ScrollToTop() {
    const previousPath = useRef<string | undefined>(undefined);
    const location = useLocation();
    const navigation = useNavigationType();
    const scrollToFragment = useFragmentScroll();
    useLayoutEffect(() => {
        const previous = window.history.scrollRestoration;
        window.history.scrollRestoration = 'manual';
        const url = location.pathname + location.search;
        const isPosts = location.pathname === '/posts';
        const state = location.state as { restoreScroll?: boolean; returnKey?: unknown } | null;
        const returning = state?.restoreScroll === true;
        const historyNavigation = navigation === 'POP';
        const samePath = previousPath.current === location.pathname;
        previousPath.current = location.pathname;
        const searching = !historyNavigation && !location.hash && Boolean(getSiteSearchQuery(location.state));
        const source = isPosts && returning && typeof state.returnKey === 'string' ? positions.get(state.returnKey) : undefined;
        const returnOffset = source?.isPostList ? source.offset : listPositions.get(url);
        const target = historyNavigation ? positions.get(location.key)?.offset ?? 0
            : returning ? returnOffset ?? 0 : samePath && !searching ? window.scrollY : 0;
        const canObserveResize = typeof ResizeObserver !== 'undefined';
        const restoreListPosition = canObserveResize && isPosts && !location.hash && (historyNavigation || returning) && target > 0;
        const listPositionClamped = () => restoreListPosition && window.scrollY < target;
        const waitingForResults = () => listPositionClamped()
            && !document.querySelector('[data-post-results]')?.getClientRects().length;
        let restoring = !searching;
        let aligned = false;
        let observationWindowElapsed = false;
        let frame = 0;
        const restore = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                if (!restoring) return;
                const hash = location.hash;
                let anchor: HTMLElement | null = null;
                try { anchor = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch { /* malformed fragment */ }
                if (anchor) {
                    scrollToFragment(anchor, aligned);
                    aligned = true;
                } else if (!hash) window.scrollTo(0, target);
                if (observationWindowElapsed && !waitingForResults()) stop();
            });
        };
        if (!location.hash && (!samePath || historyNavigation || returning || searching)) window.scrollTo(0, target);
        else if (location.hash) restore();
        const observer = !searching && canObserveResize ? new ResizeObserver(restore) : undefined;
        observer?.observe(document.body);
        // Results can render inside the viewport without resizing the body.
        const pageContent = restoreListPosition ? document.querySelector('[data-page-content]') : null;
        if (pageContent) observer?.observe(pageContent);
        const stop = () => {
            restoring = false;
            observer?.disconnect();
            cancelAnimationFrame(frame);
            window.clearTimeout(timeout);
        };
        const timeout = window.setTimeout(() => {
            observationWindowElapsed = true;
            // Try once more in case the results appeared before the resize callback ran.
            if (listPositionClamped()) restore();
            else stop();
        }, LAYOUT_SETTLE_MS);
        window.addEventListener('pointerdown', stop, { passive: true });
        window.addEventListener('wheel', stop, { passive: true });
        window.addEventListener('touchstart', stop, { passive: true });
        window.addEventListener('keydown', stop);
        const remember = () => {
            // Keep the saved offset if the reader leaves before the list can reach it.
            const offset = restoring && listPositionClamped() ? target : window.scrollY;
            positions.set(location.key, { offset, isPostList: isPosts });
            if (isPosts) listPositions.set(url, offset);
        };
        window.addEventListener('scroll', remember, { passive: true });
        return () => {
            // A route can commit before the browser delivers its last scroll event.
            remember();
            stop();
            window.removeEventListener('scroll', remember);
            window.removeEventListener('pointerdown', stop);
            window.removeEventListener('wheel', stop);
            window.removeEventListener('touchstart', stop);
            window.removeEventListener('keydown', stop);
            window.history.scrollRestoration = previous;
        };
    }, [location.key, location.pathname, location.search, location.hash, location.state, navigation, scrollToFragment]);
    return null;
}
