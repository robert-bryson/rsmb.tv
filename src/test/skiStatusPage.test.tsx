import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import SkiStatus from '../pages/SkiStatus';
import { SkiSearch } from '../features/ski-status/SkiSearch';
import { skiAreas } from '../features/ski-status/catalog';
import { loadConditionsFeed, type ConditionsFeed } from '../features/ski-status/conditions-feed';
import { captureSkiMapArea, encodeSkiMapArea } from '../features/ski-status/skiMapArea';

vi.mock('../features/ski-status/SkiStatusMap', () => ({
    default: ({ onSearchArea }: { onSearchArea: (value: string) => void }) => <div>
        <button type="button" onClick={() => onSearchArea(encodeSkiMapArea(captureSkiMapArea([-115, 41], 9, 100, 100,
            ([x, y]) => [-115 + (x - 50) / 100, 41 + (50 - y) / 100])))}>Commit area in Nevada</button>
    </div>,
}));

vi.mock('../features/ski-status/conditions-feed', () => ({ loadConditionsFeed: vi.fn().mockResolvedValue({}) }));

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.removeItem('ski-status-excluded-locations');
    localStorage.removeItem('ski-status-units');
    localStorage.removeItem('ski-status-columns');
});

function CurrentSearch() {
    return <output aria-label="URL search">{useLocation().search}</output>;
}

function openFilters() {
    const dialog = document.querySelector<HTMLDialogElement>('#ski-filters')!;
    Object.defineProperty(dialog, 'showModal', { value: () => { dialog.open = true; } });
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    return within(dialog);
}

async function selectedResorts() {
    // The first comparison loads SkiShortlist and its dependencies on demand.
    return within(await screen.findByRole('region', { name: 'Selected resorts' }, { timeout: 5_000 }));
}

it('compares local weekend forecasts separately from reports and restores Ski today', async () => {
    // UTC Saturday is still Friday at both of these Colorado resorts.
    const now = '2027-01-16T01:00:00Z';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    const source = { name: 'Test operator', url: 'https://example.org/report', exportable: false };
    const forecast = {
        source, retrievedAt: now, startsAt: now, endsAt: '2027-01-17T01:00:00Z', location: 'Base lodge', snowfallCm: 99,
    };
    vi.mocked(loadConditionsFeed).mockResolvedValueOnce({
        reports: { file: 'reports', data: { version: 1, generatedAt: now, reports: [
            { areaId: 'winter-park-resort', source, status: 'open', reportedAt: now, retrievedAt: now, lifts: { open: 3, total: 8 } },
        ] } },
        forecasts: { file: 'forecasts', data: { version: 1, generatedAt: now, forecasts: [
            { ...forecast, areaId: 'winter-park-resort', days: [
                { date: '2027-01-16', snowfallCm: 0, maxGustKph: 32, hours: 18 },
                { date: '2027-01-17', snowfallCm: 12.7, hours: 24 },
            ] },
            { ...forecast, areaId: 'copper-mountain', endsAt: now, days: [{ date: '2027-01-16', snowfallCm: 15, hours: 24 }] },
        ] } },
    });
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=shortlist&status=today&shortlist=winter-park-resort,copper-mountain&product=ikon-base']}>
        <SkiStatus /><CurrentSearch />
    </MemoryRouter>);
    const list = await selectedResorts();
    expect(await list.findByText('Open today')).toBeVisible();
    expect(list.getByText('3 / 8')).toBeVisible();
    expect(list.getByText(/Current service is unverified/)).toBeVisible();
    expect(vi.mocked(loadConditionsFeed).mock.lastCall?.[2]).toBe(true);
    fireEvent.click(list.getByRole('button', { name: 'This weekend' }));
    expect(await list.findByRole('button', { name: 'Sat, Jan 16', pressed: true })).toBeVisible();
    expect(list.getAllByText('Blackout date')).toHaveLength(2);
    expect(list.getByText('0 in')).toBeVisible();
    expect(list.getByText(/18 h of data/)).toBeVisible();
    expect(list.getByText('No daily forecast')).toBeVisible();
    const sort = list.getByRole('button', { name: 'Sort by Forecast snow' });
    for (const direction of ['descending', 'ascending']) {
        fireEvent.click(sort);
        expect(sort.closest('th')).toHaveAttribute('aria-sort', direction);
        expect(list.getAllByRole('columnheader')[1]).toHaveTextContent('Winter Park');
    }
    expect(list.queryByText('Open today')).toBeNull();
    expect(list.queryByText('3 / 8')).toBeNull();
    expect(screen.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    fireEvent.click(list.getByRole('button', { name: 'Sun, Jan 17' }));
    expect(await list.findByText('5 in')).toBeVisible();
    expect(screen.getByLabelText('URL search')).toHaveTextContent('tripDate=2027-01-17');
    fireEvent.click(list.getByRole('button', { name: 'Today' }));
    expect(await screen.findByRole('button', { name: 'Ski today', pressed: true })).toBeVisible();
    expect(list.getByText('3 / 8')).toBeVisible();
});

