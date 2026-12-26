import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import bigSky from '../../projects/ski-status/data/resort-places/big-sky-resort.json';
import deerValley from '../../projects/ski-status/data/resort-places/deer-valley-resort.json';
import grandvalira from '../../projects/ski-status/data/resort-places/grandvalira.json';
import kvitfjell from '../../projects/ski-status/data/resort-places/kvitfjell.json';
import scottsCobble from '../../projects/ski-status/data/resort-places/scotts-cobble-nordic-center.json';
import snowstar from '../../projects/ski-status/data/resort-places/snowstar.json';
import { fitMountainOutline } from '../features/ski-status/mountainView';
import { placesSchema, type Places } from '../features/ski-status/resortPlaces';
import { skiMapMaxZoom } from '../features/ski-status/skiMapArea';
import { SkiPlaceDetails, SkiPlacePins } from '../features/ski-status/SkiResortPlaces';
import type { Map as MapLibreMap } from '../maps/maplibre';

function target(data: Places, name: string) {
    const place = data.places.find(p => p.name === name);
    if (!place) throw new Error('Missing fixture ' + name);
    return { place, name };
}

function details(area: string, raw: unknown, name: string) {
    const data = placesSchema.parse(raw);
    const map = {
        style: {}, addSource: vi.fn(), addLayer: vi.fn(), getLayer: () => true, getSource: () => true,
        removeSource: vi.fn(), removeLayer: vi.fn(),
    };
    const props = { area, data, target: target(data, name), mapRef: { current: map as unknown as MapLibreMap },
        onClear: vi.fn(), onLocate: vi.fn() };
    const view = render(<SkiPlaceDetails {...props} />);
    return { ...view, props, map };
}

describe('parking on the resort map', () => {
    it('fits small lots at a base without a trail network and keeps the map orientation', () => {
        const { place } = target(placesSchema.parse(snowstar), 'Main parking');
        const camera = fitMountainOutline(place.outline!, 1024, 768, 47);
        expect(camera.zoom).toBe(skiMapMaxZoom);
        expect(camera).not.toHaveProperty('bearing');
        expect(camera).not.toHaveProperty('pitch');
        const [lon, lat] = camera.center;
        expect(lon).toBeCloseTo(place.point[0], 2);
        expect(lat).toBeCloseTo(place.point[1], 2);
    });

    it('renders all three excluded islands and removes layers before the source when switching lots', () => {
        const { props, rerender, unmount, map } = details('deer-valley-resort', deerValley, 'Deer Valley East Village parking');
        const { place } = props.target;
        expect(screen.getByRole('heading', { name: place.name })).toHaveFocus();
        expect(place.parkingHoles).toHaveLength(3);
        expect(map.addSource).toHaveBeenCalledWith('ski-place-lot', { type: 'geojson', data: {
            type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [place.outline, ...place.parkingHoles!] },
        } });
        const next = target(props.data, 'Jordanelle gondola parking');
        rerender(<SkiPlaceDetails {...props} target={next} />);
        expect(map.removeLayer.mock.calls).toEqual([['ski-place-lot-edge'], ['ski-place-lot']]);
        expect(map.removeLayer.mock.invocationCallOrder[1]).toBeLessThan(map.removeSource.mock.invocationCallOrder[0]);
        expect(map.removeSource.mock.invocationCallOrder[0]).toBeLessThan(map.addSource.mock.invocationCallOrder[1]);
        fireEvent.click(screen.getByRole('button', { name: 'Close place' }));
        expect(props.onClear).toHaveBeenCalledOnce();
        unmount();
        expect(map.removeSource).toHaveBeenCalledTimes(2);
    });

    it('links the garage and road junction in both directions without drawing a driveway', () => {
        const { props, rerender, map } = details('grandvalira', grandvalira, 'Avet parking');
        const approach = target(props.data, 'Avet P5 parking approach');
        expect(screen.getByRole('link', { name: /Winter access/ })).toHaveAttribute('href', props.target.place.parkingAccess!.source);
        fireEvent.click(screen.getByRole('button', { name: 'Show ' + approach.name }));
        expect(props.onLocate).toHaveBeenCalledWith(approach);
        rerender(<SkiPlaceDetails {...props} target={approach} />);
        expect(screen.getByRole('heading', { name: approach.name })).toHaveFocus();
        fireEvent.click(screen.getByRole('button', { name: 'Show Avet parking' }));
        expect(props.onLocate).toHaveBeenLastCalledWith(props.target);
        expect(map.addSource).not.toHaveBeenCalled();
    });

    it('offers a day lot at another base without sending visitors back to a restricted site', () => {
        const { props, rerender } = details('big-sky-resort', bigSky, 'Moonlight Lodge');
        const lot = target(props.data, 'Madison Base Lot');
        fireEvent.click(screen.getByRole('button', { name: 'Show Madison Base Lot' }));
        expect(props.onLocate).toHaveBeenCalledWith(lot);
        rerender(<SkiPlaceDetails {...props} target={lot} />);
        expect(screen.queryByRole('button', { name: 'Show Moonlight Lodge' })).toBeNull();
    });

    it('offers the topographic map and the supporting aerial for a partial section', () => {
        details('kvitfjell', kvitfjell, 'Vestsiden Skitorget parking');
        expect(screen.getByRole('link', { name: /Map · Kartverket/ })).toHaveAttribute('href', expect.stringContaining('wms.geonorge.no'));
        expect(screen.getByRole('link', { name: /Aerial · Esri World Imagery/ })).toHaveAttribute('href', expect.stringContaining('arcgis.com'));
    });

    it('shows the latest winter evidence and retains the previous position source', () => {
        const { props } = details('scotts-cobble-nordic-center', scottsCobble, 'Main lodge parking');
        const { aerial, positionCheck } = props.target.place;
        expect(screen.getByRole('region')).toHaveTextContent('Checked ' + aerial!.checkedOn);
        expect(screen.getByText(aerial!.observation!)).toBeVisible();
        expect(screen.queryByText(positionCheck!.note)).toBeNull();
        expect(screen.getByRole('link', { name: /Position source/ })).toHaveAttribute('href', positionCheck!.source);
    });

    it('keeps the selected parking marker operable over its outline', () => {
        const selected = target(placesSchema.parse(snowstar), 'Main parking');
        const onChoose = vi.fn();
        render(<SkiPlacePins markers={[{ place: selected.place, x: 80, y: 110 }]}
            overlay={{ sites: [selected.place], selected, onChoose }} />);
        const button = screen.getByRole('button', { name: selected.name, pressed: true });
        expect(button).toHaveAttribute('data-outline');
        fireEvent.click(button);
        expect(onChoose).toHaveBeenCalledWith(selected, button);
    });
});
