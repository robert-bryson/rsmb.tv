import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import type { BaseForecast } from '../features/ski-status/conditions';
import { markerFacts } from '../features/ski-status/markerFacts';
import { getPassProducts } from '../features/ski-status/passRules';
import { SkiAreaPopup } from '../features/ski-status/SkiAreaPopup';

const now = Date.parse('2026-12-26T06:59:00Z');
const conditions = { reports: new Map(), forecasts: new Map(), now };
const area = skiAreas.find(area => area.id === 'snowbird')!;

describe('resort marker explanations', () => {
    it.each([
        ['acres', 'Skiable area', 'ac', 'ha'],
        ['verticalFt', 'Vertical drop', 'ft', 'm'],
        ['summitFt', 'Summit elevation', 'ft', 'm'],
        ['highestLiftTerminalFt', 'Highest lift terminal', 'ft', 'm'],
    ] as const)('uses displayed units for %s and preserves missing data', (mode, label, imperial, metric) => {
        const known = { ...area, [mode]: 1000 };
        expect(markerFacts(known, mode, 'imperial', conditions).metric).toEqual({ label, value: '1,000 ' + imperial });
        expect(markerFacts(known, mode, 'metric', conditions).metric?.value).toMatch(new RegExp(' ' + metric + '$'));
        expect(markerFacts({ ...area, [mode]: undefined }, mode, 'metric', conditions).metric?.value).toBe('Unknown');
    });

    it('explains local midnight, date exceptions and the active regional pass without a competing pass badge', () => {
        const pass = getPassProducts().get('ikon-base')!;
        const product = { pass, now };
        const today = markerFacts(area, 'pass', 'metric', conditions, { product });
        expect(today.productAccess).toContain('2026-12-25 · Included access');
        expect(today.pass).toBeUndefined();
        const later = now + 60_000;
        expect(markerFacts(area, 'pass', 'metric', { ...conditions, now: later }, { product: { pass, now: later } }).productAccess)
            .toContain('2026-12-26 · Blackout date');
        const regional = markerFacts(area, 'default', 'metric', { ...conditions, tripDate: '2026-12-31' }, { product }, 'discount', 'Regional pass');
        expect(regional.productAccess).toBe('Regional pass · 2026-12-31 · Discount only');
        expect(regional.forecast).toBeUndefined();
    });

    it('explains the matching pass in a union when the selected product has no coverage at the resort', () => {
        const heavenly = skiAreas.find(area => area.id === 'heavenly')!;
        const facts = markerFacts(heavenly, 'pass', 'imperial', conditions, {
            passes: ['epic'], product: { pass: getPassProducts().get('ikon-base')!, now, date: '2027-01-09' },
        });
        expect(facts.pass?.family).toBe('epic');
        expect(facts.productAccess).toBeUndefined();
    });

    it('shows the other included pass next to a product blackout at a shared resort', () => {
        const facts = markerFacts(area, 'pass', 'metric', conditions, {
            passes: ['mountain-collective'], product: { pass: getPassProducts().get('ikon-base')!, now, date: '2026-12-26' },
        });
        expect(facts.pass?.family).toBe('mountain-collective');
        const { getByRole } = render(<SkiAreaPopup area={area} now={now} facts={facts} status="unknown" />);
        const card = getByRole('group');
        expect(card).toHaveTextContent('Mountain Collective');
        expect(card).toHaveTextContent('Blackout date');
        expect(card).not.toHaveTextContent('+ other passes');
    });

    it('distinguishes a partial daily forecast from a full day or no forecast', () => {
        const date = '2026-12-26';
        const forecast: BaseForecast = {
            areaId: area.id, location: 'Base', elevationM: 2365, snowfallCm: 4,
            retrievedAt: '2026-12-26T06:00:00Z', startsAt: '2026-12-26T07:00:00Z', endsAt: '2026-12-27T07:00:00Z',
            source: { name: 'Test provider', url: 'https://example.test/base', exportable: false },
            days: [{ date, hours: 11, snowfallCm: 4 }],
        };
        const trip = { ...conditions, tripDate: date, forecasts: new Map([[area.id, forecast]]) };
        expect(markerFacts(area, 'dailySnow', 'metric', trip).forecast).toContain('4 cm snow · 11 h of data');
        expect(markerFacts(area, 'dailySnow', 'metric', { ...trip, tripDate: '2026-12-27' }).forecast)
            .toBe('Dec 27, 2026 · No daily forecast');
    });

    it('keeps today’s status distinct from a trip forecast when coloring by operations', () => {
        const trip = { ...conditions, tripDate: '2026-12-31' };
        const facts = markerFacts(area, 'operatingStatus', 'metric', trip);
        const { getByRole } = render(<SkiAreaPopup area={area} now={now} facts={facts} status="unknown" />);
        const preview = getByRole('group');
        expect(preview).toHaveTextContent('Skiing status unknown');
        expect(preview).toHaveTextContent('Dec 31, 2026 · No daily forecast');
    });
});
