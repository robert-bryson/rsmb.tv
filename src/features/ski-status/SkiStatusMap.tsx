import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { administrativeBounds, type GeographicBounds } from '../../../shared/geography/administrativeBounds';
import type { DrivingApproach } from '../../../shared/skiDrivingCatalog';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { cartoRasterStyle, cartoVectorStyleUrl } from '../../maps/cartoBasemaps';
import { globeOverviewZoom, projectVisibleGlobeLocation } from '../../maps/globe';
import type { MapCamera } from '../../maps/mapCamera';
import * as maplibre from '../../maps/maplibre';
import { recoverBasemap, type BasemapState } from '../../maps/recoverBasemap';
import { distanceSquared, type TooltipPoint } from '../../maps/screenGeometry';
import { filterSkiAreasInMapArea, skiAreaBounds, type SkiPassSelection, type SkiUnits } from './browse';
import { skiAreaMapPoint, skiAreas, type SkiArea } from './catalog';
import { tripForecastSummary } from './conditionEvidence';
import type { Conditions, ResortStatus } from './conditions';
import { drivingHit, drivingMapData, mapDrivingLabel, syncDrivingMap, visibleDrivingZoom } from './drivingMapLayers';
import { approachLine, drivingMapFeatures } from './drivingView';
import { SkiDrivingMapCard } from './SkiDrivingMapCard';
import type { SkiDriving } from './useSkiDriving';
import { markerLegend, type MarkerMode } from './mapAppearance';
import { localSkiDate } from './localSkiDate';
import { skiMapAttribution } from './mapAttribution';
import { mountainCamera, mountainPitch, mountainWeight, zoomPitch, type MountainMode } from './mountainView';
import { mountainZoom } from './mountainZoom';
import { esriCredits, type ImageryMode } from './resortImagery';
import { nearbySkiArea, overviewSource, resortFootprintLayer, resortTerrainLabel, resortTerrainSource, syncMountainStatus, syncResortTerrain, visibleTerrainConventions } from './resortTerrain';
import { mountainZoomTransition, resortDetailMinZoom, resortPreviewMinZoom, resortTerrainGroups, resortTerrainMinZoom, type TerrainConvention } from './resortTerrainData';
import { matchesSkiLocation, skiRegionName } from './skiGeography';
import { captureSkiMapArea, encodeSkiMapArea, encodeSkiMapCamera, readSkiMapArea, skiMapAreaContains, skiMapMaxZoom, skiMapMinZoom, type SkiMapArea } from './skiMapArea';
import { addAreaLayers, addPassBadges, addResortImages, areaFeatures, filterPassBadges, loadPassImages, loadResortImages, markerLayers,
    pointLayer, resortIconLayer, selectionSource, sourceId } from './skiMapLayers';
import { imagerySource, reliefMinZoom, reliefSource, revealSkiMapOverlay, snowDepthMaxZoom, snowDepthMinZoom, snowDepthSource, surfaceSource, syncSkiMapOverlays,
    watchImagery, type SkiMapOverlaySource } from './skiMapOverlays';
import { addHighwayShieldImages, regionalRoadLayer, skiGlobeStyle, stateBoundaryLayer } from './skiMapStyle';
import { isPeakLayer, mountainPeakLabel, peakSource, syncPeakLayers } from './skiPeakLayers';
import { SkiAreaPopup } from './SkiAreaPopup';
import { SkiIconButton } from './SkiIcon';
import { ImageryNotice, SkiLayerPanel, type SetSkiLayer } from './SkiLayerPanel';
import { SkiMapAreaControl } from './SkiMapAreaControl';
import { SkiMountainCompass, SkiMountainLabels } from './SkiMountainLabels';
import { SkiMountainMotion, type MotionKey } from './SkiMountainMotion';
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
    previousView?: MapCamera;
}

export interface SkiDrivingRequest {
    id: string;
    bounds: GeographicBounds;
}