it('opens the full table after removing the last pin and restores focus when returning to the shortlist', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=shortlist&shortlist=alta&q=alta']}>
        <SkiStatus />
    </MemoryRouter>);
    const list = await selectedResorts();
    fireEvent.click(list.getByRole('button', { name: 'Remove Alta Ski Area from comparison' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    const table = within(await screen.findByRole('region', { name: 'Compare ski areas' }));
    fireEvent.click(table.getByRole('button', { name: 'Shortlist' }));
    expect(screen.getByRole('complementary', { name: 'Regional comparison' })).toHaveFocus();
});

it('keeps an explicitly pinned resort selected outside the location filter after a mountain exit', async () => {
    const url = '/projects/ski-status/map?view=map&region=country%3ACA&shortlist=heavenly&area=heavenly&details=0';
    await act(async () => { render(<MemoryRouter initialEntries={[url]}><SkiStatus /></MemoryRouter>); });
    expect(screen.getByText('Heavenly Mountain Resort')).toBeVisible();
});

it('deduplicates a shared shortlist and limits it to three known resorts', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=shortlist&shortlist=alta,missing,alta,snowbird,heavenly,stevens-pass']}>
        <SkiStatus />
    </MemoryRouter>);
    const list = await selectedResorts();
    expect(list.getByText('3/3')).toBeVisible();
    expect(list.queryByText('Stevens Pass')).toBeNull();
});

