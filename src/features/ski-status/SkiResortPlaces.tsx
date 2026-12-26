import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import { placeFile, placeKey, type layoutPlaces, type PlaceOverlay, type Places, type PlaceTarget, type ResortPlace } from './resortPlaces';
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
            aria-label={place.name} aria-pressed={place === overlay.selected?.place} aria-description={place.kind}
            data-kind={place.kind} data-outline={place.outline ? true : undefined} data-place-key={placeKey(place)} style={{ left: x, top: y }}
            onClick={event => overlay.onChoose(place === overlay.selected?.place && overlay.selected.building
                ? overlay.selected : { place, name: place.name }, event.currentTarget)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={symbols[place.kind]} /></svg>
        </button>)}
    </div>;
}

const precision = { building: 'Building', site: 'Approximate site', lot: 'Lot outline', point: 'Mapped point', junction: 'Road junction' };
const parkingPrecision = { entrance: 'Parking entrance', garage: 'Parking garage', area: 'Approximate parking area' };
const aerialResult = {
    aligned: 'The pin matches the visible site.',
    corrected: 'Pin updated after an aerial check.',
    site: 'Approximate location. Only the general site is confirmed.',
    edge: 'Pin near the edge of the visible site.',
    unclear: 'Location unclear in the aerial view.',
    conflict: 'The aerial view differs from the pin. Confirm the location with the resort.',
};

function locationType({ place, building }: PlaceTarget) {
    if (building) return 'Building outline';
    if (place.aerialPoint && place.outline) {
        return place.aerial?.provider === 'Kartverket'
            ? 'Parking section from map and aerial imagery' : 'Parking section from aerial imagery';
    }
    return place.parkingPoint ? parkingPrecision[place.parkingPoint] : precision[place.precision];
}

function locationCheck(check: NonNullable<ResortPlace['aerial']>) {
    switch (check.method) {
        case 'plan': return 'Storefront estimated from the building plan and parcel boundary.';
        case 'lidar': return check.result === 'corrected' ? 'Roof position corrected using lidar.' : 'Elevation data confirms the roof here.';
        case 'footprint': return 'Building confirmed on the national map.';
        case 'construction': return 'Building confirmed from construction and completion photos.';
        default: return aerialResult[check.result];
    }
}

