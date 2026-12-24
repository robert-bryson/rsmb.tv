import { useEffect, useRef, useState, type ReactNode } from 'react';

interface LiveCameraProps {
    name: string;
    src: string;
    expanded: boolean;
    fallback?: ReactNode;
}

// Start only the visible camera. Some providers offer a single full-resolution
// rendition, so moving the pointer across pins should not start a player.
export function SkiLiveCamera({ name, src, expanded, fallback }: LiveCameraProps) {
    const ref = useRef<HTMLVideoElement>(null);
    const [state, setState] = useState<'loading' | 'playing' | 'failed'>('loading');

    useEffect(() => {
        const video = ref.current!;
        let stop: (() => void) | undefined;

        function start() {
            stop?.();
            if (document.hidden) return;
            let disposed = false;
            let destroy: (() => void) | undefined;
            setState('loading');

            function fail() {
                if (disposed) return;
                setState('failed');
                stop?.();
            }
            function playing() {
                clearTimeout(timeout);
                setState('playing');
            }
            async function attach() {
                try {
                    // Chromium can report "maybe" for native HLS and then fail
                    // on a live playlist. Prefer Media Source when available.
                    const { default: Hls } = await import('hls.js');
                    if (disposed) return;
                    if (Hls.isSupported()) {
                        const player = new Hls({ backBufferLength: 0, maxBufferLength: expanded ? 15 : 5 });
                        destroy = () => player.destroy();
                        player.on(Hls.Events.ERROR, (_, error) => { if (error.fatal) fail(); });
                        player.loadSource(src);
                        player.attachMedia(video);
                    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
                        video.src = src;
                    } else fail();
                } catch {
                    fail();
                }
            }

            const timeout = window.setTimeout(fail, 20_000);
            const timer = window.setTimeout(attach, expanded ? 0 : 450);
            video.addEventListener('error', fail);
            video.addEventListener('playing', playing);
            stop = () => {
                disposed = true;
                clearTimeout(timer);
                clearTimeout(timeout);
                video.removeEventListener('error', fail);
                video.removeEventListener('playing', playing);
                destroy?.();
                video.pause();
                video.removeAttribute('src');
                video.load();
                stop = undefined;
            };
        }

        start();
        document.addEventListener('visibilitychange', start);
        return () => {
            document.removeEventListener('visibilitychange', start);
            stop?.();
        };
    }, [src, expanded]);

    return <>
        <div className="ski-camera-snapshot" hidden={state === 'failed' && !!fallback}>
            <video ref={ref} aria-label={name + ' live camera'} controls={expanded} playsInline muted autoPlay />
            {state !== 'playing' && <span role="status">{state === 'loading' ? 'Connecting to live camera…'
                : expanded ? 'Live video unavailable. Reconnect or open the resort page.' : 'Live preview unavailable. Select to retry.'}</span>}
        </div>
        {state === 'failed' && fallback}
    </>;
}
