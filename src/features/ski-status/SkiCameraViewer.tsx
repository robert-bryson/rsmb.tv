import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sugarBowlGallery, sugarBowlImage } from '../../../shared/skiSugarBowlCamera';
import { sunPeaksGallery, sunPeaksImage } from '../../../shared/skiSunPeaksCamera';
import { rusutsuImage, rusutsuLens } from '../../../shared/skiRusutsuCamera';
import { bigWhiteImages, bigWhiteStem } from '../../../shared/skiBigWhiteCameras';
import { skapingId, skapingImage } from '../../../shared/skiSkapingCameras';
import type { DrivingManifest } from '../../../shared/skiDriving';
import { expandedCameraImage } from '../../../shared/skiCameraPairs';
import { skylineVideo } from '../../../shared/skiCameraSources';
import { cameraPinCaption, type CameraPin } from './resortCameraMap';
import { cameraLink, cameraMedia, cameraPlayer, cameraSnapshot, type CameraMedia, type WebcamRecords } from './resortCameras';
import { SkiLiveCamera } from './SkiLiveCamera';
import { SkiDialog } from './SkiControls';
import { SkiIcon } from './SkiIcon';
import './skiCameras.css';

const minute = 60_000;

interface SnapshotProps { name: string; src: string; expanded: boolean; retry: boolean }

function isGallery(page: string) {
    return page === sugarBowlGallery || page === sunPeaksGallery || !!rusutsuLens(page) || !!bigWhiteStem(page) || !!skapingId(page);
}

function galleryImage(page: string, manifest: DrivingManifest, expanded: boolean) {
    if (page === sugarBowlGallery) return manifest.sugarBowlFrame && sugarBowlImage(manifest.sugarBowlFrame);
    if (page === sunPeaksGallery) return manifest.sunPeaksFrame && sunPeaksImage(manifest.sunPeaksFrame, expanded);
    const lens = rusutsuLens(page);
    if (lens) return rusutsuImage(page, manifest.rusutsuFrames?.[lens]);
    const id = skapingId(page);
    if (id) {
        const frame = manifest.bromontFrames?.[id];
        return frame && skapingImage(id, frame, expanded ? 'large' : 'mini');
    }
    const stem = bigWhiteStem(page);
    const frame = stem && manifest.bigWhiteFrames?.[stem];
    return frame && bigWhiteImages + stem + '_' + frame + '.jpg';
}

// A gallery URL identifies a camera, never a permanent image. Load the
// lightweight index only when this view is shown, even with Driving off.
function GallerySnapshot({ src: page, name, expanded, retry }: SnapshotProps) {
    const [src, setSrc] = useState<string | null>();
    useEffect(() => {
        const controller = new AbortController();
        async function check() {
            try {
                const { loadDrivingManifest } = await import('./driving-feed');
                const manifest = await loadDrivingManifest(controller.signal);
                const age = Date.now() - Date.parse(manifest.updatedAt);
                const image = age >= 0 && age < 30 * minute && galleryImage(page, manifest, expanded);
                if (!controller.signal.aborted) setSrc(image || null);
            } catch {
                if (!controller.signal.aborted) setSrc(null);
            }
        }
        void check();
        const timer = expanded && window.setInterval(() => { if (!document.hidden) void check(); }, minute);
        return () => { controller.abort(); if (timer) window.clearInterval(timer); };
    }, [page, expanded]);
    if (src) return <CameraSnapshot key={src} name={name} retry={retry} src={src} expanded={expanded} indexed />;
    return <div className="ski-camera-snapshot"><span role="status">
        {src === null ? 'Current image unavailable. Open the resort page.' : 'Loading snapshot…'}
    </span></div>;
}

function CameraSnapshot({ name, src, expanded, retry, indexed, videoFallback }:
    SnapshotProps & { indexed?: boolean; videoFallback?: boolean }) {
    const refresh = expanded && !indexed;
    // Some operators serve the same filename with a year-long cache lifetime.
    // Reuse the preview when opening it, but let an explicit retry bypass it.
    const [stamp, setStamp] = useState(() => retry ? Date.now() : Math.floor(Date.now() / minute));
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
    useEffect(() => {
        if (!refresh || state !== 'ready') return;
        const timer = window.setInterval(() => {
            if (!document.hidden) setStamp(Math.floor(Date.now() / minute));
        }, minute);
        return () => window.clearInterval(timer);
    }, [refresh, state]);
    const url = new URL(expanded ? expandedCameraImage(src) : src);
    // Ski Utah returns 404 for other cache keys on its webcam images.
    // Indexed galleries already supply a new URL for each frame. Preserve its query exactly.
    if (!indexed || retry) url.searchParams.set(url.hostname === 'www.skiutah.com' ? '_ts' : 't', String(stamp));
    return <>
        <div className="ski-camera-snapshot">
            {state !== 'failed' && <img src={url.href} alt={name + ' webcam snapshot'}
                onLoad={() => setState('ready')} onError={() => setState('failed')} />}
            {state !== 'ready' && <span role="status">{state === 'loading' ? 'Loading snapshot…'
                : expanded ? 'Snapshot unavailable. Try refreshing or open the resort page.' : 'Snapshot unavailable. Select for options.'}</span>}
        </div>
        {videoFallback && state === 'ready' && <p role="status">Live video unavailable. Showing the latest snapshot.</p>}
    </>;
}

