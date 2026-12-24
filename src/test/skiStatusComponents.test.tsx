import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkiAreaDetails } from '../features/ski-status/SkiAreaDetails';
import { SkiAreaList } from '../features/ski-status/SkiAreaList';
import { SkiAreaTable } from '../features/ski-status/SkiAreaTable';
import { SkiColumnSettings } from '../features/ski-status/SkiColumnSettings';
import { SkiMapAreaControl } from '../features/ski-status/SkiMapAreaControl';
import { SkiResortLinks } from '../features/ski-status/SkiResortLinks';
import { SkiShareButton } from '../features/ski-status/SkiShareButton';
import { defaultSkiColumns } from '../features/ski-status/browse';
import { skiAreas } from '../features/ski-status/catalog';
import type { BaseForecast, ResortReport } from '../features/ski-status/conditions';
import { skiResortIcon } from '../features/ski-status/resortDetailsData';
import { skiSnowHistory } from '../features/ski-status/snowHistory';

const listDefaults = {
    conditions: { reports: new Map(), forecasts: new Map(), now: 0 }, statuses: new Map(),
    units: 'imperial', sort: { key: 'name', direction: 'asc' }, onSort: vi.fn(), onSelect: vi.fn(),
} as const;

it('prevents stale area searches during a move and keeps an empty settled view actionable', () => {
    const onSearch = vi.fn();
    const onClear = vi.fn();
    const control = { onSearch, onClear, areaSelected: false, areaApplied: false, moving: false, checkingReports: false };
    const { rerender } = render(<SkiMapAreaControl {...control} />);
    const search = screen.getByRole('button', { name: 'Search this area' });
    expect(search).toHaveAccessibleDescription('Uses the visible map');
    fireEvent.click(search);
    expect(onSearch).not.toHaveBeenCalled();

    rerender(<SkiMapAreaControl {...control} count={4} moving />);
    expect(search).toHaveAttribute('aria-disabled', 'true');
    expect(search).toHaveAccessibleDescription('Map moving…');
    fireEvent.click(search);
    expect(onSearch).not.toHaveBeenCalled();

    rerender(<SkiMapAreaControl {...control} count={0} />);
    expect(search).toHaveAccessibleDescription('No matches in view');
    fireEvent.click(search);
    expect(onSearch).toHaveBeenCalledTimes(1);

    rerender(<SkiMapAreaControl {...control} count={0} areaSelected areaApplied />);
    const applied = screen.getByRole('button', { name: 'Area applied' });
    expect(applied).toHaveAccessibleDescription('No matches');
    fireEvent.click(applied);
    expect(onSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Clear map area' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(applied).toHaveFocus();

    rerender(<SkiMapAreaControl {...control} count={1} areaSelected checkingReports />);
    const update = screen.getByRole('button', { name: 'Update area' });
    expect(update).toHaveAccessibleDescription('Checking reports… Applied area stays active');
    rerender(<SkiMapAreaControl {...control} count={1} areaSelected />);
    expect(update).toHaveAccessibleDescription('1 match in view Applied area stays active');
});

describe('ski-status results and comparison', () => {
    it('links only the matching resort and keeps hover separate from selection and touch', () => {
        const areas = skiAreas.filter(area => area.name === 'Crystal Mountain');
        const michigan = areas.find(area => area.region === 'MI')!;
        const washington = areas.find(area => area.region === 'WA')!;
        const onHover = vi.fn();
        const onSelect = vi.fn();
        render(<SkiAreaList {...listDefaults} areas={areas} colors="default" selectedId={michigan.id}
            highlightedId={washington.id} onHover={onHover} onSelect={onSelect} />);
        const selected = screen.getByRole('button', { name: 'Crystal Mountain', description: /, MI/ });
        const highlighted = screen.getByRole('button', { name: 'Crystal Mountain', description: /, WA/ });
        expect(selected.closest('li')).not.toHaveAttribute('data-highlighted');
        expect(highlighted.closest('li')).toHaveAttribute('data-highlighted', 'true');
        expect(selected).toHaveAttribute('aria-pressed', 'true');
        expect(highlighted).toHaveAttribute('aria-pressed', 'false');
        fireEvent.pointerEnter(selected, { pointerType: 'touch' });
        expect(onHover).not.toHaveBeenCalled();
        fireEvent.pointerEnter(highlighted, { pointerType: 'mouse' });
        expect(onHover).toHaveBeenCalledWith(washington);
        fireEvent.pointerLeave(highlighted, { pointerType: 'mouse' });
        expect(onHover).toHaveBeenLastCalledWith();
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('identifies same-name resorts and passes the selecting control for focus restoration', () => {
        const areas = skiAreas.filter(area => area.name === 'Crystal Mountain');
        const onSelect = vi.fn();
        const michigan = areas.find(area => area.region === 'MI');
        render(<SkiAreaList {...listDefaults} areas={areas} colors="operatingStatus" selectedId={michigan?.id} onSelect={onSelect} />);
        const list = within(screen.getByRole('region', { name: 'Ski area list' }));
        expect(list.getByRole('button', { name: 'Crystal Mountain', description: /Thompsonville, MI/ })).toHaveAttribute('aria-pressed', 'true');
        const washington = list.getByRole('button', { name: 'Crystal Mountain', description: /, WA/ });
        fireEvent.click(washington);
        expect(onSelect).toHaveBeenCalledWith(areas.find(area => area.region === 'WA')?.id, washington);
        expect(list.getAllByText('Skiing status unknown')).toHaveLength(2);
    });

    it('shows resort icons in sorted results and falls back through the available files', () => {
        const alta = skiAreas.find(area => area.id === 'alta')!;
        const unbranded = { ...alta, id: 'unlisted-example-area', name: 'Example Ski Area' };
        const mapIcon = '/archive/alta/map-40.png';
        const detailsIcon = '/archive/alta/details-84.png';
        const archive = new Map([[alta.id, { mapIcon, detailsIcon }]]);
        render(<SkiAreaList {...listDefaults} areas={[unbranded, alta]} archive={archive} colors="pass"
            sort={{ key: 'typicalClosing', direction: 'asc' }} />);

        const button = screen.getByRole('button', { name: alta.name });
        const icon = () => button.querySelector('img');
        expect(icon()).toHaveAttribute('src', mapIcon);
        expect(icon()).toHaveAttribute('alt', '');
        expect(icon()).toHaveAttribute('loading', 'lazy');
        expect(screen.getByRole('button', { name: unbranded.name }).querySelector('img')).toBeNull();

        fireEvent.error(icon()!);
        expect(icon()).toHaveAttribute('src', detailsIcon);
        fireEvent.error(icon()!);
        expect(icon()).toHaveAttribute('src', skiResortIcon(alta.id));
        fireEvent.error(icon()!);
        expect(icon()).toBeNull();
        expect(button).toHaveAccessibleName(alta.name);
        expect(button).toHaveAccessibleDescription(/Typical closing Apr 23/);
    });

    it.each([
        ['acres', 'Skiable area', '2,614 ac'], ['verticalFt', 'Vertical drop', '2,538 ft'],
        ['summitFt', 'Summit elevation', '11,068 ft'], ['highestLiftTerminalFt', 'Highest lift terminal', 'Unknown'],
    ] as const)('shows the %s map value alongside the status and offers sorting', (colors, label, value) => {
        const alta = skiAreas.find(area => area.id === 'alta')!;
        const onSort = vi.fn();
        render(<SkiAreaList {...listDefaults} colors={colors} areas={[alta]} onSort={onSort} />);
        const list = within(screen.getByRole('region', { name: 'Ski area list' }));
        expect(list.getByText(`${label} · ${value}`)).toBeVisible();
        fireEvent.change(list.getByRole('combobox', { name: 'Sort results' }), { target: { value: colors } });
        expect(onSort).toHaveBeenCalledWith(colors);
    });

    it('shows the active sort value and distinguishes zero from a missing value', () => {
        const known = { ...skiAreas.find(area => area.id === 'alta')!, liftCount: 0 };
        const missing = { ...skiAreas.find(area => area.id === 'whaleback')!, liftCount: undefined };
        render(<SkiAreaList {...listDefaults} areas={[known, missing]} colors="default" sort={{ key: 'liftCount', direction: 'asc' }} />);
        const list = within(screen.getByRole('region', { name: 'Ski area list' }));
        const knownButton = list.getByRole('button', { name: known.name });
        const missingButton = list.getByRole('button', { name: missing.name });
        expect(within(knownButton.closest('li')!).getByText('0', { exact: true })).toBeVisible();
        expect(within(missingButton.closest('li')!).getByText('Unknown', { exact: true })).toBeVisible();
        expect(knownButton).toHaveAccessibleDescription(/Lifts 0/);
        expect(missingButton).toHaveAccessibleDescription(/Lifts Unknown/);
    });

    it('shows a sorted map metric once in the selected units', () => {
        const alta = skiAreas.find(area => area.id === 'alta')!;
        render(<SkiAreaList {...listDefaults} areas={[alta]} units="metric" colors="summitFt" sort={{ key: 'summitFt', direction: 'desc' }} />);
        const row = within(screen.getByRole('listitem'));
        expect(row.getByText('Summit', { exact: true })).toBeVisible();
        expect(row.getAllByText(/3,374 m/)).toHaveLength(1);
    });

    it('shows a sorted live count once alongside the other terrain count', () => {
        const area = skiAreas.find(area => area.id === 'alta')!;
        const report: ResortReport = {
            areaId: area.id, status: 'limited', reportedAt: '2026-11-21T15:00:00Z', retrievedAt: '2026-11-21T15:05:00Z',
            source: { name: 'Operator', url: 'https://example.test/conditions', exportable: false },
            lifts: { open: 2, total: 6 }, trails: { open: 10, total: 120 },
        };
        const conditions = { ...listDefaults.conditions, reports: new Map([[area.id, report]]), now: Date.parse('2026-11-21T15:15:00Z') };
        render(<SkiAreaList {...listDefaults} areas={[area]} colors="operatingStatus" conditions={conditions}
            statuses={new Map([[area.id, 'limited']])} sort={{ key: 'reportLifts', direction: 'desc' }} />);
        const row = within(screen.getByRole('listitem'));
        expect(row.getByText('Lifts open / total')).toBeVisible();
        expect(row.getByText('2 / 6', { exact: true })).toBeVisible();
        expect(row.queryByText(/2 \/ 6 lifts open/)).toBeNull();
        expect(row.getByText('Reported 10 / 120 trails open')).toBeVisible();
    });

    it('shows map access labels and logos alongside the resort results', () => {
        const areas = skiAreas.filter(area => ['alta', 'north-cascade-heli', 'big-snow-american-dream'].includes(area.id));
        const { rerender } = render(<SkiAreaList {...listDefaults} areas={areas} colors="pass" passSelection={{ passes: ['mountain-collective'] }} />);
        const list = within(screen.getByRole('region', { name: 'Ski area list' }));
        const multiPass = list.getByText('Mountain Collective + other passes');
        expect(multiPass.querySelector('img')).toHaveAttribute('src', expect.stringContaining('mountain-collective.png'));
        expect(list.getByText('No confirmed access')).toBeVisible();
        expect(list.getByText('Discount only')).toBeVisible();
        rerender(<SkiAreaList {...listDefaults} areas={areas} colors="pass" passSelection={{ passes: ['indy-discounts'] }} />);
        expect(list.getByText('Indy discount')).toBeVisible();
    });

    it('leads with mountain statistics or current reports and preserves resort identity and the active sort', () => {
        const areas = skiAreas.filter(area => area.name === 'Crystal Mountain');
        const onSort = vi.fn();
        const props = { areas, units: 'imperial', sort: { key: 'name', direction: 'asc' }, onSort, onSelect: vi.fn() } as const;
        const { rerender } = render(<SkiAreaTable {...props} />);
        const table = within(screen.getByRole('region', { name: 'Ski area comparison table' }));
        const firstFields = () => table.getAllByRole('columnheader').slice(0, 5).map(header => header.textContent);
        expect(firstFields()).toEqual(['Ski area', 'Region', 'Skiable area', 'Vertical', 'Lifts']);
        expect(table.getByRole('columnheader', { name: 'Ski area' })).toHaveAttribute('aria-sort', 'ascending');
        expect(table.getByRole('button', { name: 'Crystal Mountain', description: /, WA/ })).toBeVisible();
        fireEvent.click(table.getByRole('button', { name: 'Skiable area' }));
        expect(onSort).toHaveBeenCalledWith('acres');
        rerender(<SkiAreaTable {...props} reportsFirst />);
        expect(firstFields()).toEqual(['Ski area', 'Region', 'Operating status', 'Lifts open / total', 'Trails open / total']);
    });

    it('moves focus to the first result added by Show more', () => {
        const areas = skiAreas.slice(0, 43);
        render(<SkiAreaList {...listDefaults} areas={areas} colors="default" />);
        const results = within(screen.getByRole('region', { name: 'Ski area list' }));
        expect(results.getAllByRole('listitem')).toHaveLength(40);
        fireEvent.click(results.getByRole('button', { name: 'Show 3 more' }));
        expect(results.getAllByRole('listitem')).toHaveLength(43);
        expect(results.getByRole('button', { name: areas[40].name })).toHaveFocus();
    });
});

describe('ski-status share control', () => {
    const viewUrl = 'https://www.rsmb.tv/projects/ski-status/map?view=results&q=whaleback';
    const url = 'https://rsmb.tv/ski-status?view=results&q=whaleback';
    const shareButton = () => screen.getByRole('button', { name: 'Share current view' });
    function navigatorApis(share?: ReturnType<typeof vi.fn>, writeText?: ReturnType<typeof vi.fn>) {
        vi.stubGlobal('navigator', Object.defineProperties(Object.create(navigator), {
            share: { value: share }, clipboard: { value: writeText && { writeText } },
        }));
    }

    afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

    it('announces the copied link while keeping the share icon and accessible name', async () => {
        vi.useFakeTimers();
        const copy = vi.fn().mockResolvedValue(undefined);
        navigatorApis(undefined, copy);
        render(<SkiShareButton getUrl={() => viewUrl} />);
        await act(async () => fireEvent.click(shareButton()));
        expect(copy).toHaveBeenCalledExactlyOnceWith(url);
        expect(shareButton()).toHaveAccessibleName('Share current view');
        expect(shareButton().querySelector('svg')).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('Link copied');
        act(() => { vi.advanceTimersByTime(2500); });
        expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it('keeps one native share pending and respects cancellation', async () => {
        let cancel!: (reason: Error) => void;
        const native = vi.fn(() => new Promise<void>((_resolve, reject) => { cancel = reject; }));
        const copy = vi.fn();
        navigatorApis(native, copy);
        render(<SkiShareButton getUrl={() => viewUrl} />);
        await act(async () => { fireEvent.click(shareButton()); fireEvent.click(shareButton()); });
        expect(native).toHaveBeenCalledExactlyOnceWith({ title: 'ski-status', url });
        await act(async () => { cancel(new DOMException('Cancelled', 'AbortError')); });
        expect(copy).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('selects the URL in a dialog if the clipboard refuses it', async () => {
        navigatorApis(undefined, vi.fn().mockRejectedValue(new Error('Denied')));
        const prototype = HTMLDialogElement.prototype;
        const original = Object.getOwnPropertyDescriptor(prototype, 'showModal');
        Object.defineProperty(prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
        try {
            render(<SkiShareButton getUrl={() => viewUrl} />);
            await act(async () => fireEvent.click(shareButton()));
            const link = screen.getByRole<HTMLInputElement>('textbox', { name: 'Copy this link' });
            expect(link).toHaveValue(url);
            expect(link).toHaveFocus();
            expect(link.selectionStart).toBe(0);
            expect(link.selectionEnd).toBe(url.length);
        } finally {
            if (original) Object.defineProperty(prototype, 'showModal', original);
            else Reflect.deleteProperty(prototype, 'showModal');
        }
    });
});

describe('ski-status column settings', () => {
    it('adds and removes the named column and restores the defaults', () => {
        const onChange = vi.fn();
        render(<SkiColumnSettings columns={['name', 'acres']} onChange={onChange} />);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Show Skiable area column' }));
        expect(onChange).toHaveBeenLastCalledWith(['name']);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Show Forecast snow column' }));
        expect(onChange).toHaveBeenLastCalledWith(['name', 'acres', 'forecastSnow']);
        fireEvent.click(screen.getByRole('button', { name: 'Reset columns' }));
        expect(onChange).toHaveBeenLastCalledWith(defaultSkiColumns);
    });
});

async function renderSeason(ui: ReactElement) {
    const result = render(ui);
    await screen.findByRole('heading', { name: 'Season and snowfall' });
    return result;
}

describe('ski-status area details', () => {
    it('identifies the selected operator and regional fallback with the source age', () => {
        const time = '2026-12-16T15:00:00Z';
        const show = (areaId: string, name: string) => {
            const area = skiAreas.find(row => row.id === areaId)!;
            const report: ResortReport = { areaId: area.id, status: 'limited', reportedAt: time, retrievedAt: time,
                source: { name, url: 'https://example.test/report', exportable: false } };
            return <SkiAreaDetails area={area} units="metric" onClose={vi.fn()}
                conditions={{ now: Date.parse(time) + 7200000, forecasts: new Map(), reports: new Map([[area.id, report]]) }} />;
        };
        const { rerender } = render(show('banff-sunshine', 'Banff Sunshine'));
        expect(screen.getByText(/Direct from resort/)).toHaveTextContent('Banff Sunshine report · 2 h old');
        rerender(show('loveland-ski-area', 'OnTheSnow'));
        expect(screen.getByText(/Regional fallback/)).toHaveTextContent('OnTheSnow report · 2 h old');
        rerender(show('alta', 'Ski Utah'));
        expect(screen.getByText(/Association report/)).toHaveTextContent('Ski Utah report');
        rerender(show('alta', 'OnTheSnow'));
        expect(screen.getByText(/Regional fallback/)).toHaveTextContent('OnTheSnow report');
        rerender(show('kicking-horse', 'OnTheSnow'));
        expect(screen.getByText(/Regional report/)).toHaveTextContent('OnTheSnow report');
        rerender(show('big-sky-resort', 'Big Sky'));
        expect(screen.getByText(/Via Report Pal/)).toHaveTextContent('Big Sky report');
    });

    const northernMonths = ['October', 'November', 'December', 'January', 'February', 'March', 'April', 'May'];

    function openSnowSources(scope: ReturnType<typeof within> = screen) {
        fireEvent.click(scope.getByText('Snow sources', { selector: 'summary' }));
        return within(scope.getByRole('list', { name: 'Historical snow sources' }));
    }

    it('keeps the qualified map search available when there is no verified article', () => {
        const area = skiAreas.find(area => area.id === 'hunter-mountain')!;
        render(<SkiResortLinks area={{ ...area, id: 'unverified-area', location: { ...area.location, base: undefined } }} />);
        const group = within(screen.getByRole('group', { name: 'Resort links' }));
        expect(group.getByRole('link', { name: 'Search Google Maps' })).toHaveAttribute('href', expect.stringContaining('ski+area'));
        expect(group.getAllByRole('link')).toHaveLength(1);
    });

    it('shows snowfall, sourced depth, and the typical season together in the selected units', async () => {
        const sunshine = skiAreas.find(area => area.id === 'banff-sunshine')!;
        await renderSeason(<SkiAreaDetails area={sunshine} units="metric" onClose={vi.fn()}
            conditions={{ reports: new Map(), forecasts: new Map(), now: Date.parse('2026-11-20T18:00:00Z') }} />);
        const season = within(screen.getByRole('region', { name: 'Season dates' }));
        expect(season.getByRole('link', { name: '723 cm' })).toHaveAttribute('href', expect.stringContaining('historical-snowfall'));
        expect(season.getByText('Nov 7')).toHaveAttribute('datetime', '2026-11-07');
        expect(season.getByText('May 24')).toHaveAttribute('datetime', '2027-05-24');
        expect(season.getByText('Season 2026/27')).toBeVisible();
        expect(season.getByText('Typical season', { selector: 'strong' }).parentElement).toHaveTextContent('Nov 8 – May 19');
        expect(season.getByText('Typical season length').parentElement).toHaveTextContent('193 days');
        fireEvent.click(season.getByText('Monthly values', { exact: true }));
        const history = within(season.getByRole('table', { name: 'Monthly snow and season (cm)' }));
        expect(history.getByRole('columnheader', { name: 'Survey depth' })).toBeVisible();
        const november = within(history.getByRole('row', { name: /November/ }));
        expect(november.getByRole('cell', { name: '137 cm' })).toBeVisible();
        expect(november.getByRole('cell', { name: 'Unavailable' })).toBeVisible();
        expect(november.getByRole('cell', { name: 'In season' })).toBeVisible();
        const novemberRadio = season.getByRole('radio', { name: 'November' });
        expect(novemberRadio).toHaveAccessibleDescription('Today, November 20. Average monthly snowfall 137 cm. Survey snow depth Unavailable. In season.');
        expect(novemberRadio.closest('label')?.querySelector('.ski-snow-depth-point')).toBeNull();
        expect(novemberRadio.closest('label')?.querySelector('.ski-snow-season-track')).toHaveAttribute('data-typical', 'true');
        const january = within(history.getByRole('row', { name: /January/ }));
        expect(january.getByRole('link', { name: '102 cm' })).toHaveAttribute('href', expect.stringContaining('janmsc.pdf'));
    });

    it('keeps the October–May view when the opening date changes', async () => {
        const aspen = skiAreas.find(area => area.id === 'aspen-highlands')!;
        const conditions = { reports: new Map(), forecasts: new Map(), now: Date.parse('2026-11-21T18:00:00Z') };
        const props = { area: aspen, units: 'metric', onClose: vi.fn() } as const;
        const { rerender } = await renderSeason(<SkiAreaDetails {...props} conditions={conditions} />);
        const season = within(screen.getByRole('region', { name: 'Season dates' }));
        expect(season.getByText('Dec 12')).toHaveAttribute('datetime', '2026-12-12');
        fireEvent.click(season.getByText('Monthly values', { exact: true }));
        const monthlyRows = () => within(season.getByRole('table', { name: 'Monthly snow and season (cm)' }))
            .getAllByRole('rowheader').map(header => header.textContent);
        expect(monthlyRows()).toEqual(northernMonths);
        const november = within(season.getByRole('row', { name: /November/ }));
        expect(november.getByRole('cell', { name: '51.1 cm' })).toBeVisible();

        const report: ResortReport = {
            areaId: aspen.id, status: 'season-closed', opensOn: '2026-11-28',
            reportedAt: '2026-11-21T17:30:00Z', retrievedAt: '2026-11-21T17:40:00Z',
            source: { name: 'Operator', url: 'https://example.test/conditions', exportable: false },
        };
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, reports: new Map([[aspen.id, report]]) }} />);
        expect(season.getByText('Nov 28')).toHaveAttribute('datetime', '2026-11-28');
        expect(monthlyRows()).toEqual(northernMonths);
    });

    it('uses one zero-based scale for both measures and retains measured zeroes', async () => {
        const hakuba = skiAreas.find(area => area.id === 'hakuba-happo-one')!;
        const { container } = await renderSeason(<SkiAreaDetails area={hakuba} units="metric" onClose={vi.fn()} />);
        fireEvent.click(screen.getByText('Monthly values', { exact: true }));
        const history = within(screen.getByRole('table', { name: 'Monthly snow and season (cm)' }));
        const tickLabels = [...container.querySelectorAll('.ski-snow-axis span')].map(tick => Number(tick.textContent));
        expect(tickLabels.at(-1)).toBe(0);
        const january = within(history.getByRole('row', { name: /January/ }));
        expect(january.getByRole('cell', { name: '216 cm' })).toBeVisible();
        expect(january.getByRole('cell', { name: '82 cm' })).toBeVisible();
        const januaryColumn = screen.getByRole('radio', { name: 'January' }).closest('label');
        expect(parseFloat(januaryColumn!.querySelector<HTMLElement>('.ski-snow-bar')!.style.height)).toBeCloseTo(216 / tickLabels[0] * 100);
        expect(parseFloat(januaryColumn!.querySelector<HTMLElement>('.ski-snow-depth-point')!.style.bottom)).toBeCloseTo(82 / tickLabels[0] * 100);
        const october = within(history.getByRole('row', { name: /October/ }));
        expect(october.getAllByRole('cell', { name: '0 cm' })).toHaveLength(2);
        expect(screen.getByRole('radio', { name: 'October' })).toBeChecked();
        const octoberColumn = screen.getByRole('radio', { name: 'October' }).closest('label');
        expect(octoberColumn?.querySelector('.ski-snow-bar')).toHaveAttribute('data-zero', 'true');
        expect(octoberColumn?.querySelector('.ski-snow-depth-point')).toBeInTheDocument();
        const sources = openSnowSources();
        expect(sources.getByRole('link', { name: 'Average monthly maximum snow depth' })).toBeVisible();
        expect(sources.getByRole('link', { name: 'Annual and monthly snowfall' })).toBeVisible();
        expect(sources.getByText(/Hakuba, Nagano weather station/)).toBeVisible();
    });

    it('keeps missing months on the axis without drawing zero measurements', async () => {
        const dryHill = skiAreas.find(area => area.id === 'dry-hill-ski-area')!;
        const { container } = await renderSeason(<SkiAreaDetails area={dryHill} units="metric" onClose={vi.fn()} />);
        const labels = [...container.querySelectorAll('.ski-snow-month')].map(month => month.textContent);
        expect(labels).toEqual(northernMonths.map(month => month.slice(0, 3)));
        const may = screen.getByRole('radio', { name: 'May' });
        expect(may).toHaveAccessibleDescription(/snowfall unavailable/i);
        expect(may.closest('label')?.querySelector('.ski-snow-bar')).toBeNull();
    });

    it('shows April–November around the typical southern season even without monthly snow observations', async () => {
        const valleNevado = skiAreas.find(area => area.id === 'valle-nevado')!;
        // Still July 16 at 11:30 pm in Santiago.
        const conditions = { ...listDefaults.conditions, now: Date.parse('2026-07-17T03:30:00Z') };
        const { container } = await renderSeason(<SkiAreaDetails area={valleNevado} units="metric" onClose={vi.fn()} conditions={conditions} />);
        const season = within(screen.getByRole('region', { name: 'Season dates' }));
        const months = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November'];
        expect(season.getAllByRole('radio').map(radio => radio.getAttribute('aria-label'))).toEqual(months);
        expect(container.querySelector('.ski-snow-axis')).toBeNull();
        expect(container.querySelectorAll('.ski-snow-season-track[data-typical]')).toHaveLength(5);
        expect(season.getByRole('radio', { name: 'April' })).toHaveAccessibleDescription(/outside season/i);
        expect(season.getByRole('radio', { name: 'June' })).toHaveAccessibleDescription(/snowfall unavailable.*depth unavailable.*in season/i);
        const july = season.getByRole('radio', { name: 'July', current: 'date' });
        expect(july).toBeChecked();
        expect(july).toHaveAccessibleDescription(/Today, July 16/);
        const marker = july.closest('label')!.querySelector('.ski-snow-today');
        expect(marker).toHaveAttribute('datetime', '2026-07-16');
        expect(marker).toHaveStyle({ left: '50%' });
        fireEvent.click(season.getByText('Monthly values', { exact: true }));
        expect(season.getAllByRole('rowheader').map(header => header.textContent)).toEqual(months);
    });

    it('keeps summer measurements and dates off the southern chart', async () => {
        const area = skiAreas.find(area => area.id === 'coronet-peak')!;
        const history = vi.spyOn(skiSnowHistory, 'get').mockReturnValue({ depth: {
            label: 'Base', source: 'https://example.test/snow', kind: 'base', monthlyCm: { 1: 100, 7: 20, 12: 90 },
        } });
        try {
            const conditions = { ...listDefaults.conditions, now: Date.parse('2026-11-30T11:00:00Z') };
            const { container } = await renderSeason(<SkiAreaDetails area={area} units="metric" onClose={vi.fn()} conditions={conditions} />);
            expect(container.querySelectorAll('.ski-snow-depth-point')).toHaveLength(1);
            expect(screen.getByRole('radio', { name: 'July' })).toHaveAccessibleDescription(/depth 20 cm/i);
            expect(container.querySelector('.ski-snow-today')).toBeNull();
        } finally {
            history.mockRestore();
        }
    });

    it('positions today within the resort’s local month and omits it outside the chart', async () => {
        const area = skiAreas.find(area => area.id === 'aspen-highlands')!;
        const show = (time: string) => <SkiAreaDetails area={area} units="metric" onClose={vi.fn()}
            conditions={{ ...listDefaults.conditions, now: Date.parse(time) }} />;
        const { container, rerender } = await renderSeason(show('2028-03-01T02:00:00Z'));
        const february = screen.getByRole('radio', { name: 'February' });
        expect(february).toBeChecked();
        const marker = february.closest('label')!.querySelector<HTMLElement>('.ski-snow-today')!;
        expect(marker).toHaveAttribute('datetime', '2028-02-29');
        expect(parseFloat(marker.style.left)).toBeCloseTo(28.5 / 29 * 100);
        rerender(show('2028-06-01T06:00:00Z'));
        expect(container.querySelector('.ski-snow-today')).toBeNull();
        expect(screen.getByRole('radio', { name: 'November' })).toBeChecked();
    });

    it('defaults to the current month even without readings and preserves a manual selection on refresh', async () => {
        const area = skiAreas.find(area => area.id === 'aspen-highlands')!;
        const conditions = { ...listDefaults.conditions, now: Date.parse('2027-05-12T18:00:00Z') };
        const props = { area, units: 'metric', onClose: vi.fn() } as const;
        const { container, rerender } = await renderSeason(<SkiAreaDetails {...props} conditions={conditions} />);
        const readout = container.querySelector('.ski-snow-readout-month');
        expect(screen.getByRole('radio', { name: 'May' })).toBeChecked();
        expect(readout).toHaveTextContent('May');
        const january = screen.getByRole('radio', { name: 'January' });
        fireEvent.pointerEnter(january.closest('label')!, { pointerType: 'mouse' });
        expect(readout).toHaveTextContent('January');
        fireEvent.pointerLeave(container.querySelector('.ski-snow-columns')!);
        expect(readout).toHaveTextContent('May');
        fireEvent.click(january);
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, now: conditions.now + 60_000 }} />);
        expect(screen.getByRole('radio', { name: 'January' })).toBeChecked();
        expect(readout).toHaveTextContent('January');
        expect(screen.getByRole('radio', { name: 'May', current: 'date' })).not.toBeChecked();
    });

    it('breaks the depth line across missing measurements', async () => {
        const resort = skiAreas.find(area => area.id === 'timberline-lodge-ski-area')!;
        const history = vi.spyOn(skiSnowHistory, 'get').mockReturnValue({ depth: {
            label: 'Base', source: 'https://example.test/snow', kind: 'base', monthlyCm: { 11: 10, 1: 20, 2: 30 },
        } });
        try {
            const { container } = await renderSeason(<SkiAreaDetails area={resort} units="metric" onClose={vi.fn()} />);
            expect(container.querySelector('.ski-snow-depth-line path')).toHaveAttribute('d', expect.stringMatching(/^M1\.5 \S+ M3\.5 \S+ L4\.5 \S+$/));
        } finally {
            history.mockRestore();
        }
    });

    it('shows the annual measurement site when there is no monthly snowfall table', async () => {
        const brundage = skiAreas.find(area => area.id === 'brundage-mountain-resort')!;
        await renderSeason(<SkiAreaDetails area={brundage} units="metric" onClose={vi.fn()} />);
        const season = within(screen.getByRole('region', { name: 'Season dates' }));
        expect(season.queryByText('Monthly values', { exact: true })).toBeNull();
        const sources = openSnowSources(season);
        expect(sources.getByRole('listitem')).toHaveTextContent('Brundage Mountain Resort · Base area');
        expect(sources.getByRole('link', { name: 'Annual snowfall' })).toHaveAttribute('href', 'https://brundage.com/mountain-stats/');
    });

    it('separates an operator annual figure from nearby station measurements', async () => {
        const boyne = skiAreas.find(area => area.id === 'boyne-mountain')!;
        await renderSeason(<SkiAreaDetails area={boyne} units="metric" onClose={vi.fn()} />);
        const season = within(screen.getByRole('region', { name: 'Season dates' }));
        const annualSource = 'https://www.boynemountain.com/mountain-stats';
        expect(season.getByRole('link', { name: '355.6 cm' })).toHaveAttribute('href', annualSource);
        const sources = openSnowSources(season);
        const annual = sources.getByRole('link', { name: 'Annual snowfall' });
        expect(annual).toHaveAttribute('href', annualSource);
        expect(annual.closest('li')).toHaveTextContent('Boyne Mountain Resort');
        expect(sources.getByRole('link', { name: 'Monthly snowfall totals' }).closest('li')).toHaveTextContent('Boyne Falls, MI weather station');
    });

    it('links annual and monthly normals to their own station files', async () => {
        const snowSummit = skiAreas.find(area => area.id === 'snow-summit')!;
        await renderSeason(<SkiAreaDetails area={snowSummit} units="metric" onClose={vi.fn()} />);
        const sources = openSnowSources();
        const station = sources.getByText(/Big Bear Lake, CA weather station/);
        expect(station).toHaveTextContent('1991–2020 reference period');
        for (const [label, file] of [['Annual snowfall', 'annualseasonal'], ['Monthly snowfall totals', 'monthly']]) {
            expect(within(station.closest('li')!).getByRole('link', { name: label }))
                .toHaveAttribute('href', expect.stringContaining(`normals-${file}/1991-2020/access/USC00040741.csv`));
        }
    });

    it('retains the annual citation when older snow data supplies a URL alone', async () => {
        const resort = skiAreas.find(area => area.id === 'alta')!;
        const annualSource = 'https://operator.example.test/snow';
        const history = vi.spyOn(skiSnowHistory, 'get').mockReturnValue({ snowfall: {
            label: 'Weather station', source: 'https://weather.example.test/monthly', location: 'Nearby station',
            annualCm: 300, annualSource, monthlyCm: { 1: 30 },
        } });
        try {
            await renderSeason(<SkiAreaDetails area={resort} units="metric" onClose={vi.fn()} />);
            expect(screen.getByRole('link', { name: '300 cm' })).toHaveAttribute('href', annualSource);
            const sources = openSnowSources();
            const annual = sources.getByRole('link', { name: 'Annual snowfall' });
            expect(annual).toHaveAttribute('href', annualSource);
            expect(annual.closest('li')).toHaveTextContent('operator.example.test');
            expect(sources.getByRole('link', { name: 'Monthly snowfall totals' }).closest('li')).toHaveTextContent('Nearby station');
        } finally {
            history.mockRestore();
        }
    });

    it('uses one annual and monthly citation when their source metadata matches', async () => {
        const resort = skiAreas.find(area => area.id === 'alta')!;
        const source = { label: 'Operator', source: 'https://operator.example.test/snow', period: '1991–2020', location: 'Base' };
        const history = vi.spyOn(skiSnowHistory, 'get').mockReturnValue({ snowfall: {
            ...source, annualCm: 300, annualSource: { ...source }, monthlyCm: { 1: 30 },
        } });
        try {
            await renderSeason(<SkiAreaDetails area={resort} units="metric" onClose={vi.fn()} />);
            const sources = openSnowSources();
            expect(sources.getAllByRole('link')).toHaveLength(1);
            expect(sources.getByRole('link', { name: 'Annual and monthly snowfall' })).toHaveAttribute('href', source.source);
        } finally {
            history.mockRestore();
        }
    });

    it('keeps scheduled lifts out of current skiing and labels the age of the lift inventory', () => {
        const area = skiAreas.find(area => area.id === 'sunday-river')!;
        const updatedAt = '2026-12-15T18:30:00Z';
        const report: ResortReport = {
            areaId: area.id, status: 'limited', reportedAt: updatedAt, retrievedAt: updatedAt,
            source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
            lifts: { open: 0, total: 2 }, trails: { open: 27 },
            terrain: { items: [
                { id: 'a', name: 'First chair', kind: 'lift', status: 'scheduled', updatedAt },
                { id: 'b', name: 'Second chair', kind: 'lift', status: 'on-hold', updatedAt },
            ] },
        };
        const conditions = { reports: new Map([[area.id, report]]), forecasts: new Map(), now: Date.parse(updatedAt) };
        const props = { area, units: 'imperial', onClose: vi.fn() } as const;
        const { rerender } = render(<SkiAreaDetails {...props} conditions={conditions} />);
        expect(screen.getByText(/1 lift scheduled · Skiing unverified/)).toBeVisible();
        expect(screen.getByText(/0 open · 1 scheduled · 1 on hold/)).toHaveTextContent('Lift report');
        expect(screen.queryByText(/Limited today|Unverified status limited/i)).toBeNull();
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, now: Date.parse('2026-12-16T06:00:00Z') }} />);
        expect(screen.queryByText(/0 open · 1 scheduled/)).toBeNull();
    });

    it('labels partial lift service as unverified even when skiing is confirmed for the day', () => {
        const area = skiAreas.find(area => area.id === 'sunday-river')!;
        const updatedAt = '2026-12-15T18:30:00Z';
        const view = (total: number) => {
            const report: ResortReport = {
                areaId: area.id, status: 'limited', reportedAt: updatedAt, retrievedAt: updatedAt,
                source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
                lifts: { open: 1, total }, trails: { open: 27 },
                terrain: { items: [{ id: 'a', name: 'First chair', kind: 'lift', status: 'open', updatedAt }] },
            };
            const conditions = { reports: new Map([[area.id, report]]), forecasts: new Map(), now: Date.parse(updatedAt) };
            return <SkiAreaDetails area={area} units="imperial" onClose={vi.fn()} conditions={conditions} />;
        };
        const { rerender } = render(view(2));
        expect(screen.getByText(/Resort total unverified/)).toHaveTextContent('1 lift updated in the last hour · 1 open');
        expect(screen.getByText(/Limited today/)).toBeVisible();
        rerender(view(1));
        expect(screen.queryByText(/Resort total unverified/)).toBeNull();
        expect(screen.getByText(/1 open · 0 scheduled/)).toBeVisible();
    });

    it('shows stale report details and renders named terrain only while open', async () => {
        const area = skiAreas.find(area => area.id === 'alta')!;
        const report: ResortReport = {
            areaId: area.id, status: 'limited', reportedAt: '2026-11-21T06:30:00Z', retrievedAt: '2026-11-21T06:35:00Z',
            source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
            lifts: { open: 2, total: 5 }, nightOpen: true, hours: '9 AM to 4 PM',
            terrain: { items: [
                { id: 'lift:untimed', name: 'First chair', kind: 'lift', status: 'open' },
                { id: 'trail:timed', name: 'First trail', kind: 'trail', status: 'open', updatedAt: '2026-11-21T06:20:00Z' },
            ] },
        };
        render(<SkiAreaDetails area={area} units="imperial" onClose={vi.fn()} conditions={{
            reports: new Map([[area.id, report]]), forecasts: new Map(), now: Date.parse('2026-11-21T07:00:00Z'),
        }} />);
        expect(screen.getByText('Stale report')).toBeVisible();
        expect(screen.getByText('2 / 5 (stale)')).toBeVisible();
        expect(screen.getByText('Night operations open (stale)')).toBeVisible();
        expect(screen.getByText('9 AM to 4 PM (stale)')).toBeVisible();
        const summary = screen.getByText('Reported lifts and trails (2)');
        const disclosure = summary.closest('details')!;
        expect(disclosure.querySelector('table')).toBeNull();
        fireEvent.click(summary);
        const table = within(await screen.findByRole('table', { name: 'Reported lift and trail status' }));
        expect(table.getByRole('columnheader', { name: 'Record time' })).toBeVisible();
        const chair = table.getByRole('row', { name: /First chair Lift Open \(stale\)/ });
        expect(within(chair).getByRole('cell', { name: 'Unknown' })).toBeVisible();
        const trail = table.getByRole('row', { name: /First trail Trail Open \(record stale\)/ });
        expect(trail.querySelector('time')).toHaveAttribute('datetime', '2026-11-21T06:20:00Z');
        fireEvent.click(summary);
        await waitFor(() => expect(disclosure.querySelector('table')).toBeNull());
    });

    it('shows separate base and summit snow forecasts and expires them independently', () => {
        const area = skiAreas.find(area => area.id === 'whistler-blackcomb')!;
        const retrievedAt = '2026-12-09T20:30:00Z';
        const forecast: BaseForecast = {
            areaId: area.id, location: 'Village', elevationM: 680, snowfallCm: 0,
            retrievedAt, startsAt: '2026-12-09T22:00:00Z', endsAt: '2026-12-10T22:00:00Z',
            source: { name: 'Open-Meteo', url: 'https://example.test/base', exportable: false },
            days: [{ date: '2026-12-09', hours: 10, snowfallCm: 0 }, { date: '2026-12-10', hours: 24, snowfallCm: 5 }],
        };
        const summit: BaseForecast = {
            ...forecast, location: 'Whistler Mountain', elevationM: 2182, snowfallCm: 42,
            startsAt: '2026-12-09T21:00:00Z', endsAt: '2026-12-10T21:00:00Z',
            source: { ...forecast.source, url: 'https://example.test/summit' },
            days: [{ date: '2026-12-09', hours: 11, snowfallCm: 30, maxGustKph: 85 }, { date: '2026-12-10', hours: 18, snowfallCm: 32 }],
        };
        const conditions = { reports: new Map(), forecasts: new Map([[area.id, forecast]]),
            summitForecasts: new Map([[area.id, summit]]), now: Date.parse('2026-12-09T21:30:00Z') };
        const props = { area, units: 'metric', onClose: vi.fn() } as const;
        const { rerender } = render(<SkiAreaDetails {...props} conditions={conditions} />);
        const basePeriod = within(screen.getByRole('region', { name: 'Base 24-hour forecast' }));
        const summitPeriod = within(screen.getByRole('region', { name: 'Summit 24-hour forecast' }));
        expect(basePeriod.getByText('24-hour base snowfall forecast').nextElementSibling).toHaveTextContent('0 cm');
        expect(summitPeriod.getByText('24-hour summit snowfall forecast').nextElementSibling).toHaveTextContent('42 cm');
        expect(basePeriod.getByRole('link', { name: 'Open-Meteo forecast' })).toHaveAttribute('href', forecast.source.url);
        expect(summitPeriod.getByRole('link', { name: 'Open-Meteo forecast' })).toHaveAttribute('href', summit.source.url);
        const tomorrow = within(screen.getByRole('region', { name: 'Forecasts' }));
        expect(tomorrow.getByRole('heading', { name: /Tomorrow.*Dec 10/ })).toBeVisible();
        expect(tomorrow.getByText('Base forecast', { exact: true }).parentElement).toHaveTextContent('Village (680 m)');
        expect(tomorrow.getByText('Summit forecast', { exact: true }).parentElement).toHaveTextContent(/Whistler Mountain.*18 h of data/);
        const disclosure = screen.getByText('Summit forecast · Whistler Mountain');
        fireEvent.click(disclosure);
        const peak = within(disclosure.closest('details')!);
        expect(peak.getByRole('row', { name: /Dec 9/ })).toHaveTextContent('85 km/h');

        rerender(<SkiAreaDetails {...props} units="imperial" conditions={conditions} />);
        expect(peak.getByRole('row', { name: /Dec 9/ })).toHaveTextContent('53 mph');
        const estimate = { ...forecast, location: 'Mapped ski area estimate at published base elevation' };
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, forecasts: new Map([[area.id, estimate]]) }} />);
        expect(screen.getByRole('region', { name: 'Area 24-hour forecast' })).toHaveTextContent('exact base location is unknown');
        expect(screen.getByText('Area forecast')).toBeVisible();
        expect(screen.getByText('Up to 5 days near the ski area')).toBeVisible();
        expect(screen.queryByText('Base forecast')).toBeNull();
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, forecasts: new Map(), now: Date.parse('2026-12-10T09:00:00Z') }} />);
        expect(screen.queryByRole('region', { name: 'Base 24-hour forecast' })).not.toBeInTheDocument();
        expect(summitPeriod.getByRole('link', { name: 'Open-Meteo forecast' })).toBeVisible();
        expect(peak.queryByRole('row', { name: /Dec 9/ })).not.toBeInTheDocument();
        expect(peak.getByRole('row', { name: /Dec 10/ })).toBeVisible();
        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, now: Date.parse(summit.endsAt) }} />);
        expect(screen.queryByText('Summit forecast · Whistler Mountain')).not.toBeInTheDocument();
        expect(screen.getByText('24-hour base snowfall forecast').nextElementSibling).toHaveTextContent('0 cm');
    });

    it('keeps a dated zero snowfall observation separate from a current operating report', () => {
        const area = skiAreas.find(area => area.id === 'lake-louise')!;
        const report: ResortReport = {
            areaId: area.id, status: 'open', reportedAt: '2026-12-09T15:00:00Z', retrievedAt: '2026-12-09T16:00:00Z',
            source: { name: 'Test operator', url: 'https://example.test/conditions', exportable: false },
            snowfallCm: 0, snowfallHours: 24, snowReportedAt: '2026-12-08T15:00:00Z', snowLocation: 'Upper mountain',
        };
        const conditions = { reports: new Map([[area.id, report]]), forecasts: new Map(), now: Date.parse(report.retrievedAt) };
        render(<SkiAreaDetails area={area} units="metric" onClose={vi.fn()} conditions={conditions} />);
        expect(screen.getByText('Open today')).toBeVisible();
        expect(screen.getByText('Reported new snow').nextElementSibling).toHaveTextContent(/0 cm · 24 h total · Last reported Dec 8, 2026, \d+:\d+ AM · Upper mountain/);
        expect(screen.getByText('Base snow depth').nextElementSibling).toHaveTextContent('Unavailable');
        expect(screen.getByText('Lifts open / total').nextElementSibling).toHaveTextContent('Unavailable');
    });

    it('shows Mammoth snow, operator forecasts, and named terrain with their source and freshness', async () => {
        const area = skiAreas.find(area => area.id === 'mammoth-mountain')!;
        const report: ResortReport = {
            areaId: area.id, status: 'limited', reportedAt: '2026-11-21T08:40:00-08:00', retrievedAt: '2026-11-21T16:42:00Z',
            source: { name: 'Mammoth Mountain', url: 'https://www.mammothmountain.com/on-the-mountain/mountain-report#lifts-and-trails', exportable: false },
            snowByLocation: [{ location: 'Base', snow24HoursCm: 0 }, { location: 'Summit', baseCm: [101.6, 106.68], snow48HoursCm: 27.94 }],
            forecastDays: [
                { date: '2026-11-21', highC: -5, lowC: -10, description: 'Clear' },
                { date: '2026-11-22', highC: -3, lowC: -7, description: 'Snow' },
            ],
            terrain: { items: [{ id: 'main-run', name: 'Main Run', kind: 'trail', status: 'open', area: 'Main Lodge',
                difficulty: 'Difficult', groomed: true, snowmaking: true }] },
        };
        const conditions = { reports: new Map([[area.id, report]]), forecasts: new Map(), now: Date.parse(report.retrievedAt) };
        const props = { area, units: 'imperial', onClose: vi.fn() } as const;
        const { rerender } = render(<SkiAreaDetails {...props} conditions={conditions} />);
        const summary = within(screen.getByRole('region', { name: 'Conditions summary' }));
        expect(screen.getByRole('link', { name: 'Official conditions' })).toHaveAttribute('href', report.source.url);
        expect(summary.getByText(/Less than an hour old/)).toBeVisible();

        fireEvent.click(summary.getByText('Snow by location'));
        expect(summary.getByText('0 in')).toBeVisible();
        const summit = within(summary.getByRole('heading', { name: 'Summit' }).closest('li')!);
        expect(summit.getByText('40–42 in')).toBeVisible();
        expect(summit.getByText('11 in')).toBeVisible();
        expect(summit.queryByText('24-hour total')).not.toBeInTheDocument();

        const forecasts = within(screen.getByRole('region', { name: 'Forecasts' }));
        expect(forecasts.getByRole('heading', { name: /Tomorrow.*Nov 22/ })).toBeVisible();
        expect(forecasts.getByText('Forecast from the resort')).toBeVisible();
        fireEvent.click(forecasts.getByText('Operator forecast'));
        const forecast = within(forecasts.getByRole('table', { name: 'Daily forecast from Mammoth Mountain' }));
        expect(forecast.getByRole('row', { name: /Nov 21/ })).toHaveTextContent('23 °F');
        fireEvent.click(summary.getByText('Reported lifts and trails (1)'));
        const terrain = within(await summary.findByRole('table', { name: 'Reported lift and trail status' }));
        expect(terrain.getByRole('row', { name: /Main Run/ })).toHaveTextContent('Main Lodge · Difficult · Groomed · Snowmaking');

        rerender(<SkiAreaDetails {...props} units="metric" conditions={{ ...conditions, now: Date.parse('2026-11-22T08:00:00Z') }} />);
        expect(summary.getByText('Last reported Nov 21, 2026')).toBeVisible();
        expect(summit.getByText('27.9 cm')).toBeVisible();
        expect(forecast.queryByRole('row', { name: /Nov 21/ })).not.toBeInTheDocument();
        expect(forecast.getByRole('row', { name: /Nov 22/ })).toHaveTextContent('-3 °C');

        rerender(<SkiAreaDetails {...props} conditions={{ ...conditions, now: Date.parse('2026-11-23T12:00:00Z') }} />);
        expect(forecasts.queryByText('Operator forecast')).not.toBeInTheDocument();
    });

    it('shows each source once and retains its pass label', async () => {
        const area = skiAreas.find(area => area.id === 'whaleback')!;
        const source = area.passes[0].source;
        const more = 'https://example.org/another-source';
        const onClose = vi.fn();
        render(<SkiAreaDetails units="imperial" onClose={onClose} area={{
            ...area, reportUrl: area.website, statsUrl: source, additionalSources: [source, area.website, more, more],
        }} />);

        const details = screen.getByRole('region', { name: 'Whaleback Mountain' });
        await within(details).findByRole('region', { name: 'Visitor information' });
        const links = within(details).getAllByRole('link');
        expect(links.map(link => link.getAttribute('href'))).toEqual([
            area.website,
            'https://www.google.com/maps/search/?api=1&query=43.601666%2C-72.180235', area.location.lodge?.source,
            'https://www.google.com/maps/search/?api=1&query=43.601503%2C-72.181118', 'https://en.wikipedia.org/wiki/Whaleback_(ski_area)',
            area.location.mappedTerrain?.source, more, source,
        ]);
        expect(within(details).getByRole('link', { name: 'Resort website and conditions' })).toHaveAttribute('href', area.website);
        expect(within(details).getByRole('link', { name: 'OpenSkiMap terrain' })).toHaveAttribute('href', area.location.mappedTerrain?.source);
        expect(within(details).getByRole('link', { name: 'Indy' })).toHaveAttribute('href', source);
        expect(within(details).getByText('30%')).toBeVisible();
        fireEvent.click(within(details).getByRole('button', { name: 'Close details' }));
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('shows the source, check date, and scope for published counts, season, and difficulty', () => {
        const area = skiAreas.find(area => area.id === 'whaleback')!;
        const source = 'https://example.org/mountain-facts';
        const note = 'The trail count includes the learning area.';
        render(<SkiAreaDetails units="imperial" onClose={vi.fn()} area={{
            ...area, statsUrl: source, trailCount: 30, seasonWindow: 'December to March',
            statSources: [{ source, checkedOn: '2026-11-19', fields: ['trailCount', 'seasonWindow', 'grades'], note }],
        }} />);

        const disclosure = screen.getByText('Published statistic sources');
        fireEvent.click(disclosure);
        const sources = within(disclosure.closest('details')!);
        expect(sources.getByRole('link', { name: 'Trails, Published season window, Published difficulty' })).toHaveAttribute('href', source);
        expect(sources.getByText('2026-11-19', { selector: 'time' })).toHaveAttribute('datetime', '2026-11-19');
        expect(sources.getByText(note)).toBeVisible();
        expect(screen.queryByRole('link', { name: 'Mountain stats source' })).toBeNull();
    });

    it('keeps the official conditions link when the same URL documents pass access', () => {
        const area = skiAreas.find(area => area.id === 'whaleback')!;
        const reportUrl = area.passes[0].source;
        render(<SkiAreaDetails area={{ ...area, reportUrl }} units="imperial" onClose={vi.fn()} />);

        expect(screen.getByRole('link', { name: 'Official conditions' })).toHaveAttribute('href', reportUrl);
        expect(screen.getByRole('link', { name: 'Indy' })).toHaveAttribute('href', reportUrl);
    });
});
