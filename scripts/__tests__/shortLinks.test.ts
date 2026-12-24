// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateShortLinks } from '../project-redirects';
import { mapShareUrl, shortLinkTarget, shortUrl } from '../../src/utils/shortLinks';

describe('the shared namespace for short links', () => {
    it('keeps the checked-in Terraform redirects in sync with the project catalog', () => {
        const manifest = readFileSync(new URL('../../infra/project-redirects.json', import.meta.url), 'utf8');
        expect(manifest, 'Run npm run build-short-links and commit the result.').toBe(
            JSON.stringify(validateShortLinks([]), null, 2) + '\n',
        );
    });

    it('picks up a new app from its registry entry and falls back to an overview without a demo', () => {
        expect(validateShortLinks([], false, [
            { slug: 'parc' }, { slug: 'new-app', demoUrl: 'https://new-app.rsmb.tv' },
        ])).toEqual({ '/new-app': 'https://new-app.rsmb.tv', '/parc': '/projects/parc' });
    });

    it.each(['flights', 'about', 'blog', 'trips', 'projects', 'posts', 'index', 'api', 'assets', '404', 'images', 'data', 'motorcycle-trips'])(
        'rejects published content that shadows /%s', slug => {
            expect(() => validateShortLinks([{ slug }])).toThrow(`Short link /${slug} conflicts`);
        },
    );

    it('rejects duplicate ownership across formats and ignores unpublished names', () => {
        expect(() => validateShortLinks([{ slug: 'coast' }, { slug: 'coast', format: 'trip' }])).toThrow('/blog/coast and /trips/coast');
        const development = { published: false, issues: [], rowNumber: 1, contentAvailable: false };
        expect(validateShortLinks([{ slug: 'flights', development }])).toEqual(validateShortLinks([]));
    });

    it.each(['Not-Lowercase', 'two--parts', 'a/b', 'a_', '.', '-test', 'end-', ''])('refuses the slug %j', slug => {
        expect(() => validateShortLinks([{ slug }])).toThrow('Invalid short link');
    });

    it.each(['/projects/unregistered', '/flights', '//example.com', 'http://example.com', 'javascript:alert(1)',
        'https://admin@example.com', 'https://example.com?x=1', 'https://example.com#map', 'https://www.rsmb.tv/test', 'https://rsmb.tv/loop',
        'https://', 'https:///example.com', 'https://example.com\\trick', 'https://example.com/\u0000', 'https://example.com/@/../'])(
        'refuses the destination %s', demoUrl => {
            expect(() => validateShortLinks([], false, [{ slug: 'test', demoUrl }])).toThrow(/destination/);
        },
    );
});

describe('short links in the browser', () => {
    it('resolves published articles and projects and leaves unknown and draft paths alone', () => {
        const posts = [{ slug: 'a-post' }, { slug: 'a-trip', format: 'trip' }, { slug: 'draft', development: { published: false } }];
        const resolve = (path: string) => shortLinkTarget(path, slug => posts.find(post => post.slug === slug));
        expect(resolve('/a-post')).toBe('/blog/a-post');
        expect(resolve('/a-trip')).toBe('/trips/a-trip');
        expect(resolve('/bookend')).toBe('https://bookend.rsmb.tv');
        for (const path of ['/nope', '/draft', '/flights/map', '/blog/a-post', '/bookend/api']) expect(resolve(path)).toBeUndefined();
    });

    it('shares the bare production host and retains the preview host and state', () => {
        expect(shortUrl('story', 'https://www.rsmb.tv', '?ref=one', '#photo')).toBe('https://rsmb.tv/story?ref=one#photo');
        for (const origin of ['https://www.rsmb.tv', 'https://rsmb.tv', 'https://preview.test', 'http://localhost:5173']) {
            const state = '?pass=ikon&pass=indy&airport=SEA#details';
            expect(mapShareUrl(origin + '/projects/flights/map/' + state)).toBe(origin.replace('www.', '') + '/flights' + state);
            for (const path of ['/projects/flights', '/projects/tornado-tracks/trends']) {
                expect(mapShareUrl(origin + path + state)).toBe(origin + path + state);
            }
        }
    });
});
