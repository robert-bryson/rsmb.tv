import { createHash } from 'node:crypto';
import type { Connect } from 'vite';
import { readResponseBytes } from '../shared/readResponseBytes.ts';
import { scotlandImagePrefix, scotlandLens } from '../shared/skiTrafficScotland.ts';

// Each public station page contains one or two inline JPEGs. A lens is
// identified by its tid, independent of the order on the page.
const unavailable = '5c740fd7104708e454bff72a4571629840657378a6f6c80fee6c330bd10878c0';

export function scotlandFrame(html: string, lens: string) {
    const images = /<div class="camera-image"[^>]*\btid="(\d+)">\s*<img src="data:image\/jpeg;base64,([a-zA-Z0-9+/]+=*)"/g;
    for (const [, id, data] of html.matchAll(images)) {
        if (id !== lens) continue;
        const jpeg = Buffer.from(data, 'base64');
        if (jpeg.length < 4 || jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9) return;
        if (createHash('sha256').update(jpeg).digest('hex') !== unavailable) return jpeg;
    }
}

async function stationPage(station: string) {
    const response = await fetch('https://www.traffic.gov.scot/tsis/camerahtml?sid=' + station, {
        redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    return new TextDecoder().decode(await readResponseBytes(response, 512 * 1024, 'Traffic Scotland'));
}

// The dev server only decodes the requested image. No agency HTML, raw
// URLs, cookies or camera bytes enter the published driving manifest.
export function scotlandImages(): Connect.NextHandleFunction {
    const pending = new Map<string, Promise<string>>();
    return (req, res, next) => {
        const path = req.url?.split('?')[0];
        if (!path?.startsWith(scotlandImagePrefix)) return next();
        const match = scotlandLens.exec(path.slice(scotlandImagePrefix.length));
        const local = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host ?? '');
        if (req.method !== 'GET' || !local || !match) {
            res.writeHead(404).end();
            return;
        }
        const [, station, lens] = match;
        const page = pending.get(station) ?? stationPage(station).finally(() => pending.delete(station));
        pending.set(station, page);
        void page.then(html => {
            const frame = scotlandFrame(html, lens);
            if (!frame) return res.writeHead(404).end();
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60',
                'X-Content-Type-Options': 'nosniff' }).end(frame);
        }).catch(() => res.writeHead(502).end());
    };
}
