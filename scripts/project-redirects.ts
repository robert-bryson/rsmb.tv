import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sitePages from '../src/content/sitePages.json' with { type: 'json' };
import siteAliases from '../src/content/siteAliases.json' with { type: 'json' };
import { projects, type Project } from '../src/content/projects.ts';
import { projectDestination, shortPathPattern } from '../src/utils/shortLinks.ts';
import { articlePath, SHARE_ORIGIN, SITE_URL } from '../src/utils/siteMetadata.ts';
import type { BlogPostMeta } from '../src/content/postMetadata.ts';
import { readPostRegistry } from './post-registry.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = path.join(root, 'infra/project-redirects.json');

// Reserve retired short names here so future articles cannot take them over.
const reserved = ['index', '404', 'api', 'assets', 'motorcycle-trips'];

export function validateShortLinks(
    posts: Pick<BlogPostMeta, 'slug' | 'format' | 'development'>[],
    publicDir: string | false = path.join(root, 'public'),
    catalog: Pick<Project, 'slug' | 'demoUrl'>[] = projects,
) {
    const owners = new Map(reserved.map(name => [name, 'reserved name']));
    for (const route of [...Object.keys(sitePages), ...Object.keys(siteAliases)]) {
        const name = route.split('/')[1];
        if (name) owners.set(name, `site route /${name}`);
    }
    if (publicDir && fs.existsSync(publicDir)) {
        for (const file of fs.readdirSync(publicDir)) owners.set(file.replace(/\.html$/, ''), `public/${file}`);
    }
    function claim(slug: string, owner: string) {
        if (!shortPathPattern.test('/' + slug)) throw new Error(`Invalid short link: /${slug} (${owner})`);
        if (owners.has(slug)) throw new Error(`Short link /${slug} conflicts: ${owners.get(slug)} and ${owner}`);
        owners.set(slug, owner);
    }

    const entries = catalog.map(project => {
        const target = projectDestination(project);
        claim(project.slug, `project ${project.slug}`);
        if (target.startsWith('/')) {
            if (!target.startsWith('/projects/') || !Object.hasOwn(sitePages, target)) {
                throw new Error(`Unknown project destination: ${target}`);
            }
        } else {
            const url = URL.parse(target);
            // The redirect concatenates the original search and fragment to this base.
            if (!url || url.protocol !== 'https:' || url.username || url.password || /[?#]/.test(target)
                || (url.href !== target && url.href !== target + '/')
                || [SITE_URL, SHARE_ORIGIN].some(site => new URL(site).hostname === url.hostname.replace(/\.$/, ''))) {
                throw new Error(`Invalid external destination for ${project.slug}`);
            }
        }
        return [`/${project.slug}`, target] as const;
    });
    for (const post of posts) {
        if (post.development?.published !== false) claim(post.slug, articlePath(post));
    }
    return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b, 'en')));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const posts = readPostRegistry(path.join(root, 'src/content/posts.json'), false);
    const content = JSON.stringify(validateShortLinks(posts), null, 2) + '\n';
    if (!fs.existsSync(manifest) || fs.readFileSync(manifest, 'utf8') !== content) fs.writeFileSync(manifest, content);
}
