type Item = { kind: 'lift' | 'trail'; status: string };

export function hasOpenLiftAndTrail(items: readonly Item[]) {
    const open = (kind: Item['kind']) => items.some(item => item.kind === kind && item.status === 'open');
    return open('lift') && open('trail');
}

// Report Pal counts describe only the listed items. One unknown status
// prevents an exact open count, even when some items are known to be open.
export function inventoryCounts(items: readonly Item[], kind: Item['kind']) {
    const inventory = items.filter(item => item.kind === kind);
    if (!inventory.length) return;
    return {
        open: inventory.some(item => item.status === 'unknown') ? undefined : inventory.filter(item => item.status === 'open').length,
        total: inventory.length,
    };
}
