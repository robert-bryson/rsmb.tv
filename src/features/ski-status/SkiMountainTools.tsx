import { useEffect, useMemo, type ReactNode, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import type { SkiUnits } from './browse';
import { landmarkTitle, mountainTargets, type MountainLine, type MountainTarget, type MountainView } from './mountainView';
import { placeGroups, type PlaceTarget, type ResortPlace } from './resortPlaces';
import type { CameraPin } from './resortCameraMap';
import { SkiIconButton } from './SkiIcon';

interface Props {
    view: MountainView;
    units: SkiUnits;
    network: boolean;
    peaks: boolean;
    photoLabel: string;
    photoActive: boolean;
    onPhoto: () => void;
    cameras?: CameraPin[];
    places?: ResortPlace[];
    onLocate: (target: MountainTarget | CameraPin | PlaceTarget, opener: HTMLSelectElement) => void;
    children: ReactNode;
}

export function SkiMountainTools({ view, units, network, peaks, photoLabel, photoActive, onPhoto, cameras, places, onLocate, children }: Props) {
    const groups = useMemo(() => mountainTargets(view, peaks, network), [view, peaks, network]);
    const sites = useMemo(() => placeGroups(places ?? []), [places]);
    const feeds = cameras?.filter(pin => pin.media);
    return <div className="ski-mountain-tools">
        {children}
        <div className="ski-mountain-explore">
            <SkiIconButton icon="photo" label={photoLabel} showLabel aria-pressed={photoActive}
                hint={photoActive ? 'Return to terrain' : 'Show ' + photoLabel.toLowerCase()} onClick={onPhoto} />
            <select aria-label="Go to a mountain feature" className="ski-input" value="" onChange={event => {
                const [group, index, item] = event.target.value.split('-');
                if (group === 'place') return onLocate(sites[Number(index)].items[Number(item)], event.currentTarget);
                const target = group === 'camera' ? feeds?.find(pin => pin.index === Number(index)) : groups[Number(group)]?.items[Number(index)];
                if (target) onLocate(target, event.currentTarget);
            }}>
                <option value="" disabled>Go to…</option>
                {sites.map(({ kind, items }, group) => <optgroup key={kind} label={kind}>
                    {items.map((target, index) => <option key={index} value={'place-' + group + '-' + index}>
                        {target.name}{target.name !== target.place.name ? ' · ' + target.place.name : ''}
                    </option>)}
                </optgroup>)}
                {!!feeds?.length && <optgroup label="Cameras">
                    {feeds.map(pin => <option key={pin.index} value={'camera-' + pin.index}>
                        {pin.name}{pin.areaOnly ? ' · Approximate area' : ''}
                    </option>)}
                </optgroup>}
                {groups.map(({ name, items }, group) => items.length > 0 && <optgroup key={name} label={name}>
                    {items.map((item, index) => <option key={index} value={group + '-' + index}>
                        {'landmark' in item ? landmarkTitle(item.landmark, units) + ' · ' : ''}{item.name}
                    </option>)}
                </optgroup>)}
            </select>
        </div>
    </div>;
}

export function SkiMountainHighlight({ mapRef, line }: {
    mapRef: RefObject<MapLibreMap | null>; line: Pick<MountainLine, 'name' | 'paths'>;
}) {
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const id = 'ski-highlighted-line';
        map.addSource(id, { type: 'geojson', data: {
            type: 'Feature', properties: { name: line.name },
            geometry: { type: 'MultiLineString', coordinates: line.paths },
        } });
        // Leave the difficulty, closures and lift dashes visible in the middle.
        map.addLayer({ id, type: 'line', source: id, layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#f9d086', 'line-gap-width': 6, 'line-width': 2.5, 'line-opacity': 0.9 } });
        return () => {
            if (!map.style) return;
            if (map.getLayer(id)) map.removeLayer(id);
            if (map.getSource(id)) map.removeSource(id);
        };
    }, [mapRef, line]);
    return null;
}
