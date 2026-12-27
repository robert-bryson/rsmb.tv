// Vite walks static imports in order. Queue the renderer before small helpers.
import * as maplibre from '../../maps/maplibre';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { administrativeBounds, type GeographicBounds } from '../../../shared/geography/administrativeBounds';
import type { DrivingApproach } from '../../../shared/skiDrivingCatalog';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { cartoRasterStyle, cartoVectorStyleUrl } from '../../maps/cartoBasemaps';
import { globeOverviewZoom, projectVisibleGlobeLocation } from '../../maps/globe';
import type { MapCamera } from '../../maps/mapCamera';
import { recoverBasemap, type BasemapState } from '../../maps/recoverBasemap';
import { distanceSquared, type TooltipPoint } from '../../maps/screenGeometry';
import { filterSkiAreasInMapArea, normalizeSkiSearch, skiAreaBounds, type SkiPassSelection, type SkiUnits } from './browse';
import { skiAreaMapPoint, skiAreas, type SkiArea } from './catalog';
import type { Conditions, ResortStatus } from './conditions';
import { drivingHit, drivingMapData, mapDrivingLabel, syncDrivingMap, visibleDrivingZoom } from './drivingMapLayers';
import { approachLine, drivingMapFeatures } from './drivingView';
import { DrivingCameraPreview, SkiDrivingMapCard } from './SkiDrivingMapCard';
import type { SkiDriving } from './useSkiDriving';
import { markerLegend, type MarkerMode } from './mapAppearance';
import { skiMapAttribution } from './mapAttribution';
import { connectMapPreviews, lineUnderPin, type MapPreview } from './mapPreview';
import { markerFacts } from './markerFacts';
import { fitMountainOutline, mountainCamera, mountainTargets, mountainWeight, zoomPitch, type MountainMode, type MountainTarget } from './mountainView';
import type { FeatureRow } from '../../../shared/skiFeatureDirectory';
import { mountainZoom } from './mountainZoom';
import { createSkiMap } from './skiMapStartup';
import { groupSkiAreas, regionZoom, splitInterval } from './skiGroupLayout';
import { SkiAreaGroups } from './SkiAreaGroups';
import type { AccessStatus } from './regionComparison';
import { esriCredits, esriImagery, type ImageryMode } from './resortImagery';
import { hasNaip } from './usgsImagery';
import { competingHits, nearbySkiArea, overviewSource, namedTerrainHit, resortFootprintLayer, selectedTerrainHit, terrainReport, terrainHits, resortTerrainSource, syncMountainStatus, syncResortTerrain, visibleTerrainConventions } from './resortTerrain';
import { mountainZoomTransition, resortDetailMinZoom, resortPreviewMinZoom, resortTerrainGroups, resortTerrainMinZoom, type TerrainConvention } from './resortTerrainData';
import { matchesSkiLocation, skiRegionName } from './skiGeography';
import { captureSkiMapArea, encodeSkiMapArea, encodeSkiMapCamera, readSkiMapArea, skiMapAreaContains, skiMapMaxZoom, skiMapMinZoom, type SkiMapArea } from './skiMapArea';
import { addAreaLayers, addPassBadges, addResortImages, areaFeatures, ensureStatusImages, filterPassBadges, loadPassImages, loadResortImages, markerLayers,
    pointLayer, resortIconLayer, selectionSource, sourceId, syncAreaSelection, visibleResortIcons } from './skiMapLayers';
import { imagerySource, naipDetailSource, reliefMinZoom, reliefSource, revealSkiMapOverlay, snowDepthMaxZoom, snowDepthMinZoom, snowDepthSource, surfaceSource, syncSkiMapOverlays,
    watchImagery, type SkiMapOverlaySource } from './skiMapOverlays';
import { addHighwayShieldImages, regionalRoadLayer, skiBrowseProjection, skiGlobeStyle, stateBoundaryLayer } from './skiMapStyle';
import { isPeakLayer, peakLabel, peakHits, peakLoadZoom, peakSource, syncPeakLayers } from './skiPeakLayers';
import { SkiMapPreview } from './SkiMapPreview';
import { SkiAreaPopup } from './SkiAreaPopup';
import { SkiIcon, SkiIconButton } from './SkiIcon';
import type { CameraPin } from './resortCameraMap';
import { useResortPlaces, type PlaceTarget } from './resortPlaces';
import { SkiPlaceDetails } from './SkiResortPlaces';
import { useMountainCameras } from './useMountainCameras';
import { ImageryNotice, SkiLayerPanel, type SetSkiLayer } from './SkiLayerPanel';
import { SkiMapAreaControl } from './SkiMapAreaControl';
import { SkiMountainCompass, SkiMountainLabels } from './SkiMountainLabels';
import { SkiMountainMotion, type MotionKey } from './SkiMountainMotion';
import { SkiFeatureDetails, type Inspection } from './SkiFeatureDetails';
import { SkiMountainTools } from './SkiMountainTools';
import { useMountainView, type MountainConditions } from './useMountainView';
import { useResortImagery } from './useResortImagery';
import type { SkiArchive } from './useSkiArchive';
import 'maplibre-gl/dist/maplibre-gl.css';
import './skiAreaPopup.css';

const pointZoom = 9;
const markerClickDelay = 300;
const overviewCenter: [number, number] = [-100, 44];
const providerStyle = () => cartoVectorStyleUrl('dark-matter');

export interface SkiTerrainRequest {
    id: string;
    feature?: FeatureRow;
    mode?: MountainMode;
    previousView?: MapCamera;
}

export interface SkiDrivingRequest {
    id: string;
    bounds: GeographicBounds;
}

interface Props {
    regionKey?: string;
    coverage?: ReadonlyMap<string, AccessStatus>;
    coverageName?: string;
    onCompareRegions?: () => void;
    shortlist?: boolean;
    tripDate?: string;
    areas: readonly SkiArea[];
    fitResults: readonly SkiArea[];
    searchResults: readonly SkiArea[];
    searchReportsPending: boolean;
    cameraAreas: readonly SkiArea[];
    cameraFitKey: string;
    selected?: SkiArea;
    nearby?: SkiArea;
    onNearbyChange: (area?: SkiArea) => void;
    planning: boolean;
    featureDock: HTMLElement | null;
    hovered?: SkiArea;
    onHover: (area?: SkiArea) => void;
    highlighted?: SkiArea;
    colors: MarkerMode;
    units: SkiUnits;
    passSelection: SkiPassSelection;
    statuses: ReadonlyMap<string, ResortStatus>;
    conditions: MountainConditions & Conditions;
    archive?: SkiArchive;
    terrain: boolean;
    snowDepth: boolean;
    resortTerrain: boolean;
    peaks: boolean;
    visible: boolean;
    wide: boolean;
    layersModified: boolean;
    searchedArea?: SkiMapArea;
    searchedAreaKey: string | null;
    initializeArea: boolean;
    willDockDetails: boolean;
    terrainRequest?: SkiTerrainRequest;
    mountainMode?: MountainMode;
    imageryMode?: ImageryMode;
    photoOpacity?: number;
    terrainScale?: number;
    captureId?: string;
    onMountainMode: (mode?: MountainMode) => void;
    locationRequest?: { place: string } | { results: true };
    driving?: boolean;
    drivingData?: SkiDriving;
    drivingApproach?: DrivingApproach;
    drivingRequest?: SkiDrivingRequest;
    camera?: MapCamera;
    navigationKey: string;
    restoreHistoryCamera: boolean;
    cameraReader: RefObject<(() => string | undefined) | null>;
    mapRegion: RefObject<HTMLElement | null>;
    onCameraChange: (value: string, leaveMountain?: boolean) => void;
    onSearchArea: (value: string) => void;
    onClearArea: () => void;
    onSelect: (id?: string, control?: HTMLElement) => void;
    onShowTerrain: (request: SkiTerrainRequest, control: HTMLElement) => void;
    onLayerChange: SetSkiLayer;
}

function readCamera(map: maplibre.Map): MapCamera {
    return { center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}

function mapCameraValue(map: maplibre.Map) {
    return encodeSkiMapCamera(readCamera(map));
}

function readViewport(map: maplibre.Map) {
    const { clientWidth, clientHeight } = map.getContainer();
    if (clientWidth < 2 || clientHeight < 2) return;
    const captured = captureSkiMapArea(map.getCenter().toArray(), map.getZoom(), clientWidth, clientHeight, point => map.unproject(point).toArray());
    const key = encodeSkiMapArea(captured);
    const area = readSkiMapArea(key);
    if (area) return { area, key, camera: mapCameraValue(map) };
}

function fitBounds(map: maplibre.Map, bounds: GeographicBounds, duration: number, overview?: () => maplibre.LngLatLike, maxZoom = pointZoom) {
    const { clientWidth, clientHeight } = map.getContainer();
    const padding = Math.min(46, clientWidth / 4, clientHeight / 4);
    if (!padding) return;
    map.resize();
    if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) {
        map.easeTo({ center: [bounds[0], bounds[1]], zoom: maxZoom, duration });
        return;
    }
    if (bounds[2] - bounds[0] >= 180) {
        // A single face of the globe cannot show results spread around the world.
        const center = overview?.() ?? [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2] as const;
        const zoom = globeOverviewZoom(clientWidth, clientHeight);
        if (Math.abs(map.getZoom() - zoom) > 1e-5 || map.getCenter().distanceTo(maplibre.LngLat.convert(center)) > 0.1) {
            map.easeTo({ center, zoom, duration });
        }
        return;
    }
    map.fitBounds(bounds, { padding, maxZoom, duration });
}

function fitAreas(map: maplibre.Map, areas: readonly SkiArea[], duration: number, maxZoom = pointZoom) {
    const bounds = skiAreaBounds(areas);
    if (!bounds) return;
    fitBounds(map, bounds, duration, () => {
        if (areas.length === skiAreas.length) return overviewCenter;
        const current = map.getCenter();
        let center: maplibre.LngLatLike = overviewCenter;
        let nearestDistance = Infinity;
        for (const area of areas) {
            const location = maplibre.LngLat.convert(skiAreaMapPoint(area));
            const distance = current.distanceTo(location);
            if (distance >= nearestDistance) continue;
            nearestDistance = distance;
            center = location;
        }
        return center;
    }, maxZoom);
}

