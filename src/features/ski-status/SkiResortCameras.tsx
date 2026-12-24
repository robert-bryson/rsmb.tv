import { useState } from 'react';
import type { SkiArea } from './catalog';
import { skiResortAccess } from './resortAccessData';
import { cameraLink, cameraMedia } from './resortCameras';
import { SkiCameraDialog } from './SkiCameraViewer';
import { SkiIcon } from './SkiIcon';

export default function SkiResortCameras({ area, compact }: { area: SkiArea; compact?: boolean }) {
    const webcams = skiResortAccess.get(area.id)?.webcams;
    const [open, setOpen] = useState(false);
    if (!webcams) return null;
    const title = `Cameras (${webcams.cameras.length})`;
    const label = <><SkiIcon name="camera" /><span className={compact ? 'sr-only' : undefined}>{title}</span></>;
    // Some operators publish a single page for every viewpoint.
    const [first] = webcams.cameras;
    const link = cameraLink(first, webcams.source).split('#')[0];
    if (webcams.cameras.every(camera => !cameraMedia(camera) && cameraLink(camera, webcams.source).split('#')[0] === link)) {
        return <a className="ski-control" title={title} href={link} target="_blank" rel="noreferrer">{label}{!compact && ' ↗'}</a>;
    }
    return <>
        <button className="ski-control" type="button" title={title} aria-haspopup="dialog" onClick={event => {
            // WebKit doesn't automatically focus a clicked button before showModal.
            event.currentTarget.focus({ preventScroll: true });
            setOpen(true);
        }}>{label}</button>
        {open && <SkiCameraDialog resort={area.name} webcams={webcams} onClose={() => setOpen(false)} />}
    </>;
}
