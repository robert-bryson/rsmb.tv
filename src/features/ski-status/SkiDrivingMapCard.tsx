import { useLayoutEffect, useRef } from 'react';
import { DrivingFeatureDetails, DrivingSnapshot } from './SkiDrivingContent';
import { mapDrivingLabel } from './drivingMapLayers';
import { SkiIconButton } from './SkiIcon';
import type { SkiUnits } from './browse';
import { SkiCameraConditions } from './SkiCameraConditions';
import { cameraViewLabel, drivingCameraImage, type DrivingCameraView, type DrivingFeature } from './drivingView';

export function DrivingCameraPreview({ camera, now, units }: { camera: DrivingCameraView; now: number; units: SkiUnits }) {
    const image = drivingCameraImage(camera, now);
    return <div className="ski-road-preview" role="tooltip">
        <strong>{camera.entry.name}</strong>
        <SkiCameraConditions point={camera.entry.point} units={units}
            elevationM={camera.entry.elevationFt && camera.entry.elevationFt * 0.3048}
            direction={camera.entry.view && cameraViewLabel(camera.entry.view)} />
        {image
            ? <DrivingSnapshot camera={camera} image={image} />
            : <p className="ski-driving-note">Preview unavailable. Select for agency information.</p>}
    </div>;
}

interface CardProps {
    feature: DrivingFeature;
    features: DrivingFeature[];
    now: number;
    onSelect: (id: string) => void;
    onClose: () => void;
}

export function SkiDrivingMapCard({ feature, features, now, onSelect, onClose }: CardProps) {
    const close = useRef<HTMLButtonElement>(null);
    const selector = useRef<HTMLSelectElement>(null);
    // Several road cameras can share one pole and therefore one hit target.
    const views = feature.kind === 'camera' ? features.filter((other): other is Extract<DrivingFeature, { kind: 'camera' }> =>
        other.kind === 'camera' && other.camera.provider === feature.camera.provider
        && other.point[0] === feature.point[0] && other.point[1] === feature.point[1]) : [];
    useLayoutEffect(() => {
        if (document.activeElement !== selector.current) close.current?.focus({ preventScroll: true });
    }, [feature.id]);
    return <section role="dialog" aria-labelledby="ski-driving-map-title" className="ski-driving-map-card">
        <div className="ski-driving-map-heading">
            <div>
                <p className="ski-driving-note">{mapDrivingLabel(feature)}</p>
                <h2 id="ski-driving-map-title">{feature.label}</h2>
            </div>
            <SkiIconButton ref={close} className="ski-quiet-button" icon="close" label="Close driving information" onClick={onClose} />
        </div>
        {views.length > 1 && <select ref={selector} className="ski-input" aria-label="Camera at this location"
            value={feature.id} onChange={event => onSelect(event.target.value)}>
            {views.map((view, index) => {
                const peers = views.filter(other => view.id !== other.id && view.label === other.label);
                const direction = view.camera.entry.view;
                const repeated = peers.some(other => other.camera.entry.view === direction);
                return <option key={view.id} value={view.id}>{view.label}
                    {!!peers.length && direction && ' · ' + cameraViewLabel(direction)}
                    {repeated && ' · View ' + (index + 1)}
                </option>;
            })}
        </select>}
        <DrivingFeatureDetails feature={feature} now={now} />
    </section>;
}
