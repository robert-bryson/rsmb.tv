import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import redirects from '../../infra/project-redirects.json';

const terraform = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../infra/main.tf'), 'utf8');
const source = terraform.match(/code\s*=\s*<<-JS\n([\s\S]*?)\n\s*JS/)?.[1]
    .replace('${jsonencode(local.project_redirects)}', JSON.stringify(redirects))
    .replace('${local.www_domain}', 'www.rsmb.tv');
if (!source) throw new Error('CloudFront redirect function is missing');

function redirect(uri: string, querystring: Record<string, { value: string; multiValue?: Array<{ value: string }> }> = {}) {
    return runInNewContext(`${source}\nhandler(event)`, { event: { request: { uri, querystring } } });
}

describe('CloudFront apex redirect', () => {
    it('leaves root HTML names and assets available for native lookup on Amplify', () => {
        const rule = terraform.match(/source\s*=\s*"<\/(.+)\/>"/)?.[1];
        expect(rule).toBeDefined();
        const fallback = new RegExp(rule!.replaceAll('\\\\', '\\'));
        for (const path of ['/my-story', '/my-story/', '/my-story/index.html', '/app.js', '/data/file.json', '/tiles/map.pmtiles']) {
            expect(fallback.test(path), path).toBe(false);
        }
        expect(fallback.test('/unregistered/nested-path')).toBe(true);
    });

    it.each(Object.entries(redirects))('sends %s to the final destination in one hop', (pathname, target) => {
        for (const suffix of ['', '/']) {
            const response = redirect(pathname + suffix, { pass: { value: 'ikon', multiValue: [{ value: 'ikon' }, { value: 'indy' }] } });
            expect(response.statusCode).toBe(302);
            expect(response.headers.location.value).toBe((target.startsWith('/') ? 'https://www.rsmb.tv' + target : target) + '?pass=ikon&pass=indy');
            expect(response.headers['cache-control'].value).toBe('max-age=300');
        }
    });

    it.each(['/flights/other', '/bookend/api', '/unknown', '/reading-test', '/assets/main.js'])('keeps %s on the site', pathname => {
        expect(redirect(pathname).headers.location.value).toBe('https://www.rsmb.tv' + pathname);
    });

    it('redirects paths to the canonical host with permanent caching', () => {
        expect(redirect('/projects/flights/map')).toEqual({
            statusCode: 301,
            statusDescription: 'Moved Permanently',
            headers: {
                location: { value: 'https://www.rsmb.tv/projects/flights/map' },
                'cache-control': { value: 'max-age=86400' },
            },
        });
    });

    it('preserves repeated filters, encoded values, and empty query parameters', () => {
        const response = redirect('/projects/flights/map', {
            region: { value: 'US-WA', multiValue: [{ value: 'US-WA' }, { value: 'US-OR' }] },
            label: { value: 'A%26B%20%2B%20C' },
            empty: { value: '' },
        });
        const url = new URL(response.headers.location.value);
        expect(url.searchParams.getAll('region')).toEqual(['US-WA', 'US-OR']);
        expect(url.searchParams.get('label')).toBe('A&B + C');
        expect(url.searchParams.get('empty')).toBe('');
    });
});
