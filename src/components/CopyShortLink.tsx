import { useEffect, useRef, useState } from 'react';
import { shortUrl } from '../utils/shortLinks';

export function CopyShortLink({ slug, title, article = false }: { slug: string; title: string; article?: boolean }) {
    const [copiedSlug, setCopiedSlug] = useState<string>();
    if (copiedSlug && copiedSlug !== slug) setCopiedSlug(undefined);
    const label = copiedSlug === slug ? 'Link copied' : 'Copy link';
    const request = useRef(0);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => {
        // A clipboard permission prompt can outlive the route that opened it.
        request.current++;
        window.clearTimeout(timer.current);
    }, [slug]);

    async function copy() {
        const { origin, search, hash } = window.location;
        // A project card must not copy the directory's search query.
        const url = article ? shortUrl(slug, origin, search, hash) : shortUrl(slug, origin);
        const attempt = ++request.current;
        try {
            await navigator.clipboard.writeText(url);
        } catch {
            if (attempt !== request.current) return;
            setCopiedSlug(undefined);
            window.prompt('Copy this link', url);
            return;
        }
        if (attempt !== request.current) return;
        window.clearTimeout(timer.current);
        setCopiedSlug(slug);
        timer.current = window.setTimeout(() => setCopiedSlug(undefined), 2500);
    }

    return (
        <button type="button" onClick={copy} aria-label={`${label} for ${title}`}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-violet-300 hover:text-violet-200 hover:underline">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            <span aria-live="polite">{label}</span>
        </button>
    );
}
