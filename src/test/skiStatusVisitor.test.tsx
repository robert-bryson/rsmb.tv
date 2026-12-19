import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { skiArchiveAssetUrl, type SkiArchiveTrailMap } from '../../shared/skiArchive';
import { skiAreas } from '../features/ski-status/catalog';
import { SkiPassIcon } from '../features/ski-status/SkiPassIcon';
import { SkiResortLinks } from '../features/ski-status/SkiResortLinks';
import SkiVisitorInformation from '../features/ski-status/SkiVisitorInformation';

function expand(label: string) {
    fireEvent.click(screen.getByText(label, { exact: true }));
}

const resort = (id: string) => skiAreas.find(area => area.id === id)!;

describe('ski-status visitor information', () => {
    it('shows sourced maps, local prices, directions and plain webcam links', () => {
        render(<SkiVisitorInformation area={resort('banff-sunshine')} />);
        expect(screen.getByRole('region', { name: 'Visitor information' })).toHaveTextContent('2026/27 season');
        expand('Trail maps');
        expect(screen.getByRole('link', { name: 'Goat’s Eye Mountain and the ski-out' })).toHaveAttribute('href', expect.stringMatching(/\.pdf$/));
        expand('Lift tickets');
        expect(screen.getByText('CA$49', { selector: 'dd', exact: true })).toBeVisible();
        expect(screen.getByRole('link', { name: 'Ticket prices and terms' })).toHaveAttribute('href', expect.stringContaining('/mountain-report/'));
        expand('Bases and parking');
        expect(screen.getByRole('link', { name: 'Sunshine Gondola base' })).toHaveAttribute('href', expect.stringContaining('51.114965%2C-115.763609'));
        expect(within(screen.getByRole('region', { name: 'Parking' })).getByText('Free', { exact: true })).toBeVisible();
        expand('Webcams');
        expect(screen.getByRole('link', { name: 'Aurora Cam' })).toHaveAttribute('href', 'https://cameras.skibanff.com/dynamic/10m');
    });

    it.each([
        ['haymaker-nordic-center', 'Haymaker-Nordic-Center', 'haymaker-nordic-center-73178'],
        ['steamboat-ski-touring-center', 'Steamboat-Ski-Touring-Center', 'steamboat-ski-touring'],
    ])('links to the correct Nordic maps for %s without an archive', (id, center, region) => {
        render(<SkiVisitorInformation area={resort(id)} />);
        expand('Trail maps');
        expect(screen.getByRole('link', { name: /on Nordic Pulse/ }))
            .toHaveAttribute('href', `https://nordic-pulse.com/ski-areas/US/CO/${center}`);
        expect(screen.getByRole('link', { name: /on Trailforks/ }))
            .toHaveAttribute('href', `https://www.trailforks.com/region/${region}/`);
    });

    it('identifies the Wiegele study maps as historical examples', () => {
        render(<SkiVisitorInformation area={resort('mike-wiegele-heli')} />);
        expand('Trail maps');
        expect(screen.getByRole('link', { name: 'Historical maps of guided ski runs' }))
            .toHaveAttribute('href', expect.stringContaining('ISSW16_O5.03.pdf#page=5'));
        expect(screen.getByText(/Do not use these maps for navigation/)).toBeVisible();
    });

    it('identifies the Snowstar ski diagram as historical for the tubing-only season', () => {
        render(<SkiVisitorInformation area={resort('snowstar')} />);
        expand('Trail maps');
        expect(screen.getByRole('link', { name: 'Historical ski runs and lifts' })).toBeVisible();
        expect(screen.getByText(/ski runs and lifts on this map are closed/)).toBeVisible();
    });

    it('combines an archived copy with its published map and keeps an older edition accessible', () => {
        const source = 'https://img1.wsimg.com/blobby/go/d9686d90-24b3-48b8-a200-b81ae5e14909/BigMooseMap_web%20(1).pdf';
        const archived: SkiArchiveTrailMap = {
            areaId: 'big-moose', kind: 'trail map', source, edition: 'undated', coverage: 'The main mountain',
            relativePath: 'trail-maps/big-moose/undated/Big Moose.pdf', checkedOn: '2026-11-21', sha256: 'a'.repeat(64), byteCount: 100,
        };
        const older = { ...archived, edition: '2024/25', coverage: 'Earlier trail map', relativePath: 'trail-maps/big-moose/2024-25/Big Moose.png' };
        render(<SkiVisitorInformation area={resort('big-moose')} archivedMaps={[archived, older]} />);
        expand('Trail maps');
        const current = screen.getByRole('link', { name: 'Lower lift-served mountain and labeled upper-mountain routes' });
        expect(current).toHaveAttribute('href', skiArchiveAssetUrl(archived));
        expect(screen.getByRole('link', { name: 'Earlier trail map' })).toHaveAttribute('href', skiArchiveAssetUrl(older));
        expect(screen.getByText('Image · 2024/25 edition · NAS copy')).toBeVisible();
    });

    it('distinguishes a lodge marker from the winter access point', () => {
        const area = resort('bolton-valley-resort');
        render(<SkiVisitorInformation area={area} />);
        expand('Bases and parking');
        const point = screen.getByRole('region', { name: 'Resort map point' });
        expect(within(point).getByRole('link', { name: 'Map point source' })).toHaveAttribute('href', area.location.lodge!.source);
        const access = screen.getByRole('region', { name: 'Winter access point' });
        expect(within(access).getByRole('link', { name: 'Main Base Lodge, Vista Quad base' })).toBeVisible();
    });

    it('labels approximate building locations and links to their mapped footprint', () => {
        const area = resort('castle-mountain-resort');
        render(<SkiVisitorInformation area={area} />);
        expand('Bases and parking');
        const point = screen.getByRole('region', { name: 'Resort map point' });
        expect(point).toHaveTextContent('Approximate building location');
        expect(point).toHaveTextContent('Checked Dec 17, 2026');
        expect(within(point).getByRole('link', { name: 'Map point source' })).toHaveAttribute('href', area.location.lodge!.source);
    });

    it('shows the source and review date even when there is no seasonal visitor record', () => {
        render(<SkiVisitorInformation area={resort('gore-mountain-nordic-center')} />);
        expand('Bases and parking');
        const point = screen.getByRole('region', { name: 'Resort map point' });
        expect(point).toHaveTextContent('Checked Dec 17, 2026');
        expect(within(point).getByRole('link', { name: 'Joe Minder Lodge' }))
            .toHaveAttribute('href', expect.stringContaining('43.694538%2C-73.990907'));
        expect(within(point).getByRole('link', { name: 'Map point source' }))
            .toHaveAttribute('href', 'https://www.openstreetmap.org/way/815765733');
    });

    it('links once to a shared marker, entrance and lodge without losing the access information', () => {
        render(<SkiVisitorInformation area={resort('catamount-outdoor-family-center')} />);
        expand('Bases and parking');
        const links = screen.getAllByRole('link').map(link => link.getAttribute('href'));
        expect(links.filter(href => href?.includes('44.4480027%2C-73.0487347'))).toHaveLength(1);
        expect(links.filter(href => href === 'https://www.openstreetmap.org/node/408489913')).toHaveLength(1);
        expect(screen.getByRole('region', { name: 'Resort map point' })).toHaveTextContent(/winter access point/i);
        expect(screen.queryByRole('region', { name: 'Winter access point' })).toBeNull();
        expect(links).toContain('https://catamountoutdoor.org/contact/');
    });

    it('keeps separate entrances and secondary lodges accessible without repeating the marker source', () => {
        render(<SkiVisitorInformation area={resort('spirit-mountain')} />);
        expand('Bases and parking');
        const entrance = within(screen.getByRole('region', { name: 'Winter access point' }));
        expect(entrance.getByRole('link', { name: 'Skyline Chalet' })).toHaveAttribute('href', expect.stringContaining('46.717956%2C-92.21673'));
        const lodges = within(screen.getByRole('region', { name: 'Base lodges' }));
        expect(lodges.getByRole('link', { name: 'View lodge on map' })).toHaveAttribute('href', expect.stringContaining('46.715556%2C-92.20572'));
        expect(lodges.getByRole('link', { name: 'Mapped location' })).toHaveAttribute('href', 'https://www.openstreetmap.org/way/1150220697');
        expect(screen.getAllByRole('link').filter(link => link.getAttribute('href') === 'https://www.openstreetmap.org/way/146915066')).toHaveLength(1);
    });

    it('shows a winter entrance as the map point when the lodge is unknown', () => {
        render(<SkiVisitorInformation area={resort('silverton-mountain')} />);
        expand('Bases and parking');
        expect(screen.getByRole('region', { name: 'Resort map point' })).toHaveTextContent('Silverton Mountain base tent');
        expect(screen.queryByRole('region', { name: 'Winter access point' })).toBeNull();
    });

    it('provides a usable icon and link when the runtime images fail', () => {
        const area = skiAreas.find(({ id }) => id === 'banff-sunshine')!;
        const { container } = render(<><SkiPassIcon family="ikon" /><SkiResortLinks area={area} /></>);
        const map = screen.getByRole('link', { name: /Google Maps/ });
        const wiki = screen.getByRole('link', { name: 'Wikipedia' });
        const images = [...container.querySelectorAll('img')];
        expect(images).toHaveLength(3);
        for (const image of images) fireEvent.error(image);
        expect(screen.getByText('IK')).toBeVisible();
        expect(map.querySelector('svg')).toBeInTheDocument();
        expect(wiki.querySelector('svg')).toBeInTheDocument();
        expect(map).toHaveAttribute('href', expect.stringContaining('google'));
    });
});
