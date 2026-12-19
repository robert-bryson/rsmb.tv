import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import type { SkiUnits } from './browse';
import { markerLegend, markerModes, passBadgeTextColor, type MarkerMode } from './mapAppearance';
import type { MountainStatus } from './mountainStatus';
import { landmarkTitle, visibleLandmarks, type MountainView } from './mountainView';
import { esriImagery } from './resortImagery';
import { featureChoices, type MapFeature } from './mapFeatures';
import { terrainHits } from './resortTerrain';
import { peakHits } from './skiPeakLayers';
import { mountainColors, skiRunLegend, skiTerrainLegend, type TerrainConvention } from './resortTerrainData';
import { snowDepthAnalysis, snowDepthBands } from './skiMapOverlays';
import { SkiIconButton } from './SkiIcon';
import { SkiPassIcon } from './SkiPassIcon';
import type { ResortImagery } from './useResortImagery';

export type SetSkiLayer = (key: 'color' | 'imagery' | 'capture' | 'terrain' | 'skiTerrain' | 'snowDepth' | 'peaks' | 'driving' | 'photoOpacity' | 'terrainScale', value?: string) => void;

interface Props {
    comparingRegions?: boolean;
    mapRef?: RefObject<MapLibreMap | null>;
    colors: MarkerMode;
    units: SkiUnits;
    indyDiscounts: boolean;
    terrain: boolean;
    snowDepth: boolean;
    resortTerrain: boolean;
    peaks: boolean;
    driving?: boolean;
    drivingItems?: { id: string; label: string }[];
    drivingCatalogStatus?: 'loading' | 'failed';
    onInspect?: (hit: MapFeature) => void;
    onDrivingItem?: (id: string) => void;
    conventions: readonly TerrainConvention[];
    mountain?: MountainView;
    imagery?: ResortImagery;
    naip?: boolean;
    photoOpacity?: number;
    terrainScale?: number;
    focused?: boolean;
    operations?: MountainStatus;
    motionEnabled?: boolean;
    illustrative?: boolean;
    onMotionChange?: (enabled: boolean) => void;
    showPlaces?: boolean;
    onPlacesChange?: (enabled: boolean) => void;
    showCameras?: boolean;
    onCamerasChange?: (enabled: boolean) => void;
    onChange: SetSkiLayer;
    onClose: () => void;
}

export function ImageryNotice({ imagery }: { imagery: ResortImagery }) {
    return <>{imagery.notice} {imagery.retry && <button type="button"
        className="pointer-events-auto min-h-11 text-cyan-200 underline" onClick={imagery.retry}>Retry imagery</button>}</>;
}

function LayerToggle({ label, note, checked, onChange }: {
    label: string; note?: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
    const description = useId();
    return <label className="ski-layer-toggle">
        <span>{label}{note && <span id={description} className="ski-layer-note">{note}</span>}</span>
        <input type="checkbox" checked={checked} aria-label={label} aria-describedby={note ? description : undefined}
            onChange={event => onChange(event.target.checked)} />
    </label>;
}

function CameraControls({ mapRef }: Required<Pick<Props, 'mapRef'>>) {
    const [angles, setAngles] = useState({ bearing: 0, pitch: 0, maxPitch: 0 });
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const update = () => {
            const bearing = Math.round(map.getBearing());
            setAngles({ bearing: bearing === 180 ? -180 : bearing, pitch: Math.round(map.getPitch()), maxPitch: map.getMaxPitch() });
        };
        update();
        map.on('move', update);
        return () => { map.off('move', update); };
    }, [mapRef]);
    return <fieldset className="ski-camera-controls">
        <legend>Camera</legend>
        <label>Rotation
            <input type="range" aria-label="Rotation" min="-180" max="179" value={angles.bearing}
                onChange={event => mapRef.current?.setBearing(event.target.valueAsNumber, { originalEvent: event.nativeEvent })} />
            <span>{angles.bearing}°</span>
        </label>
        <label>Tilt
            <input type="range" aria-label="Tilt" min="0" max={angles.maxPitch} value={angles.pitch} disabled={!angles.maxPitch}
                onChange={event => mapRef.current?.setPitch(event.target.valueAsNumber, { originalEvent: event.nativeEvent })} />
            <span>{angles.pitch}°</span>
        </label>
        <p className="ski-layer-note">{!angles.maxPitch && 'Choose 3D to tilt. '}Right-drag or use Shift + arrow keys. On touch, twist or slide two fingers vertically.</p>
    </fieldset>;
}