function MotionJpeg({ name, src }: { name: string; src: string }) {
    const ref = useRef<HTMLImageElement>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const image = ref.current!;
        // Removing the element alone can leave the continuous request running.
        function update() {
            if (document.hidden) image.removeAttribute('src');
            else {
                setFailed(false);
                image.src = src;
            }
        }
        update();
        document.addEventListener('visibilitychange', update);
        return () => {
            document.removeEventListener('visibilitychange', update);
            image.removeAttribute('src');
        };
    }, [src]);
    return <div className="ski-camera-snapshot">
        <img ref={ref} alt={name + ' live webcam'} hidden={failed} onError={() => setFailed(true)} />
        {failed && <span role="status">Live image unavailable. Open the resort page.</span>}
    </div>;
}

interface FeedProps {
    name: string;
    media: CameraMedia;
    expanded?: boolean;
    autoplay?: boolean;
    retry?: boolean;
    still?: CameraMedia;
}

export function CameraFeed({ name, media, expanded = false, autoplay, retry = false, still }: FeedProps) {
    if (media.kind === 'hls') {
        const fallback = still && <CameraSnapshot name={name} src={still.src} expanded={expanded} retry={retry} videoFallback />;
        return <SkiLiveCamera key={media.src} name={name} src={media.src} expanded={expanded} fallback={fallback} />;
    }
    if (media.kind === 'mjpeg') return <MotionJpeg name={name} src={media.src} />;
    if (media.kind === 'snapshot') {
        const props = { name, src: media.src, expanded, retry };
        const video = expanded && skylineVideo(media.src);
        if (video) return <a href={video} target="_blank" rel="noreferrer" aria-label={'Watch ' + name + ' on SkylineWebcams in a new tab'}>
            <CameraSnapshot {...props} />
        </a>;
        return isGallery(media.src)
            ? <GallerySnapshot key={media.src} {...props} /> : <CameraSnapshot {...props} />;
    }
    const options = autoplay && media.kind === 'youtube' ? (media.src.includes('?') ? '&' : '?') + 'autoplay=1&mute=1&playsinline=1' : '';
    // CamStreamer redirects the iframe to the current YouTube broadcast.
    const allow = media.src.startsWith('https://camstreamer.com/')
        ? "autoplay 'src' https://www.youtube.com; encrypted-media 'src' https://www.youtube.com; picture-in-picture 'src' https://www.youtube.com"
        : 'autoplay; encrypted-media; picture-in-picture';
    const frame = <iframe title={`${name} webcam`} src={media.src + options}
        referrerPolicy="strict-origin-when-cross-origin" allow={allow} allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />;
    return media.src.startsWith('https://api.wetmet.net/client-content/')
        ? <div className="ski-camera-wetmet">{frame}</div> : frame;
}

interface Props {
    webcams: WebcamRecords;
    initialIndex?: number;
    pins?: CameraPin[];
    resort: string;
    onClose: () => void;
}

export function SkiCameraDialog({ webcams, initialIndex, pins, resort, onClose }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => { dialog.current?.showModal(); }, []);
    return <SkiDialog dialog={dialog} id="ski-cameras" title={`${resort} cameras`} className="ski-camera-dialog" onClose={onClose}>
        <CameraViewer webcams={webcams} initialIndex={initialIndex} pins={pins} />
    </SkiDialog>;
}

function cameraMediaLabel(camera: WebcamRecords['cameras'][number]) {
    const media = cameraMedia(camera);
    if (!media) return 'External viewer';
    if (media.kind === 'panorama') return 'Panorama';
    if (media.kind === 'photo') return 'Photo viewer';
    if (media.kind === 'mjpeg' || media.kind === 'hls') return 'Live camera';
    return media.kind === 'snapshot' ? 'Snapshot' : 'Video player';
}

