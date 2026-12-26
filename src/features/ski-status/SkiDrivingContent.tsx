import { useContext, useEffect, useId, useState } from 'react';
import { PreviewMedia } from './previewMedia';
import { drivingProviderNames, drivingTimeZone, type DrivingPoint } from '../../../shared/skiDriving';
import type { DrivingArrival } from '../../../shared/skiDrivingCatalog';
import { cameraViewLabel, drivingCameraImage, drivingDirections, drivingProviderZones, drivingReportLabels,
    type DrivingCameraView, type DrivingFeature, type DrivingReportView } from './drivingView';
import type { ResortAccess } from '../../../shared/skiResortAccess';
import { useResortAccess } from './useResortAccess';
import { DrivingLink } from './SkiDrivingNotice';

export function DrivingTime({ value, zone }: { value: string; zone: string }) {
    const instant = Date.parse(value);
    const text = new Intl.DateTimeFormat(undefined, {
        timeZone: drivingTimeZone(zone, instant), month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(instant);
    return <time dateTime={value}>{text}</time>;
}

export function DrivingReport({ report: { entry, state, provider } }: { report: DrivingReportView }) {
    const zone = drivingProviderZones[provider];
    const label = state === 'active' ? drivingReportLabels[entry.kind]
        : state === 'scheduled' ? `Scheduled ${drivingReportLabels[entry.kind].toLowerCase()}`
        : state === 'stale' ? 'Last reported' : 'Agency advisory';
    return <div className="ski-driving-report" data-status={state} data-kind={entry.kind}>
        <p className="ski-driving-report-heading"><strong>{label}</strong> · {entry.road}
            {entry.direction && ` · ${drivingDirections[entry.direction]}`}</p>
        <p>{entry.title}</p>
        {entry.mileposts && <p>Mileposts {entry.mileposts.join(' to ')}</p>}
        {entry.description && entry.description !== entry.title && <p className="ski-driving-report-text">{entry.description}</p>}
        {entry.startsAt && <p>Starts <DrivingTime value={entry.startsAt} zone={zone} /></p>}
        {entry.endsAt && <p>{provider === 'caltrans' ? 'Planned end' : 'Agency end time'} <DrivingTime value={entry.endsAt} zone={zone} /></p>}
        <p className="ski-driving-note">
            {entry.observedAt ? <>Reported <DrivingTime value={entry.observedAt} zone={zone} /> · </> : <>Report time unknown · </>}
            <DrivingLink href={entry.source}>{drivingProviderNames[provider]}</DrivingLink>
            {provider === 'drivebc' && <> · <DrivingLink href="https://api.open511.gov.bc.ca/help">Open Government Licence – British Columbia</DrivingLink></>}
        </p>
    </div>;
}

type CameraProps = { camera: DrivingCameraView; now: number };

export function DrivingSnapshot({ camera: { entry, provider }, image }: { camera: DrivingCameraView; image: string }) {
    const showMedia = useContext(PreviewMedia);
    const [failed, setFailed] = useState<string>();
    const [retried, setRetried] = useState<string>();
    // Snowgate sometimes responds with an empty JPEG during a refresh. Retry
    // once, only if this exact preview stays open.
    const retrying = provider === 'snowgate' && failed === image && retried !== image;
    useEffect(() => {
        if (!retrying) return;
        const timer = window.setTimeout(() => setRetried(image), 1500);
        return () => window.clearTimeout(timer);
    }, [retrying, image]);
    const src = retried === image ? image + '&retry=1' : image;
    const credit = provider === 'wsdot' ? 'Camera image provided by WSDOT'
        : provider === 'fintraffic' ? 'Fintraffic / digitraffic.fi · CC BY 4.0 · Translated labels'
        : entry.credit ?? drivingProviderNames[provider];
    if (retrying) return <p role="status">Retrying camera image…</p>;
    if (failed === src) return <p role="status">Camera image unavailable.</p>;
    return <figure className="ski-driving-snapshot">
        <img src={showMedia ? src : undefined} alt={entry.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
        <figcaption className="ski-driving-note">{credit} · {entry.imageUpdatedAt
            ? <DrivingTime value={entry.imageUpdatedAt} zone={drivingProviderZones[provider]} />
            : provider === '511pa' ? 'Capture time unverified. Camera clocks can be inaccurate.'
            : 'Check the timestamp on the image.'}</figcaption>
    </figure>;
}

export function DrivingCameraDetails({ camera, now, expanded = false }: CameraProps & { expanded?: boolean }) {
    const { entry, provider } = camera;
    const [shown, setShown] = useState(expanded);
    const id = useId();
    const image = drivingCameraImage(camera, now);
    return <div className="ski-driving-camera">
        {(entry.view || !entry.name.startsWith(entry.road + ' ')) && <p>{entry.road}
            {entry.view && ` · ${cameraViewLabel(entry.view)}`}</p>}
        {entry.imageUpdatedAt && !(image && shown) && <p className="ski-driving-note">Image updated <DrivingTime value={entry.imageUpdatedAt} zone={drivingProviderZones[provider]} /></p>}
        <div className="ski-driving-actions">
            <DrivingLink href={entry.source}>View on {drivingProviderNames[provider]}</DrivingLink>
            {provider === 'fintraffic' && <DrivingLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</DrivingLink>}
            {image && <button type="button" className="ski-control" aria-expanded={shown} aria-controls={id}
                onClick={() => setShown(!shown)}>{shown ? 'Hide image' : 'Show image'}</button>}
        </div>
        {image && <div id={id} hidden={!shown}>
            {shown && <DrivingSnapshot camera={camera} image={image} />}
        </div>}
    </div>;
}

function directionsUrl([lon, lat]: DrivingPoint) {
    return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: `${lat},${lon}`, travelmode: 'driving' })}`;
}

export function DrivingArrivalDetails({ arrival, visitor }: { arrival: DrivingArrival; visitor?: ResortAccess }) {
    const lot = visitor?.parking?.find(lot => lot.name === arrival.parkingRecord);
    const shuttle = visitor?.shuttle;
    return <div className="ski-driving-arrival">
        {lot?.policy && <p>{lot.policy} <DrivingLink href={lot.policySource ?? lot.source}>Parking terms</DrivingLink></p>}
        {lot?.rates && <ul>{lot.rates.map(rate => <li key={`${rate.appliesTo}-${rate.amount}-${rate.currency}`}>
            {rate.appliesTo} · {rate.kind === 'minimum' ? 'From ' : rate.kind === 'maximum' ? 'Up to ' : ''}
            {new Intl.NumberFormat(undefined, { style: 'currency', currency: rate.currency }).format(rate.amount)}
        </li>)}</ul>}
        {shuttle && <p>{shuttle.description} <DrivingLink href={shuttle.source}>Shuttle information</DrivingLink></p>}
        {arrival.notes?.map(note => <p key={note.label}>{note.description} <DrivingLink href={note.source}>{note.label}</DrivingLink></p>)}
        <div className="ski-driving-actions">
            <DrivingLink href={directionsUrl(arrival.point)}>Get directions</DrivingLink>
            <DrivingLink href={arrival.source}>Official parking information</DrivingLink>
        </div>
    </div>;
}

export function DrivingFeatureDetails({ feature, now }: { feature: DrivingFeature; now: number }) {
    const visitor = useResortAccess(feature.kind === 'parking' ? feature.arrival.areaId : undefined);
    switch (feature.kind) {
        case 'camera': return <DrivingCameraDetails key={feature.id} camera={feature.camera} now={now} expanded />;
        case 'parking': return <DrivingArrivalDetails arrival={feature.arrival} visitor={visitor} />;
        case 'report': return <DrivingReport report={feature.report} />;
        case 'pass': return <>
            <p>{feature.pass.road} · <DrivingLink href={feature.pass.source}>Crossing source</DrivingLink></p>
            {feature.reports.length ? feature.reports.map(report => <DrivingReport key={report.entry.id} report={report} />)
                : <p className="ski-driving-note">Pass conditions unknown.</p>}
        </>;
    }
}
