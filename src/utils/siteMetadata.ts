/**
 * Runtime site metadata constants and JSON-LD helpers shared across pages.
 *
 * Build-time site metadata utilities live in scripts/siteMetadata.js (Node).
 */

export const SITE_URL = 'https://www.rsmb.tv';
export const SHARE_ORIGIN = 'https://rsmb.tv';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

export function articlePath(post: { slug: string; format?: string }) {
    return `/${post.format === 'trip' ? 'trips' : 'blog'}/${post.slug}`;
}

/** Schema.org Person reference for the site author. */
export const AUTHOR_PERSON = {
    '@type': 'Person',
    '@id': `${SITE_URL}/#person`,
    name: 'Robby Bryson',
    url: SITE_URL,
} as const;

/** Resolve generated HTML files and trailing slashes to the application's route. */
export function canonicalPathname(pathname: string): string {
    const cleanPath = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, '').replace(/\/index\.html$/, '');
    return cleanPath.replace(/\.html$/, '') || '/';
}

/** Use the same public path in routing and canonical metadata. */
export function canonicalUrl(pathname: string): string {
    return absoluteUrl(canonicalPathname(pathname));
}

/**
 * Resolve a path or absolute URL to an absolute URL on the canonical origin.
 * Pass-through for values that are already absolute (http/https/mailto/etc.).
 */
export function absoluteUrl(pathOrUrl: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl)) {
        return pathOrUrl;
    }
    const separator = pathOrUrl.startsWith('/') ? '' : '/';
    return `${SITE_URL}${separator}${pathOrUrl}`;
}
