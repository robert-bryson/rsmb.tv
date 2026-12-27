import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import SkiStatus from '../pages/SkiStatus';

// Count reads of the real inputs, including any work done during module import.
const reads = vi.hoisted(() => ({ rules: 0, seasons: 0, links: 0 }));
vi.mock(import('../../projects/ski-status/data/pass-rules/epic-2026-27.json'), async original => {
    const { default: data } = await original();
    return { default: { ...data, get rules() { reads.rules++; return data.rules; } } };
});
vi.mock(import('../../projects/ski-status/data/seasons.json'), async original => {
    const { default: data } = await original();
    return { default: { ...data, get sources() { reads.seasons++; return data.sources; } } };
});
vi.mock(import('../../projects/ski-status/data/resort-links.json'), async original => {
    const { default: data } = await original();
    return { default: { ...data, get iconSources() { reads.links++; return data.iconSources; } } };
});
vi.mock('../features/ski-status/SkiStatusMap', () => ({ default: () => <div>Map mounted</div> }));
vi.mock('../features/ski-status/conditions-feed', () => ({ loadConditionsFeed: async () => ({}) }));

it('defers optional indexes and the saved season sort until a phone user opens the relevant controls', async ({ onTestFinished }) => {
    vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
    onTestFinished(() => { vi.unstubAllGlobals(); });
    render(<MemoryRouter initialEntries={['/projects/ski-status/map?view=map&sort=typicalOpening:desc']}>
        <SkiStatus />
    </MemoryRouter>);
    await screen.findByText('Map mounted');
    expect(reads.rules).toBe(0);
    expect(reads.seasons).toBe(0);
    expect(reads.links).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(reads.seasons).toBeGreaterThan(0);
    expect(reads.links).toBeGreaterThan(0);
    expect(reads.rules).toBe(0);

    const dialog = document.querySelector<HTMLDialogElement>('#ski-filters')!;
    dialog.showModal = () => { dialog.open = true; };
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(reads.rules).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: 'Ikon Base Pass' })).toBeInTheDocument();
});
