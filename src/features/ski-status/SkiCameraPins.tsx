import { useContext } from 'react';
import { PreviewMedia } from './previewMedia';
import { cameraPinCaption, facingDirection, type CameraMarker } from './resortCameraMap';
import type { SkiUnits } from './browse';
import { SkiCameraConditions } from './SkiCameraConditions';
import { cameraSnapshot } from './resortCameras';
import type { MountainCameras } from './useMountainCameras';
import { CameraFeed, SkiCameraDialog } from './SkiCameraViewer';
import { cameraMarkerPath } from './SkiIcon';

interface Props {
    cameras: MountainCameras;
    markers: CameraMarker[];
}

function CameraSymbol({ x, y, pin, anchor, angle }: CameraMarker) {
    const dx = anchor.x - x, dy = anchor.y - y;
    return <svg aria-hidden="true" className="ski-camera-symbol" width="44" height="44" viewBox="-22 -22 44 44">
        {!pin.areaOnly && <g className="ski-camera-ray">
            {(dx !== 0 || dy !== 0) && <>
                <line x2={dx} y2={dy} stroke="currentColor" strokeOpacity=".8" strokeWidth="1.25" />
                <circle cx={dx} cy={dy} r="2.25" fill="currentColor" stroke="#312740" />
            </>}
            {/* Only the rim pointer turns. The camera stays upright at every map bearing. */}
            {angle !== undefined && <g transform={`rotate(${angle})`}>
                <path d="M-7.5 -8 0 -21 7.5 -8Z" fill="currentColor" stroke="#312740" strokeWidth="1.25" strokeLinejoin="round" />
            </g>}
        </g>}
        <circle className="ski-camera-body" r="11.5" stroke="currentColor" strokeWidth="1.5" />
        <path fill="#faf8ff" d={cameraMarkerPath} />
    </svg>;
}

export function MountainCameraPreview({ index, cameras, units }: { index: number; cameras: MountainCameras; units: SkiUnits }) {
    const showMedia = useContext(PreviewMedia);
    const pin = cameras.pins.find(pin => pin.index === index);
    if (!pin) return null;
    const camera = cameras.webcams.cameras[index];
    const preview = cameraSnapshot(camera)
        ?? (pin.media?.kind === 'mjpeg' || pin.media?.kind === 'hls' ? pin.media : undefined);
    return <div className="ski-camera-preview" data-approximate={pin.areaOnly}>
        <strong>{pin.name}{preview && (preview.kind !== 'snapshot' ? ' · Live' : ' · Snapshot')}{!pin.media && ' ↗'}</strong>
        <SkiCameraConditions point={pin.point} elevationM={pin.elevationM} units={units}
            direction={facingDirection(pin.bearing)} approximate={pin.areaOnly} />
        {preview && (showMedia ? <CameraFeed name={pin.name} media={preview} />
            : <div className="ski-camera-snapshot" aria-hidden="true" />)}
        {!preview && camera.availability && <p>{camera.availability}</p>}
        <p>{pin.media ? 'Select to view' : 'Open operator viewer ↗'}</p>
    </div>;
}

export function SkiCameraPins({ cameras, markers }: Props) {
    const { webcams, resort, opened, open } = cameras;
    return <>
        <div className="ski-camera-pins" role="group" aria-label="Resort webcams">
            {markers.map(marker => {
                const { x, y, pin } = marker;
                const description = cameraPinCaption(pin);
                const action = !pin.media ? 'Open webcam in a new tab' : pin.media.kind === 'snapshot' ? 'View snapshot'
                    : pin.media.kind === 'panorama' ? 'View panorama' : pin.media.kind === 'photo' ? 'View photos' : 'Watch webcam';
                const props = {
                    className: 'ski-camera-pin',
                    'data-area-only': pin.areaOnly,
                    'data-camera-index': pin.index,
                    style: { left: x, top: y },
                    'aria-label': [pin.name, description, action].join(' · '),
                };
                const icon = <CameraSymbol {...marker} />;
                return pin.media ? <button key={pin.index} {...props} type="button" aria-haspopup="dialog"
                    onClick={event => {
                        event.currentTarget.focus({ preventScroll: true });
                        open(pin.index);
                    }}>{icon}</button>
                    : <a key={pin.index} {...props} href={pin.link} target="_blank" rel="noreferrer">{icon}</a>;
            })}
        </div>
        {opened !== undefined && <SkiCameraDialog resort={resort} webcams={webcams} pins={cameras.pins} initialIndex={opened} onClose={() => open()} />}
    </>;
}
