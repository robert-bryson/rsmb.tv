import fs from 'node:fs';
import path from 'node:path';
import type { Connect, Plugin, ResolvedConfig } from 'vite';
import { tripManifestSchema, type TripManifest, type TripSummary } from '../shared/tripManifestSchema.ts';
import { localTripAssetUrl, localTripPhoto } from '../shared/tripAssetUrls.ts';
import { validateBundledTripMedia } from './trip-media-assets.ts';
import { articleMetadata, staticPageMetadata, STATIC_PAGE_PATHS } from '../src/utils/pageMetadata.ts';
import { pageMetadataHtml } from './pageMetadataHtml.ts';
import siteAliases from '../src/content/siteAliases.json' with { type: 'json' };
import { canonicalPathname } from '../src/utils/siteMetadata.ts';
import { projectLinks, shortPathPattern } from '../src/utils/shortLinks.ts';
import { validateShortLinks } from './project-redirects.ts';
import { readPostRegistry } from './post-registry.ts';
import type { BlogPostMeta, PostRoute } from '../src/content/postMetadata.ts';

// Mirror the host's exact project redirects without sending preview sessions to production.
const redirectProject: Connect.NextHandleFunction = (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const target = projectLinks.get(url.pathname.replace(/\/$/, ''));
    if (!target || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
    response.writeHead(302, { Location: target + url.search, 'Cache-Control': 'no-store' });
    response.end();
};

/** Generate a small card registry, with full manifests behind async imports. */
export function tripContentPlugin(): Plugin {
    let config: ResolvedConfig;
    const modules = new Set(['virtual:trip-content', 'virtual:post-content', 'virtual:post-routes']);
    return {
        name: 'trip-content',
        configResolved(value) { config = value; },
        resolveId(id) { if (modules.has(id)) return `\0${id}`; },
        load(id) {
            if (!id.startsWith('\0') || !modules.has(id.slice(1))) return;
            const contentDir = config.mode === 'trip-test' ? 'tests/fixtures/trip-content' : 'src/content';
            const postsPath = path.join(config.root, contentDir, 'posts.json');
            const production = config.command === 'build' && config.mode !== 'development';
            const posts = readPostRegistry(postsPath, production);
            if (id !== '\0virtual:trip-content') validateShortLinks(posts, config.publicDir);
            if (fs.existsSync(postsPath)) this.addWatchFile(postsPath);
            if (id === '\0virtual:post-routes') {
                const routes = posts.map(({ slug, title, format, development }) => {
                    const route: PostRoute = { slug, title, format };
                    if (!production && development) {
                        const { published, contentAvailable } = development;
                        route.development = { published, contentAvailable };
                    }
                    return route;
                });
                return `export const routes = ${JSON.stringify(routes)};`;
            }
            if (id === '\0virtual:post-content') {
                const metadata = posts.map(post => {
                    if (!production) return post;
                    const publicPost = { ...post };
                    delete publicPost.development;
                    return publicPost;
                });
                const loaders = posts.flatMap(post => {
                    const file = path.join(config.root, contentDir, 'blog', `${post.slug}.mdx`);
                    if (!fs.existsSync(file)) {
                        if (production) throw new Error(`Missing published post content: ${post.slug}`);
                        return [];
                    }
                    this.addWatchFile(file);
                    return [`${JSON.stringify(`./blog/${post.slug}.mdx`)}: () => import(${JSON.stringify(`/${contentDir}/blog/${post.slug}.mdx`)})`];
                });
                return `export const metadata = ${JSON.stringify(metadata)}; export const mdxLoaders = {${loaders.join(',')}};`;
            }
            const referenced = new Set(posts.map(p => p.tripId));
            const directory = path.join(config.root, contentDir, 'trips');
            const summaries: Record<string, TripSummary> = {};
            const issues: Record<string, string> = {};
            const loaders: string[] = [];
            const filenames = fs.existsSync(directory) ? fs.readdirSync(directory) : [];
            for (const filename of filenames.filter(filename => filename.endsWith('.json'))) {
                const tripId = filename.slice(0, -5);
                if (production && !referenced.has(tripId)) continue;
                const file = path.join(directory, filename);
                this.addWatchFile(file);
                try {
                    const manifest = tripManifestSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
                    if (manifest.id !== tripId) throw new Error(`Manifest id must match filename: ${tripId}`);
                    for (const asset of validateBundledTripMedia(manifest, { repoRoot: config.root })) this.addWatchFile(asset);
                    summaries[tripId] = summary(manifest, config.command === 'serve');
                    loaders.push(`${JSON.stringify(tripId)}: () => import(${JSON.stringify(`/${contentDir}/trips/${filename}`)})`);
                } catch (error) {
                    const message = `Trip ${tripId}: ${error instanceof Error ? error.message : String(error)}`;
                    if (production) throw new Error(message, { cause: error });
                    issues[tripId] = message;
                }
            }
            for (const tripId of referenced) {
                if (tripId && !Object.hasOwn(summaries, tripId) && production) throw new Error(`Missing published trip manifest: ${tripId}`);
            }
            return `export const summaries = ${JSON.stringify(summaries)}; export const issues = ${JSON.stringify(issues)}; export const loaders = {${loaders.join(',')}};`;
        },
        generateBundle: { order: 'post', handler(_options, bundle) {
            const template = bundle['index.html'];
            if (template?.type !== 'asset') return;
            const contentDir = config.mode === 'trip-test' ? 'tests/fixtures/trip-content' : 'src/content';
            const postsPath = path.join(config.root, contentDir, 'posts.json');
            const development = config.mode === 'development';
            const visible = readPostRegistry(postsPath, !development);
            validateShortLinks(visible, config.publicDir);
            const originalTemplate = String(template.source);
            const emitPage = (pathname: string, source: string) => {
                const name = pathname.slice(1);
                for (const fileName of [`${name}.html`, `${name}/index.html`]) {
                    this.emitFile({ type: 'asset', fileName, source });
                }
            };
            for (const pathname of STATIC_PAGE_PATHS) {
                const source = pageMetadataHtml(originalTemplate, staticPageMetadata(pathname, visible));
                if (pathname === '/') template.source = source;
                else emitPage(pathname, source);
            }
            for (const [alias, pathname] of Object.entries(siteAliases)) {
                emitPage(alias, pageMetadataHtml(originalTemplate, staticPageMetadata(pathname, visible)));
            }
            // Native files also cover newly added projects until their HTTP redirects are applied.
            for (const [alias, target] of projectLinks) {
                const page = target.startsWith('/') ? target : `/projects${alias}`;
                emitPage(alias, pageMetadataHtml(originalTemplate, staticPageMetadata(page, visible)));
            }
            for (const post of visible) {
                let manifest: TripManifest | undefined;
                if (post.tripId) {
                    try {
                        manifest = tripManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(config.root, contentDir, 'trips', `${post.tripId}.json`), 'utf8')));
                    } catch (error) {
                        if (!development) throw error;
                    }
                }
                const hero = manifest?.photos.find(photo => photo.id === manifest.hero);
                const source = pageMetadataHtml(originalTemplate, articleMetadata(post, hero), hero);
                // Both historic collections still redirect client-side to the canonical collection.
                for (const collection of ['blog', 'trips']) emitPage(`/${collection}/${post.slug}`, source);
                if (post.development?.published !== false) emitPage(`/${post.slug}`, source);
            }
        } },
        transformIndexHtml(html) {
            if (config.mode !== 'development') return;
            return {
                html: html.replace(/<meta\s+name="robots"[^>]*>/g, ''),
                tags: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' as const }],
            };
        },
        configureServer(server) {
            server.middlewares.use(redirectProject);
        },
        configurePreviewServer(server) {
            server.middlewares.use(redirectProject);
            server.middlewares.use((request, response, next) => {
                const url = new URL(request.url ?? '/', 'http://localhost');
                const pathname = canonicalPathname(url.pathname);
                const article = /^\/(blog|trips)\/[a-z0-9-]+$/.test(pathname);
                if (STATIC_PAGE_PATHS.includes(pathname) || Object.hasOwn(siteAliases, pathname) || article || shortPathPattern.test(pathname)) {
                    const htmlPath = `${pathname}.html`;
                    if (fs.existsSync(path.resolve(config.root, config.build.outDir, `.${htmlPath}`))) request.url = htmlPath + url.search;
                    else if ((article || shortPathPattern.test(pathname)) && (request.method === 'GET' || request.method === 'HEAD')) {
                        response.statusCode = 404;
                        response.setHeader('Content-Type', 'text/html; charset=utf-8');
                        response.end(request.method === 'HEAD' ? undefined : fs.readFileSync(path.resolve(config.root, config.build.outDir, 'index.html')));
                        return;
                    }
                }
                next();
            });
        },
        handleHotUpdate({ file, server }) {
            if (file.includes('/content/trips/') || file.endsWith('/content/posts.json')) {
                for (const id of modules) {
                    const module = server.moduleGraph.getModuleById(`\0${id}`);
                    if (module) server.moduleGraph.invalidateModule(module);
                }
                server.ws.send({ type: 'full-reload' });
            }
        },
    };
}
function summary(manifest: TripManifest, local: boolean): TripSummary {
    const hero = manifest.photos.find(photo => photo.id === manifest.hero)!;
    return {
        id: manifest.id, dates: manifest.dates, ridingDays: manifest.ridingDays,
        distanceMiles: manifest.distanceMiles, series: manifest.series, motorcycle: manifest.motorcycle, regions: manifest.regions,
        countries: manifest.countries,
        hero: local ? localTripPhoto(hero) : hero,
        route: { geoJson: local ? localTripAssetUrl(manifest.route.geoJson) : manifest.route.geoJson,
            ...(manifest.route.alt ? { alt: manifest.route.alt } : {}) },
    };
}

export function articleHtml(template: string, post: BlogPostMeta, hero?: string) {
    return pageMetadataHtml(template, articleMetadata(post, hero ? { src: hero } : undefined));
}
