import { projects, type Project } from '../content/projects.ts';
import { articlePath, canonicalPathname, SITE_URL, SHARE_ORIGIN } from './siteMetadata.ts';

type Article = { slug: string; format?: string; development?: { published: boolean } };

export function projectDestination(project: Pick<Project, 'slug' | 'demoUrl'>) {
    return project.demoUrl ?? `/projects/${project.slug}`;
}

export const projectLinks = new Map(projects.map(project => [`/${project.slug}`, projectDestination(project)]));
export const shortPathPattern = /^\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Use the same single-segment lookup in navigation, prefetch and reporting. */
export function shortLinkTarget(pathname: string, findPost: (slug: string) => Article | undefined) {
    if (!shortPathPattern.test(pathname)) return;
    const project = projectLinks.get(pathname);
    if (project) return project;
    const post = findPost(pathname.slice(1));
    if (post && post.development?.published !== false) return articlePath(post);
}

/** Only production links use the bare domain. A preview must open its own content. */
export function shortUrl(slug: string, origin: string, search = '', hash = '') {
    const url = new URL(`/${slug}`, origin === SITE_URL ? SHARE_ORIGIN : origin);
    url.search = search;
    url.hash = hash;
    return url.href;
}

/** Shorten a project's primary view after it has serialized its filters and camera. */
export function mapShareUrl(href: string) {
    const url = new URL(href);
    const pathname = canonicalPathname(url.pathname);
    const project = projects.find(project => project.demoUrl === pathname);
    return project ? shortUrl(project.slug, url.origin, url.search, url.hash) : href;
}
