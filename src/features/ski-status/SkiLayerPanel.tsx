import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Map as MapLibreMap } from '../../maps/maplibre';
import type { SkiUnits } from './browse';
import { markerLegend, markerModes, passBadgeTextColor, type MarkerMode } from './mapAppearance';
import type { MountainStatus } from './mountainStatus';
import { landmarkTitle, visibleLandmarks, type MountainView } from './mountainView';
import { esriImagery } from './resortImagery';
import { mountainColors, skiRunLegend, skiTerrainLegend, type TerrainConvention } from './resortTerrainData';
import { snowDepthAnalysis, snowDepthBands } from './skiMapOverlays';
import { SkiIconButton } from './SkiIcon';
import { SkiPassIcon } from './SkiPassIcon';
import type { ResortImagery } from './useResortImagery';

export type SetSkiLayer = (key: 'color' | 'imagery' | 'capture' | 'terrain' | 'skiTerrain' | 'snowDepth' | 'peaks' | 'driving', value?: string) => void;

interface Props {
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
    onDrivingItem?: (id: string) => void;
    conventions: readonly TerrainConvention[];
    mountain?: MountainView;
    imagery?: ResortImagery;
    focused?: boolean;
    operations?: MountainStatus;
    motionEnabled?: boolean;
    illustrative?: boolean;
    onMotionChange?: (enabled: boolean) => void;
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

export function SkiLayerPanel({ mapRef, colors, units, indyDiscounts, terrain, snowDepth, resortTerrain, peaks, driving = false, mountain, imagery, focused = Boolean(mountain),
    drivingItems, drivingCatalogStatus, onDrivingItem, conventions, operations, motionEnabled, illustrative, onMotionChange, onChange, onClose }: Props) {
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
                    <option value="esri" disabled={!esriImagery}>Esri World Imagery{!esriImagery && ' (unavailable)'}</option>
                    <option value="sentinel-2">Sentinel-2</option>
                </select>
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
                {imagery.notice && <p className="ski-layer-note" role="status"><ImageryNotice imagery={imagery} /></p>}
            </div>}
            {!focused && <div className="ski-layer-markers">
                <label htmlFor="ski-marker-color">Map markers</label>
                <select ref={markerSelect} id="ski-marker-color" className="ski-input" value={colors}
                    onChange={event => onChange('color', event.target.value)}>
                    {Object.entries(markerModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                {colors === 'dailySnow' && <p className="ski-layer-note">Snow forecast for the selected local day. Check the forecast site and hours in Compare.</p>}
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
            <fieldset className="ski-layer-overlays">
                <legend>Overlays</legend>
                <LayerToggle label="Terrain relief" checked={terrain} note={imagery?.source ? 'Shown beneath imagery.' : undefined}
                    onChange={checked => onChange('terrain', checked ? '1' : '0')} />
                <LayerToggle label="Ski terrain" checked={resortTerrain} onChange={checked => onChange('skiTerrain', checked ? undefined : '0')} />
                {onMotionChange && <LayerToggle label={illustrative ? 'Animate lifts and runs' : 'Animate open lifts and runs'} checked={!!motionEnabled}
                    note={illustrative ? 'Scheduled lifts can move before opening. Check the resort report for current service.'
                        : 'Only features with a current open report can move.'} onChange={onMotionChange} />}
                {onMotionChange && motionEnabled && <p className="ski-layer-note">
                    Gold dots count seats on a chair. Colored dots carve downhill and match the run’s difficulty.
                </p>}
                <LayerToggle label="Mountain peaks" checked={peaks} onChange={checked => onChange('peaks', checked ? undefined : '0')} />
                <LayerToggle label="Snow depth" note="Contiguous U.S." checked={snowDepth}
                    onChange={checked => onChange('snowDepth', checked ? '1' : undefined)} />
                <LayerToggle label="Driving" note="Mountain passes, road reports, cameras and parking" checked={driving}
                    onChange={checked => onChange('driving', checked ? '1' : undefined)} />
            </fieldset>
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
