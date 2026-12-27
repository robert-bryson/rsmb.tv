import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollToTop } from '../components/ScrollToTop';
import { ScrollCorrectionContext } from '../navigation/ScrollCorrectionContext';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function mount(entry = '/', onCorrection: ((delta: number) => void) | null = null) {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    let resize: ResizeObserverCallback = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
        constructor(callback: ResizeObserverCallback) { resize = callback; }
        observe() {}
        disconnect = disconnect;
    });
    render(
        <MemoryRouter initialEntries={[entry]}>
            <ScrollCorrectionContext value={onCorrection}><ScrollToTop /></ScrollCorrectionContext>
            <a href="/posts">Return</a>
        </MemoryRouter>,
    );
    scroll.mockClear();
    return { scroll, disconnect, resize: () => resize([], {} as ResizeObserver), flush: () => frames.splice(0).forEach(frame => frame(0)) };
}

describe('scroll restoration input ownership', () => {
    it('counts the first jump to a late fragment as navigation and reports only later corrections', () => {
        const corrected = vi.fn();
        const state = mount('/trips/coast#heading', corrected);
        state.flush();
        const anchor = screen.getByRole('link', { name: 'Return' });
        anchor.id = 'heading';
        anchor.scrollIntoView = vi.fn()
            .mockImplementationOnce(() => vi.stubGlobal('scrollY', 800))
            .mockImplementationOnce(() => vi.stubGlobal('scrollY', 877));

        state.resize();
        state.flush();
        expect(anchor.scrollIntoView).toHaveBeenCalledOnce();
        expect(corrected).not.toHaveBeenCalled();

        state.resize();
        state.flush();
        expect(corrected).toHaveBeenCalledExactlyOnceWith(77);
    });

    it('search match review regressions: saves departure position before a queued scroll event arrives', async () => {
        const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const router = createMemoryRouter([{ path: '*', element: <ScrollToTop /> }], { initialEntries: ['/start'] });
        render(<RouterProvider router={router} />);
        await act(() => router.navigate('/article', { state: { siteSearchQuery: 'harbor' } }));
        vi.stubGlobal('scrollY', 700);
        // Browsers can commit navigation before delivering the scroll event.
        await act(() => router.navigate('/about'));
        scroll.mockClear();
        await act(() => router.navigate(-1));
        expect(scroll).toHaveBeenCalledWith(0, 700);
    });

    it('yields delayed layout restoration to a new search landing but retains history positions', async () => {
        const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const callbacks: ResizeObserverCallback[] = [];
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
            observe() {}
            disconnect() {}
        });
        const router = createMemoryRouter([{ path: '*', element: <ScrollToTop /> }], { initialEntries: ['/'] });
        render(<RouterProvider router={router} />);
        await act(() => router.navigate('/article', { state: { siteSearchQuery: 'harbor' } }));
        expect(callbacks).toHaveLength(1);
        expect(scroll).toHaveBeenLastCalledWith(0, 0);
        vi.stubGlobal('scrollY', 700);
        fireEvent.scroll(window);
        await act(() => router.navigate('/about'));
        scroll.mockClear();
        await act(() => router.navigate(-1));
        expect(scroll).toHaveBeenCalledWith(0, 700);
        expect(callbacks).toHaveLength(3);
    });

    it.each(['pointerdown', 'wheel', 'touchstart', 'keydown'])('cancels a queued restoration after %s', type => {
        const state = mount();
        state.resize();
        fireEvent(screen.getByRole('link', { name: 'Return' }), new Event(type, { bubbles: true }));
        state.flush();
        expect(state.scroll).not.toHaveBeenCalled();
        expect(state.disconnect).toHaveBeenCalled();
    });

    it('keeps restoring delayed layout when the reader has not interacted', () => {
        const state = mount();
        state.resize();
        state.flush();
        expect(state.scroll).toHaveBeenCalledWith(0, 0);
    });
});

describe('post list restoration regressions', () => {
    function renderNavigation() {
        const router = createMemoryRouter([{ path: '*', element: <ScrollToTop /> }], { initialEntries: ['/start'] });
        let offset = 0;
        let maxOffset = 1000;
        vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => offset);
        vi.spyOn(window, 'scrollTo').mockImplementation((_x, y) => { offset = Math.min(y, maxOffset); });
        render(<><RouterProvider router={router} /><div data-page-content /></>);
        return { router, scrollTo: (top: number) => { offset = top; }, setMaxOffset: (top: number) => { maxOffset = top; } };
    }

    it.each([undefined, 'expired', 'article'])('uses the list URL when the return key is %s', async returnKey => {
        const { router, scrollTo } = renderNavigation();
        await act(() => router.navigate('/posts?tag=coast'));
        scrollTo(650);
        await act(() => router.navigate('/article'));
        scrollTo(90);
        const key = returnKey === 'article' ? router.state.location.key : returnKey;

        await act(() => router.navigate('/posts?tag=coast', { state: { restoreScroll: true, returnKey: key } }));

        expect(window.scrollY).toBe(650);
    });

    it('saves the reachable position when resize observation is unavailable', async () => {
        vi.stubGlobal('ResizeObserver', undefined);
        vi.useFakeTimers();
        const { router, scrollTo, setMaxOffset } = renderNavigation();
        await act(() => router.navigate('/posts'));
        scrollTo(650);
        await act(() => router.navigate('/article'));
        setMaxOffset(100);
        await act(() => router.navigate(-1));
        expect(window.scrollY).toBe(100);
        vi.advanceTimersByTime(3500);

        await act(() => router.navigate(1));
        setMaxOffset(1000);
        await act(() => router.navigate(-1));

        expect(window.scrollY).toBe(100);
    });

    it('retries at the deadline when layout grows before the resize callback', async () => {
        vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
        vi.useFakeTimers();
        const { router, scrollTo, setMaxOffset } = renderNavigation();
        await act(() => router.navigate('/posts'));
        scrollTo(650);
        await act(() => router.navigate('/article'));
        setMaxOffset(100);
        await act(() => router.navigate(-1));
        expect(window.scrollY).toBe(100);

        setMaxOffset(1000);
        vi.advanceTimersByTime(3500);

        expect(window.scrollY).toBe(650);
    });
});
