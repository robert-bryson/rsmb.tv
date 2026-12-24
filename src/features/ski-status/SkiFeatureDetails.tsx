import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Marker, type Map as MapLibreMap } from '../../maps/maplibre';
import type { SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import type { Conditions } from './conditions';
import { mountainOperations } from './mountainStatus';
import type { MountainView } from './mountainView';
import { useMountainGeometry } from './useMountainView';
import { terrainLine, terrainReport, type TerrainHit } from './resortTerrain';
import { featureChoices, featureKinds, type MapFeature } from './mapFeatures';
import { peakDescription } from './skiPeakLayers';
import { SkiIconButton } from './SkiIcon';
import { SkiMountainHighlight } from './SkiMountainTools';

export interface Inspection {
    hits: MapFeature[];
    view?: MountainView;
    pin?: HTMLElement;
    opener: HTMLElement;
    parent?: string;
    focused: boolean;
}

function PointHighlight({ mapRef, point }: { mapRef: RefObject<MapLibreMap | null>; point: [number, number] }) {
    useLayoutEffect(() => {
        if (!mapRef.current) return;
        const element = document.createElement('span');
        element.className = 'ski-marker-highlight ski-feature-point';
        element.setAttribute('aria-hidden', 'true');
        const marker = new Marker({ element, opacityWhenCovered: 0 }).setLngLat(point).addTo(mapRef.current);
        return () => { marker.remove(); };
    }, [mapRef, point]);
    return null;
}

interface Props {
    mapRef: RefObject<MapLibreMap | null>;
    dock: HTMLElement | null;
    inspection: Inspection;
    area?: SkiArea;
    units: SkiUnits;
    conditions: Conditions;
    planning: boolean;
    onChoose: (feature: MapFeature) => void;
    onClear: () => void;
    onShow: (feature: MapFeature, line?: TerrainHit['paths']) => void;
}

// Keep the originating network even after the camera moves to a different
// mountain. Resolve observations again whenever the clock or reports change.
export function SkiFeatureDetails({ mapRef, dock, inspection, area, units, conditions, planning, onChoose, onClear, onShow }: Props) {
    const { hits, pin } = inspection;
    const retained = inspection.view?.id === area?.id ? inspection.view : undefined;
    const { view: loaded } = useMountainGeometry(!retained && hits.length === 1 && !pin ? area : undefined);
    const view = retained ?? loaded;
    const feature = hits.length === 1 && !pin ? hits[0] : undefined;
    const { reports, now } = conditions;
    const operations = useMemo(() => view && mountainOperations(view, { reports, now }, planning), [view, reports, now, planning]);
    const report = feature && feature.type !== 'peak' ? terrainReport(feature, view, operations) : undefined;
    const line = useMemo(() => feature && feature.type !== 'peak' ? terrainLine(feature, view) : undefined, [feature, view]);
    const [collapsed, setCollapsed] = useState(false);
    const heading = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => {
        const panel = dock?.parentElement;
        const offset = panel?.scrollTop ?? 0;
        return () => { panel?.scrollTo({ top: offset, behavior: 'instant' }); };
    }, [dock]);
    useLayoutEffect(() => {
        heading.current?.focus({ preventScroll: true });
        dock?.parentElement?.scrollTo({ top: 0, behavior: 'instant' });
    }, [inspection, dock]);
    const title = feature ? feature.title ?? featureKinds[feature.type] : 'Choose a feature';
    const official = report?.url ?? (area && feature?.type !== 'peak' && feature?.areaId === area.id ? area.reportUrl : undefined);
    const selectPin = () => {
        if (pin?.isConnected) pin.click();
        else onClear();
    };
    const card = <section className="ski-feature-card" aria-label={feature ? 'Selected map feature' : 'Overlapping map features'}>
        <div className="ski-feature-heading">
            <h3 ref={heading} tabIndex={-1}>{title}</h3>
            {feature && <SkiIconButton icon={collapsed ? 'plus' : 'minus'} label={collapsed ? 'Expand report' : 'Collapse report'}
                aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)} />}
            <SkiIconButton icon="close" label="Close feature details" onClick={onClear} />
        </div>
        {feature ? <>
            {report && <div className="ski-feature-state" aria-live="polite">
                <strong data-open={report.reported === 'Open' || undefined} data-closed={report.reported === 'Closed' || undefined}>{report.reported ?? 'Status unknown'}</strong>
                {!collapsed && feature.title && <span>{report.description}</span>}
            </div>}
            {!collapsed && <>
                {feature.type === 'peak' && <p>{peakDescription(feature, units)}</p>}
                {report && <p className="ski-feature-evidence">{[report.source, report.time].filter(Boolean).join(' · ') ||
                    'No verified report for this feature.'}{report.time?.includes(':') && (area?.location.timeZone ? ' local' : ' UTC')}</p>}
                <div className="ski-feature-actions">
                    {(line || feature.point) && <button type="button" className="ski-control" onClick={() => onShow(feature, line?.paths)}>
                        {line ? feature.type === 'lift' ? 'Show lift' : 'Show run' : 'Show on map'}
                    </button>}
                    {official && <a className="ski-status-link" href={official} target="_blank" rel="noreferrer">Official conditions ↗</a>}
                </div>
            </>}
        </> : <div className="ski-feature-choices">
            {featureChoices(hits).map(({ hit, label }) => <button type="button" key={hit.key} className="ski-control" onClick={() => onChoose(hit)}>
                {label}
            </button>)}
            {pin && <button type="button" className="ski-control" onClick={selectPin}>
                {pin.getAttribute('aria-label')} · {pin.dataset.kind ?? 'Camera'}
            </button>}
        </div>}
    </section>;
    return <>
        {line && <SkiMountainHighlight line={line} mapRef={mapRef} />}
        {feature?.point && <PointHighlight point={feature.point} mapRef={mapRef} />}
        {dock ? createPortal(card, dock) : <div className="ski-feature-floating">{card}</div>}
    </>;
}