it('opens the full catalog on the phone map and keeps Ski today one tap away', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map']}><SkiStatus /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    await screen.findByRole('button', { name: 'Commit area in Nevada' });
    expect(screen.queryByRole('region', { name: 'Ski area comparison table' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Results' })); });
    expect(screen.getByRole('region', { name: 'Ski area list' })).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ski today' })); });
    expect(screen.getByRole('button', { name: 'Ski today', pressed: true })).toBeVisible();
});

it('mounts column settings only in Compare and keeps preferences when the dialog unmounts', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?q=whaleback&sort=acres:desc']}>
        <SkiStatus /><CurrentSearch />
    </MemoryRouter>);
    const columns = () => document.querySelector<HTMLDialogElement>('#ski-columns');
    expect(columns()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    const dialog = columns()!;
    Object.defineProperty(dialog, 'showModal', { value: () => { dialog.open = true; } });
    fireEvent.click(screen.getByRole('button', { name: 'Columns' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Show Skiable area column' }));
    expect(screen.getByLabelText('URL search')).not.toHaveTextContent('sort=');
    dialog.open = false;
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(columns()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(within(columns()!).getByLabelText('Show Skiable area column')).not.toBeChecked();
});

it('commits a searched area and applies the same matches in Compare', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?q=whaleback']}><SkiStatus /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Commit area in Nevada' }));
    await screen.findByRole('button', { name: 'Remove Map area' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Compare' })); });
    const compare = screen.getByRole('region', { name: 'Compare ski areas' });
    expect(within(compare).getByText('No ski areas match your filters in this map area.')).toBeVisible();
    fireEvent.click(within(compare).getByRole('button', { name: 'Clear map area' }));
    expect(compare).toHaveFocus();
    expect(await screen.findByRole('button', { name: 'Whaleback Mountain' })).toBeVisible();
});

it('keeps suggestions closed when the directory arrives after Enter commits an area filter', () => {
    const commit = vi.fn();
    const requestIndex = vi.fn();
    const props = { input: { current: null }, query: 'whaleback', onChange: vi.fn(), onChoose: vi.fn(), onClear: vi.fn(), onCommit: commit };
    const loading = { results: [], featureAreas: undefined, hasAreas: false, loading: true, offline: false, requestIndex };
    const view = render(<SkiSearch {...props} search={loading} />);
    const input = screen.getByRole('searchbox');
    fireEvent.focus(input);
    expect(screen.getByRole('status')).toHaveTextContent('Searching features');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(commit).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status')).toBeNull();
    const area = skiAreas.find(area => area.id === 'whaleback')!;
    const loaded = { ...loading, loading: false, hasAreas: true, results: [{ area, rank: 0 }] };
    view.rerender(<SkiSearch {...props} search={loaded} />);
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.click(input);
    expect(screen.getByRole('option')).toHaveTextContent(area.name);
});

it('starts a new comparison at the first row after a search or pass change', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=table&status=all']}>
        <SkiStatus />
    </MemoryRouter>); });
    const pages = () => within(screen.getByRole('navigation', { name: 'Comparison pages' }));
    const next = () => fireEvent.click(pages().getByRole('button', { name: 'Next' }));
    next();
    expect(pages().getByRole('status')).toHaveTextContent(/^51–100 of /);
    screen.getByRole('region', { name: 'Ski area comparison table' }).scrollTop = 240;
    const search = screen.getByRole('searchbox', { name: 'Search areas' });
    fireEvent.change(search, { target: { value: 'Canada' } });
    expect(pages().getByRole('status')).toHaveTextContent('1–50 of 80 areas');
    expect(screen.getByRole('region', { name: 'Ski area comparison table' }).scrollTop).toBe(0);
    fireEvent.change(search, { target: { value: '' } });
    next();
    fireEvent.click(within(screen.getByRole('group', { name: 'Pass filters' })).getByRole('button', { name: 'Indy' }));
    expect(pages().getByRole('status')).toHaveTextContent(/^1–50 of /);
});

it('returns focus to the comparing row after closing an area', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=table&q=whaleback']}><SkiStatus /></MemoryRouter>);
    const row = screen.getByRole('button', { name: 'Whaleback Mountain' });
    fireEvent.click(row);
    const panel = screen.getByRole('region', { name: 'Whaleback Mountain' });
    expect(panel).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(row).toHaveFocus();
});

it('restores filter focus only when the dialog closes without a focused control', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&status=all&q=whaleback']}>
        <SkiStatus />
    </MemoryRouter>); });
    const dialog = document.querySelector<HTMLDialogElement>('#ski-filters')!;
    const row = screen.getByRole('button', { name: 'Whaleback Mountain' });
    row.focus();
    fireEvent(dialog, new Event('close'));
    expect(row).toHaveFocus();
    row.blur();
    fireEvent(dialog, new Event('close'));
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus();
});

