import { createRequire } from 'node:module';

// The collector package installs jsdom alongside the bundle. Keep its scripts and subresources disabled.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
    JSDOM: new (html: string) => { window: { document: Document; close: () => void } };
};

export function withOperatorDocument<T>(html: string, read: (document: Document) => T) {
    const { window } = new JSDOM(html);
    try {
        return read(window.document);
    } finally {
        window.close();
    }
}