function CameraViewer({ webcams, initialIndex, pins }: Pick<Props, 'webcams' | 'initialIndex' | 'pins'>) {
    const { cameras, source } = webcams;
    const [index, setIndex] = useState(() => {
        if (initialIndex !== undefined) return initialIndex;
        const video = cameras.findIndex(camera => !!cameraPlayer(camera));
        return video < 0 ? cameras.findIndex(camera => !!cameraMedia(camera)) : video;
    });
    const [attempt, setAttempt] = useState(0);
    const [showStill, setShowStill] = useState(false);
    if (index < 0) return <div className="ski-camera-stage">
        <p>Choose a viewpoint to open the operator’s viewer. Check the capture time there.</p>
        <div className="ski-camera-list" role="group" aria-label="Camera viewpoints">
            {cameras.map((item, i) => <a key={i} href={cameraLink(item, source)} target="_blank" rel="noreferrer">
                {item.name} ↗
                <small>{[item.location, item.view, item.availability].filter(Boolean).join(' · ')}</small>
            </a>)}
        </div>
        <a className="ski-status-link" href={source} target="_blank" rel="noreferrer">Resort webcam page ↗</a>
    </div>;
    const camera = cameras[index];
    const primary = cameraMedia(camera);
    const alternative = primary && primary.kind !== 'snapshot' && cameraSnapshot(camera);
    const media = showStill && alternative ? alternative : primary;
    const snapshot = media?.kind === 'snapshot';
    const broadcast = snapshot && skylineVideo(media.src);
    const link = snapshot && !isGallery(media.src) && !broadcast ? media.src : cameraLink(camera, source);
    const site = pins?.find(item => item.index === index) ?? camera.position;
    const location = site ? cameraPinCaption(site) : camera.location;
    const info = [...new Set([location, camera.view].filter(Boolean))].join(' · ');
    return <div className="ski-camera-viewer">
        <div className="ski-camera-stage">
            <div aria-live="polite">
                <h3>{camera.name}</h3>
                {info && <p>{info}</p>}
                {camera.availability && <p>{camera.availability}</p>}
            </div>
            {media && <CameraFeed key={index + ':' + media.kind + ':' + attempt} name={camera.name} media={media}
                expanded autoplay={initialIndex !== undefined} retry={attempt > 0} still={alternative || undefined} />}
            <div className="ski-camera-links">
                {alternative && <button type="button" className="ski-control" onClick={() => {
                    setShowStill(!showStill);
                    setAttempt(0);
                }}>{!showStill ? 'Show snapshot' : primary.kind === 'panorama' ? 'Show panorama'
                    : primary.kind === 'photo' ? 'Show photos' : 'Show video'}</button>}
                {media && <button type="button" className="ski-control" onClick={() => setAttempt(n => n + 1)}>
                    <SkiIcon name="reset" />{snapshot ? 'Refresh snapshot' : media.kind === 'mjpeg' || media.kind === 'hls' ? 'Reconnect' : 'Reload player'}
                </button>}
                {link !== source && <a className="ski-status-link" href={link} target="_blank" rel="noreferrer">
                    {broadcast ? 'Watch on SkylineWebcams' : media?.kind === 'youtube' ? 'Watch on YouTube'
                        : snapshot && !isGallery(link) ? 'Open image' : 'Open camera'} ↗
                </a>}
                <a className="ski-status-link" href={source} target="_blank" rel="noreferrer">Resort webcam page ↗</a>
            </div>
            <p className="ski-camera-caption">{broadcast
                ? 'Preview · Refreshes every minute. Select the image to watch on SkylineWebcams.'
                : snapshot
                ? 'Snapshot · Refreshes every minute while open. Check the image or resort page for capture time.'
                : media?.kind === 'mjpeg'
                ? 'Live camera · Check the timestamp on the image.'
                : media?.kind === 'panorama'
                ? 'Drag to look around. Check the panorama for the capture time.'
                : media?.kind === 'photo'
                ? 'Use the arrows to browse photos. Check the time on each image.'
                : media
                ? 'Check the player for live status and capture time. If playback is unavailable, open the resort page.'
                : 'This camera opens in the operator’s viewer. Check the image time there.'}</p>
        </div>
        {cameras.length > 1 && <div className="ski-camera-list" role="group" aria-label="Camera viewpoints">
            {cameras.map((item, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => {
                setIndex(i);
                setShowStill(false);
                setAttempt(0);
            }}>
                {item.name}
                <small>{cameraMediaLabel(item)}</small>
            </button>)}
        </div>}
    </div>;
}
