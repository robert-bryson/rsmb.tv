// Keep only completed values. Each client controls validation, deadlines,
// retry policy and the lifetime of its in-flight requests.
export const MAX_CACHE_ENTRIES = 32;

export function createExpiryCache<T extends { expiresAt: number }>() {
    const entries = new Map<string, T>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    function prune() {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (entry.expiresAt <= now) entries.delete(key);
        }
        while (entries.size > MAX_CACHE_ENTRIES) entries.delete(entries.keys().next().value!);
    }

    function schedule() {
        clearTimeout(timer);
        timer = undefined;
        const next = Math.min(...Array.from(entries.values(), entry => entry.expiresAt));
        if (Number.isFinite(next)) {
            timer = setTimeout(() => { prune(); schedule(); }, Math.min(2_147_483_647, Math.max(1, next - Date.now())));
        }
    }

    return {
        get size() { return entries.size; },
        get(key: string) {
            prune();
            const entry = entries.get(key);
            if (entry) {
                entries.delete(key);
                entries.set(key, entry);
            }
            return entry;
        },
        set(key: string, entry: T) {
            entries.delete(key);
            entries.set(key, entry);
            prune();
            schedule();
        },
        delete(key: string) {
            if (entries.delete(key)) schedule();
        },
        clear() {
            entries.clear();
            clearTimeout(timer);
            timer = undefined;
        },
    };
}