function fitLocation(map: maplibre.Map, place: string, duration: number) {
    const [, country, code] = place.split(':');
    const bounds = administrativeBounds({ country, region: code && skiRegionName(country, code) });
    if (bounds) fitBounds(map, bounds, duration);
    else fitAreas(map, skiAreas.filter(area => matchesSkiLocation(area, place)), duration);
}

function closestArea(map: maplibre.Map, point: TooltipPoint, areas: ReadonlyMap<string, SkiArea>, padding = 0) {
    const layers = markerLayers.filter(layer => map.getLayer(layer));
    if (!layers.length) return;

    const features = map.queryRenderedFeatures(padding ? [
        [point.x - padding, point.y - padding], [point.x + padding, point.y + padding],
    ] : [point.x, point.y], { layers });
    let nearest: SkiArea | undefined;
    let nearestDistance = Infinity;
    for (const feature of features) {
        if (feature.properties.appear > map.getZoom() + splitInterval / 2) continue;
        const id: unknown = feature.properties.areaId;
        const area = typeof id === 'string' ? areas.get(id) : undefined;
        if (!area) continue;
        const position = projectVisibleGlobeLocation(map, skiAreaMapPoint(area));
        if (!position) continue;
        const distance = distanceSquared(point, position);
        if (distance >= nearestDistance) continue;
        nearest = area;
        nearestDistance = distance;
    }
    return nearest;
}

