import { drivingProviderNames, type DrivingProvider } from '../../../shared/skiDriving';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog';

export function AgencyRoadLink({ provider }: { provider: DrivingProvider }) {
    return <a href={drivingProviderSources[provider]} target="_blank" rel="noreferrer">
        {drivingProviderNames[provider]} road information
    </a>;
}

// Keep the agency link independent of the lazy driving panel and its catalog.
export function SkiDrivingNotice({ provider, failed }: { provider?: DrivingProvider; failed: boolean }) {
    return <>
        <p role="status" className="ski-driving-note">
            {failed ? 'Driving information unavailable.' : 'Loading driving information…'}
        </p>
        {provider && <p className="ski-driving-note"><AgencyRoadLink provider={provider} /></p>}
    </>;
}