export function SkiLayerPanel({ mapRef, colors, units, indyDiscounts, terrain, snowDepth, resortTerrain, peaks, driving = false, mountain, imagery, focused = Boolean(mountain), comparingRegions,
    naip, photoOpacity = 1, terrainScale, drivingItems, drivingCatalogStatus, onInspect, onDrivingItem, conventions, operations, motionEnabled, illustrative,
    onMotionChange, showPlaces, onPlacesChange, showCameras, onCamerasChange, onChange, onClose }: Props) {
    const markerSelect = useRef<HTMLSelectElement>(null);
    const close = useRef<HTMLButtonElement>(null);
    useLayoutEffect(() => { (markerSelect.current ?? close.current)?.focus(); }, []);
    const legend = markerLegend(colors, units, indyDiscounts);
    return <section id="ski-map-layers" className="ski-layer-panel" role="dialog" aria-labelledby="ski-map-layers-title">
        <div className="ski-layer-heading">
            <h2 id="ski-map-layers-title">Map layers</h2>
            <SkiIconButton ref={close} className="ski-quiet-button" icon="close" label="Close" onClick={onClose} />
        </div>
        <div className="ski-layer-content">
            {imagery && <div className="ski-layer-markers">
                <label htmlFor="ski-imagery">Resort imagery</label>
                <select id="ski-imagery" className="ski-input" value={imagery.mode}
                    onChange={event => onChange('imagery', event.target.value === 'terrain' ? undefined : event.target.value)}>
                    <option value="terrain">Terrain</option>
                    {(naip || imagery.mode === 'naip') && <option value="naip" disabled={!naip}>USDA aerial photography</option>}
                    <option value="mapterhorn">Mapterhorn imagery</option>
                    <option value="esri" disabled={!esriImagery}>Esri World Imagery{!esriImagery && ' (unavailable)'}</option>
                    <option value="sentinel-2">Sentinel-2</option>
                </select>
                {imagery.mode === 'naip' && <p className="ski-layer-note">USGS aerial mosaic. Zoom in for USDA NAIP detail, mostly 60 cm per source pixel. Capture dates vary.</p>}
                {imagery.mode === 'mapterhorn' && <p className="ski-layer-note">Global mosaic, generally 10 m per pixel. Dates and detail vary.</p>}
                {imagery.mode === 'esri' && !imagery.notice && <p className="ski-layer-note">Capture dates and seasons vary across the map.</p>}
                {Boolean(imagery.captures?.length) && <>
                    <label htmlFor="ski-capture">Capture date</label>
                    <select id="ski-capture" className="ski-input" value={imagery.capture?.id ?? ''}
                        onChange={event => onChange('capture', event.target.value)}>
                        {!imagery.capture && <option value="" disabled>Choose a date</option>}
                        {imagery.captures?.map(scene => <option key={scene.id} value={scene.id}>
                            {scene.date} · {Math.round(scene.cloud)}% cloud
                        </option>)}
                    </select>
                    <p className="ski-layer-note">10 m per pixel. Cloud cover is for the whole scene. Try another date if the mountain is obscured.</p>
                </>}
                {imagery.source && <>
                    <label htmlFor="ski-photo-opacity">Photo opacity</label>
                    <select id="ski-photo-opacity" className="ski-input" value={photoOpacity}
                        onChange={event => onChange('photoOpacity', event.target.value === '1' ? undefined : event.target.value)}>
                        {[1, 0.75, 0.5, 0.25].map(value => <option key={value} value={value}>{100 * value}%</option>)}
                    </select>
                </>}
                {imagery.notice && <p className="ski-layer-note" role="status"><ImageryNotice imagery={imagery} /></p>}
            </div>}
            {!focused && !comparingRegions && <div className="ski-layer-markers">
                <label htmlFor="ski-marker-color">Map markers</label>
                <select ref={markerSelect} id="ski-marker-color" className="ski-input" value={colors}
                    onChange={event => onChange('color', event.target.value)}>
                    {Object.entries(markerModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                {colors === 'dailySnow' && <p className="ski-layer-note">Snow forecast for the selected local day. Check the forecast site and hours in Compare.</p>}
                <p className="ski-layer-note">Select a group to zoom in. {colors === 'operatingStatus'
                    ? 'Counts show areas reporting skiing / current reports. ? means the group has no current reports.'
                    : 'Numbers show nearby resorts. A selected pin is counted separately.'}</p>
                {legend.length > 0 && <ul aria-label="Resort map key" className="ski-layer-key-list">
                    {legend.map(({ color, label, family, multiple, glyph }) => <li key={label}>
                        {family ? <SkiPassIcon family={family} size={20} />
                            : multiple ? <span aria-hidden="true" className="grid size-5 place-items-center rounded-full font-bold"
                                style={{ backgroundColor: color, color: passBadgeTextColor }}>+</span>
                            : <span aria-hidden="true" className={glyph ? 'w-4 text-center font-bold' : 'size-2.5 rounded-full'}
                                style={glyph ? { color } : { backgroundColor: color }}>{glyph}</span>}{label}
                    </li>)}
                </ul>}
            </div>}
            {mapRef && <CameraControls mapRef={mapRef} />}
            {terrainScale && <div className="ski-layer-markers">
                <label htmlFor="ski-terrain-scale">Vertical exaggeration</label>
                <select className="ski-input" id="ski-terrain-scale" value={terrainScale}
                    onChange={event => onChange('terrainScale', event.target.value === '1' ? undefined : event.target.value)}>
                    <option value="1">1× · True height</option>
                    <option value="1.25">1.25×</option>
                    <option value="1.5">1.5×</option>
                </select>
                <p className="ski-layer-note">Higher settings make slopes look steeper. Elevation labels stay the same.</p>
            </div>}
            <fieldset className="ski-layer-overlays">
                <legend>Overlays</legend>
                <LayerToggle label="Terrain relief" checked={terrain} note={imagery?.source ? 'Shown beneath imagery.' : undefined}
                    onChange={checked => onChange('terrain', checked ? '1' : '0')} />
                <LayerToggle label="Ski terrain" checked={resortTerrain} onChange={checked => onChange('skiTerrain', checked ? undefined : '0')} />
                {onPlacesChange && <LayerToggle label="Resort places" checked={!!showPlaces} onChange={onPlacesChange}
                    note="Lodges, dining, parking and services. Zoom in or choose Go to for all places, including businesses inside buildings." />}
                {onCamerasChange && <LayerToggle label="Resort cameras" checked={!!showCameras} onChange={onCamerasChange}
                    note="Camera positions are approximate. Arrows show known viewing directions. Hover to preview or select to open." />}
                {onMotionChange && <LayerToggle label={illustrative ? 'Animate lifts and runs' : 'Animate open lifts and runs'} checked={!!motionEnabled}
                    note={illustrative ? 'Scheduled lifts can move before opening. Check the resort report for current service.'
                        : 'Only features with a current open report can move.'} onChange={onMotionChange} />}
                {onMotionChange && motionEnabled && <p className="ski-layer-note">
                    Gold dots count seats on a chair. Colored dots carve downhill and match the run’s difficulty.
                </p>}
                <LayerToggle label="Mountain peaks" checked={peaks} onChange={checked => onChange('peaks', checked ? undefined : '0')} />
                <LayerToggle label="Snow depth" note="Contiguous U.S." checked={snowDepth}
                    onChange={checked => onChange('snowDepth', checked ? '1' : undefined)} />
                <LayerToggle label="Driving" note="Mountain passes, road reports, road cameras and parking" checked={driving}
                    onChange={checked => onChange('driving', checked ? '1' : undefined)} />
            </fieldset>
            {!focused && mapRef && onInspect && (peaks || resortTerrain) && <VisibleFeatures mapRef={mapRef}
                mountain={mountain} status={operations} terrain={resortTerrain} peaks={peaks} onInspect={onInspect} />}
            {mountain && <section className="ski-layer-key" aria-label="Mountain landmarks">
                <h3>Mountain landmarks</h3>
                {resortTerrain && mountain.mapped && <p className="ski-layer-note">
                    {operations && (operations.lift.size || operations.trail.size)
                        ? 'Gray marks reported closures. Other colors show terrain and difficulty. Select a lift or run to check its status.'
                        : 'No current status matches for individual lifts or runs. Colors show terrain and difficulty only.'}
                </p>}
                {resortTerrain && mountain.lifts.length > 0 && <p className="ski-layer-note">Lift arrows point uphill.
                    Heights marked ≈ are estimates from mapped lifts.</p>}
                {terrain && !imagery?.source && <p className="ski-layer-note">Lighter terrain is higher. Shading shows slopes.</p>}
                <ul className="mt-2 grid gap-1 text-sm">
                    {visibleLandmarks(mountain, peaks, resortTerrain).map((item, i) => <li key={i}>
                        <span className="text-slate-300">{landmarkTitle(item, units)}</span> · {item.name}
                    </li>)}
                </ul>
            </section>}
            {driving && drivingCatalogStatus && <p className="ski-layer-note" role="status">
                {drivingCatalogStatus === 'loading' ? 'Loading driving information…' : 'Driving information unavailable.'}
            </p>}
            {driving && !drivingCatalogStatus && <details className="ski-driving-group">
                <summary>Driving features in view</summary>
                <p className="ski-layer-note">Hover a square camera to preview a road image. Select it for all views at that location.</p>
                {drivingItems?.length ? <ul className="ski-driving-feature-list">
                    {drivingItems.map(item => <li key={item.id}><button type="button" className="ski-control"
                        onClick={() => onDrivingItem?.(item.id)}>{item.label}</button></li>)}
                </ul> : <p className="ski-layer-note">Zoom in to find passes, road reports, cameras and parking.</p>}
            </details>}
            {snowDepth && <SnowDepthKey units={units} />}
            {conventions.length > 0 && <TerrainKey conventions={conventions} focused={focused} />}
        </div>
    </section>;
}

function VisibleFeatures({ mapRef, mountain, terrain, peaks, onInspect, status }: {
    status?: MountainStatus;
    mapRef: RefObject<MapLibreMap | null>; mountain?: MountainView; terrain: boolean; peaks: boolean;
    onInspect: NonNullable<Props['onInspect']>;
}) {
    const [features, setFeatures] = useState<MapFeature[]>([]);
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const update = () => {
            const visible = [...(peaks ? peakHits(map) : []), ...(terrain ? terrainHits(map, undefined, mountain, { status }) : [])];
            setFeatures(visible.sort((a, b) => (a.title ?? '').localeCompare(b.title ?? '')));
        };
        update();
        map.on('idle', update);
        return () => { map.off('idle', update); };
    }, [mapRef, mountain, terrain, peaks, status]);
    if (!features.length) return null;
    return <div className="ski-layer-markers">
        <label htmlFor="ski-visible-feature">Peaks and terrain in view</label>
        <select id="ski-visible-feature" className="ski-input" value="" onChange={event => {
            const hit = features.find(item => item.key === event.target.value);
            if (hit) onInspect(hit);
        }}>
            <option disabled value="">Inspect a feature…</option>
            {featureChoices(features).map(({ hit, label }) => <option key={hit.key} value={hit.key}>{label}</option>)}
        </select>
    </div>;
}

