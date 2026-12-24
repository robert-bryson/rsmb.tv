import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkiLiveCamera } from '../features/ski-status/SkiLiveCamera';

const hls = vi.hoisted(() => ({
    supported: vi.fn(() => true),
    loadSource: vi.fn(), attachMedia: vi.fn(), destroy: vi.fn(), on: vi.fn(),
}));

vi.mock('hls.js', () => ({
    default: class {
        static Events = { ERROR: 'error' };
        static isSupported = hls.supported;
        loadSource = hls.loadSource;
        attachMedia = hls.attachMedia;
        destroy = hls.destroy;
        on = hls.on;
    },
}));

const props = { src: 'https://camera.example/peak.m3u8', name: 'Peak', expanded: true };

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useRealTimers();
});

async function advance(ms: number) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
        await vi.dynamicImportSettled();
    });
}

describe('ski live camera', () => {
    it('does not start a stream for a brief hover', async () => {
        const view = render(<SkiLiveCamera {...props} expanded={false} />);
        await advance(400);
        view.unmount();
        await advance(500);
        expect(hls.loadSource).not.toHaveBeenCalled();
    });

    it('stops a hidden stream, resumes on return and releases the player on unmount', async () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        const view = render(<SkiLiveCamera {...props} expanded={false} />);
        const video = screen.getByLabelText('Peak live camera');
        await advance(500);
        expect(hls.loadSource).not.toHaveBeenCalled();
        hidden.mockReturnValue(false);
        fireEvent(document, new Event('visibilitychange'));
        await advance(450);
        expect(hls.loadSource).toHaveBeenCalledWith(props.src);
        expect(hls.attachMedia).toHaveBeenCalledWith(video);
        fireEvent.playing(video);
        await advance(21_000);
        expect(screen.queryByRole('status')).toBeNull();
        hidden.mockReturnValue(true);
        fireEvent(document, new Event('visibilitychange'));
        expect(hls.destroy).toHaveBeenCalledOnce();
        hidden.mockReturnValue(false);
        fireEvent(document, new Event('visibilitychange'));
        await advance(450);
        expect(hls.loadSource).toHaveBeenCalledTimes(2);
        view.unmount();
        expect(hls.destroy).toHaveBeenCalledTimes(2);
    });

    it('keeps playing through a recoverable error and uses the fallback on fatal errors', async () => {
        render(<SkiLiveCamera {...props} fallback={<p>Open resort</p>} />);
        await advance(0);
        const error = hls.on.mock.calls[0][1];
        act(() => error('error', { fatal: false }));
        expect(hls.destroy).not.toHaveBeenCalled();
        act(() => error('error', { fatal: true }));
        expect(screen.getByText('Open resort')).toBeVisible();
        expect(hls.destroy).toHaveBeenCalledOnce();
        await advance(20_000);
        expect(hls.destroy).toHaveBeenCalledOnce();
    });

    it('uses native HLS when needed and removes the source on timeout', async () => {
        hls.supported.mockReturnValueOnce(false);
        vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
        render(<SkiLiveCamera {...props} />);
        await advance(0);
        const video = screen.getByLabelText('Peak live camera');
        expect(video).toHaveAttribute('src', props.src);
        await advance(20_000);
        expect(video).not.toHaveAttribute('src');
        expect(screen.getByRole('status')).toHaveTextContent('Live video unavailable');
    });
});
