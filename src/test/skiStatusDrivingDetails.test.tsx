import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import catalog from 'virtual:ski-driving-data';
import type { DrivingProvider } from '../../shared/skiDriving';
import { skiAreas } from '../features/ski-status/catalog';
import type { DrivingFeed } from '../features/ski-status/driving-feed';
import { DrivingCameraDetails, DrivingReport, DrivingSnapshot } from '../features/ski-status/SkiDrivingContent';
import SkiDrivingDetails from '../features/ski-status/SkiDrivingDetails';
import { SkiDrivingMapCard } from '../features/ski-status/SkiDrivingMapCard';
import type { SkiDriving } from '../features/ski-status/useSkiDriving';

const checkedAt = '2026-11-22T12:00:00.000Z';
const now = Date.parse(checkedAt) + 60_000;
const camera = {
    id: '519', name: 'Whistler Village Gate', road: 'BC 99', view: 'north', point: [-122.959218, 50.116028] as [number, number],
    source: 'https://www.drivebc.ca/cameras/519', image: 'https://www.drivebc.ca/images/519.jpg?t=42',
    imageUpdatedAt: checkedAt, credit: 'DriveBC, Province of British Columbia',
};

function feed(provider: DrivingProvider): DrivingFeed {
    return { providers: { [provider]: {
        reports: { file: 'reports.json', data: { version: 1, provider, checkedAt, entries: [] } },
        reportsReady: true,
        camerasReady: false,
    } } };
}

const data: SkiDriving = { catalog, now, catalogFailed: false, feedStatus: 'available', feed: feed('drivebc') };
const whistler = skiAreas.find(area => area.id === 'whistler-blackcomb')!;
const stevens = skiAreas.find(area => area.id === 'stevens-pass')!;
const zao = skiAreas.find(area => area.id === 'zao-onsen-ski-resort')!;

