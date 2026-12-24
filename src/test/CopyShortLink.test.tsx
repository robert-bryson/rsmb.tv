import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CopyShortLink } from '../components/CopyShortLink';

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    window.history.replaceState({}, '', '/projects?type=maps#details');
});

afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('copy short link', () => {
    it('omits directory filters and clears the success message after the last copy', async () => {
        render(<CopyShortLink slug="flights" title="Flights" />);
        const button = screen.getByRole('button', { name: 'Copy link for Flights' });
        await act(async () => { fireEvent.click(button); });
        expect(writeText).toHaveBeenCalledWith(location.origin + '/flights');
        act(() => vi.advanceTimersByTime(2000));
        await act(async () => { fireEvent.click(button); });
        act(() => vi.advanceTimersByTime(500));
        expect(button).toHaveAccessibleName('Link copied for Flights');
        act(() => vi.advanceTimersByTime(2000));
        expect(button).toHaveAccessibleName('Copy link for Flights');
    });

    it('offers the article query and anchor for manual copying after a denial', async () => {
        window.history.replaceState({}, '', '/blog/field-notes?day=2#lake');
        writeText.mockRejectedValueOnce(new Error('Permission denied'));
        const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
        render(<CopyShortLink slug="field-notes" title="Field notes" article />);
        const button = screen.getByRole('button');
        await act(async () => { fireEvent.click(button); });
        expect(prompt).toHaveBeenCalledWith('Copy this link', location.origin + '/field-notes?day=2#lake');
        expect(button).toHaveAccessibleName('Copy link for Field notes');
    });

    it.each(['granted', 'denied'])('ignores a late permission result after navigation (%s)', async permission => {
        let finish!: () => void;
        writeText.mockReturnValueOnce(new Promise<void>((resolve, reject) => {
            finish = () => permission === 'granted' ? resolve() : reject(new Error('Denied'));
        }));
        const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
        const view = render(<CopyShortLink slug="one" title="One" article />);
        fireEvent.click(screen.getByRole('button'));
        view.rerender(<CopyShortLink slug="two" title="Two" article />);
        await act(async () => { finish(); });
        expect(prompt).not.toHaveBeenCalled();
        expect(screen.getByRole('button')).toHaveAccessibleName('Copy link for Two');
    });
});