it.each([
    { view: 'map', expected: 'Results' },
    { view: 'table', expected: 'Compare' },
])('shows the filtered matches from $view on a narrow screen', async ({ view, expected }) => {
    // jsdom's default viewport matches the 64rem desktop breakpoint.
    vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
    render(<MemoryRouter initialEntries={[`/projects/ski-status/map?view=${view}&status=all&q=whaleback`]}>
        <SkiStatus />
    </MemoryRouter>);
    const dialog = document.querySelector<HTMLDialogElement>('#ski-filters')!;
    Object.defineProperties(dialog, {
        showModal: { value: () => { dialog.open = true; } },
        close: { value: () => { dialog.open = false; } },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(dialog.open).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show 1 result' }));
    expect(dialog.open).toBe(false);
    expect(await screen.findByRole('button', { name: expected, pressed: true })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Whaleback Mountain' })).toBeVisible();
});

it('keeps local exclusions when a user edits the locations in a shared view', async () => {
    const preference = 'ski-status-excluded-locations';
    localStorage.setItem(preference, JSON.stringify(['continent:Europe']));
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&status=all&excludeRegion=country%3AJP']}><SkiStatus /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Remove Exclude Japan' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Remove Exclude Europe' })).toBeNull();

    const filters = openFilters();
    fireEvent.click(filters.getByRole('button', { name: 'Exclude' }));
    fireEvent.change(filters.getByRole('searchbox'), { target: { value: 'California' } });
    await act(async () => { fireEvent.click(filters.getByRole('option', { name: /^California/ })); });
    expect(filters.getByRole('button', { name: 'Remove Exclude California' })).toBeVisible();
    expect(JSON.parse(localStorage.getItem(preference)!)).toEqual(['continent:Europe', 'region:US:CA']);

    fireEvent.click(filters.getByRole('button', { name: 'Remove Exclude Japan' }));
    expect(filters.queryByRole('button', { name: 'Remove Exclude Japan' })).toBeNull();
    expect(JSON.parse(localStorage.getItem(preference)!)).toEqual(['continent:Europe', 'region:US:CA']);
});

it('resets dialog filters without losing the search, map area, units or unrelated saved exclusions', async () => {
    const preference = 'ski-status-excluded-locations';
    localStorage.setItem(preference, JSON.stringify(['continent:Europe', 'country:JP']));
    const mapArea = encodeSkiMapArea(captureSkiMapArea([-115, 41], 9, 100, 100,
        ([x, y]) => [-115 + (x - 50) / 100, 41 + (50 - y) / 100]));
    const params = new URLSearchParams({
        view: 'results', q: 'nevada', mapArea, status: 'today', region: 'country:US', excludeRegion: 'country:JP',
        pass: 'ikon', product: 'ikon-base', skiDate: '2026-12-25', night: '1', skiing: 'indoor',
    });
    render(<MemoryRouter initialEntries={[`/projects/ski-status/map?${params}`]}><CurrentSearch /><SkiStatus /></MemoryRouter>);
    const filters = openFilters();
    fireEvent.change(filters.getByLabelText('Units'), { target: { value: 'metric' } });
    fireEvent.change(filters.getByRole('searchbox'), { target: { value: 'Colorado' } });
    fireEvent.click(filters.getByRole('button', { name: 'Exclude' }));
    const reset = filters.getByRole('button', { name: 'Reset filters' });
    await act(async () => fireEvent.click(reset));
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    expect(filters.getByLabelText('Units')).toHaveValue('metric');
    expect(filters.getByRole('searchbox')).toHaveValue('');
    expect(filters.getByRole('button', { name: 'Include' })).toHaveAttribute('aria-pressed', 'true');
    expect(Object.fromEntries(new URLSearchParams(screen.getByLabelText('URL search').textContent)))
        .toEqual({ view: 'results', q: 'nevada', mapArea, status: 'all', excludeRegion: '' });
    expect(JSON.parse(localStorage.getItem(preference)!)).toEqual(['continent:Europe']);
});

it('counts other locations with the resort search applied and supports changing a place from included to excluded', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&q=whaleback&region=country:JP']}>
        <SkiStatus />
    </MemoryRouter>);
    const filters = openFilters();
    expect(filters.getByRole('button', { name: 'Show 0 results' })).toBeVisible();
    const search = filters.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'NH' } });
    const nh = filters.getByRole('option', { name: /^New Hampshire/ });
    expect(nh).toHaveTextContent(/1 area$/);
    await act(async () => fireEvent.click(nh));
    expect(filters.getByRole('button', { name: 'Show 1 result' })).toBeVisible();
    fireEvent.click(filters.getByRole('button', { name: 'Exclude' }));
    await act(async () => fireEvent.click(nh));
    expect(filters.getByRole('button', { name: 'Remove Exclude New Hampshire' })).toBeVisible();
    expect(filters.queryByRole('button', { name: 'Remove Include New Hampshire' })).toBeNull();
    expect(filters.getByRole('button', { name: 'Show 0 results' })).toBeVisible();
});

