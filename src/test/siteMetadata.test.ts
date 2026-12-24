import { describe, it, expect } from 'vitest';
import { SITE_URL, DEFAULT_OG_IMAGE, AUTHOR_PERSON, absoluteUrl, canonicalUrl } from '../utils/siteMetadata';

describe('siteMetadata', () => {
    it.each([
        '/trips/example', '/trips/example/index.html', '/trips/example/index.html/',
        '/trips/example/index.html/?source=share#heading',
    ])('normalizes directory-index article URLs: %s', pathname => {
        expect(canonicalUrl(pathname)).toBe('https://www.rsmb.tv/trips/example');
    });
    it.each(['/', '/index.html', '/index.html/?source=share#top'])('uses the home canonical for %s', pathname => {
        expect(canonicalUrl(pathname)).toBe('https://www.rsmb.tv/');
    });

    it('exposes the canonical site origin without trailing slash', () => {
        expect(SITE_URL).toBe('https://www.rsmb.tv');
    });

    it('derives DEFAULT_OG_IMAGE from SITE_URL', () => {
        expect(DEFAULT_OG_IMAGE).toBe('https://www.rsmb.tv/og-image.png');
    });

    it('exposes a frozen-shape Person reference for the author', () => {
        expect(AUTHOR_PERSON).toEqual({
            '@type': 'Person',
            '@id': 'https://www.rsmb.tv/#person',
            name: 'Robby Bryson',
            url: 'https://www.rsmb.tv',
        });
    });

    describe('absoluteUrl', () => {
        it('prefixes root-relative paths with SITE_URL', () => {
            expect(absoluteUrl('/about')).toBe('https://www.rsmb.tv/about');
            expect(absoluteUrl('/projects/flights')).toBe('https://www.rsmb.tv/projects/flights');
        });

        it('inserts a slash for relative paths missing one', () => {
            expect(absoluteUrl('blog')).toBe('https://www.rsmb.tv/blog');
        });

        it('passes through absolute http(s) URLs unchanged', () => {
            expect(absoluteUrl('https://example.com/page')).toBe('https://example.com/page');
            expect(absoluteUrl('http://example.com/page')).toBe('http://example.com/page');
        });

        it('passes through other URI schemes unchanged', () => {
            expect(absoluteUrl('mailto:hi@example.com')).toBe('mailto:hi@example.com');
            expect(absoluteUrl('tel:+15555550100')).toBe('tel:+15555550100');
        });
    });
});
