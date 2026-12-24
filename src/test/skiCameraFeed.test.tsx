import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraFeed } from '../features/ski-status/SkiCameraViewer';
import { SkiCameraConditions } from '../features/ski-status/SkiCameraConditions';

const media = { kind: 'snapshot', src: 'https://cams.skilouise.com/cam2.jpg' } as const;

describe('camera hover conditions', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function weather(temperature: number | null, age = 0) {
        return Response.json({ elevation: 1900, current_units: { time: 'unixtime', temperature_2m: '°C' },
            current: { time: Math.floor(Date.now() / 1000) - age, temperature_2m: temperature } });
    }

    it('uses actual lift height, handles zero and converts units without fetching again', async () => {
        const fetcher = vi.fn().mockResolvedValue(weather(0));
        vi.stubGlobal('fetch', fetcher);
        const pin = { point: [-121.6873, 43.98895] as [number, number], elevationM: 2364, direction: 'Facing NE' };
        const { rerender } = render(<SkiCameraConditions {...pin} units="imperial" />);
        expect(await screen.findByText('7,756 ft · ≈32 °F · Facing NE')).toBeVisible();
        expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('elevation')).toBe('2364');
        rerender(<SkiCameraConditions {...pin} units="metric" />);
        expect(screen.getByText('2,364 m · ≈0 °C · Facing NE')).toBeVisible();
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it('aborts a departed preview and refuses to cache late responses', async () => {
        let finish!: (value: Response) => void;
        const fetcher = vi.fn().mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
            .mockResolvedValueOnce(weather(4)).mockResolvedValueOnce(weather(2));
        vi.stubGlobal('fetch', fetcher);
        const { rerender } = render(<SkiCameraConditions point={[-120, 41]} units="metric" />);
        const request = fetcher.mock.calls[0][1];
        expect(request).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
        rerender(<SkiCameraConditions point={[-120, 42]} units="metric" />);
        expect(request.signal.aborted).toBe(true);
        await act(async () => finish(weather(21)));
        expect(await screen.findByText(/≈4 °C/)).toBeVisible();
        rerender(<SkiCameraConditions point={[-120, 41]} units="metric" />);
        expect(await screen.findByText(/≈2 °C/)).toBeVisible();
        rerender(<SkiCameraConditions point={[-120, 42]} units="metric" />);
        expect(screen.getByText(/≈4 °C/)).toBeVisible();
        expect(fetcher).toHaveBeenCalledTimes(3);
    });

    it('drops stale and missing temperatures and never leaks conditions between cameras', async () => {
        const fetcher = vi.fn().mockResolvedValueOnce(weather(1))
            .mockResolvedValueOnce(weather(-1, 3600)).mockResolvedValueOnce(weather(null))
            .mockRejectedValueOnce(Error('offline'));
        vi.stubGlobal('fetch', fetcher);
        const { rerender } = render(<SkiCameraConditions point={[-121, 44]} units="metric" />);
        expect(await screen.findByText('1,900 m · ≈1 °C')).toBeVisible();
        rerender(<SkiCameraConditions point={[-121, 45]} units="metric" direction="Facing W" />);
        expect(screen.queryByText(/°C/)).toBeNull();
        expect(await screen.findByText('1,900 m · Facing W')).toBeVisible();
        rerender(<SkiCameraConditions point={[-121, 46]} units="metric" approximate />);
        expect(await screen.findByText('1,900 m · Approximate area')).toBeVisible();
        rerender(<SkiCameraConditions point={[-121, 47]} units="metric" elevationM={1780} />);
        await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
        expect(screen.getByText('1,780 m')).toBeVisible();
        expect(screen.queryByText('Open-Meteo')).toBeNull();
    });

    it('expires near the observation cutoff, then backs off across cameras on a rate limit', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
        const fetcher = vi.fn().mockResolvedValueOnce(weather(-4, 1799))
            .mockResolvedValueOnce(new Response(null, { status: 429 })).mockImplementation(() => weather(8));
        vi.stubGlobal('fetch', fetcher);
        const { rerender } = render(<SkiCameraConditions point={[-122, 40]} units="metric" />);
        await act(async () => vi.advanceTimersByTimeAsync(0));
        expect(screen.getByText(/≈-4 °C/)).toBeVisible();
        await act(async () => vi.advanceTimersByTimeAsync(1000));
        expect(screen.queryByText(/°C/)).toBeNull();
        rerender(<SkiCameraConditions point={[-122, 41]} units="metric" />);
        await act(async () => vi.advanceTimersByTimeAsync(15 * 60_000 - 1));
        expect(fetcher).toHaveBeenCalledTimes(2);
        expect(screen.getByText('Conditions unavailable')).toBeVisible();
        await act(async () => vi.advanceTimersByTimeAsync(1));
        expect(screen.getByText(/≈8 °C/)).toBeVisible();
        expect(fetcher).toHaveBeenCalledTimes(3);
    });
});

