import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import catalog from 'virtual:ski-driving-data';
import { sortSkiAreas, type BrowseConditions } from '../features/ski-status/browse';
import { skiAreas } from '../features/ski-status/catalog';
import type { BaseForecast } from '../features/ski-status/conditions';
import { getPassProducts } from '../features/ski-status/passRules';
import { SkiAreaList } from '../features/ski-status/SkiAreaList';
import { SkiAreaTable } from '../features/ski-status/SkiAreaTable';
import SkiShortlist from '../features/ski-status/SkiShortlist';
import { skiAreaCsv } from '../features/ski-status/skiCsv';
import type { SkiDriving } from '../features/ski-status/useSkiDriving';

const resort = (id: string) => skiAreas.find(area => area.id === id)!;
const alta = resort('alta');
const snowbird = resort('snowbird');
const retrievedAt = '2026-12-18T18:00:00Z';
const tripDate = '2026-12-19';
const now = Date.parse(retrievedAt);
const source = { name: 'Test station', url: 'https://example.org/weather', exportable: true };
const forecast: BaseForecast = {
    areaId: alta.id, location: 'Lodge', source, retrievedAt, startsAt: retrievedAt, endsAt: '2026-12-19T18:00:00Z',
    snowfallCm: 99, temperatureC: 7, precipitationPct: 80,
    days: [{ date: tripDate, snowfallCm: 0, highC: 3, precipitationPct: 0, hours: 17 }],
};
const conditions: BrowseConditions = { now, tripDate, reports: new Map(), forecasts: new Map([[alta.id, forecast],
    [snowbird.id, { ...forecast, areaId: snowbird.id, snowfallCm: 0, days: [{ date: tripDate, hours: 24, snowfallCm: 12 }] }]]) };
const sort = { key: 'forecastSnow', direction: 'desc' } as const;
const common = { conditions, units: 'metric', sort, onSort: vi.fn(), onSelect: vi.fn() } as const;

it('orders and displays the chosen local day across results and the table, including zero and missing data', () => {
    const rows = sortSkiAreas([alta, resort('heavenly'), snowbird], sort, conditions);
    expect(rows.map(area => area.id)).toEqual(['snowbird', 'alta', 'heavenly']);
    const { rerender } = render(<SkiAreaList {...common} areas={rows} statuses={new Map()} colors="dailySnow" />);
    expect(screen.getByText('0 cm · Base · 17 h of data')).toBeVisible();
    expect(screen.queryByText(/99 cm/)).toBeNull();
    rerender(<SkiAreaTable {...common} areas={rows} columnPreference={['name', 'forecastSnow', 'forecastTemperature', 'forecastPrecipitation']} />);
    expect(screen.getByText('Forecast high · 2026-12-19')).toBeVisible();
    expect(screen.getByText('0 cm · Base · 17 h of data')).toBeVisible();
    expect(screen.getByText('0% · Base · 17 h of data')).toBeVisible();
    expect(screen.queryByText(/99 cm/)).toBeNull();
});

it('exports the selected day with the correct site, hours and license, without borrowing the base forecast', () => {
    const summit = { ...forecast, location: 'Summit', source: { ...source, url: 'https://example.org/summit' } };
    const base = { ...forecast, days: undefined };
    const csv = (entry: BaseForecast) => skiAreaCsv([alta], ['name', 'forecastSnow', 'forecastTemperature'], 'metric', {
        ...conditions, forecasts: new Map([[alta.id, base]]), summitForecasts: new Map([[alta.id, entry]]),
    });
    const exported = csv(summit);
    expect(exported).toContain('"Forecast date","Forecast hours"');
    expect(exported).toContain('"2026-12-19","17","Summit"');
    expect(exported).toContain('"0 cm"');
    expect(exported).toContain(summit.source.url);
    expect(exported).not.toContain(source.url);
    for (const invalid of [{ ...summit, source: { ...source, exportable: false } }, { ...summit, endsAt: retrievedAt }]) {
        expect(csv(invalid)).not.toContain('Forecast snow');
    }
});

