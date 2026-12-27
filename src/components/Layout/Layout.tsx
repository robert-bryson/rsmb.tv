import { IntentLink } from '../IntentLink';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ScrollCorrectionContext } from '../../navigation/ScrollCorrectionContext';
import { ProjectsNavigation } from './ProjectsNavigation';
import { SiteSearch } from './SiteSearch';
import { trackAnalyticsEvent } from '../../utils/analytics';

interface LayoutProps {
  children: ReactNode;
  scrollRestoration?: ReactNode;
}

const navLinks = [
  { to: '/posts', label: 'Posts', activePaths: ['/posts', '/blog', '/trips'] },
  { to: '/projects', label: 'Projects' },
  { to: '/about', label: 'About' },
];

function isNavLinkActive(pathname: string, to: string) {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

function getNavLinkClassName(isActive: boolean) {
  return `hover:text-violet-400 ${isActive ? 'text-violet-400' : 'text-zinc-400'}`;
}

export function Layout({ children, scrollRestoration }: LayoutProps) {
  const location = useLocation();
  const isFullScreenPage = location.pathname.endsWith('/map');
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const [isScrollTopVisible, setIsScrollTopVisible] = useState(false);
  const previousScrollY = useRef(0);
  const headerRef = useRef<HTMLElement>(null);

  const accountForCorrection = useCallback((delta: number) => {
    // Preserve any reader scroll that the next animation frame has yet to see.
    previousScrollY.current += delta;
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const updateHeight = () => {
      header.parentElement?.style.setProperty('--site-header-height', `${header.getBoundingClientRect().height}px`);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight, { passive: true });
      return () => window.removeEventListener('resize', updateHeight);
    }
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header, { box: 'border-box' });
    return () => observer.disconnect();
  }, [isFullScreenPage]);

  useEffect(() => {
    previousScrollY.current = window.scrollY;

    if (isFullScreenPage) return;

    let animationFrame: number | undefined;
    const updateFromScroll = () => {
      const currentScrollY = Math.max(window.scrollY, 0);
      const scrollDelta = currentScrollY - previousScrollY.current;

      setIsScrollTopVisible(currentScrollY > 480);

      if (currentScrollY <= 16) {
        setIsHeaderVisible(true);
        previousScrollY.current = currentScrollY;
      } else if (Math.abs(scrollDelta) >= 8) {
        setIsHeaderVisible(scrollDelta < 0 || Boolean(headerRef.current?.contains(document.activeElement)));
        previousScrollY.current = currentScrollY;
      }

      animationFrame = undefined;
    };

    const handleScroll = () => {
      if (animationFrame === undefined) {
        animationFrame = window.requestAnimationFrame(updateFromScroll);
      }
    };

    animationFrame = window.requestAnimationFrame(updateFromScroll);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame);
    };
  }, [isFullScreenPage, location.pathname]);

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    setIsHeaderVisible(true);
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const page = isFullScreenPage ? (
    <div className="h-dvh w-screen overflow-hidden bg-[#000011]">
      {children}
    </div>
  ) : (
    <div data-header-visible={isHeaderVisible} className="site-layout min-h-screen bg-[#0a0a0a] text-zinc-100 flex flex-col">
      {/* Skip to content — visible on focus for keyboard users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-violet-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-md focus:text-sm"
      >
        Skip to content
      </a>

      {/* Header */}
      <header ref={headerRef} onFocusCapture={() => setIsHeaderVisible(true)} className={`site-header sticky top-0 z-40 border-b border-zinc-800/70 transition-transform duration-200 ease-out motion-reduce:transition-none ${isHeaderVisible ? 'translate-y-0' : '-translate-y-full'}`}>
        {/* Fixed minimum targets and side padding leave room for enlarged text. */}
        <nav className="max-w-3xl mx-auto px-[24px] py-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 sm:gap-x-6" aria-label="Main navigation">
          <IntentLink
            to="/"
            aria-current={location.pathname === '/' ? 'page' : undefined}
            className="mr-auto inline-flex min-h-[44px] items-center text-lg font-medium text-zinc-100 hover:text-violet-400"
          >
            rsmb
          </IntentLink>
          <ul className="order-2 flex flex-wrap items-center gap-3 text-sm sm:gap-6">
            {navLinks.map(({ to, label, activePaths }) => {
              const isActive = (activePaths ?? [to]).some((path) => isNavLinkActive(location.pathname, path));
              if (to === '/projects') {
                return <ProjectsNavigation key={`projects:${location.pathname}`} pathname={location.pathname} active={isActive} />;
              }
              return (
                <li key={to}>
                  <IntentLink
                    to={to}
                    aria-current={isActive ? location.pathname === to ? 'page' : 'location' : undefined}
                    className={`inline-flex min-h-[44px] items-center ${getNavLinkClassName(isActive)}`}
                  >
                    {label}
                  </IntentLink>
                </li>
              );
            })}
          </ul>
          <SiteSearch key={location.key} />
        </nav>
      </header>

      {/* Main content */}
      <main id="main-content" tabIndex={-1} className="site-content flex-1 w-full">
        <div data-page-content className="site-content-inner max-w-3xl mx-auto px-6 py-12 w-full">
          {children}
        </div>
      </main>

      <button
        type="button"
        aria-label="Scroll to top"
        aria-hidden={!isScrollTopVisible}
        tabIndex={isScrollTopVisible ? 0 : -1}
        onClick={scrollToTop}
        className={`fixed right-5 bottom-5 z-40 grid size-11 place-items-center rounded-full border border-zinc-700 bg-zinc-900/95 text-xl text-zinc-200 shadow-lg backdrop-blur transition-[opacity,transform,background-color,border-color] duration-200 hover:border-violet-500 hover:bg-zinc-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 motion-reduce:transition-none sm:right-7 sm:bottom-7 ${isScrollTopVisible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'}`}
      >
        <span aria-hidden="true">↑</span>
      </button>

      {/* Footer */}
      <footer className="border-t border-zinc-800/50">
        <div className="max-w-3xl mx-auto px-6 py-6 flex flex-wrap justify-between items-center gap-4 text-sm text-zinc-400">
          <span>© {new Date().getFullYear()} · {__BUILD_DATE__}</span>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <a
              href="https://github.com/robert-bryson"
              target="_blank"
              rel="me noopener noreferrer"
              className="hover:text-zinc-300"
            >
              GitHub
            </a>
            <a href="/rss.xml" className="hover:text-zinc-300" onClick={() => trackAnalyticsEvent('feed-link-click', { format: 'rss', placement: 'footer' })}>
              RSS
            </a>
            <a href="/feed.json" type="application/feed+json" className="hover:text-zinc-300" onClick={() => trackAnalyticsEvent('feed-link-click', { format: 'json', placement: 'footer' })}>
              JSON Feed
            </a>
            <a href="/sitemap.xml" className="hover:text-zinc-300">
              Sitemap
            </a>
          </div>
        </div>
      </footer>
    </div>
  );

  // Save the old scroll position before React removes the keyed route.
  // Once the old page is gone, the browser can clamp scrollY to zero.
  return (
    <ScrollCorrectionContext value={accountForCorrection}>
      {scrollRestoration}
      {page}
    </ScrollCorrectionContext>
  );
}
