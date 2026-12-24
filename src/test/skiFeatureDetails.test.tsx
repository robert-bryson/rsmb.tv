import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import type { ResortReport } from '../features/ski-status/conditions';
import { loadMountainNetwork } from '../features/ski-status/mountainNetwork';
import type { TerrainHit } from '../features/ski-status/resortTerrain';
import { SkiFeatureDetails, type Inspection } from '../features/ski-status/SkiFeatureDetails';
import { networks, view } from './helpers/skiMountains';

vi.mock('../maps/maplibre', () => ({ addProtocol: vi.fn() }));
vi.mock('../features/ski-status/SkiMountainTools', () => ({ SkiMountainHighlight: () => null }));
vi.mock('../features/ski-status/mountainNetwork', () => ({ loadMountainNetwork: vi.fn() }));

const area = skiAreas.find(item => item.id === 'heavenly')!;
const at = '2026-12-17T18:00:00Z';
const report: ResortReport = {
    areaId: area.id, status: 'limited', reportedAt: at, retrievedAt: at,
    source: { name: 'Operator', url: 'https://example.test/mountain', exportable: false },
    terrain: { items: [{ id: '1', kind: 'lift', name: 'Sky', status: 'open', updatedAt: at }] },
};
const lift: TerrainHit = { key: 'sky', type: 'lift', areaId: area.id, title: 'Sky Express', liftType: 'chair_lift',
    paths: [[[-119.91, 38.93], [-119.92, 38.94]]], distance: 0 };
const inspection: Inspection = { hits: [lift], opener: document.createElement('canvas'), focused: false };
const conditions = { now: Date.parse(at), reports: new Map([[area.id, report]]), forecasts: new Map() };
const props = { area, inspection, mapRef: { current: null }, dock: null, units: 'metric' as const, planning: false,
    conditions, onClear: vi.fn(), onShow: vi.fn(), onChoose: vi.fn() };

describe('selected feature report', () => {
    beforeEach(() => vi.clearAllMocks());

    it('resolves the selected lift even if a neighboring mountain owned the original view', async () => {
        let resolve!: (network: typeof networks[string]) => void;
        vi.mocked(loadMountainNetwork).mockReturnValue(new Promise(done => { resolve = done; }));
        const initial = { ...props, inspection: { ...inspection, view: view('snowbird') } };
        const { rerender } = render(<SkiFeatureDetails {...initial} />);
        expect(screen.getByRole('heading', { name: lift.title })).toHaveFocus();
        expect(screen.getByText('Status unknown')).toBeVisible();
        expect(loadMountainNetwork).toHaveBeenCalledWith(area.id);
        await act(async () => resolve(networks[area.id]));
        expect(screen.getByText('4-seat chair')).toBeVisible();
        expect(screen.getByText('Open')).toBeVisible();
        expect(screen.getByRole('link', { name: /Official conditions/ })).toHaveAttribute('href', report.source.url);
        fireEvent.click(screen.getByRole('button', { name: 'Show lift' }));
        const sky = view(area.id).lifts.find(item => item.name === lift.title)!;
        expect(props.onShow).toHaveBeenCalledWith(lift, [sky.path]);
        fireEvent.click(screen.getByRole('button', { name: 'Collapse report' }));
        expect(screen.queryByText('4-seat chair')).toBeNull();
        const later = { ...conditions, now: conditions.now + 61 * 60_000 };
        rerender(<SkiFeatureDetails {...initial} conditions={later} />);
        expect(screen.getByText('Status unknown')).toBeVisible();
        rerender(<SkiFeatureDetails {...initial} conditions={later} planning />);
        expect(screen.getByText('Last reported open')).toBeVisible();
        expect(loadMountainNetwork).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Expand report' }));
        expect(screen.getByText('4-seat chair')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Close feature details' }));
        expect(props.onClear).toHaveBeenCalledOnce();
    });

    it('keeps the dock scroll position and avoids a network request for a retained view', () => {
        const panel = document.createElement('div');
        const dock = document.createElement('div');
        panel.scrollTo = vi.fn();
        panel.scrollTop = 135;
        panel.append(dock);
        const { unmount } = render(<SkiFeatureDetails {...props} dock={dock} inspection={{ ...inspection, view: view(area.id) }} />);
        expect(dock).toHaveTextContent('4-seat chair');
        expect(panel.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
        unmount();
        expect(panel.scrollTo).toHaveBeenLastCalledWith({ top: 135, behavior: 'instant' });
        expect(loadMountainNetwork).not.toHaveBeenCalled();
    });

    it('waits for a choice, handles a removed pin, and never selects both features', () => {
        const pin = document.createElement('button');
        pin.setAttribute('aria-label', 'Sky Deck');
        pin.dataset.kind = 'Dining';
        const click = vi.fn();
        pin.onclick = click;
        document.body.append(pin);
        render(<SkiFeatureDetails {...props} inspection={{ ...inspection, pin }} />);
        fireEvent.click(screen.getByRole('button', { name: 'Sky Express · Lift' }));
        expect(props.onChoose).toHaveBeenCalledWith(lift);
        expect(click).not.toHaveBeenCalled();
        const choosePin = screen.getByRole('button', { name: 'Sky Deck · Dining' });
        fireEvent.click(choosePin);
        pin.remove();
        fireEvent.click(choosePin);
        expect(click).toHaveBeenCalledOnce();
        expect(props.onClear).toHaveBeenCalledOnce();
        expect(loadMountainNetwork).not.toHaveBeenCalled();
    });
});