it('clears the selected driving approach when a location filter removes its resort', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&status=all&area=whaleback&approach=old-route']}>
        <CurrentSearch />
        <SkiStatus />
    </MemoryRouter>);
    expect(screen.getByRole('region', { name: 'Whaleback Mountain' })).toBeVisible();
    const filters = openFilters();
    fireEvent.click(filters.getByRole('button', { name: 'Exclude' }));
    fireEvent.change(filters.getByRole('searchbox'), { target: { value: 'New Hampshire' } });
    await act(async () => fireEvent.click(filters.getByRole('option', { name: /^New Hampshire/ })));
    const search = new URLSearchParams(screen.getByLabelText('URL search').textContent);
    expect(search.has('area')).toBe(false);
    expect(search.has('approach')).toBe(false);
    expect(screen.queryByRole('region', { name: 'Whaleback Mountain' })).toBeNull();
});

it('counts current reports separately from open resorts without hiding the catalog during loading', async () => {
    const now = '2026-07-22T01:00:00Z';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    let publish!: (feed: ConditionsFeed) => void;
    vi.mocked(loadConditionsFeed).mockReturnValueOnce(new Promise(resolve => { publish = resolve; }));
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&region=country:AU']}>
        <SkiStatus />
    </MemoryRouter>);
    expect(screen.getByText('5 ski areas')).toBeVisible();
    expect(screen.getByText('Checking resort reports…')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Perisher/ })).toBeVisible();
    const observation = { retrievedAt: now, reportedAt: now, source: {
        name: 'Test operator', url: 'https://example.org/report', exportable: false,
    } };
    await act(async () => publish({ reports: { file: 'test-reports', data: { version: 1, generatedAt: now, reports: [
        { ...observation, areaId: 'falls-creek', status: 'open' },
        { ...observation, areaId: 'hotham', status: 'limited' },
        { ...observation, areaId: 'mt-buller', status: 'temporarily-closed' },
        { ...observation, areaId: 'perisher', status: 'open', reportedAt: '2026-07-21T01:00:00Z' },
    ] } } }));
    expect(screen.getByText('3 current reports')).toBeVisible();
    expect(screen.getByText('Stale report')).toBeVisible();
    expect(screen.getByText('Skiing status unknown')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ski today' }));
    expect(screen.getByText('2 reporting skiing today')).toBeVisible();
    expect(screen.getByText('3 of 5 areas have current operating reports')).toBeVisible();
});

it('waits for reports and presents the current ski areas when the feed arrives', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const time = '2026-12-25T20:00:00Z';
    vi.setSystemTime(new Date(time));
    let publish!: (feed: ConditionsFeed) => void;
    const load = vi.mocked(loadConditionsFeed);
    load.mockReturnValueOnce(new Promise(resolve => { publish = resolve; }));
    const { unmount } = render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&status=today']}><SkiStatus /></MemoryRouter>);
    expect(screen.getByText('Checking today’s resort reports…')).toBeVisible();
    await act(async () => publish({ reports: { file: 'test-reports', data: { version: 1, generatedAt: time, reports: [{
        areaId: 'whaleback', status: 'limited', reportedAt: time, retrievedAt: time, lifts: { open: 1 },
        source: { name: 'Test operator', url: 'https://example.org/report', exportable: false },
    }] } } }));
    expect(screen.getByText('1 reporting skiing today', { exact: true })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Whaleback Mountain' })).toBeVisible();
    unmount();
    expect(load.mock.lastCall?.[1].aborted).toBe(true);
});

it('announces a failed check on the phone map with no current reports or search text', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T20:00:00Z') });
    vi.mocked(loadConditionsFeed).mockRejectedValueOnce(Error('Feed offline'));
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=map&region=CA']}>
        <SkiStatus />
    </MemoryRouter>); });
    expect(screen.getByText('0 reporting skiing today')).toBeVisible();
    expect(screen.getByText(/latest report check failed/i)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Browse all 20 resorts' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByText(/latest report check failed/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'All resorts' }));
    expect(screen.getByText('20 ski areas')).toBeVisible();
    expect(screen.getByText('Latest report check failed')).toBeVisible();
});

