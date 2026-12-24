// @vitest-environment node
import { expect, it } from 'vitest';
import { formatOperatingStatus } from '../../projects/ski-status/scripts/operating-status';
import { skiAreas } from '../../src/features/ski-status/catalog';
import type { ResortReport } from '../../src/features/ski-status/conditions';

it('lists current local ski days, separates closures and flags cached reports when a refresh failed', () => {
    const now = '2026-12-16T05:00:00Z';
    const row: ResortReport = { areaId: 'alta', status: 'limited', retrievedAt: now, reportedAt: '2026-12-15T17:05:00Z',
        source: { name: 'Provider', url: 'https://example.test/alta', exportable: false } };
    const output = formatOperatingStatus([
        row, { ...row, areaId: 'vail-mountain', status: 'temporarily-closed' },
        { ...row, areaId: 'hakuba-goryu', reportedAt: undefined, reportedOn: '2026-12-16', validThrough: '2026-12-16T13:00:00Z' },
        { ...row, areaId: 'jay-peak-resort' }, { ...row, areaId: 'steamboat-ski-resort', status: 'unknown' },
    ], now, { alta: { resort: { provider: 'Provider', poll: 'rejected', retained: true, freshness: 'current' } } });
    expect(output).toContain(`3 of ${skiAreas.length} ski areas with a current report`);
    expect(output).toContain(`2 skiing today · 1 closed · ${skiAreas.length - 3} unconfirmed`);
    expect(output).toContain('Alta');
    expect(output).toContain('Provider (cached)');
    expect(output).toContain('Dec 15, 2026, 10:05 AM');
    expect(output).toContain('Temporarily closed');
    expect(output).toContain('2026-12-16');
    expect(output).not.toContain('Jay Peak');
    expect(output).not.toContain('Steamboat');
});

it('lists recent lift service separately and never times it from a daily summary', () => {
    const now = '2026-12-16T05:00:00Z';
    const summary: ResortReport = { areaId: 'alta', status: 'limited', retrievedAt: now, reportedAt: '2026-12-15T17:05:00Z',
        lifts: { open: 1, total: 2 }, source: { name: 'Resort', url: 'https://example.test/alta', exportable: false } };
    const items = (updatedAt?: string): NonNullable<ResortReport['terrain']>['items'] => [
        { kind: 'lift', name: 'One', id: 'one', status: 'open', updatedAt },
        { kind: 'lift', name: 'Two', id: 'two', status: 'scheduled', updatedAt },
    ];
    const get = (updatedAt?: string) => formatOperatingStatus([{ ...summary, terrain: { items: items(updatedAt) } }], now, {});
    expect(get('2026-12-16T04:55:00Z')).toContain('1 open, 1 scheduled, 0 on hold');
    for (const output of [get('2026-12-16T03:59:00Z'), get(), formatOperatingStatus([summary], now, {})]) {
        expect(output).not.toContain('1 open');
        expect(output).toContain('Lift service unverified');
    }
});

it('reports an empty result without presenting unknown areas as closed', () => {
    expect(formatOperatingStatus([], '2026-12-16T05:00:00Z', {})).toContain(`0 skiing today · 0 closed · ${skiAreas.length} unconfirmed`);
});