interface Props {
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
    layersModified: boolean;
    searchedArea?: SkiMapArea;
    searchedAreaKey: string | null;
    initializeArea: boolean;
    willDockDetails: boolean;
    terrainRequest?: SkiTerrainRequest;
    mountainMode?: MountainMode;
    imageryMode?: ImageryMode;
    captureId?: string;
    onMountainMode: (mode?: MountainMode) => void;
    locationRequest?: { place: string };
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
    onZoomLocation: (place: string) => void;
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
    hovered, onHover: setHovered, highlighted, nearby, onNearbyChange, planning, shortlist, tripDate,
    visible, layersModified, searchedArea, searchedAreaKey, initializeArea, willDockDetails, terrainRequest, locationRequest, camera, navigationKey, restoreHistoryCamera,
    driving = false, drivingData, drivingApproach, drivingRequest, mountainMode, imageryMode = 'terrain', captureId, onMountainMode,
    cameraReader, mapRegion, onCameraChange, onSearchArea, onClearArea, onSelect, onShowTerrain, onZoomLocation, onLayerChange }: Props) {
    const container = useRef<HTMLDivElement>(null);
    const layersButton = useRef<HTMLButtonElement>(null);
    const mapRef = useRef<maplibre.Map | null>(null);
    const recoveryRef = useRef<ReturnType<typeof recoverBasemap> | null>(null);
    const passImages = useRef<ReturnType<typeof loadPassImages> | undefined>(undefined);
    const resortImages = useRef<{ archive?: SkiArchive; loading: ReturnType<typeof loadResortImages> }>(undefined);
    const passLayers = useRef(false);
    const terrainPopupRef = useRef<maplibre.Popup | undefined>(undefined);
    const appliedCamera = useRef<{
        areas: readonly SkiArea[]; fitKey: string; id?: string; key: string | null; historyKey?: string; visible: boolean;
        mode?: MountainMode; mapped?: boolean; width: number; height: number; shortlist?: boolean;
    }>(undefined);
    const appliedTerrainRequest = useRef<Props['terrainRequest']>(undefined);
    const terrainAnimation = useRef<SkiTerrainRequest>(undefined);
    const appliedLocationRequest = useRef<Props['locationRequest']>(undefined);
    const appliedDrivingRequest = useRef<Props['drivingRequest']>(undefined);
    const drivingOpener = useRef<HTMLElement | null>(null);
    const hoverDismissal = useRef<number>(undefined);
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
    const imagery = useResortImagery(visible ? focusedArea : undefined, imageryMode, captureId);
    const reportImagery = useEffectEvent(imagery.onTileStatus);
    const localArea = focusedArea ?? (detail && resortTerrain && visible ? nearby : undefined);
    const { view: localView, operations, activePaths, closureLabel, networkFailed, retryNetwork } =
        useMountainView(localArea, conditions, { detail, planning });
    // Only explicit focus may hide other resorts or refit the camera.
    const mountain = mountainMode ? localView : undefined;
    const reliefRange = localView?.range ?? nearby?.location.mappedTerrain?.elevationM;
    const [layersOpen, setLayersOpen] = useState(false);
    const [drivingItemId, setDrivingItem] = useState<string>();
    const [terrainConventions, setTerrainConventions] = useState<readonly TerrainConvention[]>([]);
    if (!visible && layersOpen) setLayersOpen(false);
    const keepHoverOpen = useCallback(() => {
        window.clearTimeout(hoverDismissal.current);
        hoverDismissal.current = undefined;
    }, []);
    const dismissHover = useCallback(() => {
        // Leave time for the pointer to travel from the marker into its preview.
        hoverDismissal.current ??= window.setTimeout(() => {
            hoverDismissal.current = undefined;
            setHovered(undefined);
        }, 220);
    }, [setHovered]);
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
    const hideMarkers = Boolean(mountain && !regionalPins);
    const forecast = useMemo(() => colors === 'dailySnow' ? { conditions, units, date: tripDate } : undefined, [colors, conditions, units, tripDate]);
    const points = useMemo(() => areaFeatures(hideMarkers ? [] : areas, colors, statuses, passSelection, forecast),
        [hideMarkers, areas, colors, statuses, passSelection, forecast]);
    const selection = useMemo(() => areaFeatures(!hideMarkers && selected ? [selected] : [], colors, statuses, passSelection, forecast),
        [hideMarkers, selected, colors, statuses, passSelection, forecast]);
    const drivingFeatures = useMemo(() => visible && driving && drivingData ? drivingMapFeatures(drivingData) : [], [visible, driving, drivingData]);
    const selectedDrivingItem = drivingFeatures.find(feature => feature.id === drivingItemId);
    if (drivingItemId && !selectedDrivingItem) setDrivingItem(undefined);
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
    const current = useEffectEvent(() => ({ areasById, points, selection, selected, colors, visible, willDockDetails, mountainMode }));
    const initialCamera = useEffectEvent((element: HTMLElement) => {
        if (camera) return camera;
        if (searchedArea) return { center: searchedArea.center, zoom: searchedArea.zoom };
        if (selected) return { center: skiAreaMapPoint(selected), zoom: pointZoom };
        return { center: overviewCenter, zoom: globeOverviewZoom(element.clientWidth, element.clientHeight) };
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
        const projection = mountainMode || tilted ? 'mercator' : 'globe';
        if (map.getProjection().type !== projection) map.setProjection({ type: projection });
        // Constrain keyboard and touch pitch as well as cameras from shared links.
        const overhead = !wants3d && Boolean(mountainMode || localArea);
        if ((map.getMaxPitch() === 0) !== overhead) map.setMaxPitch(overhead ? 0 : null);
        const foreground = map.getStyle().layers.find(layer => layer.id === stateBoundaryLayer || layer.id === regionalRoadLayer
            || (reliefRange && (layer.id === 'water' || layer.id === 'waterway' || (layer.type === 'line' && layer['source-layer'] === 'roads')))
            || (layer.type === 'symbol' && layer.source !== sourceId && layer.source !== selectionSource && !isPeakLayer(layer.id)));
        const before = foreground?.id ?? (map.getLayer(resortFootprintLayer) ? resortFootprintLayer :
            map.getLayer(overviewSource) ? overviewSource : pointLayer);
        syncSkiMapOverlays(map, before, terrain, snowDepth, duration, {
            range: reliefRange, tilted, detailZoom: detailZoom.current, imagery: imagery.source,
        });
    });
    const syncPeaks = useEffectEvent((map: maplibre.Map) => {
        if (map.getLayer(pointLayer)) syncPeakLayers(map, peaks && !mountain);
    });
    const peakLabel = useEffectEvent((map: maplibre.Map, point: maplibre.Point) => mountainPeakLabel(map, point, units));
    const terrainLabel = useEffectEvent((map: maplibre.Map, point: maplibre.Point) =>
        resortTerrainLabel(map, point, localView, mountain || operations?.hasInventory ? operations : undefined));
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
        // Load the map and fallback markers before requesting the catalog artwork.
        if (!ready || basemap === 'loading' || colors !== 'default' || !map.getLayer(resortIconLayer)) return;
        if (!resortImages.current || resortImages.current.archive !== archive) {
            resortImages.current = { archive, loading: loadResortImages(archive) };
        }
        const request = resortImages.current;
        void request.loading.then(images => {
            if (resortImages.current === request && mapRef.current === map
                && current().colors === 'default' && map.getLayer(resortIconLayer)) addResortImages(map, images);
        });
    });
    const zoomControl = useRef<ReturnType<typeof mountainZoom>>(undefined);
    const followZoom = useEffectEvent(() => {
        zoomControl.current?.follow(detailZoom.current, mountain?.bearing ?? 0, wants3d);
    });
    const syncCamera = useEffectEvent((map: maplibre.Map) => {
        const previous = appliedCamera.current;
        if (!visible) {
            if (previous?.mode && !mountainMode && shortlist) {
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
            historyKey: cameraHistoryKey, visible: true, mode: mountainMode, mapped: mountain?.mapped, width, height, shortlist };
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
        // Frame pinned areas once when Compare opens. Subsequent date and
        // search changes leave the comparison camera where the skier put it.
        if (shortlist && !mountainMode && !previous?.shortlist && !(camera && (!previous || historyChanged))) {
            previousView.current = undefined;
            terrainAnimation.current = undefined;
            zoomControl.current?.reset();
            fitAreas(map, fitResults, previous ? duration : 0, resortDetailMinZoom - 0.5);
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
            fitLocation(map, locationRequest.place, previous ? duration : 0);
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
            const resized = previous && (previous.width !== width || previous.height !== height);
            if (showRequestedTerrain) {
                appliedTerrainRequest.current = terrainRequest;
                if (terrainAnimation.current?.id === terrainRequest.id) return;
                if (!previous?.mode) previousView.current ??= terrainRequest.previousView ?? readCamera(map);
                terrainAnimation.current = terrainRequest;
            }
            const autoFit = resized && Math.abs(map.getBearing() - mountain.bearing) < 0.05
                && Math.abs(map.getPitch() - (mountainMode === '3d' ? mountainPitch : 0)) < 0.05;
            if (showRequestedTerrain || !previous?.mode || selectionChanged || autoFit || (!previous.mapped && mountain.mapped)) {
                zoomControl.current?.reset();
                map.easeTo({ ...mountainCamera(mountain, width, height, mountainMode), duration: previous && !resized ? duration : 0 },
                    { skiTerrainRequest: terrainRequest });
            } else if (previous.mode !== mountainMode) {
                map.easeTo({ pitch: mountainMode === '3d' ? zoomPitch(fromZoom, detailZoom.current) : 0, duration });
            }
        } else if (shortlist) {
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
        const frame = requestAnimationFrame(() => {
            if (!container.current) return;
            let instance: maplibre.Map;
            try {
                instance = new maplibre.Map({
                    container: container.current, style: providerStyle(), transformStyle: skiGlobeStyle,
                    ...initialCamera(container.current),
                    pixelRatio: Math.min(window.devicePixelRatio, 1.5), fadeDuration: 0,
                    minZoom: skiMapMinZoom, maxZoom: skiMapMaxZoom,
                    attributionControl: false,
                });
            } catch {
                setRendererFailed(true);
                return;
            }
            map = instance;
            mapRef.current = instance;
            zoomControl.current = mountainZoom(instance);
            cameraReader.current = () => instance.getLayer(pointLayer) ? mapCameraValue(instance) : undefined;
            const canvas = instance.getCanvas();
            canvas.setAttribute('aria-describedby', 'ski-map-instructions');
            const focused = document.activeElement;
            if (focused && (focused === instance.getContainer() || focused === mapRegion.current)) canvas.focus({ preventScroll: true });
            const terrainPopup = new maplibre.Popup({
                closeButton: false, closeOnClick: false, closeOnMove: true, focusAfterOpen: false, offset: 9,
                className: 'ski-area-popup ski-area-popup-hover', maxWidth: '15rem',
            });
            terrainPopupRef.current = terrainPopup;
            let previousLabel: string | undefined;
            const loadedOverlays = new Set<SkiMapOverlaySource>();
            let clickedMarker: string | undefined;
            const showMapLabel = (event: maplibre.MapMouseEvent, label: string | undefined) => {
                if (!label) {
                    terrainPopup.remove();
                    return;
                }
                if (label !== previousLabel) {
                    terrainPopup.setText(label);
                    previousLabel = label;
                }
                terrainPopup.setLngLat(event.lngLat);
                if (!terrainPopup.isOpen()) terrainPopup.addTo(instance);
            };
            const clearHover = () => {
                keepHoverOpen();
                terrainPopup.remove();
                canvas.style.cursor = '';
                setHovered(undefined);
            };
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
                dataSources: new Set([sourceId, selectionSource, reliefSource, surfaceSource, imagerySource, snowDepthSource, resortTerrainSource, overviewSource, peakSource]),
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
            instance.on('style.load', () => {
                clearHover();
                const data = current();
                passImages.current = undefined;
                passLayers.current = false;
                resortImages.current = undefined;
                addHighwayShieldImages(instance);
                if (!instance.getSource(sourceId)) addAreaLayers(instance, data.points, data.selection);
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
                clearHover();
                syncCamera(instance);
                queueViewport();
            });
            instance.on('movestart', () => {
                window.clearTimeout(markerClickTimer);
                clickedMarker = undefined;
                setMoving(true);
                clearHover();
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
                if (source === sourceId && event.isSourceLoaded) setReady(true);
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
                if (failedSource === sourceId || failedSource === selectionSource) setMarkersFailed(true);
                // The viewport check handles individual missing tiles. Other
                // tiles for the same image can still be visible.
                else if (failedSource === imagerySource && !('tile' in event)) reportImagery('failed');
                else if (failedSource === reliefSource) setTerrainUnavailable(true);
                else if (failedSource === surfaceSource) setSurfaceUnavailable(true);
                else if (failedSource === snowDepthSource) setSnowDepthUnavailable(true);
                else if (failedSource === resortTerrainSource) setResortTerrainUnavailable(true);
                else if (/webgl|context|worker/i.test(event.error?.message ?? '')) setRendererFailed(true);
            });
            instance.on('mousemove', event => {
                if (instance.isMoving()) return;
                if (drivingHit(instance, event.point, 0)) {
                    canvas.style.cursor = 'pointer';
                    clearHover();
                    return;
                }
                const data = current();
                const area = closestArea(instance, event.point, data.areasById);
                const peak = area ? undefined : peakLabel(instance, event.point);
                canvas.style.cursor = area || peak ? 'pointer' : '';
                if (area) {
                    keepHoverOpen();
                    setHovered(area);
                    terrainPopup.remove();
                } else {
                    dismissHover();
                    showMapLabel(event, peak ?? terrainLabel(instance, event.point));
                }
            });
            instance.on('mouseout', () => {
                terrainPopup.remove();
                canvas.style.cursor = '';
                dismissHover();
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
                const item = drivingHit(instance, event.point, 6);
                if (item) {
                    drivingOpener.current = canvas;
                    setLayersOpen(false);
                    clearHover();
                    setDrivingItem(item);
                    return;
                }
                if (!instance.getSource(sourceId) || !instance.isSourceLoaded(sourceId)) return;
                clearHover();
                const data = current();
                const touch = 'pointerType' in event.originalEvent && event.originalEvent.pointerType === 'touch';
                const area = closestArea(instance, event.point, data.areasById, touch ? 10 : 0);
                if (area) {
                    clickedMarker = area.id;
                    const open = () => {
                        const latest = current();
                        if (!latest.visible || !latest.areasById.has(area.id)) return;
                        if (area.id !== latest.selected?.id) pinSelection.current = area.id;
                        selectArea(area.id, canvas);
                    };
                    // Keep the marker under the pointer while a second click can still arrive on a narrow map.
                    if (!touch && data.willDockDetails) markerClickTimer = window.setTimeout(open, markerClickDelay);
                    else open();
                } else {
                    const peak = peakLabel(instance, event.point);
                    if (!peak && !data.mountainMode) selectArea();
                    showMapLabel(event, peak ?? terrainLabel(instance, event.point));
                }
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
            cancelAnimationFrame(frame);
            if (viewportFrame !== undefined) cancelAnimationFrame(viewportFrame);
            if (terrainFrame !== undefined) cancelAnimationFrame(terrainFrame);
            window.clearTimeout(markerClickTimer);
            keepHoverOpen();
            recoveryRef.current?.dispose();
            recoveryRef.current = null;
            terrainPopupRef.current?.remove();
            terrainPopupRef.current = undefined;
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
    }, [attempt, cameraReader, mapRegion, dismissHover, keepHoverOpen, setHovered]);

    useEffect(() => {
        mapRef.current?.getSource<maplibre.GeoJSONSource>(sourceId)?.setData(points);
    }, [points]);

    useEffect(() => {
        mapRef.current?.getSource<maplibre.GeoJSONSource>(selectionSource)?.setData(selection);
    }, [selection]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) syncOverlays(map);
    }, [terrain, snowDepth, duration, reliefRange, mountainMode, localArea, tilted, wants3d, imagery.source, fadeZoom]);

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
        terrainRequest, locationRequest, driving, drivingApproach, drivingRequest, mountain, mountainMode, wants3d, shortlist]);

    useEffect(() => {
        const map = mapRef.current;
        if (map) updateDrivingMap(map);
    }, [drivingGeoJson]);

    useEffect(() => {
        terrainPopupRef.current?.remove();
        const map = mapRef.current;
        if (map) syncPeaks(map);
    }, [peaks, units, mountain]);

    useEffect(() => {
        terrainPopupRef.current?.remove();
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
        terrainPopupRef.current?.remove();
        syncMountainStatus(map, localView, operations);
    }, [localView, operations, showResortTerrain]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        syncPassBadges(map);
        filterPassBadges(map, selected);
    }, [colors, selected]);

    useEffect(() => {
        if (mapRef.current) syncResortIcons(mapRef.current);
    }, [ready, basemap, colors, archive]);

    const closeLayers = useCallback(() => {
        setLayersOpen(false);
        layersButton.current?.focus({ preventScroll: true });
    }, []);

    const closeDrivingInfo = useCallback(() => {
        setDrivingItem(undefined);
        restoreDrivingFocus();
    }, [restoreDrivingFocus]);
    const dismissOverlay = selectedDrivingItem ? closeDrivingInfo : layersOpen ? closeLayers : undefined;

    useEffect(() => {
        const region = mapRegion.current;
        if (!dismissOverlay || !region) return;
        const dismissOutsideMap = (event: Event) => {
            if (layersOpen && event.target instanceof Node && !region.contains(event.target)) setLayersOpen(false);
        };
        // Let the map's own controls handle Escape first. Focus can also move
        // to the enclosing region in WebKit or to its Resort details button.
        const dismissFromRegion = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Node) || !region.contains(event.target)) return;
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
    const previewDate = tripDate ?? (colors === 'dailySnow' && hovered?.location.timeZone && localSkiDate(conditions.now, hovered.location.timeZone));
    useLayoutEffect(() => {
        const map = mapRef.current;
        if (!map || !interactive || !highlighted) return;
        // A single non-interactive overlay keeps the marker hit areas and the selection unchanged.
        const element = document.createElement('span');
        element.className = 'ski-marker-highlight';
        element.dataset.areaId = highlighted.id;
        element.setAttribute('aria-hidden', 'true');
        const marker = new maplibre.Marker({ element, opacityWhenCovered: 0, subpixelPositioning: true })
            .setLngLat(skiAreaMapPoint(highlighted)).addTo(map);
        return () => { marker.remove(); };
    }, [interactive, highlighted]);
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
    return <div className="ski-map" data-mountain={mountainMode} onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (dismissOverlay) {
            event.preventDefault();
            event.stopPropagation();
            dismissOverlay();
            return;
        }
        if (!selected && !hovered && !terrainPopupRef.current?.isOpen()) return;
        event.preventDefault();
        keepHoverOpen();
        terrainPopupRef.current?.remove();
        setHovered(undefined);
        if (mountainMode) exitMountain();
        else if (selected) {
            onSelect();
            mapRef.current?.getCanvas().focus({ preventScroll: true });
        }
    }}>
        <div className="ski-map-actions">
            {mountainMode ? <SkiIconButton icon="back" label="Previous view" hint="Return to previous map view" showLabel
                className="ski-mountain-back" onClick={exitMountain} /> : <div className="ski-map-search-tools">
                <SkiMapAreaControl count={areaResultCount}
                    areaSelected={Boolean(searchedArea)} areaApplied={areaApplied} moving={interactive && moving} checkingReports={searchReportsPending}
                    onSearch={searchViewport} onClear={onClearArea} />
                {interactive && (colors === 'operatingStatus' || colors === 'dailySnow') && <details className="ski-map-status-key" onKeyDown={event => {
                    if (event.key !== 'Escape' || !event.currentTarget.open) return;
                    event.stopPropagation();
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                }}>
                    <summary className="ski-control">{colors === 'dailySnow' ? 'Snow key' : 'Status key'}</summary>
                    <ul aria-label={colors === 'dailySnow' ? 'Daily snow forecast map key' : 'Operating status map key'} className="ski-layer-key-list">
                        {markerLegend(colors, units).map(({ color, glyph, label }) => <li key={label}>
                            <span aria-hidden="true" style={{ color }}>{glyph ?? '●'}</span> {label}
                        </li>)}
                    </ul>
                </details>}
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
                    : <SkiIconButton icon="fit" label={shortlist ? 'Fit shortlist' : 'Fit results'} showLabel className="ski-fit-button"
                        aria-description="Move the map to frame the existing results."
                        disabled={!interactive || !fitResults.length} onClick={() => {
                            if (mapRef.current) fitAreas(mapRef.current, fitResults, duration, shortlist ? resortDetailMinZoom - 0.5 : pointZoom);
                        }} />}
                <SkiIconButton ref={layersButton} icon="layers" label="Layers" hint="Map layers"
                    aria-haspopup="dialog" aria-expanded={layersOpen} aria-controls={layersOpen ? 'ski-map-layers' : undefined}
                    data-active={layersModified || layersOpen || undefined}
                    aria-description={layersModified ? 'Custom map layers' : undefined}
                    onClick={() => { if (layersOpen) closeLayers(); else setLayersOpen(true); }} />
            </div>
            {layersOpen && <SkiLayerPanel mapRef={mapRef} colors={colors} units={units} indyDiscounts={indyDiscounts}
                terrain={terrain} snowDepth={snowDepth} resortTerrain={resortTerrain} peaks={peaks} conventions={terrainConventions}
                driving={driving} drivingItems={drivingItems} mountain={localView} focused={Boolean(mountain)} imagery={focusedArea && imagery}
                motionEnabled={motionEnabled} illustrative={Boolean(activePaths?.examples.lifts.size || activePaths?.examples.runs.size)}
                onMotionChange={canAnimate ? setAnimate : undefined} operations={operations}
                drivingCatalogStatus={drivingData?.catalogFailed ? 'failed' : drivingData?.catalog ? undefined : 'loading'} onDrivingItem={id => {
                    drivingOpener.current = layersButton.current;
                    setLayersOpen(false);
                    setDrivingItem(id);
                }}
                onChange={(key, value) => {
                    if (key === 'driving' && !value) setDrivingItem(undefined);
                    onLayerChange(key, value);
                }} onClose={closeLayers} />}
        </div>
        <p id="ski-map-instructions" className="sr-only">Use the arrow keys to move the map. Use the zoom buttons or plus and minus keys to zoom.
            Right-drag or use Shift with the arrow keys to rotate and tilt. Choose 3D to tilt a mountain.
            {mountainMode ? ' Open Layers for mountain landmarks. Press Escape to return to the previous view.'
                : ' Select Search this area to limit the results to the visible map. Browse Results to select areas by name.'}</p>
        <div ref={container} tabIndex={-1} className="h-full w-full" data-testid="ski-status-map" data-map-state={state} />
        {motionPaths && <SkiMountainMotion mapRef={mapRef} paths={motionPaths} onSceneChange={setSceneKey} runsVisible={terrainConventions.length > 0} />}
        {interactive && localView && (mountain || (tilted && localView.mapped)) &&
            <SkiMountainLabels mapRef={mapRef} view={localView} units={units} peaks={peaks} preview={!mountain}
                network={showResortTerrain} operations={operations} />}
        {selectedDrivingItem && <SkiDrivingMapCard feature={selectedDrivingItem} now={drivingData?.now ?? 0} onClose={closeDrivingInfo} />}
        {interactive && !selectedDrivingItem && hovered && hovered.id !== selected?.id && areasById.has(hovered.id)
            && <SkiAreaPopup area={hovered} mapRef={mapRef} report={conditions.reports.get(hovered.id)} status={statuses.get(hovered.id) ?? 'unknown'}
                tripDate={tripDate} tripSummary={previewDate ? tripForecastSummary(hovered, previewDate, units, conditions) : undefined}
                now={conditions.now} onZoomLocation={onZoomLocation} onKeepOpen={keepHoverOpen} onDismiss={dismissHover} />}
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
            {interactive && mountainMode && !mountain && <p className="ski-mountain-note" role="status">Loading mountain…</p>}
            {interactive && mountain && imageryMode !== 'terrain' && !(layersOpen && imagery.notice) && <p className="ski-mountain-note" role="status">
                {imagery.notice ? <ImageryNotice imagery={imagery} />
                    : imageryMode === 'esri' ? <>Powered by Esri · {esriCredits}</>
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