it('warns about missing reports when the manifest contains only forecasts', async () => {
    vi.mocked(loadConditionsFeed).mockResolvedValueOnce({ manifest: {
        version: 1, updatedAt: '2026-12-15T19:00:00Z', catalogRevision: 'a'.repeat(64), forecasts: `forecasts-${'b'.repeat(64)}.json`,
    } });
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=results&q=whaleback']}>
        <SkiStatus />
    </MemoryRouter>); });
    expect(screen.getByText('Latest report check failed')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Whaleback Mountain' })).toBeVisible();
});

it('shows a retry in progress and keeps the previous result and keyboard focus', async () => {
    const time = '2026-12-25T20:00:00Z';
    vi.useFakeTimers({ now: new Date(time) });
    let resolve!: (result: ConditionsFeed) => void;
    const pending = new Promise<ConditionsFeed>(complete => { resolve = complete; });
    const feed: ConditionsFeed = { reports: { file: 'test-reports', data: { version: 1, generatedAt: time, reports: [{
        areaId: 'whaleback', status: 'limited', reportedAt: time, retrievedAt: time, lifts: { open: 1 },
        source: { name: 'Test operator', url: 'https://example.org/report', exportable: false },
    }] } } };
    vi.mocked(loadConditionsFeed).mockResolvedValueOnce(feed)
        .mockRejectedValueOnce(Error('Feed offline')).mockReturnValueOnce(pending);
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=results&q=new+hampshire']}>
        <SkiStatus />
    </MemoryRouter>); });
    const row = screen.getByRole('button', { name: 'Whaleback Mountain' });
    row.focus();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByText('Latest report check failed')).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByText('Checking resort reports…')).toBeVisible();
    expect(screen.queryByText('Latest report check failed')).toBeNull();
    expect(row).toHaveFocus();
    expect(screen.getByText('1 reporting skiing today')).toBeVisible();
    await act(async () => resolve(feed));
    expect(screen.queryByText('Checking resort reports…')).toBeNull();
    expect(row).toHaveFocus();
});

it('keeps a named closure accessible and counts it as coverage in Ski today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T18:00:00Z'));
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=results&q=telluride']}>
        <SkiStatus />
    </MemoryRouter>); });
    const results = within(screen.getByRole('region', { name: 'Ski area list' }));
    expect(results.getByRole('heading', { name: 'Reported closed' })).toBeVisible();
    expect(results.getByText('Season closed')).toBeVisible();
    expect(screen.getByText('0 reporting skiing today')).toBeVisible();
    expect(screen.getByText('1 of 1 area has current operating reports')).toBeVisible();
    expect(results.getByRole('link', { name: 'Check official conditions' })).toBeVisible();
});

it('shows the seasonal exception and the verified basis for difficulty percentages', async () => {
    const renderDetails = (area: string) => render(<MemoryRouter initialEntries={[`/projects/ski-status/map?status=all&view=results&area=${area}`]}>
        <SkiStatus />
    </MemoryRouter>);
    const snowstar = renderDetails('snowstar');
    expect(await within(screen.getByRole('region', { name: 'Conditions summary' })).findByText('Tubing only · 2026/27')).toBeVisible();
    snowstar.unmount();
    renderDetails('mont-sainte-anne');
    expect(await screen.findByText(/difficulty.*by trails/i)).toBeVisible();
    for (const percentage of ['21%', '46%', '20%', '13%']) expect(screen.getByText(percentage)).toBeVisible();
});

it('identifies grades based on trail length and preserves unclassified distance', async () => {
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=all&view=results&area=crans-montana']}>
        <SkiStatus />
    </MemoryRouter>);
    const details = within(await screen.findByRole('region', { name: 'Crans-Montana Mountain Resort' }));
    expect(details.getByRole('heading', { name: 'Published difficulty by trail length' })).toBeVisible();
    for (const percentage of ['12%', '75%', '9%']) expect(details.getByText(percentage)).toBeVisible();
});

