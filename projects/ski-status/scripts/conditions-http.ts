import { decodeConditionsText, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { ProviderResponseError } from './conditions-diagnostics.ts';
import { activePolicy, collectorAgent } from './request-policy.ts';

// A denial can arrive as HTML with HTTP 200, even for a JSON endpoint.
function rejectDenialPage(html: string) {
    if (/<title\b[^>]*>\s*(access denied|forbidden|just a moment|security check|request rejected)\b/i.test(html)) {
        throw new ProviderResponseError('access denied page');
    }
}

export function readOperatorJson<T>(url: string, provider: string, maxBytes: number, parse: (body: unknown, at: string) => T) {
    return withConditionsResponse(url, { accept: 'application/json' }, async response => {
        const text = decodeConditionsText(await readConditionsBytes(response, maxBytes, provider));
        if (text.trimStart().startsWith('<')) rejectDenialPage(text);
        return parse(JSON.parse(text), new Date().toISOString());
    });
}

export function readConditionsPage<T>(url: string, provider: string, maxBytes: number, parse: (html: string) => T,
    language = 'en-US,en;q=0.8') {
    return withConditionsResponse(url, { accept: 'text/html', 'accept-language': language, 'user-agent': collectorAgent }, async response => {
        const html = decodeConditionsText(await readConditionsBytes(response, maxBytes, provider));
        rejectDenialPage(html);
        return parse(html);
    });
}

const maxRequestsPerHost = 4;
const requestBudgetMs = 30_000;
const transientStatuses = new Set([429, 500, 502, 503, 504]);
const requestsByHost = new Map<string, { active: number; waiting: (() => void)[] }>();

function retryDelay(response: Response, now: number) {
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter && /^\d+$/.test(retryAfter)) return Number(retryAfter) * 1000;
    if (retryAfter) {
        const due = Date.parse(retryAfter);
        if (Number.isFinite(due)) return Math.max(0, due - now);
    }
    return 250 + Math.floor(Math.random() * 250);
}

function waitForRetry(delay: number, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve();
        }, delay);
        function abort() {
            clearTimeout(timer);
            reject(signal.reason);
        }
        if (signal.aborted) abort();
        else signal.addEventListener('abort', abort, { once: true });
    });
}

export async function withConditionsResponse<T>(url: string | URL, headers: Record<string, string>, read: (response: Response) => Promise<T>) {
    const policy = activePolicy();
    if (policy) return policy.request(new URL(url), headers, read);
    const host = new URL(url).hostname;
    let requests = requestsByHost.get(host);
    if (!requests) {
        requests = { active: 0, waiting: [] };
        requestsByHost.set(host, requests);
    }
    if (requests.active < maxRequestsPerHost) {
        requests.active++;
    } else {
        await new Promise<void>(resolve => requests.waiting.push(resolve));
    }

    const budget = AbortSignal.timeout(requestBudgetMs);
    const deadline = Date.now() + requestBudgetMs;
    let controller = new AbortController();
    const request = () => fetch(url, {
        signal: AbortSignal.any([controller.signal, budget]), headers, redirect: 'error',
    });
    try {
        let response = await request();
        if (transientStatuses.has(response.status)) {
            const now = Date.now();
            const delay = retryDelay(response, now);
            // Respect long provider backoffs and leave time for the second request.
            if (now + delay + 1_000 < deadline) {
                void response.body?.cancel().catch(() => undefined);
                controller.abort();
                await waitForRetry(delay, budget);
                controller = new AbortController();
                response = await request();
            }
        }
        return await read(response);
    } catch (error) {
        // Abort the request before reusing its slot, even if body cancellation is pending.
        controller.abort(error);
        throw error;
    } finally {
        const next = requests.waiting.shift();
        if (next) {
            // Pass the active slot directly to the next queued request.
            next();
        } else {
            requests.active--;
            if (requests.active === 0) requestsByHost.delete(host);
        }
    }
}

// Parse only serialized string chunks. Never execute page scripts or import modules.
export function nextDataLines(html: string) {
    const chunks: string[] = [];
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        const match = /^\s*self\.__next_f\.push\((\[1,[\s\S]*\])\);?\s*$/.exec(script[1]);
        if (!match) continue;
        const chunk = JSON.parse(match[1]);
        if (typeof chunk[1] === 'string') chunks.push(chunk[1]);
    }
    return chunks.join('').split('\n');
}