describe('driving access details', () => {
    it('keeps directions and official parking links usable if the optional visitor directory fails', async () => {
        const offline = vi.fn(() => { throw new Error('Offline'); });
        vi.doMock('../features/ski-status/resortAccessData', offline);
        try {
            const arrival = catalog.arrivals['summit-east'];
            const feature = { id: 'summit-east', kind: 'parking' as const, label: arrival.name, point: arrival.point, arrival };
            render(<SkiDrivingMapCard feature={feature} features={[feature]} now={now} onSelect={vi.fn()} onClose={vi.fn()} />);
            await vi.dynamicImportSettled();
            expect(offline).toHaveBeenCalledOnce();
            expect(screen.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', expect.stringContaining('destination='));
            expect(screen.getByRole('link', { name: 'Official parking information' })).toHaveAttribute('href', arrival.source);
            expect(screen.queryByRole('link', { name: 'Parking terms' })).toBeNull();
        } finally {
            vi.doUnmock('../features/ski-status/resortAccessData');
        }
    });

    it('retries an empty snow gate snapshot once and cancels a pending retry when the image changes', () => {
        vi.useFakeTimers();
        try {
            const entry = { id: 'braemar', name: 'Braemar', road: 'A93', point: [-3.393437, 57.001774] as [number, number],
                source: 'https://www.snowgatecameras.co.uk/', image: 'https://www.snowgatecameras.co.uk/braemar/image.jpg' };
            const gate = { entry, available: true, provider: 'snowgate' as const };
            const next = entry.image + '?t=43';
            const { rerender } = render(<DrivingSnapshot camera={gate} image={entry.image + '?t=42'} />);
            fireEvent.error(screen.getByRole('img'));
            expect(screen.getByText('Retrying camera image…')).toBeVisible();
            rerender(<DrivingSnapshot camera={gate} image={next} />);
            act(() => { vi.advanceTimersByTime(2000); });
            expect(screen.getByRole('img')).toHaveAttribute('src', next);
            fireEvent.error(screen.getByRole('img'));
            act(() => { vi.advanceTimersByTime(2000); });
            expect(screen.getByRole('img')).toHaveAttribute('src', next + '&retry=1');
            fireEvent.error(screen.getByRole('img'));
            act(() => { vi.advanceTimersByTime(5000); });
            expect(screen.getByText('Camera image unavailable.')).toBeVisible();
            expect(screen.queryByRole('img')).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows the recorded arrival when there is no verified connector', () => {
        const approach = { ...catalog.approaches[whistler.id][0], arrivalId: undefined, to: 'Recorded base entrance' };
        const routes = { ...catalog, approaches: { ...catalog.approaches, [whistler.id]: [approach] } };
        render(<SkiDrivingDetails area={whistler} data={{ ...data, catalog: routes }} units="metric" onApproach={vi.fn()} onFit={vi.fn()} />);
        expect(screen.getByText('Recorded base entrance', { exact: false })).toBeVisible();
        expect(screen.getByText('The final connector needs a verified entrance.')).toBeVisible();
    });

    it('uses the winter entrance for nearby reports and cameras when a route has no mapped arrival', () => {
        const approach = { ...catalog.approaches[whistler.id][0], arrivalId: undefined, segments: undefined, roads: [camera.road] };
        const routes = { ...catalog, approaches: { [whistler.id]: [approach] } };
        const [lon, lat] = whistler.location.base!.coordinates;
        // The report is 30 km from the entrance and 40 km from the lodge. The nearby limit is 35 km.
        const point: [number, number] = [lon, lat - 0.27];
        const lodge = { ...whistler.location.lodge!, coordinates: [lon, lat + 0.09] as [number, number] };
        const area = { ...whistler, location: { ...whistler.location, lodge } };
        const snapshot = { version: 1, provider: 'drivebc', checkedAt } as const;
        const bulletin = { id: '1', title: 'Road work', road: camera.road, kind: 'delay' as const, source: camera.source, point };
        const feed: DrivingFeed = { providers: { drivebc: {
            reportsReady: true, camerasReady: true,
            reports: { file: 'reports.json', data: { ...snapshot, entries: [bulletin] } },
            cameras: { file: 'cameras.json', data: { ...snapshot, entries: [{ ...camera, point }] } },
        } } };
        render(<SkiDrivingDetails area={area} data={{ ...data, catalog: routes, feed }} units="metric" onApproach={vi.fn()} onFit={vi.fn()} />);
        fireEvent.click(screen.getByText('Nearby reports (1)'));
        expect(screen.getByText(bulletin.title)).toBeVisible();
        fireEvent.click(screen.getByText('Road cameras (1)'));
        expect(screen.getByText(camera.name)).toBeVisible();
    });

    it('keeps the absence of matching reports scoped to the reviewed route and checks the entered origin', () => {
        const onFit = vi.fn();
        const onApproach = vi.fn();
        render(<SkiDrivingDetails area={whistler} data={data} units="metric" approachId="whistler-village-northbound"
            onApproach={onApproach} onFit={onFit} />);
        expect(screen.getByText('No matching reports for the mapped section and direction.')).toBeVisible();
        expect(screen.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', expect.stringContaining('destination='));
        fireEvent.click(screen.getByRole('button', { name: 'Show approach on map' }));
        expect(onFit).toHaveBeenCalledWith(expect.objectContaining({ id: 'whistler-village-northbound' }));
        fireEvent.change(screen.getByLabelText('Arrival'), { target: { value: 'whistler-creekside' } });
        expect(onApproach).toHaveBeenCalledWith('whistler-creekside-northbound');

        fireEvent.click(screen.getByText('Straight-line distance'));
        const origin = screen.getByLabelText('Origin latitude, longitude');
        fireEvent.change(origin, { target: { value: '0x32, -122.95' } });
        expect(screen.getByText('Enter latitude and longitude in decimal degrees.')).toBeVisible();
        fireEvent.change(origin, { target: { value: '50.12, -122.95' } });
        expect(screen.getByText(/km from the origin to this entrance/)).toBeVisible();
    });

    it('directs Washington users to WSDOT for current closures', () => {
        render(<SkiDrivingDetails area={stevens} units="imperial" data={{ ...data, feed: feed('wsdot') }}
            approachId="stevens-pass-eastbound" onApproach={vi.fn()} onFit={vi.fn()} />);
        const reports = screen.getByRole('region', { name: 'Road reports' });
        expect(within(reports).getByText('Check WSDOT for current closures and restrictions.')).toBeVisible();
        expect(within(reports).getByText('Last successful check', { exact: false })).toBeVisible();
        expect(within(reports).queryByText(/No matching reports/)).toBeNull();
    });

    it('keeps the report status live region when a current feed becomes stale and fails', () => {
        const props = { area: whistler, units: 'imperial', approachId: 'whistler-village-northbound',
            onApproach: vi.fn(), onFit: vi.fn() } as const;
        const { rerender } = render(<SkiDrivingDetails {...props} data={data} />);
        const reports = within(screen.getByRole('region', { name: 'Road reports' }));
        const status = reports.getByRole('status');
        expect(status).toHaveTextContent('No matching reports for the mapped section and direction.');

        rerender(<SkiDrivingDetails {...props} data={{ ...data, now: now + 15 * 60_000 }} />);
        expect(reports.getByRole('status')).toBe(status);
        expect(status).toHaveTextContent('Live road reports are out of date.');

        rerender(<SkiDrivingDetails {...props} data={{ ...data, feedStatus: 'unavailable' }} />);
        expect(reports.getByRole('status')).toBe(status);
        expect(status).toHaveTextContent('Live road reports unavailable.');
        expect(reports.queryByText(/No matching reports/)).not.toBeInTheDocument();
        expect(reports.getByRole('link', { name: 'DriveBC road information' })).toHaveAttribute('href', 'https://www.drivebc.ca/');
    });

    it('shows the agency link when the driving catalog fails to load', () => {
        render(<SkiDrivingDetails area={whistler} data={{ ...data, catalog: undefined, catalogFailed: true }}
            units="imperial" onApproach={vi.fn()} onFit={vi.fn()} />);
        expect(screen.getByRole('status')).toHaveTextContent('Driving information unavailable.');
        expect(screen.getByRole('link', { name: 'DriveBC road information' })).toHaveAttribute('href', 'https://www.drivebc.ca/');
    });

    it('shows the agency link when the catalog has no approach for a supported area', () => {
        render(<SkiDrivingDetails area={whistler} data={{ ...data, catalog: { ...catalog, approaches: {} } }}
            units="imperial" onApproach={vi.fn()} onFit={vi.fn()} />);
        expect(screen.getByText('Approach records unavailable.')).toBeVisible();
        expect(screen.getByRole('link', { name: 'DriveBC road information' })).toHaveAttribute('href', 'https://www.drivebc.ca/');
    });

    it('labels nearby cameras separately when an approach has no matching lens or is missing', () => {
        const area = skiAreas.find(a => a.id === 'asessippi-ski-area-resort')!;
        const entry = {
            id: '32-32', name: 'Russell West', road: 'Hwy 16', point: [-101.452824, 50.768306] as [number, number],
            source: 'https://www.manitoba511.ca/list/cameras', image: 'https://www.manitoba511.ca/map/Cctv/32',
        };
        const feed: DrivingFeed = { providers: { manitoba511: {
            reportsReady: false, camerasReady: true,
            cameras: { file: 'cameras.json', data: { version: 1, provider: 'manitoba511', checkedAt, entries: [entry] } },
        } } };
        const props = { area, units: 'metric' as const, onApproach: vi.fn(), onFit: vi.fn() };
        const { rerender } = render(<SkiDrivingDetails {...props} data={{ ...data, feed }} />);
        expect(screen.queryByText('Road cameras (1)')).toBeNull();
        fireEvent.click(screen.getByText('Nearby cameras on other roads (1)'));
        expect(screen.getByText('Russell West')).toBeVisible();
        expect(screen.queryByRole('img')).toBeNull();
        rerender(<SkiDrivingDetails {...props} data={{ ...data, feed, catalog: { ...catalog, approaches: {} } }} />);
        expect(screen.getByText('Nearby road cameras (1)')).toBeVisible();
    });

    it('labels an approach without live reports or an official road link', () => {
        render(<SkiDrivingDetails area={zao} data={data} units="metric" onApproach={vi.fn()} onFit={vi.fn()} />);
        expect(screen.getByText('No live road reports for this approach.')).toBeVisible();
        expect(screen.queryByRole('link', { name: /Official road source/ })).not.toBeInTheDocument();
    });

    it('labels the Caltrans estimate as a planned end while the closure is active', () => {
        render(<DrivingReport report={{ state: 'active', provider: 'caltrans', entry: {
            id: 'test-closure', road: 'I-80', title: 'Mainline work', point: [-120.34, 39.33], kind: 'closure',
            source: 'https://quickmap.dot.ca.gov/', startsAt: checkedAt, endsAt: checkedAt,
        } }} />);
        expect(screen.getByText('Closure', { exact: true })).toBeVisible();
        expect(within(screen.getByText('Planned end')).getByText(/Nov 22/)).toHaveAttribute('datetime', checkedAt);
    });

    it('credits Fintraffic in the preview and keeps the license link in the interactive details', () => {
        const image = 'https://weathercam.digitraffic.fi/C1250903.jpg';
        const entry = { ...camera, id: 'C1250903', source: 'https://liikennetilanne.fintraffic.fi/kartta/?lang=en',
            name: 'Ruka', road: 'Road 5', view: 'Road 8692 to Ruka', point: [29.11913, 66.165673] as [number, number], image };
        const view = { entry, available: true, provider: 'fintraffic' as const };
        const { rerender } = render(<DrivingSnapshot camera={view} image={image} />);
        expect(screen.getByText(/Fintraffic \/ digitraffic.fi · CC BY 4.0/)).toBeVisible();
        expect(screen.queryByRole('link')).toBeNull();
        rerender(<DrivingCameraDetails camera={view} now={now} expanded />);
        expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
        expect(screen.getByRole('img')).toHaveAttribute('src', image + '?t=' + Date.parse(checkedAt));
    });

    it('offers every camera at a shared marker and loads only the chosen view', () => {
        const entry = (id: string, view: string, point = camera.point) => ({
            id, kind: 'camera', label: 'Village Gate', point,
            camera: { provider: 'drivebc', available: true, entry: {
                ...camera, id, view, point, image: `https://www.drivebc.ca/images/${id}.jpg?t=42`,
            } },
        } as const);
        const features = [entry('519', 'north'), entry('520', 'south'), entry('521', 'west', [-123, 50])];
        const props = { features, onSelect: vi.fn(), now, onClose: vi.fn() };
        const { rerender } = render(<SkiDrivingMapCard feature={features[0]} {...props} />);
        expect(screen.getByRole('img')).toHaveAttribute('src', camera.image);
        const choose = screen.getByRole('combobox', { name: 'Camera at this location' });
        expect(within(choose).getAllByRole('option')).toHaveLength(2);
        expect(within(choose).getByRole('option', { name: 'Village Gate · Facing north' })).toBeInTheDocument();
        expect(within(choose).getByRole('option', { name: 'Village Gate · Facing south' })).toBeInTheDocument();
        choose.focus();
        fireEvent.change(choose, { target: { value: '520' } });
        expect(props.onSelect).toHaveBeenCalledWith('520');
        rerender(<SkiDrivingMapCard feature={features[1]} {...props} />);
        expect(choose).toHaveFocus();
        expect(screen.getByRole('img')).toHaveAttribute('src', features[1].camera.entry.image);
        expect(screen.getByText('BC 99 · Facing south')).toBeVisible();
        rerender(<SkiDrivingMapCard feature={features[1]} {...props} features={[...features, entry('522', 'north')]} />);
        expect(within(choose).getByRole('option', { name: 'Village Gate · Facing north · View 1' })).toBeInTheDocument();
        expect(within(choose).getByRole('option', { name: 'Village Gate · Facing north · View 3' })).toBeInTheDocument();
    });

    it('makes an image request only on demand and lets the user retry a failed request', () => {
        const view = { entry: camera, provider: 'drivebc', available: true } as const;
        const { rerender } = render(<DrivingCameraDetails camera={view} now={now} />);
        expect(screen.queryByRole('img')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Show image' }));
        const image = screen.getByRole('img', { name: camera.name });
        expect(image).toHaveAttribute('src', camera.image);
        expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
        fireEvent.error(image);
        expect(screen.getByText('Camera image unavailable.')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Hide image' }));
        fireEvent.click(screen.getByRole('button', { name: 'Show image' }));
        expect(screen.getByRole('img', { name: camera.name })).toBeVisible();

        rerender(<DrivingCameraDetails camera={view} now={now + 60 * 60_000} />);
        expect(screen.queryByRole('img')).toBeNull();
        expect(screen.getByRole('link', { name: 'View on DriveBC' })).toHaveAttribute('href', camera.source);
    });
});