it('explains missing Indy Base evidence without offering unverified access', async () => {
    const show = (query: string) => render(<MemoryRouter initialEntries={[
        `/projects/ski-status/map?view=results&status=all&pass=indy&product=indy-base&skiDate=2026-12-25&q=${query}`,
    ]}><SkiStatus /></MemoryRouter>);
    const whitePass = show('White+Pass');
    expect(await screen.findByText('0 ski areas')).toBeVisible();
    expect(screen.getByText(/Access unverified for 1 resort/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Check White Pass Ski Area' }))
        .toHaveAttribute('href', 'https://www.indyskipass.com/our-resorts/white-pass');
    whitePass.unmount();
    show('Eagle+Point');
    expect(await screen.findByText('0 ski areas')).toBeVisible();
    expect(screen.queryByText(/Access unverified/)).toBeNull();
});

it('offers all matching resorts on the phone map when California has no reports', async () => {
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=map&q=California']}>
        <SkiStatus />
    </MemoryRouter>); });
    expect(screen.getByText('0 of 20 areas have current operating reports')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Browse all 20 resorts' }));
    expect(screen.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
    expect(screen.getByText('20 ski areas')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Ski area list' })).toBeVisible();
});

it('offers the catalog view when a broad search has no confirmed skiing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-25T20:00:00Z'));
    await act(async () => { render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=results&q=new+hampshire']}>
        <SkiStatus />
    </MemoryRouter>); });
    const browse = screen.getByRole('button', { name: /^Browse all \d+ resorts$/ });
    expect(browse).toBeVisible();
    await act(async () => fireEvent.click(browse));
    expect(screen.getByRole('button', { name: 'All resorts', pressed: true })).toBeVisible();
});

it('sorts verified and unverified matches together in Compare', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const time = '2026-12-25T20:00:00Z';
    vi.setSystemTime(new Date(time));
    vi.mocked(loadConditionsFeed).mockResolvedValueOnce({ reports: { file: 'test-reports', data: { version: 1, generatedAt: time, reports: [{
        areaId: 'whaleback', status: 'open', reportedAt: time, retrievedAt: time,
        source: { name: 'Test operator', url: 'https://example.org/report', exportable: false },
    }] } } });
    await act(async () => {
        render(<MemoryRouter initialEntries={['/projects/ski-status/map?status=today&view=table&sort=verticalFt:desc&q=new+hampshire']}>
            <SkiStatus />
        </MemoryRouter>);
    });
    const compare = within(screen.getByRole('region', { name: 'Ski area comparison table' }));
    expect(compare.getByRole('columnheader', { name: 'Vertical' })).toHaveAttribute('aria-sort', 'descending');
    const names = compare.getAllByRole('rowheader').map(cell => within(cell).getByRole('button').textContent);
    expect(names.indexOf('Cannon Mountain')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Whaleback Mountain')).toBeGreaterThan(names.indexOf('Cannon Mountain'));
});

it('suspends status downloads while hidden and checks once when the tab returns', async () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    try {
        vi.mocked(loadConditionsFeed).mockClear().mockResolvedValue({});
        await act(async () => { render(<MemoryRouter><SkiStatus /></MemoryRouter>); });
        await act(() => vi.advanceTimersByTimeAsync(180_000));
        expect(loadConditionsFeed).not.toHaveBeenCalled();
        hidden.mockReturnValue(false);
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(loadConditionsFeed).toHaveBeenCalledTimes(1);
        await act(() => vi.advanceTimersByTimeAsync(60_000));
        expect(loadConditionsFeed).toHaveBeenCalledTimes(2);
        hidden.mockReturnValue(true);
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        await act(() => vi.advanceTimersByTimeAsync(180_000));
        expect(loadConditionsFeed).toHaveBeenCalledTimes(2);
    } finally {
        hidden.mockRestore();
    }
});
