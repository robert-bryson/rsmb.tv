import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import { placeFile, placeKey, type layoutPlaces, type PlaceOverlay, type Places, type PlaceTarget } from './resortPlaces';
import { SkiIconButton } from './SkiIcon';
import './skiPlaces.css';

const symbols = {
    Lodges: 'M3 11 12 3l9 8M5 10v11h14V10M10 21v-7h4v7',
    Parking: 'M8 21V4h6a5 5 0 0 1 0 10H8',
    Dining: 'M4 3v6q3 4 6 0V3M7 3v18M19 21V3q-5 4-4 11h4',
    Services: 'M5 8h14l1 12H4L5 8Zm4 2V6a3 3 0 0 1 6 0v4',
    Access: 'M3 12 12 3l9 9-9 9-9-9Zm6 2v-3h6m-2-2 2 2-2 2',
    Shelters: 'M2 20 14 3M22 20 10 3M3 20h18M9 20l3-6 3 6',
    Lodging: 'M3 5v15M21 20v-7a3 3 0 0 0-3-3h-6v6M3 16h18M9 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
};

export function SkiPlacePins({ markers, overlay }: { markers: ReturnType<typeof layoutPlaces>; overlay: PlaceOverlay }) {
    return <div role="group" aria-label="Resort places" className="ski-place-pins">
        {markers.map(({ place, x, y }) => <button type="button" key={placeKey(place)} className="ski-place-pin"
            aria-label={place.name} aria-pressed={place === overlay.selected} aria-description={place.kind}
            data-kind={place.kind} data-place-key={placeKey(place)} style={{ left: x, top: y }} onClick={event => overlay.onChoose({ place, name: place.name }, event.currentTarget)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={symbols[place.kind]} /></svg>
        </button>)}
    </div>;
}

const precision = { building: 'Building', site: 'Approximate site', lot: 'Lot outline', point: 'Mapped point', junction: 'Road junction' };

export function SkiPlaceDetails({ area, target, data, mapRef, onClear }: {
    area: string; target: PlaceTarget; data: Places; mapRef: RefObject<MapLibreMap | null>; onClear: () => void;
}) {
    const { place, name } = target;
    const heading = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [target]);
    const { outline } = place;
    const sheet = place.tenantSheets?.[name] ?? place.sheet;
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !outline) return;
        const id = 'ski-place-lot';
        map.addSource(id, { type: 'geojson', data: {
            type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outline] },
        } });
        map.addLayer({ id, source: id, type: 'fill', paint: { 'fill-color': '#42b6ff', 'fill-opacity': 0.23 } });
        map.addLayer({ id: id + '-edge', source: id, type: 'line', paint: { 'line-color': '#64ceff', 'line-width': 2 } });
        return () => {
            if (!map.style) return;
            for (const layer of [id + '-edge', id]) if (map.getLayer(layer)) map.removeLayer(layer);
            if (map.getSource(id)) map.removeSource(id);
        };
    }, [mapRef, outline]);
    const others = [...(place.food ?? []), ...(place.services ?? [])].filter(value => value !== name);
    return <section className="ski-place-card" aria-label="Selected resort place">
        <SkiIconButton icon="close" label="Close place" onClick={onClear} />
        <small>{precision[place.precision]} · Checked {data.checkedOn}</small>
        <h3 ref={heading} tabIndex={-1}>{name}</h3>
        {place.name !== name && <p>At {place.name}</p>}
        {data.sourceLabels && <p>{data.sourceLabels[sheet]}</p>}
        {!!others.length && <p>{others.join(' · ')}</p>}
        {place.note && <p>{place.note}</p>}
        {place.aerialPoint && <p>Approximate parking area. Check signs for the entrance and winter limits.</p>}
        {outline && <p>Check signs for access, fees and reservations.</p>}
        <div>
            <a href={data.sources[sheet]} target="_blank" rel="noreferrer">Source ↗</a>
            {sheet !== place.sheet && <a href={data.sources[place.sheet]} target="_blank" rel="noreferrer">Building ↗</a>}
            {place.osm && <a href={'https://www.openstreetmap.org/' + place.osm} target="_blank" rel="noreferrer">OSM ↗</a>}
            {place.overture && <a href={place.overture} target="_blank" rel="noreferrer">Overture ↗</a>}
            {data.imagery && <a href={data.imagery.url} target="_blank" rel="noreferrer">
                Aerial · {data.imagery.provider}{data.imagery.captured && ' · ' + data.imagery.captured} ↗
            </a>}
            <a download={area + '-places.json'} href={placeFile(area)}>Places data</a>
        </div>
    </section>;
}
