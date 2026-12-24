import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import { SkiSeasonDetails } from '../features/ski-status/SkiSeasonDetails';

vi.mock('../features/ski-status/SkiSeasonChart', () => {
    throw new Error('The chart download failed');
});

it('keeps recorded season dates available when the chart cannot load', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
        const killington = skiAreas.find(area => area.id === 'killington')!;
        render(<SkiSeasonDetails area={killington} units="metric" />);
        expect(screen.getByRole('status')).toHaveTextContent('Loading season and snowfall');
        expect(await screen.findByRole('alert')).toHaveTextContent('The season chart is unavailable.');
        fireEvent.click(screen.getByText('Opening and closing history'));
        expect(screen.getByRole('row', { name: /2025\/26/ })).toHaveTextContent('2026-05-25');
    } finally {
        log.mockRestore();
    }
});