export default function SkiStatusMap({ areas, fitResults, searchResults, searchReportsPending, cameraAreas, cameraFitKey, selected, colors, units, passSelection, statuses, conditions, archive, terrain, snowDepth, resortTerrain, peaks,
    featureDock, hovered, onHover: setHovered, highlighted, nearby, onNearbyChange, planning, shortlist, tripDate, regionKey, coverage, coverageName, onCompareRegions,
    visible, wide, layersModified, searchedArea, searchedAreaKey, initializeArea, willDockDetails, terrainRequest, locationRequest, camera, navigationKey, restoreHistoryCamera,
    driving = false, drivingData, drivingApproach, drivingRequest, mountainMode, imageryMode = 'terrain', photoOpacity = 1, terrainScale = 1, captureId, onMountainMode,
    cameraReader, mapRegion, onCameraChange, onSearchArea, onClearArea, onSelect, onShowTerrain, onLayerChange }: Props) {
    const container = useRef<HTMLDivElement>(null);
    const layersButton = useRef<HTMLButtonElement>(null);
    const mapRef = useRef<maplibre.Map | null>(null);
    const recoveryRef = useRef<ReturnType<typeof recoverBasemap> | null>(null);
    const passImages = useRef<ReturnType<typeof loadPassImages> | undefined>(undefined);
    const resortImages = useRef<{ archive?: SkiArchive; requested: Set<string> }>(undefined);
    const passLayers = useRef(false);
    const previews = useRef<ReturnType<typeof connectMapPreviews>>(undefined);
    const [preview, setPreview] = useState<MapPreview>();
    const [candidate, setCandidate] = useState<MapPreview>();
    const appliedCamera = useRef<{
        areas: readonly SkiArea[]; fitKey: string; id?: string; key: string | null; historyKey?: string; visible: boolean;
        mode?: MountainMode; mapped?: boolean; width: number; height: number; shortlist?: boolean; regionKey?: string;
    }>(undefined);
    const appliedTerrainRequest = useRef<Props['terrainRequest']>(undefined);
    const terrainAnimation = useRef<SkiTerrainRequest>(undefined);
    const appliedLocationRequest = useRef<Props['locationRequest']>(undefined);
    const fittedRegionsCamera = useRef<string>(undefined);
    const appliedDrivingRequest = useRef<Props['drivingRequest']>(undefined);
    const drivingOpener = useRef<HTMLElement | null>(null);
    const pinSelection = useRef<string | undefined>(undefined);
    const lastTerrainKey = useRef('');
    const [attempt, setAttempt] = useState(0);
    const [basemap, setBasemap] = useState<BasemapState>('loading');
    const [ready, setReady] = useState(false);
    const [rendererFailed, setRendererFailed] = useState(false);
    const [markersFailed, setMarkersFailed] = useState(false);
    const [terrainUnavailable, setTerrainUnavailable] = useState(false);
    const [surfaceUnavailable, setSurfaceUnavailable] = useState(false);
    const [snowDepthUnavailable, setSnowDepthUnavailable] = useState(false);
    const [resortTerrainUnavailable, setResortTerrainUnavailable] = useState(false);
    const [mapZoom, setMapZoom] = useState(camera?.zoom ?? 1);
    const detailZoom = useRef(resortDetailMinZoom);
    const [fadeZoom, setFadeZoom] = useState(resortDetailMinZoom);
    const [regionalPins, setRegionalPins] = useState(false);
    const previousView = useRef<MapCamera>(undefined);
    // A settled zoom publishes a new URL. Only a restored camera should
    // replace the user's choice when the pitch passes through zero.
    const cameraHistoryKey = restoreHistoryCamera ? navigationKey : undefined;
    const pitchedPreview = Boolean(!mountainMode && camera && camera.zoom > resortPreviewMinZoom && camera.pitch);
    const [restoredKey, setRestoredKey] = useState(cameraHistoryKey);
    const [browse3d, setBrowse3d] = useState(pitchedPreview);
    if (restoredKey !== cameraHistoryKey) {
        setRestoredKey(cameraHistoryKey);
        if (cameraHistoryKey !== undefined && !mountainMode) setBrowse3d(pitchedPreview);
    }
    const detail = mapZoom >= resortDetailMinZoom;
    const focusedArea = mountainMode ? selected : undefined;
    const naip = !!focusedArea && hasNaip(focusedArea);
    const photoMode = naip ? 'naip' : esriImagery ? 'esri' : 'mapterhorn';
    const imagery = useResortImagery(visible ? focusedArea : undefined, imageryMode, captureId);
    const reportImagery = useEffectEvent(imagery.onTileStatus);
    const localArea = focusedArea ?? (detail && resortTerrain && visible ? nearby : undefined);
    const { view: localView, operations, activePaths, closureLabel, networkFailed, retryNetwork } =
        useMountainView(localArea, conditions, { detail, planning });
    // Only explicit focus may hide other resorts or refit the camera.
    const mountain = mountainMode ? localView : undefined;
    const cameras = useMountainCameras(visible ? focusedArea : undefined, mountain);
    const places = useResortPlaces(visible ? mountain?.id : undefined);
    const [showPlaces, setShowPlaces] = useState(true);
    const [site, setSite] = useState<PlaceTarget & { opener?: HTMLElement }>();
    const [landmark, setLandmark] = useState<FeatureRow>();
    const located = useRef<SkiTerrainRequest>(undefined);
    if (landmark && (!mountain || terrainRequest?.feature !== landmark || (landmark[0] === 'Peak' && !peaks))) setLandmark(undefined);
    if (site && (!showPlaces || !places.data?.places.includes(site.place))) setSite(undefined);
    const [showCameras, setShowCameras] = useState(true);
    const [inspection, setInspection] = useState<Inspection>();
    const focusId = selected?.id;
    const reliefRange = localView?.range ?? nearby?.location.mappedTerrain?.elevationM;
    const [layersOpen, setLayersOpen] = useState(false);
    const [drivingItemId, setDrivingItem] = useState<string>();
    const [terrainConventions, setTerrainConventions] = useState<readonly TerrainConvention[]>([]);
    if (!visible && layersOpen) setLayersOpen(false);
    const [viewport, setViewport] = useState<ReturnType<typeof readViewport>>();
    const [appliedViewport, setAppliedViewport] = useState<ReturnType<typeof readViewport>>();
    const [moving, setMoving] = useState(false);
    const previewCount = useMemo(() => viewport && filterSkiAreasInMapArea(searchResults, viewport.area).length, [searchResults, viewport]);
    const reducedMotion = useReducedMotion();
    const [sceneKey, setSceneKey] = useState<MotionKey>();
    const [animate, setAnimate] = useState<boolean>();
    const motionEnabled = animate ?? !reducedMotion;
    const canAnimate = resortTerrain && localView && (localView.lifts.length > 0 || localView.runs.length > 0);
    const wants3d = mountainMode ? mountainMode === '3d' : browse3d;
    const tilted = wants3d && (Boolean(mountainMode) || mapZoom > resortPreviewMinZoom);
    const duration = reducedMotion ? 0 : 280;
    const areasById = useMemo(() => {
        const lookup = new Map(areas.map(area => [area.id, area]));
        if (selected) lookup.set(selected.id, selected);
        return lookup;
    }, [areas, selected]);
    const terrainGroups = useMemo(() => resortTerrainGroups(focusedArea ? [focusedArea] : selected ? [...areas, selected] : areas),
        [areas, selected, focusedArea]);
    const showResortTerrain = visible && resortTerrain && terrainGroups.length > 0;
    if (inspection && (!visible || inspection.parent !== focusId || inspection.focused !== Boolean(mountainMode) ||
        inspection.hits.some(hit => hit.type === 'peak' ? !peaks : !showResortTerrain || (hit.areaId && !areasById.has(hit.areaId))) ||
        (inspection.pin && !inspection.pin.isConnected))) setInspection(undefined);
    const inspectedHit = inspection?.hits[0];
    const inspectedArea = inspectedHit && inspectedHit.type !== 'peak' && inspectedHit.areaId
        ? areasById.get(inspectedHit.areaId) : undefined;
    const hideMarkers = Boolean(mountain && !regionalPins);
    const forecast = useMemo(() => colors === 'dailySnow' ? { conditions, units, date: tripDate } : undefined, [colors, conditions, units, tripDate]);
    const grouping = useMemo(() => !shortlist && areas.length > 1 ? groupSkiAreas(areas, selected) : undefined, [areas, selected, shortlist]);
    // Only status markers need new GeoJSON when the report clock advances.
    const markerStatuses = colors === 'operatingStatus' ? statuses : undefined;
    const points = useMemo(() => areaFeatures(hideMarkers ? [] : areas, colors, markerStatuses, passSelection, forecast, grouping?.appear, coverage),
        [hideMarkers, areas, colors, markerStatuses, passSelection, forecast, grouping, coverage]);
    const selection = useMemo(() => areaFeatures(!hideMarkers && selected ? [selected] : [], colors, markerStatuses, passSelection, forecast, undefined, coverage),
        [hideMarkers, selected, colors, markerStatuses, passSelection, forecast, coverage]);
    const drivingFeatures = useMemo(() => visible && driving && drivingData ? drivingMapFeatures(drivingData) : [], [visible, driving, drivingData]);
    const selectedDrivingItem = drivingFeatures.find(feature => feature.id === drivingItemId);
    // A camera or report can disappear on refresh. Forget its selection so
    // a later recovery cannot reopen the card and take focus.
    if (drivingItemId && !selectedDrivingItem) setDrivingItem(undefined);
    const roadPreview = preview?.kind === 'road' && drivingFeatures.find(feature => feature.id === preview.id);
    const highlightArea = candidate?.kind === 'area' ? candidate.area : highlighted;

    const restoreDrivingFocus = useCallback(() => {
        const opener = drivingOpener.current;
        const target = opener?.isConnected && opener.checkVisibility?.() !== false ? opener : layersButton.current;
        target?.focus({ preventScroll: true });
        drivingOpener.current = null;
    }, []);
    useLayoutEffect(() => {
        if (selectedDrivingItem || !drivingOpener.current) return;
        if (visible && document.activeElement === document.body) restoreDrivingFocus();
        else drivingOpener.current = null;
    }, [selectedDrivingItem, visible, restoreDrivingFocus]);
    const drivingGeoJson = useMemo(() => visible && driving
        ? drivingMapData(drivingFeatures, approachLine(drivingApproach, drivingData?.catalog?.arrivals))
        : undefined, [visible, driving, drivingFeatures, drivingApproach, drivingData?.catalog]);
    const updateDrivingMap = useEffectEvent((map: maplibre.Map) => {
        if (map.getLayer(pointLayer)) syncDrivingMap(map, drivingGeoJson);
    });
    const current = useEffectEvent(() => ({ areasById, points, selection, selected, colors, visible, wide, willDockDetails, mountainMode, terrainRequest }));
    const initialCamera = useEffectEvent((element: HTMLElement) => {
        if (camera) return camera;
        if (searchedArea) return { center: searchedArea.center, zoom: searchedArea.zoom };
        if (selected) return { center: skiAreaMapPoint(selected), zoom: pointZoom };
        return { center: overviewCenter, zoom: globeOverviewZoom(element.clientWidth, element.clientHeight) };
    });
    function clearMapPreview() {
        previews.current?.clear();
    }
    function restoreMapFocus(opener?: HTMLElement) {
        (opener?.isConnected && opener.checkVisibility() ? opener : mapRef.current?.getCanvas())?.focus({ preventScroll: true });
    }
    function clearInspection() {
        setInspection(undefined);
        restoreMapFocus(inspection?.opener);
    }
    const clearSearchTarget = useCallback((request: Props['terrainRequest']) => {
        located.current = request;
        setLandmark(undefined);
    }, []);
    function inspect(hits: Inspection['hits'], opener: HTMLElement, pin?: HTMLElement) {
        clearSearchTarget(terrainRequest);
        setDrivingItem(undefined);
        setSite(undefined);
        setLayersOpen(false);
        const map = mapRef.current;
        const selectedHits = hits.map(hit => map && hit.type !== 'peak' ? selectedTerrainHit(map, hit) : hit);
        setInspection({ hits: selectedHits, opener, view: localView, parent: focusId, focused: Boolean(mountainMode), pin });
    }
    const inspectPoint = useEffectEvent((map: maplibre.Map, point: maplibre.Point, touch: boolean) => {
        const peaksAtPoint = peakHits(map, point);
        const hits = peaksAtPoint.length ? peaksAtPoint : competingHits(terrainHits(map, point, localView, { padding: touch ? 8 : 3, status: operations }));
        if (hits.length) {
            inspect(hits, map.getCanvas());
            return true;
        }
        return false;
    });
    const clearSelection = useEffectEvent(() => {
        if (inspection) clearInspection();
        else if (site) clearPlace();
        else if (landmark) setLandmark(undefined);
        else if (drivingItemId) closeDrivingInfo();
        else return false;
        return true;
    });
    const selectArea = useEffectEvent(onSelect);
    const showTerrain = useEffectEvent(onShowTerrain);
    const syncOverlays = useEffectEvent((map: maplibre.Map) => {
        if (!map.getLayer(pointLayer) || (mountainMode && !mountain)) return;
        // The overhead pitch limit flattens the map immediately. Save the
        // incoming view before changing the projection or the pitch limit.
        if (mountainMode && appliedCamera.current && !appliedCamera.current.mode) {
            previousView.current ??= terrainRequest?.previousView ?? readCamera(map);
        }
        // Use the same projection for the draped tiles and projected landmarks,
        // including at intermediate zooms where the globe still distorts the map.
        const fixedMercator = Boolean(mountainMode || tilted);
        if ((map.getProjection().type === 'mercator') !== fixedMercator) {
            map.setProjection(fixedMercator ? { type: 'mercator' } : skiBrowseProjection);
        }
        // Constrain keyboard and touch pitch as well as cameras from shared links.
        const overhead = !wants3d && Boolean(mountainMode || localArea);
        if ((map.getMaxPitch() === 0) !== overhead) map.setMaxPitch(overhead ? 0 : null);
        const foreground = map.getStyle().layers.find(layer => layer.id === stateBoundaryLayer || layer.id === regionalRoadLayer
            || (reliefRange && (layer.id === 'water' || layer.id === 'waterway' || (layer.type === 'line' && layer['source-layer'] === 'roads')))
            || (layer.type === 'symbol' && layer.source !== sourceId && layer.source !== selectionSource && !isPeakLayer(layer.id)));
        const before = foreground?.id ?? (map.getLayer(resortFootprintLayer) ? resortFootprintLayer :
            map.getLayer(overviewSource) ? overviewSource : pointLayer);
        syncSkiMapOverlays(map, before, terrain, snowDepth, duration, {
            range: reliefRange, tilted, detailZoom: detailZoom.current, imagery: imagery.source, exaggeration: terrainScale, photoOpacity,
        });
    });
    const syncPeaks = useEffectEvent((map: maplibre.Map) => {
        if (map.getLayer(pointLayer)) syncPeakLayers(map, peaks && !mountain);
    });
    const identifyPreview = useEffectEvent((map: maplibre.Map, point: maplibre.Point, pin?: HTMLElement): MapPreview | undefined => {
        if (pin) {
            const line = lineUnderPin(map, pin, point, localView);
            const hit = line?.hits[0];
            if (hit && !line.ambiguous) return { kind: 'terrain', key: hit.key, anchor: point, hit };
            return;
        }
        const road = drivingHit(map, point, 0);
        if (road) return { kind: 'road', key: road, anchor: point, id: road };
        const area = closestArea(map, point, areasById);
        if (area) return { kind: 'area', key: area.id, area, anchor: projectVisibleGlobeLocation(map, skiAreaMapPoint(area)) ?? point };
        const hit = peakHits(map, point)[0] ?? terrainHits(map, point, localView, { status: operations })[0];
        if (hit) return { kind: 'terrain', key: hit.key, anchor: point, hit };
    });
    const revealOverlay = useEffectEvent((map: maplibre.Map, source: SkiMapOverlaySource) => revealSkiMapOverlay(map, source, duration, detailZoom.current));
    const terrainStyle = { view: localView, status: operations, focused: Boolean(mountain) };
    const syncResortDetails = useEffectEvent((map: maplibre.Map) => {
        const reload = showResortTerrain && resortTerrainUnavailable && !map.getSource(resortTerrainSource)
            && map.getZoom() >= resortTerrainMinZoom && Boolean(map.getLayer(pointLayer));
        if (reload) setResortTerrainUnavailable(false);
        syncResortTerrain(map, pointLayer, showResortTerrain ? terrainGroups : [], reload, terrainStyle);
    });
    // Change the surface at the threshold, even during a continuous zoom.
    // The other zoom-dependent controls can wait for the camera to settle.
    const trackPreviewZoom = useEffectEvent((map: maplibre.Map) => {
        const zoom = map.getZoom();
        if (zoom >= peakLoadZoom && peaks && !mountain && !map.getSource(peakSource)) syncPeaks(map);
        const weight = mountainWeight(zoom, detailZoom.current);
        map.getContainer().parentElement?.style.setProperty('--ski-mountain-weight', String(weight));
        // Only update the GeoJSON when crossing the midpoint, never on every wheel tick.
        const showPins = Boolean(mountainMode && weight <= 0.5 && !terrainAnimation.current);
        if (showPins !== regionalPins) setRegionalPins(showPins);
        if (!mountainMode && wants3d && (zoom > resortPreviewMinZoom) !== tilted) setMapZoom(zoom);
    });
    const syncTerrainKey = useEffectEvent((map: maplibre.Map) => {
        // Start a preview on detailed lines. Use the footprint below them
        // only to blend an existing preview or a chosen 3D view back out.
        if (mountainMode || !showResortTerrain || map.getZoom() <= resortPreviewMinZoom) {
            if (nearby) onNearbyChange(undefined);
        } else if ((nearby || wants3d || map.getZoom() >= resortDetailMinZoom)
            && !map.isMoving() && map.getSource(resortTerrainSource) && map.isSourceLoaded(resortTerrainSource)) {
            const area = nearbySkiArea(map, areasById);
            if (nearby !== area) onNearbyChange(area);
        }
        const conventions = showResortTerrain ? visibleTerrainConventions(map) : [];
        const key = conventions.join(',');
        if (key === lastTerrainKey.current) return;
        lastTerrainKey.current = key;
        setTerrainConventions(conventions);
    });
    const syncPassBadges = useEffectEvent((map: maplibre.Map) => {
        if (colors !== 'pass' || !map.getSource(sourceId) || passLayers.current) return;
        const request = passImages.current ??= loadPassImages(map);
        void request.then(images => {
            if (passImages.current !== request || mapRef.current !== map || !map.getSource(sourceId) || passLayers.current) return;
            const data = current();
            if (data.colors !== 'pass') return;
            addPassBadges(map, images);
            passLayers.current = true;
            filterPassBadges(map, data.selected);
        });
    });
    const syncResortIcons = useEffectEvent((map: maplibre.Map) => {
        if (!visible || !viewport || hideMarkers || map.isMoving()) return;
        if (!ready || basemap === 'loading' || coverage || colors !== 'default' || !map.getLayer(resortIconLayer)) return;
        if (!resortImages.current || resortImages.current.archive !== archive) {
            resortImages.current = { archive, requested: new Set() };
        }
        const cache = resortImages.current;
        const ids = visibleResortIcons(areasById.values(), viewport.area, grouping?.appear).filter(id => !cache.requested.has(id));
        if (!ids.length) return;
        // Remember misses until a new archive or style provides a reason to retry.
        for (const id of ids) cache.requested.add(id);
        void loadResortImages(ids, archive).then(images => {
            if (resortImages.current === cache && mapRef.current === map && map.getLayer(resortIconLayer)) addResortImages(map, images);
        });
    });
    const zoomControl = useRef<ReturnType<typeof mountainZoom>>(undefined);
    const followZoom = useEffectEvent(() => {
        zoomControl.current?.follow(detailZoom.current, mountain?.bearing ?? 0, wants3d);
    });
    function frameResults(map: maplibre.Map, duration: number, maxZoom: number) {
        fitAreas(map, fitResults, duration, maxZoom);
        if (!regionKey) return;
        const remember = () => { fittedRegionsCamera.current = mapCameraValue(map); };
        if (map.isMoving()) map.once('moveend', remember);
        else remember();
    }
    const syncCamera = useEffectEvent((map: maplibre.Map) => {
        const previous = appliedCamera.current;
        if (!visible) {
            if (previous?.mode && !mountainMode && (shortlist || regionKey)) {
                appliedCamera.current = undefined;
                previousView.current = undefined;
                terrainAnimation.current = undefined;
                zoomControl.current?.reset();
            } else if (previous) previous.visible = false;
            return;
        }
        const { clientWidth: width, clientHeight: height } = map.getContainer();
        if (!map.getLayer(pointLayer) || !width || !height || (mountainMode && !mountain)) return;
        const fromZoom = map.getZoom();
        const zoomedOut = fromZoom <= detailZoom.current - mountainZoomTransition;
        if (!mountainMode) detailZoom.current = resortDetailMinZoom;
        else if (mountain && (previous?.id !== mountain.id || !previous.mode || previous.width !== width || previous.height !== height
            || previous.mapped !== mountain.mapped)) {
            detailZoom.current = Math.min(resortDetailMinZoom, mountainCamera(mountain, width, height, mountainMode).zoom);
        }
        setFadeZoom(detailZoom.current);
        if (!mountainMode && regionalPins) setRegionalPins(false);
        followZoom();
        appliedCamera.current = { areas: cameraAreas, fitKey: cameraFitKey, id: selected?.id, key: searchedAreaKey,
            historyKey: cameraHistoryKey, visible: true, mode: mountainMode, mapped: mountain?.mapped, width, height, shortlist, regionKey };
        const historyChanged = cameraHistoryKey !== undefined && cameraHistoryKey !== previous?.historyKey;
        const selectionChanged = selected?.id !== previous?.id;
        if (previous && historyChanged) {
            appliedTerrainRequest.current = terrainRequest;
            // History entries for layer and perspective changes share one return camera.
            if (!mountainMode || selectionChanged) previousView.current = undefined;
            else if (!previous.mode) previousView.current ??= readCamera(map);
        }
        const fromPin = selectionChanged && pinSelection.current === selected?.id;
        if (selectionChanged) pinSelection.current = undefined;
        const showRequestedTerrain = mountainMode && !(previous && historyChanged) && terrainRequest
            && terrainRequest !== appliedTerrainRequest.current && selected?.id === terrainRequest.id;
        const zoomToRequestedLocation = !(previous && historyChanged) && locationRequest && locationRequest !== appliedLocationRequest.current;
        appliedLocationRequest.current = locationRequest;
        // Reframe a fitted comparison when the available map size changes.
        // A manual pan, tilt or zoom takes precedence over any further fits.
        const resized = previous && (previous.width !== width || previous.height !== height);
        const resizeRegions = resized && !previous.mode && fittedRegionsCamera.current === mapCameraValue(map);
        const frameRegions = regionKey && (previous?.regionKey !== regionKey || resizeRegions);
        if ((frameRegions || (shortlist && !previous?.shortlist)) && !mountainMode && !(camera && (!previous || historyChanged))) {
            previousView.current = undefined;
            terrainAnimation.current = undefined;
            zoomControl.current?.reset();
            frameResults(map, previous && !resizeRegions ? duration : 0, regionKey ? regionZoom : resortDetailMinZoom - 0.5);
            return;
        }
        if (previous?.mode && !mountainMode && !historyChanged) {
            const origin = previousView.current;
            previousView.current = undefined;
            terrainAnimation.current = undefined;
            // A gesture has already placed and oriented the regional camera.
            if (zoomedOut && !zoomToRequestedLocation && !drivingRequest && !selectionChanged) return;
            // An explicit return can land halfway through the transition with
            // a custom pitch. Do not apply the zoom curve to that camera.
            zoomControl.current?.reset();
            if (!zoomToRequestedLocation && !drivingRequest && (!selected || !selectionChanged)) {
                const area = previous.id && areasById.get(previous.id);
                map.easeTo({ ...origin ?? { center: area ? skiAreaMapPoint(area) : map.getCenter(),
                    zoom: pointZoom, bearing: 0, pitch: 0 }, duration });
                return;
            }
            map.jumpTo({ bearing: 0, pitch: 0 });
        }
        if (zoomToRequestedLocation) {
            if ('results' in locationRequest) fitAreas(map, fitResults, previous ? duration : 0);
            else fitLocation(map, locationRequest.place, previous ? duration : 0);
            return;
        }
        const fitDriving = !(previous && historyChanged) && drivingRequest && drivingRequest !== appliedDrivingRequest.current
            && driving && drivingApproach?.id === drivingRequest.id;
        appliedDrivingRequest.current = drivingRequest;
        if (fitDriving) {
            zoomControl.current?.reset();
            map.jumpTo({ pitch: 0, bearing: 0 });
            fitBounds(map, drivingRequest.bounds, previous ? duration : 0, undefined, 14);
            return;
        }
        // Map movements publish their camera without reapplying it to the live map.
        if (camera && !showRequestedTerrain && (!previous || historyChanged || !previous.visible)) {
            const atTarget = mapCameraValue(map) === encodeSkiMapCamera(camera);
            if (!atTarget || !previous || historyChanged) {
                if (!atTarget || map.isMoving()) {
                    zoomControl.current?.reset();
                    map.jumpTo(camera);
                }
                return;
            }
        }
        if (mountain && mountainMode) {
            if (showRequestedTerrain) {
                appliedTerrainRequest.current = terrainRequest;
                if (terrainRequest.feature && previous?.mode === mountainMode && !selectionChanged) return;
                if (terrainAnimation.current?.id === terrainRequest.id) return;
                if (!previous?.mode) previousView.current ??= terrainRequest.previousView ?? readCamera(map);
                terrainAnimation.current = terrainRequest;
            }
            // Keep a chosen landmark or manual framing when the details dock resizes the map.
            const autoFit = resized && previous.mode === mountainMode && mapCameraValue(map) ===
                encodeSkiMapCamera(mountainCamera(mountain, previous.width, previous.height, mountainMode));
            if (showRequestedTerrain || !previous?.mode || selectionChanged || autoFit || (!previous.mapped && mountain.mapped)) {
                zoomControl.current?.reset();
                map.easeTo({ ...mountainCamera(mountain, width, height, mountainMode), duration: previous && !resized ? duration : 0 },
                    { skiTerrainRequest: terrainRequest });
            } else if (previous.mode !== mountainMode) {
                map.easeTo({ pitch: mountainMode === '3d' ? zoomPitch(fromZoom, detailZoom.current) : 0, duration });
            }
        } else if (shortlist || regionKey) {
            return;
        } else if (searchedArea && (historyChanged || previous?.key !== searchedAreaKey)) {
            const center = maplibre.LngLat.convert(searchedArea.center);
            if (map.getCenter().distanceTo(center) > 0.1 || Math.abs(map.getZoom() - searchedArea.zoom) > 1e-5) {
                map.jumpTo({ center, zoom: searchedArea.zoom });
            }
        } else if (selected && (historyChanged || selectionChanged)) {
            if (!fromPin) {
                map.resize();
                map.easeTo({ center: skiAreaMapPoint(selected), zoom: Math.max(pointZoom, map.getZoom()), duration: previous ? duration : 0 });
            }
        } else if (!selected && !searchedArea) {
            // Pass filters update the results in the current view. Discovery filters can request a new fit.
            const refit = previous?.key === null && previous.fitKey !== cameraFitKey && previous.areas !== cameraAreas
                && (previous.areas.length !== cameraAreas.length || cameraAreas.some((area, index) => area.id !== previous.areas[index].id));
            if (historyChanged || !previous || refit) fitAreas(map, cameraAreas, previous ? duration : 0);
        }
    });
    const reportViewport = useEffectEvent((map: maplibre.Map) => {
        if (!visible || map.isMoving() || !map.getLayer(pointLayer) || (mountainMode && !mountain)) return;
        const next = readViewport(map);
        setViewport(previous => previous?.key === next?.key && previous?.camera === next?.camera ? previous : next);
        setMoving(false);
        if (!next) return;
        if (initializeArea) {
            setAppliedViewport(next);
            onSearchArea(next.key);
        } else if (next.camera) {
            const leaveMountain = Boolean(mountainMode && appliedCamera.current?.mode && !terrainAnimation.current
                && map.getZoom() <= detailZoom.current - mountainZoomTransition);
            if (leaveMountain) setBrowse3d(map.getPitch() > 0);
            onCameraChange(next.camera, leaveMountain);
        }
    });

    useEffect(() => {
        let map: maplibre.Map | undefined;
        let viewportFrame: number | undefined;
        let terrainFrame: number | undefined;
        function queueTerrainKey() {
            if (terrainFrame !== undefined) return;
            terrainFrame = requestAnimationFrame(() => {
                terrainFrame = undefined;
                if (map && !map.isMoving()) syncTerrainKey(map);
            });
        }
        let markerClickTimer: number | undefined;
        function queueViewport() {
            if (viewportFrame !== undefined) return;
            viewportFrame = requestAnimationFrame(() => {
                viewportFrame = undefined;
                if (map) reportViewport(map);
            });
        }
        // Let Strict Mode cancel the first setup without waiting for a paint
        // to start WebGL, the style request and the MapLibre worker.
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled || !container.current) return;
            let instance: maplibre.Map;
            try {
                instance = createSkiMap({
                    container: container.current, style: providerStyle(), transformStyle: skiGlobeStyle,
                    ...initialCamera(container.current),
                    pixelRatio: Math.min(window.devicePixelRatio, 1.5), fadeDuration: 0,
                    minZoom: skiMapMinZoom, maxZoom: skiMapMaxZoom,
                    attributionControl: false,
                }, current().wide);
            } catch {
                setRendererFailed(true);
                return;
            }
            map = instance;
            mapRef.current = instance;
            zoomControl.current = mountainZoom(instance);
            cameraReader.current = () => instance.getLayer(pointLayer) ? mapCameraValue(instance) : undefined;
            const canvas = instance.getCanvas();
            let lastPointer = '';
            canvas.addEventListener('pointerdown', event => { lastPointer = event.pointerType; });
            canvas.addEventListener('pointermove', event => { lastPointer = event.pointerType; });
            canvas.setAttribute('aria-describedby', 'ski-map-instructions');
            const focused = document.activeElement;
            if (focused && (focused === instance.getContainer() || focused === mapRegion.current)) canvas.focus({ preventScroll: true });
            previews.current = connectMapPreviews(instance, {
                identify: (point, pin) => identifyPreview(instance, point, pin),
                highlight: setCandidate,
                show: next => {
                    setPreview(next);
                    setHovered(next?.kind === 'area' ? next.area : undefined);
                },
            });
            const clearHover = previews.current.clear;
            const loadedOverlays = new Set<SkiMapOverlaySource>();
            let clickedMarker: string | undefined;
            const settleViewport = () => {
                const zoom = instance.getZoom();
                followZoom();
                trackPreviewZoom(instance);
                setMapZoom(zoom);
                if (zoom >= resortTerrainMinZoom && !instance.getSource(resortTerrainSource)) syncResortDetails(instance);
                queueViewport();
            };
            instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
            instance.addControl(skiMapAttribution(), 'bottom-right');
            recoveryRef.current = recoverBasemap(instance, {
                dataSources: new Set([sourceId, selectionSource, reliefSource, surfaceSource, imagerySource, naipDetailSource, snowDepthSource, resortTerrainSource, overviewSource, peakSource]),
                providerStyle,
                neutralStyle: () => {
                    const style = cartoRasterStyle('dark', '');
                    delete style.glyphs;
                    return skiGlobeStyle(undefined, style);
                },
            }, state => {
                setBasemap(state);
                if (state !== 'ready') setReady(false);
            });
            const revealResorts = () => {
                if (!instance.getSource(sourceId) || !instance.isSourceLoaded(sourceId)) return;
                instance.off('render', revealResorts);
                // Remove the notice in the first frame with loaded resort data.
                // A queued React update can wait behind several WebGL readbacks.
                flushSync(() => setReady(true));
            };
            instance.on('style.load', () => {
                clearHover();
                const data = current();
                passImages.current = undefined;
                passLayers.current = false;
                resortImages.current = undefined;
                addHighwayShieldImages(instance);
                ensureStatusImages(instance, data.colors);
                if (!instance.getSource(sourceId)) addAreaLayers(instance, data.points, data.selection);
                instance.on('render', revealResorts);
                syncPeaks(instance);
                syncPassBadges(instance);
                syncResortIcons(instance);
                loadedOverlays.clear();
                setTerrainUnavailable(false);
                setSurfaceUnavailable(false);
                setSnowDepthUnavailable(false);
                syncOverlays(instance);
                updateDrivingMap(instance);
                setResortTerrainUnavailable(false);
                if (current().mountainMode) syncResortDetails(instance);
                syncCamera(instance);
                settleViewport();
            });
            instance.on('resize', () => {
                syncCamera(instance);
                queueViewport();
            });
            instance.on('movestart', event => {
                // Programmatic fits and resizes also emit movestart. Only user input supersedes a pending lookup.
                if (event.originalEvent) located.current = current().terrainRequest;
                window.clearTimeout(markerClickTimer);
                clickedMarker = undefined;
                setMoving(true);
            });
            instance.on('zoom', () => trackPreviewZoom(instance));
            instance.on('moveend', event => {
                queueTerrainKey();
                if ('skiTerrainRequest' in event && event.skiTerrainRequest === terrainAnimation.current) terrainAnimation.current = undefined;
                settleViewport();
            });
            instance.on('projectiontransition', queueViewport);
            instance.on('idle', () => {
                syncTerrainKey(instance);
                for (const source of loadedOverlays) {
                    if (instance.getSource(source) && instance.isSourceLoaded(source)) revealOverlay(instance, source);
                }
            });
            instance.on('sourcedata', event => {
                const source = event.sourceId;
                if (source === surfaceSource && event.sourceDataType === 'metadata') setSurfaceUnavailable(false);
                if (event.sourceDataType === 'metadata' && source === instance.getLayer(regionalRoadLayer)?.source) syncPeaks(instance);
                if (source === reliefSource || source === snowDepthSource) {
                    if (event.sourceDataType === 'metadata') {
                        loadedOverlays.delete(source);
                        if (source === reliefSource) setTerrainUnavailable(false);
                        else setSnowDepthUnavailable(false);
                    }
                    const tile: maplibre.Tile | undefined = event.tile;
                    if (source === reliefSource ? tile?.dem : tile?.state === 'loaded') loadedOverlays.add(source);
                    if (loadedOverlays.has(source) && event.isSourceLoaded) revealOverlay(instance, source);
                }
                if (source === resortTerrainSource && event.isSourceLoaded) {
                    if (event.sourceDataType === 'content') setResortTerrainUnavailable(false);
                    queueTerrainKey();
                }
            });
            instance.on('webglcontextlost', () => setRendererFailed(true));
            instance.on('webglcontextrestored', () => setRendererFailed(false));
            instance.on('error', event => {
                const failedSource = 'sourceId' in event ? event.sourceId : undefined;
                if (failedSource === sourceId || failedSource === selectionSource) {
                    // MapLibre also counts a failed source as finished.
                    instance.off('render', revealResorts);
                    setMarkersFailed(true);
                    return;
                }
                // The viewport check handles individual missing tiles. Other
                // tiles for the same image can still be visible.
                if (failedSource === imagerySource && !('tile' in event)) reportImagery('failed');
                else if (failedSource === reliefSource) setTerrainUnavailable(true);
                else if (failedSource === surfaceSource) setSurfaceUnavailable(true);
                else if (failedSource === snowDepthSource) setSnowDepthUnavailable(true);
                else if (failedSource === resortTerrainSource) setResortTerrainUnavailable(true);
                else if (/webgl|context|worker/i.test(event.error?.message ?? '')) setRendererFailed(true);
            });
            instance.on('mousedown', event => {
                // The browser identifies the second press before it sends dblclick on release.
                // Docking the panel in between moves the canvas out from under the pointer.
                if (event.originalEvent.detail === 2 && clickedMarker) window.clearTimeout(markerClickTimer);
            });
            instance.on('click', event => {
                if (event.originalEvent.detail > 1) return;
                window.clearTimeout(markerClickTimer);
                clickedMarker = undefined;
                const data = current();
                const touch = lastPointer === 'touch' || ('pointerType' in event.originalEvent && event.originalEvent.pointerType === 'touch');
                clearHover();
                const item = drivingHit(instance, event.point, 0);
                const area = !item && closestArea(instance, event.point, data.areasById);
                if (!item && !area && inspectPoint(instance, event.point, touch)) return;
                const road = item ?? (!area && drivingHit(instance, event.point, 6));
                if (road) {
                    clearSearchTarget(data.terrainRequest);
                    drivingOpener.current = canvas;
                    setLayersOpen(false);
                    setInspection(undefined);
                    setSite(undefined);
                    setDrivingItem(road);
                    return;
                }
                if (!instance.getSource(sourceId) || !instance.isSourceLoaded(sourceId)) return;
                const target = area || (touch && closestArea(instance, event.point, data.areasById, 10));
                if (target) {
                    clickedMarker = target.id;
                    const open = () => {
                        const latest = current();
                        if (!latest.visible || !latest.areasById.has(target.id)) return;
                        setInspection(undefined);
                        setSite(undefined);
                        setDrivingItem(undefined);
                        if (target.id !== latest.selected?.id) pinSelection.current = target.id;
                        selectArea(target.id, canvas);
                    };
                    // Keep the marker under the pointer while a second click can still arrive on a narrow map.
                    if (!touch && data.willDockDetails) markerClickTimer = window.setTimeout(open, markerClickDelay);
                    else open();
                } else if (!clearSelection() && !data.mountainMode) selectArea();
            });
            instance.on('dblclick', event => {
                const { areasById } = current();
                const area = (clickedMarker && areasById.get(clickedMarker)) || closestArea(instance, event.point, areasById);
                clickedMarker = undefined;
                if (!area) return;
                event.preventDefault();
                window.clearTimeout(markerClickTimer);
                clearHover();
                showTerrain({ id: area.id, previousView: readCamera(instance) }, canvas);
            });
        });
        return () => {
            cancelled = true;
            if (viewportFrame !== undefined) cancelAnimationFrame(viewportFrame);
            if (terrainFrame !== undefined) cancelAnimationFrame(terrainFrame);
            window.clearTimeout(markerClickTimer);
            recoveryRef.current?.dispose();
            recoveryRef.current = null;
            previews.current?.dispose();
            previews.current = undefined;
            map?.remove();
            mapRef.current = null;
            zoomControl.current = undefined;
            cameraReader.current = null;
            passImages.current = undefined;
            resortImages.current = undefined;
            passLayers.current = false;
            appliedCamera.current = undefined;
            appliedDrivingRequest.current = undefined;
            terrainAnimation.current = undefined;
        };
    }, [attempt, cameraReader, clearSearchTarget, mapRegion, setHovered]);

    useEffect(() => {
        const map = mapRef.current;
        const source = map?.getSource<maplibre.GeoJSONSource>(sourceId);
        if (!map || !source) return;
        ensureStatusImages(map, colors);
        source.setData(points);
    }, [points, colors]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) syncAreaSelection(map, selection);
    }, [selection]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) syncOverlays(map);
    }, [terrain, snowDepth, duration, reliefRange, mountainMode, localArea, tilted, wants3d, imagery.source, fadeZoom, photoOpacity, terrainScale]);

    useEffect(() => {
        const map = mapRef.current;
        if (map && ready && mountain && imagery.source) return watchImagery(map, imagery.source, status => reportImagery(status));
    }, [ready, mountain, imagery.source]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) {
            syncCamera(map);
            reportViewport(map);
        }
    }, [camera, cameraAreas, cameraFitKey, navigationKey, restoreHistoryCamera, selected, searchedAreaKey, visible,
        terrainRequest, locationRequest, driving, drivingApproach, drivingRequest, mountain, mountainMode, wants3d, shortlist, regionKey]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) updateDrivingMap(map);
    }, [drivingGeoJson]);

    useEffect(() => {
        previews.current?.clear();
    }, [visible, showCameras, showPlaces, layersOpen, driving]);

    useEffect(() => {
        previews.current?.invalidate();
        const map = mapRef.current;
        if (map) syncPeaks(map);
    }, [peaks, units, mountain]);

    useEffect(() => {
        previews.current?.invalidate();
        const map = mapRef.current;
        if (map) {
            syncResortDetails(map);
            syncTerrainKey(map);
        }
    }, [terrainGroups, showResortTerrain, mountain]);

    // A feed refresh or expiring observation only changes the paint and motion.
    // Leave the camera and map sources alone while the user explores.
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !showResortTerrain) return;
        syncMountainStatus(map, localView, operations);
    }, [localView, operations, showResortTerrain]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        syncPassBadges(map);
        filterPassBadges(map, selected);
    }, [colors, selected]);

    useEffect(() => {
        // An interrupted pan can settle on the same viewport after the markers changed.
        if (mapRef.current && !moving) syncResortIcons(mapRef.current);
    }, [ready, basemap, colors, archive, coverage, visible, viewport, moving, hideMarkers, areasById, grouping]);

    const closeLayers = useCallback(() => {
        setLayersOpen(false);
        layersButton.current?.focus({ preventScroll: true });
    }, []);

    const closeDrivingInfo = useCallback(() => {
        setDrivingItem(undefined);
        restoreDrivingFocus();
    }, [restoreDrivingFocus]);
    const dismissOverlay = layersOpen ? closeLayers : selectedDrivingItem ? closeDrivingInfo : undefined;

    useEffect(() => {
        const region = mapRegion.current;
        if (!dismissOverlay || !region) return;
        const dismissOutsideMap = (event: Event) => {
            if (layersOpen && event.target instanceof Node && !region.contains(event.target)) setLayersOpen(false);
        };
        // Let the map's own controls handle Escape first. Focus can also move
        // to the enclosing region in WebKit or to its Resort details button.
        const dismissFromRegion = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Element) || event.target.closest('dialog') || !region.contains(event.target)) return;
            event.preventDefault();
            dismissOverlay();
        };
        document.addEventListener('keydown', dismissFromRegion);
        document.addEventListener('pointerdown', dismissOutsideMap);
        document.addEventListener('focusin', dismissOutsideMap);
        return () => {
            document.removeEventListener('keydown', dismissFromRegion);
            document.removeEventListener('pointerdown', dismissOutsideMap);
            document.removeEventListener('focusin', dismissOutsideMap);
        };
    }, [dismissOverlay, layersOpen, mapRegion]);

    function retryMap() {
        container.current?.focus({ preventScroll: true });
        setViewport(undefined);
        setMoving(false);
        setReady(false);
        setBasemap('loading');
        setRendererFailed(false);
        setMarkersFailed(false);
        setAttempt(value => value + 1);
    }

    function retrySkiTerrain() {
        const map = mapRef.current;
        if (!map) return;
        map.getCanvas().focus({ preventScroll: true });
        setResortTerrainUnavailable(false);
        syncResortTerrain(map, pointLayer, terrainGroups, true, terrainStyle);
    }

    const failed = rendererFailed || markersFailed;
    const state = failed ? 'error' : !ready || basemap === 'loading' ? 'loading' : basemap === 'unavailable' ? 'degraded' : 'ready';
    const interactive = visible && ready && !failed;
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map || !interactive || !highlightArea) return;
        // A single non-interactive overlay keeps the marker hit areas and the selection unchanged.
        const element = document.createElement('span');
        element.className = 'ski-marker-highlight';
        element.dataset.areaId = highlightArea.id;
        element.setAttribute('aria-hidden', 'true');
        const marker = new maplibre.Marker({ element, opacityWhenCovered: 0, subpixelPositioning: true })
            .setLngLat(skiAreaMapPoint(highlightArea)).addTo(map);
        return () => { marker.remove(); };
    }, [interactive, highlightArea]);
    const showReliefError = interactive && mapZoom >= reliefMinZoom && terrain && terrainUnavailable;
    const showSurfaceError = interactive && mapZoom >= reliefMinZoom && tilted && surfaceUnavailable;
    const showSnowDepthError = interactive && snowDepth && snowDepthUnavailable
        && mapZoom >= snowDepthMinZoom && mapZoom < snowDepthMaxZoom;
    const showSkiTerrainError = interactive && showResortTerrain && resortTerrainUnavailable && mapZoom >= resortTerrainMinZoom;
    const motionPaths = interactive && showResortTerrain && !showSkiTerrainError && motionEnabled && !regionalPins
        && (detail || activePaths?.lifts.length) ? activePaths : undefined;
    const motionKey = motionPaths && sceneKey;
    const showMapWarning = showReliefError || showSurfaceError || showSnowDepthError || showSkiTerrainError;
    const showStatusKey = interactive && showResortTerrain && !showSkiTerrainError && Boolean(motionKey || closureLabel);
    const showOverview = interactive && mountain && !showSkiTerrainError && (!mountain.mapped || (showResortTerrain && !detail));
    // Applying a filter can resize the viewport through the header. A reflow alone does not prompt another search.
    const sameAppliedCamera = viewport?.camera && viewport.camera === appliedViewport?.camera && searchedAreaKey === appliedViewport?.key;
    const areaApplied = Boolean(searchedAreaKey && (searchedAreaKey === viewport?.key || sameAppliedCamera));
    const areaResultCount = areaApplied && !shortlist ? fitResults.length : interactive ? previewCount : undefined;
    function searchViewport() {
        const map = mapRef.current;
        if (!interactive || !map || map.isMoving() || !map.getLayer(pointLayer)) return;
        const latest = readViewport(map);
        if (!latest || latest.key === searchedAreaKey) return;
        setAppliedViewport(latest);
        onSearchArea(latest.key);
    }
    const indyDiscounts = passSelection.passes?.length === 1 && passSelection.passes[0] === 'indy-discounts';
    const containsDrivingPoint = layersOpen && driving && viewport ? skiMapAreaContains(viewport.area) : undefined;
    const drivingItems = containsDrivingPoint ? drivingFeatures
        .filter(feature => mapZoom >= visibleDrivingZoom(feature) && containsDrivingPoint(feature.point))
        .map(feature => ({ id: feature.id, label: `${mapDrivingLabel(feature)} · ${feature.label}` })) : [];
    function refitMountain() {
        clearSearchTarget(terrainRequest);
        setSite(undefined);
        setInspection(undefined);
        const map = mapRef.current;
        if (!map || !mountain || !mountainMode) return;
        if (networkFailed) {
            retryNetwork();
            return;
        }
        const { clientWidth, clientHeight } = map.getContainer();
        zoomControl.current?.reset();
        map.easeTo({ ...mountainCamera(mountain, clientWidth, clientHeight, mountainMode), duration });
    }
    function exitMountain() {
        mapRef.current?.getCanvas().focus({ preventScroll: true });
        onMountainMode();
    }
    function clearPlace() {
        setSite(undefined);
        restoreMapFocus(site?.opener);
    }
    function locateFeature(feature: MountainTarget | CameraPin | PlaceTarget, opener?: HTMLElement) {
        clearSearchTarget(terrainRequest);
        clearMapPreview();
        const map = mapRef.current;
        if (!map || !mountain || !mountainMode) return;
        const { clientWidth, clientHeight } = map.getContainer();
        if ('paths' in feature) inspect([namedTerrainHit(mountain, feature)], opener ?? map.getCanvas());
        else setInspection(undefined);
        setDrivingItem(undefined);
        setSite('place' in feature ? { ...feature, opener } : undefined);
        if ('place' in feature) {
            setShowPlaces(true);
            const outline = feature.building?.outline ?? feature.place.outline;
            const fit = outline
                ? fitMountainOutline(outline, clientWidth, clientHeight, map.getBearing())
                : { center: feature.building?.point ?? feature.place.point, zoom: skiMapMaxZoom };
            map.easeTo({ center: fit.center, zoom: Math.max(detailZoom.current, fit.zoom), duration });
            return;
        }
        if ('point' in feature) {
            setShowCameras(true);
            cameras?.open(feature.index);
        }
        const pointZoom = 'point' in feature && feature.areaOnly ? 13 : 14.5;
        const target = 'paths' in feature
            ? mountainCamera({ ...mountain, outline: feature.paths.flat() }, clientWidth, clientHeight, mountainMode, map.getBearing())
            : { center: 'point' in feature ? feature.point : feature.landmark.point, zoom: Math.max(map.getZoom(), pointZoom) };
        // Leave the skier's orientation alone while centering a landmark or line.
        if ('landmark' in feature) map.getCanvas().focus({ preventScroll: true });
        map.easeTo({ center: target.center, zoom: Math.max(detailZoom.current, target.zoom), duration });
    }
    // The fitter, local network, places and cameras can finish in any order.
    // Only consume the latest request, and never refocus it after a manual pan.
    const locateSearch = useEffectEvent(() => {
        const map = mapRef.current;
        if (!map || !mountain || !terrainRequest?.feature || terrainRequest.id !== mountain.id ||
            terrainRequest === located.current) return;
        const [kind, name, location] = terrainRequest.feature;
        let target: MountainTarget | PlaceTarget | CameraPin | undefined;
        if (location?.place !== undefined) {
            const place = places.data?.places[location.place];
            if (!place) return;
            const building = location.building === undefined ? undefined : place.buildings?.[location.building];
            target = { place, name: building ? place.name : name, building };
        } else if (location?.camera !== undefined) {
            target = cameras?.pins.find(pin => pin.index === location.camera);
        } else if (location?.point) {
            target = { name, landmark: { kind: kind === 'Peak' ? 'peak' : 'base', name, title: kind, point: location.point } };
        } else if (location?.segment !== undefined) {
            const line = (kind === 'Lift' ? mountain.lifts : [...mountain.runs, ...mountain.trails])[location.segment];
            if (line && !normalizeSkiSearch(line.name)) target = { name, type: kind === 'Lift' ? 'lift' : 'trail', paths: [line.path] };
        } else {
            const type = kind === 'Lift' ? 'lift' : 'trail';
            target = mountainTargets(mountain, true, true).flatMap(group => group.items)
                .find(item => 'paths' in item && item.type === type && item.name === name);
        }
        if (!target) return;
        locateFeature(target, map.getCanvas());
        if (location?.point) setLandmark(terrainRequest.feature);
    });
    useEffect(() => {
        if (!interactive || !terrainRequest?.feature || terrainRequest.id !== mountain?.id || located.current === terrainRequest) return;
        const frame = requestAnimationFrame(() => locateSearch());
        return () => cancelAnimationFrame(frame);
    }, [interactive, terrainRequest, mountain, places.data, cameras?.pins]);
    useEffect(() => {
        const map = mapRef.current;
        const point = landmark?.[2]?.point;
        if (!map || !interactive || !landmark || !point) return;
        const element = document.createElement('span');
        element.className = 'ski-search-landmark';
        element.textContent = (landmark[2]?.approximate ? 'Approx. ' : '') + landmark[1];
        const marker = new maplibre.Marker({ element, anchor: 'bottom' }).setLngLat(point).addTo(map);
        return () => { marker.remove(); };
    }, [interactive, landmark]);
    function showFeature(hit: Inspection['hits'][number], paths?: [number, number][][]) {
        const map = mapRef.current;
        if (!map) return;
        const { clientWidth, clientHeight } = map.getContainer();
        if (paths && inspection?.view) {
            const { center, zoom } = mountainCamera({ ...inspection.view, outline: paths.flat() }, clientWidth, clientHeight,
                tilted ? '3d' : '2d', map.getBearing());
            map.easeTo({ center, zoom, duration });
        } else if (paths) {
            const bounds = new maplibre.LngLatBounds();
            for (const path of paths) for (const point of path) bounds.extend(point);
            map.fitBounds(bounds, { padding: Math.min(60, clientHeight / 4), bearing: map.getBearing(), duration });
        } else if (hit.point) map.easeTo({ center: hit.point, duration });
    }
    function changePerspective(mode: MountainMode) {
        zoomControl.current?.resetTilt();
        if (mountainMode) return onMountainMode(mode);
        const threeD = mode === '3d';
        const map = mapRef.current;
        if (!map) return;
        setBrowse3d(threeD);
        if (threeD) map.setMaxPitch(null);
        map.easeTo({ pitch: threeD ? zoomPitch(map.getZoom(), resortDetailMinZoom) : 0, duration });
    }
    const previousButton = <SkiIconButton icon="back" label="Previous view" hint="Return to previous map view" showLabel
        className="ski-mountain-back" onClick={exitMountain} />;
    return <div className="ski-map" data-mountain={mountainMode} onClickCapture={event => {
        if (!(event.target instanceof Element)) return;
        if (event.detail > 0 && previews.current?.cancelledPress() &&
            event.target.closest('.ski-place-pin, .ski-camera-pin, .ski-area-group')) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const button = event.target.closest<HTMLElement>('.ski-place-pin, .ski-camera-pin');
        const map = mapRef.current;
        if (!button || !map) return;
        clearSearchTarget(terrainRequest);
        clearMapPreview();
        setInspection(undefined);
        setDrivingItem(undefined);
        setSite(undefined);
        // Enter, Space and the visible symbol always activate the named pin.
        if (event.detail === 0) return;
        const bounds = map.getCanvas().getBoundingClientRect();
        const point = { x: event.clientX - bounds.x, y: event.clientY - bounds.y };
        const line = lineUnderPin(map, button, point, localView);
        if (!line) return;
        event.preventDefault();
        event.stopPropagation();
        inspect(line.hits, map.getCanvas(), line.ambiguous ? button : undefined);
    }} onKeyDown={event => {
        if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('dialog'))) return;
        if (dismissOverlay) {
            event.preventDefault();
            event.stopPropagation();
            dismissOverlay();
            return;
        }
        if (landmark) {
            event.preventDefault();
            event.stopPropagation();
            setLandmark(undefined);
            return;
        }
        if (inspection) {
            event.preventDefault();
            event.stopPropagation();
            clearInspection();
            return;
        }
        if (site) {
            event.preventDefault();
            event.stopPropagation();
            clearPlace();
            return;
        }
        if (!selected) return;
        event.preventDefault();
        clearMapPreview();
        if (mountainMode) exitMountain();
        else if (selected) {
            onSelect();
            mapRef.current?.getCanvas().focus({ preventScroll: true });
        }
    }}>
        <div className="ski-map-actions">
            {mountain && interactive ? <SkiMountainTools view={mountain} units={units} peaks={peaks} network={resortTerrain}
                photoLabel={photoMode === 'mapterhorn' || imageryMode === 'sentinel-2' ? 'Imagery' : 'Aerial'}
                photoActive={imageryMode !== 'terrain'} cameras={cameras?.pins} places={places.data?.places} onLocate={locateFeature}
                onPhoto={() => onLayerChange('imagery', imageryMode === 'terrain' ? photoMode : undefined)}>
                {previousButton}
            </SkiMountainTools> : mountainMode ? previousButton : <div className="ski-map-search-tools">
                {coverageName ? <div className="ski-map-coverage"><strong>{coverageName}</strong>
                    <span>{coverage?.size ? 'Included / partners' : 'No partners in these regions'} · <time>{tripDate ?? 'Today'}</time></span>
                    {!!coverage?.size && <ul aria-label="Pass access key">
                        <li>Included</li><li>Conditional</li><li>Unavailable</li><li>Unknown</li>
                    </ul>}
                </div> : <SkiMapAreaControl count={areaResultCount}
                    areaSelected={Boolean(searchedArea)} areaApplied={areaApplied} moving={interactive && moving} checkingReports={searchReportsPending}
                    onSearch={searchViewport} onClear={onClearArea} />}
                {interactive && (colors === 'operatingStatus' || colors === 'dailySnow') && <details className="ski-map-status-key">
                    <summary className="ski-control">{colors === 'dailySnow' ? 'Snow key' : 'Status key'}</summary>
                    <ul aria-label={colors === 'dailySnow' ? 'Daily snow forecast map key' : 'Operating status map key'} className="ski-layer-key-list">
                        {markerLegend(colors, units).map(({ color, glyph, label }) => <li key={label}>
                            <span aria-hidden="true" style={{ color }}>{glyph ?? '●'}</span> {label}
                        </li>)}
                    </ul>
                </details>}
                {onCompareRegions && <button type="button" className="ski-control ski-compare-regions" onClick={onCompareRegions}>
                    <SkiIcon name="compare" />Compare regions
                </button>}
            </div>}
            <div className="ski-map-utilities" role="group" aria-label="Map controls">
                {(mountainMode || localArea || tilted) && <div className="ski-mountain-modes" role="group" aria-label="Mountain view">
                    {(['2d', '3d'] as const).map(mode => <button key={mode} className="ski-control" type="button"
                        aria-pressed={mode === (wants3d ? '3d' : '2d')} title={mode === '3d' ? 'Explore in 3D' : 'Overhead view'}
                        onClick={() => changePerspective(mode)}>{mode.toUpperCase()}</button>)}
                </div>}
                {(mountainMode || Boolean(camera?.bearing)) && <button type="button" className="ski-control ski-north"
                    aria-label="North up" title="North up" disabled={!interactive || Boolean(mountainMode && !mountain)}
                    onClick={() => {
                        mapRef.current?.getCanvas().focus({ preventScroll: true });
                        mapRef.current?.easeTo({ bearing: 0, duration });
                    }}>{ready && <SkiMountainCompass mapRef={mapRef} />}N</button>}
                {mountainMode ? <SkiIconButton icon="fit" label="Refit mountain" disabled={!interactive || !mountain} onClick={() => refitMountain()} />
                    : <SkiIconButton icon="fit" label={regionKey ? 'Fit regions' : shortlist ? 'Fit shortlist' : 'Fit results'} showLabel className="ski-fit-button"
                        aria-description="Move the map to frame the existing results."
                        disabled={!interactive || !fitResults.length} onClick={() => {
                            if (mapRef.current) frameResults(mapRef.current, duration, regionKey ? regionZoom : shortlist ? resortDetailMinZoom - 0.5 : pointZoom);
                        }} />}
                <SkiIconButton ref={layersButton} icon="layers" label="Layers" hint="Map layers"
                    aria-haspopup="dialog" aria-expanded={layersOpen} aria-controls={layersOpen ? 'ski-map-layers' : undefined}
                    data-active={layersModified || layersOpen || undefined}
                    aria-description={layersModified ? 'Custom map layers' : undefined}
                    onClick={() => { if (layersOpen) closeLayers(); else setLayersOpen(true); }} />
            </div>
            {layersOpen && <SkiLayerPanel mapRef={mapRef} colors={colors} units={units} indyDiscounts={indyDiscounts} comparingRegions={!!regionKey}
                naip={naip} photoOpacity={photoOpacity} terrainScale={mountainMode === '3d' ? terrainScale : undefined}
                onInspect={hit => { if (layersButton.current) inspect([hit], layersButton.current); }}
                showPlaces={showPlaces} onPlacesChange={places.data ? setShowPlaces : undefined}
                showCameras={showCameras} onCamerasChange={cameras && setShowCameras}
                terrain={terrain} snowDepth={snowDepth} resortTerrain={resortTerrain} peaks={peaks} conventions={terrainConventions}
                driving={driving} drivingItems={drivingItems} mountain={localView} focused={Boolean(mountain)} imagery={focusedArea && imagery}
                motionEnabled={motionEnabled} illustrative={Boolean(activePaths?.examples.lifts.size || activePaths?.examples.runs.size)}
                onMotionChange={canAnimate ? setAnimate : undefined} operations={operations}
                drivingCatalogStatus={drivingData?.catalogFailed ? 'failed' : drivingData?.catalog ? undefined : 'loading'} onDrivingItem={id => {
                    drivingOpener.current = layersButton.current;
                    setLayersOpen(false);
                    setInspection(undefined);
                    setSite(undefined);
                    clearSearchTarget(terrainRequest);
                    setDrivingItem(id);
                }}
                onChange={(key, value) => {
                    if (key === 'driving' && !value) setDrivingItem(undefined);
                    onLayerChange(key, value);
                }} onClose={closeLayers} />}
        </div>
        <p id="ski-map-instructions" className="sr-only">Use the arrow keys to move the map. Use the zoom buttons or plus and minus keys to zoom.
            Right-drag or use Shift with the arrow keys to rotate and tilt. Choose 3D to tilt a mountain.
            {mountainMode ? ' Choose Go to for named lifts, runs and places. Escape closes one preview or selection at a time.'
                : ' Use Layers to inspect visible peaks and terrain. Browse Results to select areas by name.'}</p>
        <div ref={container} tabIndex={-1} className="h-full w-full" data-testid="ski-status-map" data-map-state={state} />
        {interactive && !hideMarkers && grouping && <SkiAreaGroups mapRef={mapRef} groups={grouping.groups} selected={selected}
            coverage={coverage} statuses={markerStatuses} duration={duration} />}
        {motionPaths && <SkiMountainMotion mapRef={mapRef} paths={motionPaths} onSceneChange={setSceneKey} runsVisible={terrainConventions.length > 0} />}
        {interactive && localView && (mountain || (tilted && localView.mapped)) &&
            <SkiMountainLabels mapRef={mapRef} view={localView} units={units} peaks={peaks} preview={!mountain}
                places={showPlaces && places.data ? { sites: places.data.places, selected: site, onChoose: locateFeature } : undefined}
                network={showResortTerrain} operations={operations} cameras={showCameras ? cameras : undefined} />}
        {interactive && inspection && <SkiFeatureDetails key={inspection.hits.map(hit => hit.key).join('|')} inspection={inspection}
            mapRef={mapRef} dock={featureDock} units={units} area={inspectedArea}
            conditions={conditions} planning={planning} onShow={showFeature} onClear={clearInspection}
            onChoose={hit => setInspection({ ...inspection, hits: [hit], pin: undefined })} />}
        {selectedDrivingItem && <SkiDrivingMapCard feature={selectedDrivingItem} features={drivingFeatures}
            now={drivingData?.now ?? 0} onSelect={setDrivingItem} onClose={closeDrivingInfo} />}
        {interactive && candidate?.kind === 'terrain' && <span className="ski-preview-point" aria-hidden="true"
            style={{ left: candidate.anchor.x, top: candidate.anchor.y }} />}
        {interactive && !layersOpen && preview && <SkiMapPreview key={preview.key} preview={preview}>
            {preview.kind === 'area' && hovered && hovered.id !== selected?.id && areasById.has(hovered.id) &&
                <SkiAreaPopup area={hovered} report={conditions.reports.get(hovered.id)} status={statuses.get(hovered.id) ?? 'unknown'}
                    now={conditions.now} facts={markerFacts(hovered, colors, units, { ...conditions, tripDate },
                        passSelection, coverage?.get(hovered.id), coverageName)} />}
            {preview.kind === 'terrain' && !inspection?.hits.some(hit => hit.key === preview.key) &&
                <div className="ski-area-popup-hover"><div className="maplibregl-popup-content">
                    {preview.hit.type === 'peak' ? peakLabel(preview.hit, units)
                        : terrainReport(preview.hit, localView, mountain || operations?.hasInventory ? operations : undefined).label}
                </div></div>}
            {roadPreview && roadPreview.id !== drivingItemId && (roadPreview.kind === 'camera'
                ? <DrivingCameraPreview camera={roadPreview.camera} now={drivingData?.now ?? 0} units={units} />
                : <p>{roadPreview.label} · {mapDrivingLabel(roadPreview)}</p>)}
            {preview.kind === 'camera' && showCameras && cameras && cameras.opened === undefined &&
                <cameras.Preview index={preview.index} cameras={cameras} units={units} />}
            {preview.kind === 'label' && <p>{preview.label}</p>}
        </SkiMapPreview>}
        <div className="ski-map-notices">
            {(state !== 'ready' || showMapWarning) && <div
                className="pointer-events-auto w-fit max-w-full rounded-md border border-slate-600 bg-[#152230] px-3 py-2 text-sm text-slate-100"
                role={failed ? 'alert' : 'status'}>
                {failed && <p>{markersFailed && !rendererFailed ? 'Resort markers unavailable.' : 'Map unavailable.'} <button type="button"
                    className="min-h-11 text-cyan-200 underline" onClick={retryMap}>Retry map</button></p>}
                {state === 'loading' && <p>Loading map…</p>}
                {state === 'degraded' && <p>Background unavailable. <button type="button" className="min-h-11 text-cyan-200 underline"
                    onClick={() => recoveryRef.current?.retry()}>Retry background</button></p>}
                {showReliefError && <p>Terrain relief unavailable.</p>}
                {showSurfaceError && <p>3D surface unavailable. Switch to 2D and back to retry.</p>}
                {showSnowDepthError && <p>Snow depth unavailable.</p>}
                {showSkiTerrainError && <p><span>Ski terrain unavailable.</span> <button type="button" className="min-h-11 text-cyan-200 underline"
                    onClick={retrySkiTerrain}>Retry ski terrain</button></p>}
            </div>}
            {interactive && site && mountain && places.data && <SkiPlaceDetails area={mountain.id} target={site}
                data={places.data} mapRef={mapRef} onClear={clearPlace}
                onLocate={next => locateFeature(next, site.opener)} />}
            {interactive && places.data === null && <p className="ski-mountain-note" role="status">
                Resort places unavailable. <button type="button" className="pointer-events-auto text-cyan-200 underline" onClick={places.retry}>Retry places</button>
            </p>}
            {interactive && mountainMode && !mountain && <p className="ski-mountain-note" role="status">Loading mountain…</p>}
            {interactive && mountain && terrainScale > 1 && !showSurfaceError &&
                <p className="ski-mountain-note">{terrainScale}× vertical exaggeration</p>}
            {interactive && mountain && imageryMode !== 'terrain' && !(layersOpen && imagery.notice) && <p className="ski-mountain-note" role="status">
                {imagery.notice ? <ImageryNotice imagery={imagery} />
                    : imageryMode === 'esri' ? <>Powered by Esri · {esriCredits}</>
                    : imageryMode === 'naip' ? 'USDA NAIP · USGS The National Map · Dates vary'
                    : imageryMode === 'mapterhorn' ? '© Mapterhorn imagery · Dates vary'
                    : imagery.capture && <>Modified Copernicus Sentinel-2 · Captured <time dateTime={imagery.capture.datetime}>{imagery.capture.date}</time></>}
                {!imagery.notice && <> · © OpenStreetMap · © CARTO</>}
            </p>}
            {interactive && !mountainMode && networkFailed && <p className="ski-mountain-note" role="status">
                Mountain details unavailable. <button type="button" className="pointer-events-auto min-h-11 text-cyan-200 underline"
                    onClick={() => {
                        mapRef.current?.getCanvas().focus({ preventScroll: true });
                        retryNetwork();
                    }}>Retry mountain</button>
            </p>}
            {(showStatusKey || showOverview) && <div className="ski-mountain-note">
                {!mountain && localArea && <p className="truncate text-slate-300">{localArea.name}</p>}
                {showStatusKey && <div className="ski-mountain-key" role="group" aria-label={motionKey === 'illustrative' || motionKey === 'zoom' ? 'Lift and run motion' : 'Reported lift and run status'}>
                    {motionKey === 'zoom' ? <span>Zoom in to see motion</span> : motionKey &&
                        <span><span aria-hidden="true" className="text-amber-300">•••</span> {motionKey === 'illustrative' ? 'Illustrative motion' : 'Moving means open'}</span>}
                    {closureLabel && <span><span aria-hidden="true" className="inline-block w-4 border-t-[3px] border-[#9da7b0] align-middle" /> {closureLabel}</span>}
                </div>}
                {showOverview && <p>{networkFailed ? 'Landmarks unavailable · Refit to retry' : !mountain.mapped ? 'No mapped runs or lifts' :
                    mountain.lifts.length ? 'Lift overview · Zoom in for runs' : 'Trail overview · Zoom in for detail'}</p>}
            </div>}
        </div>
    </div>;
}