function SnowDepthKey({ units }: { units: SkiUnits }) {
    const metric = units === 'metric';
    const unit = metric ? 'cm' : 'in';
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: metric ? 1 : 2 });
    const depth = (inches: number) => number.format(metric ? inches * 2.54 : inches);
    return <section aria-labelledby="ski-snow-depth-key" className="ski-layer-key">
        <h3 id="ski-snow-depth-key">Estimated snow depth ({unit})</h3>
        <ul aria-label={`Snow depth color scale (${unit})`} className="ski-layer-key-list ski-snow-depth-key">
            {snowDepthBands.map(([min, max, color]) => <li key={min}>
                <span aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: color }} />{depth(min)}–{depth(max)}
            </li>)}
        </ul>
        <p className="ski-layer-note">
            Clear areas show less than {depth(snowDepthBands[0][0])} {unit} or no data. <a href={snowDepthAnalysis}>NOAA source</a>
        </p>
    </section>;
}

const conventionLabels: Record<TerrainConvention, string> = { default: 'Green and blue convention', europe: 'European convention', japan: 'Japanese convention' };

function TerrainLines({ entries }: { entries: readonly { label: string; color: string; dashed?: boolean }[] }) {
    return <ul className="ski-layer-key-list">
        {entries.map(({ label, color, dashed }) => <li key={label}>
            <span aria-hidden="true" className="w-5 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid',
                filter: color === '#18181b' ? 'drop-shadow(0 0 1px white)' : undefined }} />{label}
        </li>)}
    </ul>;
}

function TerrainKey({ conventions, focused }: { conventions: readonly TerrainConvention[]; focused: boolean }) {
    const colors = focused ? mountainColors : undefined;
    return <section aria-labelledby="ski-terrain-key-title" className="ski-layer-key">
        <h3 id="ski-terrain-key-title">Mapped runs and lifts</h3>
        {conventions.map(convention => <div key={convention} className="space-y-1">
            <p className="ski-layer-note">{conventionLabels[convention]}</p>
            <TerrainLines entries={skiRunLegend(convention, colors)} />
        </div>)}
        <TerrainLines entries={skiTerrainLegend(colors)} />
    </section>;
}