export function SkiPlaceDetails({ area, target, data, mapRef, onClear, onLocate }: {
    area: string; target: PlaceTarget; data: Places; mapRef: RefObject<MapLibreMap | null>; onClear: () => void;
    onLocate: (target: PlaceTarget) => void;
}) {
    const { place, name, building } = target;
    const heading = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [place, name]);
    const outline = building?.outline ?? place.outline;
    // A winter review supersedes the position note, but the original source remains useful.
    const check = place.aerial?.method === 'winter' ? undefined : place.positionCheck;
    const positionSource = place.positionCheck?.source;
    const photo = place.aerial?.photo;
    const checkedOn = check?.checkedOn ?? place.aerial?.checkedOn ?? data.checkedOn;
    const checkIn = check?.checkIn && data.places.find(p => p.name === check.checkIn);
    const access = place.parkingAccess;
    const linked = access ? data.places.find(p => p.name === access.target)
        : place.precision === 'junction' && data.places.find(p => p.parkingPoint === 'garage' && p.parkingAccess?.target === place.name);
    const image = check?.view ?? place.aerial ?? data.imagery;
    const sheet = place.tenantSheets?.[name] ?? place.sheet;
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !outline) return;
        const id = 'ski-place-lot';
        map.addSource(id, { type: 'geojson', data: {
            type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outline, ...(place.parkingHoles ?? [])] },
        } });
        map.addLayer({ id, source: id, type: 'fill', paint: { 'fill-color': '#42b6ff', 'fill-opacity': 0.23 } });
        map.addLayer({ id: id + '-edge', source: id, type: 'line', paint: { 'line-color': '#64ceff', 'line-width': 2 } });
        return () => {
            if (!map.style) return;
            for (const layer of [id + '-edge', id]) if (map.getLayer(layer)) map.removeLayer(layer);
            if (map.getSource(id)) map.removeSource(id);
        };
    }, [mapRef, outline, place.parkingHoles]);
    const others = [...(place.food ?? []), ...(place.services ?? [])].filter(value => value !== name);
    return <section className="ski-place-card" aria-label="Selected resort place">
        <SkiIconButton icon="close" label="Close place" onClick={onClear} />
        <small>{place.sector && place.sector + ' · '}{locationType(target)} · <time dateTime={checkedOn}>Checked {checkedOn}</time></small>
        <h3 ref={heading} tabIndex={-1}>{name}</h3>
        {place.buildings && <fieldset className="ski-lodging-buildings">
            <legend>Show a lodging building</legend>
            {place.buildings.map(b => <button key={b.osm} type="button" aria-label={'Building ' + b.label}
                aria-pressed={building === b} onClick={() => onLocate({ place, name, building: b === building ? undefined : b })}>
                {b.label}
            </button>)}
        </fieldset>}
        {place.name !== name && <p>At {place.name}</p>}
        {access && <p>{access.note}</p>}
        {linked && <button type="button" className="ski-show-check-in"
            onClick={() => onLocate({ place: linked, name: linked.name })}>
            Show {linked.name}
        </button>}
        {checkIn && <button type="button" className="ski-show-check-in"
            onClick={() => onLocate({ place: checkIn, name: checkIn.name })}>Show check-in</button>}
        {building ? <p role="status">Building {building.label} is highlighted. Check signs for the entrance.</p>
            : check ? <p>
                {check.outcome === 'deferred' && 'Approximate location. '}
                {check.outcome === 'corrected' && 'Pin updated. '}
                {check.note}
            </p> : place.aerial && <p>{locationCheck(place.aerial)}</p>}
        {place.aerial?.observation && <p>{place.aerial.observation}</p>}
        {data.sourceLabels && <p>{data.sourceLabels[sheet]}</p>}
        {!!others.length && <p>{others.join(' · ')}</p>}
        {place.note && <p>{place.note}</p>}
        {place.aerialPoint && !outline && <p>Approximate parking area. Check signs for the entrance and winter limits.</p>}
        {(place.outline || place.parkingPoint) && <p>Check signs for access, fees and reservations.</p>}
        <div>
            {access && <a href={access.source} target="_blank" rel="noreferrer">Winter access · {access.checkedOn} ↗</a>}
            <a href={data.sources[sheet]} target="_blank" rel="noreferrer">Source ↗</a>
            {positionSource && positionSource !== data.sources[sheet] && positionSource !== place.aerial?.support &&
                <a href={positionSource} target="_blank" rel="noreferrer">
                    Position source{positionSource.endsWith('.zip') && ' · ZIP'} ↗
                </a>}
            {place.aerial?.support && place.aerial.support !== data.sources[sheet] &&
                <a href={place.aerial.support} target="_blank" rel="noreferrer">More evidence ↗</a>}
            {sheet !== place.sheet && <a href={data.sources[place.sheet]} target="_blank" rel="noreferrer">Building ↗</a>}
            {place.buildingSource && <a href={place.buildingSource} target="_blank" rel="noreferrer">Building addresses ↗</a>}
            {place.osm && <a href={'https://www.openstreetmap.org/' + (building?.osm ?? place.osm)} target="_blank" rel="noreferrer">
                {check?.previous ? 'Original OSM feature' : 'OSM'} ↗
            </a>}
            {place.overture && <a href={place.overture} target="_blank" rel="noreferrer">Overture ↗</a>}
            {image && <a href={image.url} target="_blank" rel="noreferrer">
                {image.provider === 'Kartverket' ? 'Map' : 'Aerial'} · {image.provider}{image.captured && ' · ' + image.captured} ↗
            </a>}
            {photo && <a href={photo.url} target="_blank" rel="noreferrer">Aerial · {photo.provider} ↗</a>}
            <a download={area + '-places.json'} href={placeFile(area)}>Places data</a>
        </div>
    </section>;
}