const driving: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'unavailable', feed: { providers: {} } };
const shortlist = {
    ...common, visible: true, driving, results: skiAreas, passSelection: {}, approaches: {},
    onApproach: vi.fn(), onDate: vi.fn(), onRemove: vi.fn(), onBrowse: vi.fn(), onTable: vi.fn(), onRegions: vi.fn(),
    onMountain: vi.fn(), onHover: vi.fn(), weekend: false,
};

it('preserves season closures and the active status sort while planning a future day', () => {
    const areas = [resort('eagle-point'), alta];
    const { rerender } = render(<SkiShortlist {...shortlist} areas={areas} date={tripDate} />);
    expect(screen.getByText('Closed for the season · 2026/27')).toBeVisible();
    rerender(<SkiAreaList {...common} areas={areas} sort={{ key: 'operatingStatus', direction: 'asc' }}
        statuses={new Map([[alta.id, 'open']])} colors="dailySnow" />);
    expect(screen.getByText('Closed for the season · 2026/27')).toBeVisible();
    expect(screen.getByText('Open today')).toBeVisible();
});

it.each([
    ['epic-day-4-all-unrestricted', 'fernie-alpine-resort', '4 days total across this product'],
    ['ikon-pass', 'alta', '7 days shared across Alta and Snowbird'],
    ['mountain-collective-pass', 'jackson-hole-mountain-resort', 'Advance reservation required'],
    ['indy-base', 'cannon-mountain', 'Check partner reservation requirements'],
    ['epic-pass', 'lech-am-arlberg', 'Use days consecutively'],
])('shows the %s restrictions for %s in the shortlist', (product, id, term) => {
    const passSelection = { product: { pass: getPassProducts().get(product)!, date: tripDate, now } };
    render(<SkiShortlist {...shortlist} areas={[resort(id)]} date={tripDate} passSelection={passSelection} />);
    expect(screen.getByText(term)).toBeVisible();
});

it('distinguishes a mapped visitor lot from verified seasonal access', () => {
    render(<SkiShortlist {...shortlist} areas={[resort('steamboat-ski-touring-center')]} />);
    expect(screen.getByText('No parking details in the access guide')).toBeVisible();
    expect(screen.queryByText('Steamboat Ski Touring Center parking')).toBeNull();
});

it('keeps the last route bulletin during an outage and does not assign an unrelated lot to Stagecoach', () => {
    const stevens = resort('stevens-pass');
    const heavenly = resort('heavenly');
    const stagecoach = catalog.approaches[heavenly.id].find(route => route.to === 'Stagecoach Lodge')!;
    const data: SkiDriving = { ...driving, feed: { providers: { wsdot: {
        reportsReady: false, camerasReady: false, reports: { file: 'road.json', data: {
            version: 1, provider: 'wsdot', checkedAt: retrievedAt, entries: [{
                id: 'pass-stevens-conditions', road: 'US 2', kind: 'condition', title: 'Packed snow',
                point: [-121.089, 47.746], source: 'https://example.org/pass', observedAt: retrievedAt,
            }],
        } },
    } } } };
    render(<SkiShortlist {...shortlist} areas={[stevens, heavenly]} driving={data}
        approaches={{ [heavenly.id]: stagecoach.id, [stevens.id]: 'stevens-pass-eastbound' }} />);
    expect(screen.getByText('Last reported')).toBeVisible();
    expect(screen.getByText('Packed snow')).toBeVisible();
    const parking = within(screen.getByRole('row', { name: /^Parking/ })).getAllByRole('cell')[1];
    expect(within(parking).getByText('California Lodge lot')).not.toBeVisible();
    fireEvent.click(within(parking).getByText('Lots in the access guide'));
    expect(within(parking).getByRole('link', { name: /Stagecoach Lodge/ })).toBeVisible();
});
