import { articlePath, canonicalPathname } from '../utils/siteMetadata';
import { shortLinkTarget } from '../utils/shortLinks';
import { findPostRoute } from '../content/postRoutes';
import siteAliases from '../content/siteAliases.json';
import { pageLoaders, type PageLoaderKey } from './pageLoaders';
import { temperatureDataView } from '../features/temperatures/temperatureDataView';

export type PrefetchMode = 'page' | 'destination' | 'none';
export type PrefetchRollout = 'off' | 'pages' | 'all';
export interface PrefetchTarget {
    key: string;
    page: PageLoaderKey;
    map?: 'flights' | 'temperatures' | 'tornadoes' | 'atlas' | 'pins';
    slug?: string;
    search: string;
}

const aliases: Partial<Record<string, string>> = siteAliases;
const maps: Record<string, PrefetchTarget['map']> = {
    '/projects/flights/map': 'flights', '/projects/temperature-records/map': 'temperatures',
    '/projects/tornado-tracks/map': 'tornadoes', '/projects/adv-atlas/map': 'atlas',
    '/projects/pins-of-inaccessibility/map': 'pins',
};

export function prefetchRollout(value: string | undefined = import.meta.env.VITE_INTENT_PREFETCH): PrefetchRollout {
    if (!value || value === 'all') return 'all';
    return value === 'pages' ? 'pages' : 'off';
}

function articleSlug(path: string) {
    const match = /^\/(?:blog|trips)\/([^/]+)$/.exec(path);
    return match && decodeURIComponent(match[1]);
}

export function resolvePrefetchTarget(href: string, currentHref: string, base = import.meta.env.BASE_URL,
    findPost = findPostRoute): PrefetchTarget | null {
    try {
        const current = new URL(currentHref);
        const url = new URL(href, current);
        if (!/^https?:$/.test(url.protocol) || url.origin !== current.origin || url.username || url.password) return null;
        const root = `${base.replace(/\/+$/, '')}/`;
        if (!url.pathname.startsWith(root)) return null;
        const localPath = (pathname: string) => canonicalPathname(`/${pathname.slice(root.length)}`);
        const canonical = (path: string) => aliases[path] ?? shortLinkTarget(path, findPost) ?? path;
        const path = canonical(localPath(url.pathname));
        const currentPath = canonical(localPath(current.pathname));
        if (path === currentPath) return null;
        const slug = articleSlug(path);
        if (slug) {
            if (slug === articleSlug(currentPath)) return null;
            const post = findPost(slug);
            if (!post || post.development?.published === false || post.development?.contentAvailable === false) return null;
            return { key: articlePath(post), page: 'article', slug, search: url.search };
        }
        if (!Object.hasOwn(pageLoaders, path)) return null;
        const map = maps[path];
        // Only temperature view affects the small data allowlist; filters/camera do not.
        return { key: map === 'temperatures' ? `${path}?view=${temperatureDataView(url.search)}` : path,
            page: path as PageLoaderKey, map, search: url.search };
    } catch { return null; }
}