describe('resort webcam snapshots', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('loads the indexed Sugar Bowl image without using the gallery page as an image', async () => {
        const gallery = { version: 1, providers: {}, sugarBowlFrame: '26-12-18_21-04-57-44_00809', updatedAt: new Date().toISOString() };
        vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(gallery)));
        render(<CameraFeed name="East Face" media={{ kind: 'snapshot', src: 'https://www.sugarbowl.com/webcams' }} />);
        const image = await screen.findByRole('img', { name: /East Face/ });
        expect(image.getAttribute('src')?.split('?')[0]).toBe(
            'https://sugar3.sugarbowl.com/graphics/webcams/nobhill/XMasTreeTop26-12-18_21-04-57-44_00809.jpg');
    });

    it('uses the Ski Utah timestamp parameter for Cherry Peak snapshots', () => {
        const src = 'https://www.skiutah.com/files/blob/webcam/1366276999';
        render(<CameraFeed name="Summit" media={{ kind: 'snapshot', src }} />);
        const url = new URL(screen.getByRole('img').getAttribute('src')!);
        expect([...url.searchParams.keys()]).toEqual(['_ts']);
    });

    it('disconnects the continuous Whitecap image while hidden and on unmount', () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
        const src = 'https://webcam.whitecapresort.com/';
        const { unmount } = render(<CameraFeed name="Whitecap" media={{ kind: 'mjpeg', src }} />);
        const image = screen.getByRole('img');
        expect(image).toHaveAttribute('src', src);
        hidden.mockReturnValue(true);
        fireEvent(document, new Event('visibilitychange'));
        expect(image).not.toHaveAttribute('src');
        hidden.mockReturnValue(false);
        fireEvent(document, new Event('visibilitychange'));
        expect(image).toHaveAttribute('src', src);
        unmount();
        expect(image).not.toHaveAttribute('src');
    });

    it('loads the smaller Rusty photo on hover and the larger one on selection', async () => {
        const gallery = { version: 1, providers: {}, updatedAt: new Date().toISOString(), sunPeaksFrame: '2026-12-18/235011' };
        vi.stubGlobal('fetch', vi.fn(async () => Response.json(gallery)));
        const camera = { kind: 'snapshot', src: 'https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/rustys-snow-cam' } as const;
        for (const expanded of [false, true]) {
            const { unmount } = render(<CameraFeed name="Rusty" media={camera} expanded={expanded} />);
            const image = await screen.findByRole('img', { name: /Rusty/ });
            expect(image.getAttribute('src')).toContain('/styles/' + (expanded ? 1920 : 960) +
                '/public/spr_website_data/webcams/archive/rustysnowcam/2026-12-18/235011.jpg');
            unmount();
        }
    });

    it('loads a matching Bromont frame on demand and drops expired gallery images', async () => {
        const gallery = { version: 1, providers: {}, bromontFrames: { 'rm-5': '2026/12/19/03-40' } };
        const fetcher = vi.fn()
            .mockResolvedValueOnce(Response.json({ ...gallery, updatedAt: new Date().toISOString() }))
            .mockResolvedValueOnce(Response.json({ ...gallery, updatedAt: new Date().toISOString() }))
            .mockResolvedValueOnce(Response.json({ ...gallery, updatedAt: new Date(Date.now() - 31 * 60_000).toISOString() }));
        vi.stubGlobal('fetch', fetcher);
        const camera = { kind: 'snapshot', src: 'https://www.skaping.com/bromont/rm-5' } as const;
        const preview = <CameraFeed name="Express du Lac" media={camera} />;
        const { unmount } = render(preview);
        const image = await screen.findByRole('img', { name: /Express du Lac/ });
        const folder = 'https://skaping.s3.gra.io.cloud.ovh.net/Bromont/RM5/2026/12/19/';
        expect(image.getAttribute('src')?.split('?')[0]).toBe(folder + 'mini/03-40.jpg');
        unmount();
        const full = render(<CameraFeed name="Express du Lac" media={camera} expanded />);
        const snapshot = await screen.findByRole('img', { name: /Express du Lac/ });
        expect(snapshot.getAttribute('src')?.split('?')[0]).toBe(folder + 'large/03-40.jpg');
        full.unmount();
        render(preview);
        expect(await screen.findByText(/Current image unavailable/)).toBeVisible();
        expect(screen.queryByRole('img')).toBeNull();
    });

    it('leaves previews still and only refreshes a visible open image until closed', () => {
        vi.useFakeTimers();
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
        const { rerender, unmount } = render(<CameraFeed name="Base Area" media={media} />);
        const img = screen.getByRole('img', { name: /Base Area/ }) as HTMLImageElement;
        const original = img.src;
        fireEvent.load(img);
        act(() => vi.advanceTimersByTime(120_000));
        expect(img.src).toBe(original);
        rerender(<CameraFeed name="Base Area" media={media} expanded />);
        hidden.mockReturnValue(true);
        act(() => vi.advanceTimersByTime(60_000));
        expect(img.src).toBe(original);
        hidden.mockReturnValue(false);
        act(() => vi.advanceTimersByTime(60_000));
        expect(img.src).not.toBe(original);
        expect(img.src).toMatch(/^https:\/\/cams\.skilouise\.com\/cam2\.jpg\?t=\d+$/);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stops requesting a failed image and gives a readable fallback', () => {
        vi.useFakeTimers();
        render(<CameraFeed name="Base Area" media={media} expanded />);
        const img = screen.getByRole('img');
        fireEvent.load(img);
        fireEvent.error(img);
        expect(screen.getByRole('status')).toHaveTextContent('Snapshot unavailable');
        expect(screen.queryByRole('img')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });
});
