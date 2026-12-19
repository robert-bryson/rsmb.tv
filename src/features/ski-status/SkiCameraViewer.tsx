import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bigWhiteImages, bigWhiteStem } from '../../../shared/skiBigWhiteCameras';
import { skapingId, skapingImage } from '../../../shared/skiSkapingCameras';
import type { DrivingManifest } from '../../../shared/skiDriving';
import { cameraPinCaption, type CameraPin } from './resortCameraMap';
import { cameraLink, cameraMedia, cameraPlayer, cameraSnapshot, type CameraMedia, type WebcamRecords } from './resortCameras';
import { SkiDialog } from './SkiControls';
import { SkiIcon } from './SkiIcon';
import './skiCameras.css';

const minute = 60_000;

interface SnapshotProps { name: string; src: string; expanded: boolean; retry: boolean }

function galleryImage(page: string, manifest: DrivingManifest) {
    const id = skapingId(page);
    if (id) {
        const frame = manifest.bromontFrames?.[id];
        return frame && skapingImage(id, frame, 'large');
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
                const image = age >= 0 && age < 30 * minute && galleryImage(page, manifest);
                if (!controller.signal.aborted) setSrc(image || null);
            } catch {
                if (!controller.signal.aborted) setSrc(null);
            }
        }
        void check();
        const timer = expanded && window.setInterval(() => { if (!document.hidden) void check(); }, minute);
        return () => { controller.abort(); if (timer) window.clearInterval(timer); };
    }, [page, expanded]);
    if (src) return <CameraSnapshot key={src} name={name} retry={retry} src={src} expanded={expanded} refresh={false} />;
    return <div className="ski-camera-snapshot"><span role="status">
        {src === null ? 'Current image unavailable. Open the resort page.' : 'Loading snapshot…'}
    </span></div>;
}

function CameraSnapshot({ name, src, expanded, retry, refresh = expanded }: SnapshotProps & { refresh?: boolean }) {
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
    const url = new URL(src);
    url.searchParams.set('t', String(stamp));
    return <div className="ski-camera-snapshot">
        {state !== 'failed' && <img src={url.href} alt={name + ' webcam snapshot'}
            onLoad={() => setState('ready')} onError={() => setState('failed')} />}
        {state !== 'ready' && <span role="status">{state === 'loading' ? 'Loading snapshot…'
            : expanded ? 'Snapshot unavailable. Try refreshing or open the resort page.' : 'Snapshot unavailable. Select for options.'}</span>}
    </div>;
}

interface FeedProps {
    name: string;
    media: CameraMedia;
    expanded?: boolean;
    autoplay?: boolean;
    retry?: boolean;
}

export function CameraFeed({ name, media, expanded = false, autoplay, retry = false }: FeedProps) {
    if (media.kind === 'snapshot') {
        const props = { name, src: media.src, expanded, retry };
        return bigWhiteStem(media.src) || skapingId(media.src)
            ? <GallerySnapshot key={media.src} {...props} /> : <CameraSnapshot {...props} />;
    }
    const options = autoplay && media.kind === 'youtube' ? (media.src.includes('?') ? '&' : '?') + 'autoplay=1&mute=1&playsinline=1' : '';
    // CamStreamer redirects the iframe to the current YouTube broadcast.
    const allow = media.src.startsWith('https://camstreamer.com/')
        ? "autoplay 'src' https://www.youtube.com; encrypted-media 'src' https://www.youtube.com; picture-in-picture 'src' https://www.youtube.com"
        : 'autoplay; encrypted-media; picture-in-picture';
    return <iframe title={`${name} webcam`} src={media.src + options}
        referrerPolicy="strict-origin-when-cross-origin" allow={allow} allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />;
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
    const link = snapshot ? media.src : cameraLink(camera, source);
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
                expanded autoplay={initialIndex !== undefined} retry={attempt > 0} />}
            <div className="ski-camera-links">
                {alternative && <button type="button" className="ski-control" onClick={() => {
                    setShowStill(!showStill);
                    setAttempt(0);
                }}>{!showStill ? 'Show snapshot' : primary.kind === 'panorama' ? 'Show panorama'
                    : primary.kind === 'photo' ? 'Show photos' : 'Show video'}</button>}
                {media && <button type="button" className="ski-control" onClick={() => setAttempt(n => n + 1)}>
                    <SkiIcon name="reset" />{snapshot ? 'Refresh snapshot' : 'Reload player'}
                </button>}
                {link !== source && <a className="ski-status-link" href={link} target="_blank" rel="noreferrer">
                    {media?.kind === 'youtube' ? 'Watch on YouTube' : snapshot && !bigWhiteStem(link) && !skapingId(link) ? 'Open image' : 'Open camera'} ↗
                </a>}
                <a className="ski-status-link" href={source} target="_blank" rel="noreferrer">Resort webcam page ↗</a>
            </div>
            <p className="ski-camera-caption">{snapshot
                ? 'Snapshot · Refreshes every minute while open. Check the image or resort page for capture time.'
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
