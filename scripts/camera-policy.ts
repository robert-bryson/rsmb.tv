import type { Plugin } from 'vite';
import { cameraFrameSources, cameraImageSources } from '../shared/skiCameraSources.ts';
import { expectedHostingHeaders } from './release-headers.js';

// Both CSPs apply. HTTP limits the origins on every resource. The HTML policy
// further limits camera paths without repeating thousands of bytes on every tile.
export function cameraPolicy(policy: string) {
    function restrict(directive: string, paths: readonly string[]) {
        const sources = policy.split(';').map(part => part.trim().split(/\s+/)).find(([name]) => name === directive);
        if (!sources) throw new Error(`Missing ${directive} in customHttp.yml`);
        const allowed = new Set(sources.slice(1));
        for (const origin of new Set(paths.map(path => new URL(path).origin))) {
            if (!allowed.delete(origin)) throw new Error(`Missing ${directive} camera origin in customHttp.yml: ${origin}`);
        }
        return [directive, ...allowed, ...new Set(paths)].join(' ');
    }
    return [restrict('img-src', cameraImageSources), restrict('frame-src', cameraFrameSources)].join('; ');
}

export function cameraPolicyPlugin(): Plugin {
    return {
        name: 'camera-path-policy',
        apply: 'build',
        transformIndexHtml(html) {
            // Leave the charset declaration inside the first 1024 bytes.
            const charset = /<meta\s+charset="utf-8"\s*\/?>/i;
            if (!charset.test(html)) throw new Error('Missing HTML charset before camera policy');
            const policy = cameraPolicy(expectedHostingHeaders('/')['content-security-policy']);
            const content = policy.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
            return html.replace(charset, tag => `${tag}\n  <meta http-equiv="Content-Security-Policy" content="${content}" />`);
        },
    };
}
