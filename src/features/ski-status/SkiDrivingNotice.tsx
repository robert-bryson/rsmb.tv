import type { ReactNode } from 'react';
import { drivingProviderNames, type DrivingProvider } from '../../../shared/skiDriving';
import { drivingProviderSources, type DrivingApproach } from '../../../shared/skiDrivingCatalog';

export function DrivingLink({ href, children }: { href: string; children: ReactNode }) {
    return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function AgencyRoadLink({ provider }: { provider: DrivingProvider }) {
    return <DrivingLink href={drivingProviderSources[provider]}>{drivingProviderNames[provider]} road information</DrivingLink>;
}

type RoadSources = { provider?: DrivingProvider; approach?: DrivingApproach };

export function ApproachRoadLinks({ provider, approach }: RoadSources) {
    const urls = [...new Set(approach?.statusUrls)].filter(url => !provider || url !== drivingProviderSources[provider]);
    if (!urls.length) return null;
    return <div className="ski-driving-actions">
        {urls.map((url, index) => <DrivingLink key={url} href={url}>Official road source{urls.length > 1 ? ` ${index + 1}` : ''}</DrivingLink>)}
    </div>;
}

// The route catalog and the driving panel load independently. Use whichever links are available.
export function SkiDrivingNotice({ provider, approach, failed }: RoadSources & { failed: boolean }) {
    return <>
        <p role="status" className="ski-driving-note">
            {failed ? 'Driving information unavailable.' : 'Loading driving information…'}
        </p>
        {provider && <p className="ski-driving-note"><AgencyRoadLink provider={provider} /></p>}
        <ApproachRoadLinks provider={provider} approach={approach} />
    </>;
}
