import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { drivingAreaProviders, type DrivingApproach } from '../../shared/skiDrivingCatalog';
import { approachLine, selectedApproach } from '../features/ski-status/drivingView';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { IntentLink } from '../components/IntentLink';
import { MapSkipLink } from '../components/MapSkipLink';
import {
    defaultSkiColumns, filterSkiAreas, filterSkiAreasInMapArea, matchesSkiPass, passFilterOptions, readSkiResultsView, readSkiSort, skiingFilterOptions, sortSkiAreas,
    visibleSkiColumns, type ColumnKey, type SkiPassSelection, type SkiResultsView, type SkiSort, type SkiUnits,
} from '../features/ski-status/browse';
import { passFamilySchema, passNames, skiAreas, type SkiArea } from '../features/ski-status/catalog';
import { matchesOperatingStatus, skiDayStatus, statusFilterLabels, type ResortStatus } from '../features/ski-status/conditions';
import { readMarkerMode } from '../features/ski-status/mapAppearance';
import { evaluatePass } from '../features/ski-status/passRules';
import { resortTerrainGroups } from '../features/ski-status/resortTerrainData';
import { SkiAreaDetails } from '../features/ski-status/SkiAreaDetails';
import { SkiAreaList } from '../features/ski-status/SkiAreaList';
import { SkiAreaTable } from '../features/ski-status/SkiAreaTable';
import { SkiColumnSettings } from '../features/ski-status/SkiColumnSettings';
import { SkiDialog, SkiFilterDialog } from '../features/ski-status/SkiControls';
import { SkiDrivingNotice } from '../features/ski-status/SkiDrivingNotice';
import { SkiIcon, SkiIconButton } from '../features/ski-status/SkiIcon';
import { SkiPassIcon } from '../features/ski-status/SkiPassIcon';
import { SkiProjectInfo } from '../features/ski-status/SkiProjectInfo';
import { SkiShareButton } from '../features/ski-status/SkiShareButton';
import type { SkiDrivingRequest, SkiTerrainRequest } from '../features/ski-status/SkiStatusMap';
import { comparisonLimit, readSkiFilters, removeSkiExclusions, skiLocationActions, skiLocationLabels, skiLocationModes, skiLocationParams, writeTripDate,
    toggleSkiPassFilter, updateSavedSkiExclusions, writeSkiLocations, writeSkiPassProduct, type SkiStatusFilter } from '../features/ski-status/skiFilters';
import { matchesSkiLocations, type SkiLocationFilters } from '../features/ski-status/skiGeography';
import { readSkiMapArea, readSkiMapCamera } from '../features/ski-status/skiMapArea';
import { seasonMonths } from '../features/ski-status/seasons';
import { downloadSkiAreaCsv, skiAreaCsv } from '../features/ski-status/skiCsv';
import { useSkiArchive } from '../features/ski-status/useSkiArchive';
import { useSkiConditions } from '../features/ski-status/useSkiConditions';
import { useSkiDriving } from '../features/ski-status/useSkiDriving';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { usePersistedState } from '../hooks/usePersistedState';
import { useSearchQuery } from '../hooks/useSearchQuery';
import { moduleLoader } from '../navigation/moduleLoader';
import { staticPageMetadata } from '../utils/pageMetadata';
import { SITE_URL } from '../utils/siteMetadata';
import '../features/ski-status/skiStatus.css';
import '../features/ski-status/skiFilters.css';

const SkiStatusMap = lazy(moduleLoader(() => import('../features/ski-status/SkiStatusMap')));
const SkiDrivingDetails = lazy(() => import('../features/ski-status/SkiDrivingDetails'));
const SkiShortlist = lazy(() => import('../features/ski-status/SkiShortlist'));
const areaById = new Map(skiAreas.map(area => [area.id, area]));
const filterKeys = [...Object.values(skiLocationParams), 'pass', 'product', 'skiDate', 'tripDate', 'returnStatus', 'weekend', 'homeArea', 'skiing', 'night', 'seasonMonth'];

function readShortlist(value: string | null) {
    const ids = new Set(value?.split(','));
    return [...ids].map(id => areaById.get(id)).filter(area => area !== undefined).slice(0, comparisonLimit);
}

function ComparisonButton({ area, pinned, onToggle }: {
    area: SkiArea; pinned: readonly SkiArea[]; onToggle: (id: string) => void;
}) {
    const included = pinned.includes(area);
    const full = !included && pinned.length >= comparisonLimit;
    const label = included ? `Remove ${area.name} from comparison` : `Add ${area.name} to comparison`;
    return <button type="button" className="ski-control ski-pin" aria-label={label} aria-pressed={included}
        title={full ? 'Remove a resort to compare another' : label} disabled={full} onClick={() => onToggle(area.id)}>
        <SkiIcon name={included ? 'check' : 'plus'} />{included ? 'Added' : full ? 'List full' : 'Compare'}
    </button>;
}

function MapMessage({ failed = false }: { failed?: boolean }) {
    return <div className="grid h-full place-items-center p-5 text-center text-sm text-slate-300" role={failed ? 'alert' : 'status'}>
        {failed ? <div><p>Map unavailable. Browse ski areas in Results or Compare.</p>
            <button type="button" onClick={() => window.location.reload()} className="ski-control mt-2">Reload map</button>
        </div> : 'Loading map…'}
    </div>;
}

function matchesStatus(filter: SkiStatusFilter, status: ResortStatus) {
    return filter === 'all' || matchesOperatingStatus(status, filter === 'today' ? 'open' : filter);
}

export default function SkiStatus() {
    usePageMetadata(staticPageMetadata('/projects/ski-status/map'));
    const { query, updateQuery, commitQuery, searchParams, updateParams } = useSearchQuery();
    const location = useLocation();
    const navigation = useNavigationType();
    const [storedUnits, setUnits] = usePersistedState<SkiUnits>('ski-status-units', 'imperial');
    const [storedColumns, setColumns] = usePersistedState<ColumnKey[]>('ski-status-columns', defaultSkiColumns);
    const [savedExclusions, setExclusions] = usePersistedState<unknown>('ski-status-excluded-locations', []);
    // The overview omits runs. Upgrade to the detailed feed when the map
    // reaches ski terrain, even if the user has not opened a resort card.
    const [nearby, setNearby] = useState<SkiArea>();
    const view = readSkiResultsView(searchParams);
    const shortlist = view === 'shortlist';
    const comparisonParam = searchParams.get('shortlist');
    const pinned = useMemo(() => readShortlist(comparisonParam), [comparisonParam]);
    const conditions = useSkiConditions(searchParams.has('area') || Boolean(nearby));
    const archive = useSkiArchive();
    const units = storedUnits === 'metric' ? 'metric' : 'imperial';
    const columnPreference = visibleSkiColumns(storedColumns).map(({ key }) => key);
    const wide = useMediaQuery('(min-width: 64rem)');
    const compare = view === 'table' || shortlist;
    const showList = !compare && (wide || view === 'results');

    // Keep the filter set stable as the map camera settles.
    const filterParams = new URLSearchParams(searchParams);
    filterParams.delete('camera');
    filterParams.delete('imagery');
    filterParams.delete('capture');
    filterParams.delete('shortlist');
    const filterSearch = filterParams.toString();
    const filters = useMemo(() => readSkiFilters(new URLSearchParams(filterSearch), savedExclusions), [filterSearch, savedExclusions]);
    const { locations, passes, product, tripDate, skiDate, homeArea, skiing, night, seasonMonth, status } = filters;
    const homeAreaId = homeArea?.id;
    const sort = readSkiSort(searchParams);
    const catalogLookup = status === 'today' && query.trim().length > 0;
    const selectedArea = areaById.get(searchParams.get('area') ?? '');
    const selected = selectedArea && (matchesSkiLocations(selectedArea, locations) || pinned.includes(selectedArea)) ? selectedArea : undefined;
    const colorParam = searchParams.get('color');
    const defaultColors = tripDate ? 'dailySnow' : status === 'today' || shortlist ? 'operatingStatus' : 'default';
    const colors = colorParam === null ? defaultColors : readMarkerMode(colorParam);
    const mountain = selected && searchParams.get('mountain');
    const mountainMode = mountain === '2d' || mountain === '3d' ? mountain : undefined;
    const showMap = view === 'map' || (wide && view !== 'table') || (shortlist && !!mountainMode);
    const [mapOpened, setMapOpened] = useState(showMap);
    if (showMap && !mapOpened) setMapOpened(true);
    const imagery = mountainMode && searchParams.get('imagery');
    const imageryMode = imagery === 'esri' || imagery === 'sentinel-2' ? imagery : 'terrain';
    const captureId = imageryMode === 'sentinel-2' ? searchParams.get('capture') ?? undefined : undefined;
    const terrainArea = mountainMode ? selected : nearby;
    const terrain = searchParams.get('terrain') === '1' ||
        Boolean(terrainArea && terrainArea.skiing !== 'indoor' && searchParams.get('terrain') !== '0');
    const snowDepth = searchParams.get('snowDepth') === '1';
    const resortTerrain = searchParams.get('skiTerrain') !== '0';
    const peaks = searchParams.get('peaks') !== '0';
    const mapAreaParam = searchParams.get('mapArea');
    const searchedArea = useMemo(() => readSkiMapArea(mapAreaParam), [mapAreaParam]);
    const legacyArea = !searchedArea && searchParams.get('inView') === '1';
    const cameraParam = searchParams.get('camera');
    const camera = useMemo(() => readSkiMapCamera(cameraParam), [cameraParam]);
    const restoreHistoryCamera = navigation === 'POP' && new URLSearchParams(location.search).toString() === searchParams.toString();
    const passNow = product && !skiDate ? conditions.now : 0;
    const passSelection = useMemo<SkiPassSelection>(() => ({
        passes, product: product && { pass: product, date: skiDate, now: passNow, homeAreaId },
    }), [passes, product, skiDate, passNow, homeAreaId]);
    const discoveryFilters = useMemo(() => ({ query, locations, night, skiing, seasonMonth }),
        [query, locations, night, skiing, seasonMonth]);
    const cameraFitKey = JSON.stringify(discoveryFilters);
    const discovered = useMemo(() => filterSkiAreas(skiAreas, discoveryFilters), [discoveryFilters]);
    const catalogMatches = useMemo(() => passSelection.product || passSelection.passes?.length
        ? filterSkiAreas(discovered, passSelection) : discovered, [discovered, passSelection]);
    const scoped = useMemo(() => searchedArea ? filterSkiAreasInMapArea(catalogMatches, searchedArea) : catalogMatches,
        [catalogMatches, searchedArea]);
    const statuses = useMemo(() => new Map(skiAreas.map(area => [area.id,
        skiDayStatus(conditions.reports.get(area.id), conditions.now, area.location.timeZone)])), [conditions.reports, conditions.now]);
    const unverifiedAccess = useMemo(() => {
        if (!product) return [];
        const included = new Set(catalogMatches);
        const partners = discovered.filter(area => !included.has(area) && matchesSkiPass(area, product.family));
        const nearby = searchedArea ? filterSkiAreasInMapArea(partners, searchedArea) : partners;
        return nearby.filter(area => (catalogLookup || matchesStatus(status, statuses.get(area.id) ?? 'unknown'))
            && evaluatePass(product, area, passNow, skiDate, homeAreaId).status === 'unknown');
    }, [product, catalogMatches, discovered, searchedArea, catalogLookup, status, statuses, passNow, skiDate, homeAreaId]);
    const unverifiedPartner = unverifiedAccess.length === 1 ? unverifiedAccess[0] : undefined;
    const partnerSource = unverifiedPartner?.passes.find(membership => membership.family === product?.family)?.source;
    const searchResults = useMemo(() => status === 'all' ? catalogMatches
        : catalogMatches.filter(area => matchesStatus(status, statuses.get(area.id) ?? 'unknown')), [catalogMatches, status, statuses]);
    const matching = useMemo(() => {
        if (!searchedArea) return searchResults;
        return status === 'all' ? scoped : filterSkiAreasInMapArea(searchResults, searchedArea);
    }, [scoped, searchedArea, searchResults, status]);
    const candidates = catalogLookup ? scoped : matching;
    const browseConditions = useMemo(() => ({ ...conditions, tripDate }), [conditions, tripDate]);
    const sorted = useMemo(() => sortSkiAreas(candidates, { key: sort.key, direction: sort.direction }, browseConditions),
        [candidates, sort.key, sort.direction, browseConditions]);
    const displayed = useMemo(() => {
        if (!catalogLookup || compare) return sorted;
        const forStatus = (filter: 'open' | 'closed' | 'unknown') => sorted.filter(area =>
            matchesOperatingStatus(statuses.get(area.id) ?? 'unknown', filter));
        return [...forStatus('open'), ...forStatus('closed'), ...forStatus('unknown')];
    }, [catalogLookup, compare, sorted, statuses]);
    const officialArea = catalogLookup && scoped.length === 1 ? scoped[0].id : undefined;
    const currentReports = scoped.filter(area => statuses.get(area.id) !== 'unknown').length;
    const [terrainRequest, setTerrainRequest] = useState<SkiTerrainRequest>();
    const restoreHiddenTerrain = useRef(false);
    const [locationRequest, setLocationRequest] = useState<{ place: string }>();
    const [drivingRequest, setDrivingRequest] = useState<SkiDrivingRequest>();
    const detailsOpen = Boolean(selected && searchParams.get('details') !== '0');
    const showShortlist = shortlist && !detailsOpen && !mountainMode;
    const mapAreas = shortlist && pinned.length ? pinned : status === 'today' ? scoped : matching;
    const linkResults = showMap && (showList || showShortlist) && !detailsOpen;
    const linkedAreas = shortlist ? pinned : displayed;
    const [hoveredMarker, setHoveredMarker] = useState<SkiArea>();
    const [hoveredResult, setHoveredResult] = useState<SkiArea>();
    const [focusedResult, setFocusedResult] = useState<SkiArea>();
    // Filters and layout changes can remove a row or marker without a pointer leave event.
    if (hoveredMarker && (!showMap || (!mapAreas.includes(hoveredMarker) && hoveredMarker !== selected))) setHoveredMarker(undefined);
    if (hoveredResult && (!linkResults || !linkedAreas.includes(hoveredResult))) setHoveredResult(undefined);
    if (focusedResult && (!linkResults || !linkedAreas.includes(focusedResult))) setFocusedResult(undefined);
    const highlighted = linkResults ? hoveredResult ?? hoveredMarker ?? focusedResult : undefined;

    function hoverResult(area?: SkiArea) {
        if (area) setHoveredMarker(undefined);
        setHoveredResult(area);
    }

    const driving = searchParams.get('driving') === '1';
    const approachId = searchParams.get('approach') ?? undefined;
    const [tripApproaches, setTripApproaches] = useState<Record<string, string>>({});
    // A shared link or Back navigation may change the approach without a picker event.
    if (selected && approachId && pinned.includes(selected) && tripApproaches[selected.id] !== approachId) {
        setTripApproaches({ ...tripApproaches, [selected.id]: approachId });
    }
    const [drivingDisclosure, setDrivingDisclosure] = useState<{ area: string; open: boolean }>();
    const drivingExpanded = drivingDisclosure && drivingDisclosure.area === selected?.id
        ? drivingDisclosure.open : Boolean(approachId);
    const drivingVisible = driving && showMap;
    const provider = selected && drivingAreaProviders[selected.id];
    const tripProviders = new Set(pinned.map(area => drivingAreaProviders[area.id]).filter(Boolean));
    const tripProvider = tripProviders.size > 1 ? 'all' : [...tripProviders][0];
    const drivingData = useSkiDriving(drivingVisible || (showShortlist && pinned.length > 0) || detailsOpen && drivingExpanded,
        drivingVisible ? 'all' : showShortlist ? tripProvider : provider);
    const routes = selected && drivingData.catalog?.approaches[selected.id];
    const drivingApproach = drivingVisible ? routes?.find(route => route.id === approachId) : undefined;
    const roadSources = { provider, approach: selectedApproach(routes, approachId) };
    const searchInput = useRef<HTMLInputElement>(null);
    const cameraReader = useRef<(() => string | undefined) | null>(null);
    const shortlistCamera = useRef<string | null>(null);
    const mapSection = useRef<HTMLElement>(null);
    const detailSection = useRef<HTMLElement>(null);
    const drivingSection = useRef<HTMLDetailsElement>(null);
    const resultsSection = useRef<HTMLElement>(null);
    const allResortsButton = useRef<HTMLButtonElement>(null);
    const filterButton = useRef<HTMLButtonElement>(null);
    const filterDialog = useRef<HTMLDialogElement>(null);
    const [filtersOpen, setFiltersOpen] = useState(false);
    // Keep other locations discoverable while their peers are selected.
    const locationCandidates = useMemo(() => {
        if (!filtersOpen || (!locations.include.length && !locations.exclude.length)) return candidates;
        const areas = filterSkiAreas(skiAreas, { ...discoveryFilters, locations: undefined, ...passSelection });
        const eligible = catalogLookup ? areas : areas.filter(area => matchesStatus(status, statuses.get(area.id) ?? 'unknown'));
        return searchedArea ? filterSkiAreasInMapArea(eligible, searchedArea) : eligible;
    }, [filtersOpen, locations, candidates, discoveryFilters, passSelection, catalogLookup, status, statuses, searchedArea]);
    const columnsDialog = useRef<HTMLDialogElement>(null);
    const sourceControl = useRef<HTMLElement | null>(null);
    const nextFocus = useRef<'details' | 'opener' | 'map' | 'results' | undefined>(undefined);

    useLayoutEffect(() => {
        const request = nextFocus.current;
        if (request === 'details' && detailSection.current) {
            detailSection.current.focus({ preventScroll: true });
        } else if (request === 'opener' && (!selected || showShortlist)) {
            const opener = sourceControl.current;
            const canvas = showMap && mapSection.current?.querySelector<HTMLCanvasElement>('canvas');
            const target = opener?.isConnected && opener.checkVisibility?.() !== false ? opener : canvas || searchInput.current;
            target?.focus({ preventScroll: !showShortlist });
            sourceControl.current = null;
        } else if (request === 'map' && showMap) {
            (mapSection.current?.querySelector<HTMLCanvasElement>('canvas') ?? mapSection.current)?.focus({ preventScroll: true });
        } else if (request === 'results' && (showList || compare)) {
            resultsSection.current?.focus({ preventScroll: true });
        } else return;
        nextFocus.current = undefined;
    }, [selected, detailsOpen, showMap, showList, compare, showShortlist, terrainRequest, locationRequest, drivingRequest, query]);

    function updateSkiParams(update: (params: URLSearchParams) => void, replace = false) {
        updateParams(params => {
            params.set('status', status);
            const restoreTerrain = params.has('mountain') && restoreHiddenTerrain.current;
            const previousArea = params.get('area');
            update(params);
            if (!params.has('mountain')) params.delete('imagery');
            if (params.get('imagery') !== 'sentinel-2' || params.get('area') !== previousArea) params.delete('capture');
            if (restoreTerrain && !params.has('mountain')) params.set('skiTerrain', '0');
        }, { replace });
    }

    function setParam(key: string, value?: string) {
        updateSkiParams(params => {
            if (key === 'tripDate') return writeTripDate(params, value);
            if (key === 'status') {
                params.delete('returnStatus');
                if (value !== 'all' && tripDate) writeTripDate(params);
            }
            if (value) params.set(key, value);
            else params.delete(key);
        });
    }

    function showDrivingDetails(area: string) {
        setDrivingDisclosure({ area, open: true });
        const section = drivingSection.current;
        const panel = section?.closest('aside');
        if (!section || !panel) return;
        section.querySelector('summary')?.focus({ preventScroll: true });
        // Only scroll the panel. The sticky heading can wrap onto several lines.
        const heading = panel.querySelector('.ski-details-heading');
        const top = heading?.getBoundingClientRect().bottom ?? panel.getBoundingClientRect().top;
        panel.scrollTop += section.getBoundingClientRect().top - top;
    }

    function setView(value: SkiResultsView) {
        const openShortlist = value === 'shortlist' && (detailsOpen || mountainMode);
        if (view === value && !openShortlist) return;
        if (openShortlist) setTerrainRequest(undefined);
        if (openShortlist && shortlist) nextFocus.current = 'opener';
        updateSkiParams(params => {
            params.set('view', value);
            if (openShortlist) {
                params.set('details', '0');
                params.delete('mountain');
            }
            // On a phone the map is hidden again. It cannot publish the return
            // camera on moveend, so restore the link we opened the resort from.
            if (openShortlist && shortlist && mountainMode && !wide) {
                if (shortlistCamera.current) params.set('camera', shortlistCamera.current);
                else params.delete('camera');
                return;
            }
            writeVisibleCamera(params);
        });
    }

    function toggleComparison(id: string) {
        updateSkiParams(params => {
            const ids = readShortlist(params.get('shortlist')).map(area => area.id);
            const next = ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id].slice(0, comparisonLimit);
            if (next.length) params.set('shortlist', next.join(','));
            else params.delete('shortlist');
        });
    }

    function setSort(key: SkiSort['key']) {
        const direction = sort.key === key ? (sort.direction === 'asc' ? 'desc' : 'asc')
            : key === 'name' || key === 'region' || key === 'skiing' ? 'asc' : 'desc';
        setParam('sort', `${key}:${direction}`);
    }

    function zoomToLocation(place: string) {
        setTerrainRequest(undefined);
        setDrivingRequest(undefined);
        setLocationRequest({ place });
        nextFocus.current = 'map';
        updateSkiParams(params => {
            params.delete('mountain');
            params.set('view', 'map');
        });
    }

    function rememberApproach(id: string, approach: string) {
        if (id === selected?.id) return setParam('approach', approach);
        setTripApproaches(previous => ({ ...previous, [id]: approach }));
    }

    function writeArea(params: URLSearchParams, id?: string) {
        if (id) params.set('area', id);
        else params.delete('area');
        const approach = id && pinned.some(area => area.id === id) && tripApproaches[id];
        if (approach) params.set('approach', approach);
        else if (id !== selected?.id) params.delete('approach');
    }

    function selectArea(id?: string, control?: HTMLElement) {
        setTerrainRequest(undefined);
        setLocationRequest(undefined);
        setDrivingRequest(undefined);
        if (id) {
            sourceControl.current = control ?? null;
            nextFocus.current = 'details';
            if (selected?.id === id && detailsOpen) {
                detailSection.current?.focus({ preventScroll: true });
                nextFocus.current = undefined;
                return;
            }
        }
        if (id || selected) updateSkiParams(params => {
            params.delete('mountain');
            writeArea(params, id);
            params.delete('details');
        });
    }

    function closeDetails() {
        if (mountainMode && showMap) {
            nextFocus.current = 'map';
            setParam('details', '0');
            return;
        }
        nextFocus.current = 'opener';
        selectArea();
    }

    function showTerrain(request: SkiTerrainRequest, control?: HTMLElement) {
        if (control) sourceControl.current = control;
        if (!mountainMode && shortlist) shortlistCamera.current = cameraParam;
        if (!mountainMode) restoreHiddenTerrain.current = !resortTerrain;
        setLocationRequest(undefined);
        setDrivingRequest(undefined);
        setTerrainRequest(request);
        nextFocus.current = 'map';
        updateSkiParams(params => {
            writeArea(params, request.id);
            params.set('mountain', nearby?.id === request.id && camera?.pitch ? '3d' : '2d');
            if (!shortlist) params.set('view', 'map');
            params.delete('details');
            params.delete('skiTerrain');
        });
    }

    function showDrivingApproach(approach: DrivingApproach) {
        const points = approachLine(approach, drivingData.catalog?.arrivals).flat();
        if (!points.length) return;
        const [lon, lat] = points[0];
        const bounds = points.reduce<SkiDrivingRequest['bounds']>(([west, south, east, north], [x, y]) =>
            [Math.min(west, x), Math.min(south, y), Math.max(east, x), Math.max(north, y)], [lon, lat, lon, lat]);
        setTerrainRequest(undefined);
        setLocationRequest(undefined);
        setDrivingRequest({ id: approach.id, bounds });
        nextFocus.current = 'map';
        updateSkiParams(params => {
            params.set('view', 'map');
            params.delete('mountain');
            params.set('driving', '1');
            params.set('approach', approach.id);
        });
    }

    function writeVisibleCamera(params: URLSearchParams) {
        const value = showMap && cameraReader.current?.();
        if (value) params.set('camera', value);
    }

    function commitMapCamera(value: string, leaveMountain = false) {
        // An animation can finish while Back or Forward is still reaching the router.
        const browserKey: unknown = window.history.state?.key;
        if (typeof browserKey === 'string' && browserKey !== location.key) return;
        if (navigation === 'POP' && !restoreHistoryCamera) return;
        if (leaveMountain) {
            setTerrainRequest(undefined);
            updateSkiParams(params => {
                params.delete('mountain');
                params.set('details', '0');
                if (shortlist) params.set('view', 'map');
                params.set('camera', value);
            }, true);
        } else updateParams(params => params.set('camera', value), { replace: true });
    }

    function commitMapArea(value: string) {
        updateSkiParams(params => {
            params.set('mapArea', value);
            if (showShortlist) params.set('view', 'results');
            params.delete('inView');
            writeVisibleCamera(params);
        }, legacyArea);
    }

    function clearMapArea() {
        updateSkiParams(params => {
            params.delete('mapArea');
            params.delete('inView');
            writeVisibleCamera(params);
        });
    }

    function getShareUrl() {
        const url = new URL(location.pathname + location.hash, window.location.origin);
        const visibleCamera = showMap && cameraReader.current?.();
        const writeView = (params: URLSearchParams) => {
            params.set('status', status);
            params.set('view', view);
            writeSkiLocations(params, 'exclude', locations.exclude);
            if (visibleCamera) params.set('camera', visibleCamera);
        };
        const params = new URLSearchParams(searchParams);
        writeView(params);
        url.search = params.toString();
        updateParams(writeView, { replace: true });
        commitQuery();
        return url.href;
    }

    function toggleLocationFilter(mode: keyof SkiLocationFilters, place: string) {
        if (!skiLocationLabels.has(place)) return;
        const current = locations[mode];
        const next = { ...locations };
        if (current.includes(place)) next[mode] = current.filter(value => value !== place);
        else {
            next[mode] = [...current, place];
            const other = mode === 'include' ? 'exclude' : 'include';
            if (locations[other].includes(place)) next[other] = locations[other].filter(value => value !== place);
        }
        if (next.exclude !== locations.exclude) {
            setExclusions((saved: unknown) => updateSavedSkiExclusions(saved, place, next.exclude.includes(place)));
        }
        updateSkiParams(params => {
            for (const group of skiLocationModes) {
                if (next[group] !== locations[group]) writeSkiLocations(params, group, next[group]);
            }
            if (selectedArea && !matchesSkiLocations(selectedArea, next)) {
                params.delete('area');
                params.delete('mountain');
                params.delete('details');
                params.delete('approach');
            }
        });
    }

    function removeFilter(key: string, place?: string) {
        filterButton.current?.focus();
        if (key === 'mapArea') {
            clearMapArea();
            return;
        }
        if (place && (key === 'include' || key === 'exclude')) {
            toggleLocationFilter(key, place);
            return;
        }
        updateSkiParams(params => {
            switch (key) {
                case 'product': writeSkiPassProduct(params, ''); break;
                case 'pass': toggleSkiPassFilter(params, 'indy-discounts'); break;
                case 'status': params.set('status', 'all'); break;
                case 'tripDate': writeTripDate(params); break;
                default: params.delete(key);
            }
        });
    }

    function clearFilters(scope: 'dialog' | 'all') {
        if (scope === 'all') {
            filterButton.current?.focus();
            setExclusions([]);
        } else if (locations.exclude.length) {
            setExclusions((saved: unknown) => removeSkiExclusions(saved, locations.exclude));
        }
        updateSkiParams(params => {
            for (const key of filterKeys) params.delete(key);
            if (scope === 'dialog') {
                params.set('status', 'all');
                // A shared link can hide exclusions that are still saved on this device.
                writeSkiLocations(params, 'exclude', []);
            } else {
                for (const key of ['q', 'inView', 'mapArea']) params.delete(key);
                if (status !== 'today') params.set('status', 'all');
            }
        });
    }

    const chips: { label: string | boolean | undefined; key: string; place?: string }[] = [
        { label: searchedArea && 'Map area', key: 'mapArea' },
        ...skiLocationModes.flatMap(mode => locations[mode].map(place => ({
            label: `${skiLocationActions[mode]} ${skiLocationLabels.get(place)}`, key: mode, place,
        }))),
        { label: passes.includes('indy-discounts') && passFilterOptions['indy-discounts'], key: 'pass' },
        { label: product?.name, key: 'product' },
        { label: skiDate, key: tripDate ? 'tripDate' : 'skiDate' },
        { label: homeArea && `Home · ${homeArea.name}`, key: 'homeArea' },
        { label: skiing && skiingFilterOptions[skiing], key: 'skiing' },
        { label: seasonMonth ? seasonMonths.find(({ month }) => month === seasonMonth)?.label : undefined, key: 'seasonMonth' },
        { label: night && 'Night skiing', key: 'night' },
        { label: status !== 'all' && status !== 'today' && statusFilterLabels[status], key: 'status' },
    ].filter(chip => Boolean(chip.label));
    const additionalFilters = chips.filter(({ key }) => key !== 'mapArea').length;
    const checkingReports = scoped.length > 0 && conditions.reportsLoading;
    const coverageText = status === 'all'
        ? `${currentReports} current ${currentReports === 1 ? 'report' : 'reports'}`
        : `${currentReports} of ${scoped.length} ${scoped.length === 1 ? 'area has' : 'areas have'} current operating reports`;
    const resultText = status === 'today' ? `${matching.length} reporting skiing today` : `${matching.length} ski ${matching.length === 1 ? 'area' : 'areas'}`;
    let emptyMessage = searchedArea ? 'No ski areas match your filters in this map area.' : 'No ski areas match these filters.';
    if (unverifiedAccess.length) emptyMessage = 'No verified matches for this pass product.';
    if (status === 'today' && scoped.length > 0) {
        emptyMessage = currentReports > 0 ? 'No resorts in this search have reported skiing today.'
            : 'No current operating reports are available for this search.';
    }
    const requestedReports = conditions.feed.manifest?.reports;
    const reportRefreshUnavailable = scoped.length > 0 && !checkingReports && (conditions.feedStatus === 'unavailable'
        || Boolean(conditions.feed.manifest && (!requestedReports || requestedReports !== conditions.feed.reports?.file)));
    const awaitingFirstReport = currentReports === 0 && (checkingReports || (status === 'all' && reportRefreshUnavailable));
    const showCoverage = scoped.length > 0 && !awaitingFirstReport;
    const browseMatchingResorts = status === 'today' && scoped.length > 0 && matching.length === 0 &&
        <button type="button" className="ski-control ski-search-match" onClick={() => {
            const openResults = !wide && showMap;
            if (openResults) nextFocus.current = 'results';
            else allResortsButton.current?.focus();
            updateSkiParams(params => {
                params.set('status', 'all');
                if (openResults) {
                    params.set('view', 'results');
                    writeVisibleCamera(params);
                }
            });
        }}>Browse all {scoped.length} {scoped.length === 1 ? 'resort' : 'resorts'}</button>;
    const browseCatalogAlternative = catalogLookup && scoped.length > 1 && browseMatchingResorts &&
        <div className="border-b border-slate-700 px-3 py-2">{browseMatchingResorts}</div>;
    const emptyResults = <div className="ski-empty">
        <p>{status === 'today' && checkingReports && currentReports === 0 ? 'Checking today’s resort reports…' : emptyMessage}</p>
        {status === 'today' && currentReports > 0 && <p>{currentReports} {currentReports === 1 ? 'resort reports' : 'resorts report'} closed.</p>}
        {searchedArea && <button type="button" className="ski-control" onClick={event => {
            event.currentTarget.closest<HTMLElement>('#ski-results-pane')?.focus({ preventScroll: true });
            clearMapArea();
        }}>Clear map area</button>}
        {browseMatchingResorts}
    </div>;
    const canShowTerrain = selected && resortTerrainGroups([selected]).length > 0;

    return <main data-results-view={view} className="ski-status flex h-full min-w-0 flex-col overflow-hidden">
        <MapSkipLink targetId="ski-area-search" label="Skip to search" />
        {showMap && <MapSkipLink targetId="ski-results-map" label="Skip to map" />}
        {(showList || showShortlist || view === 'table') && !detailsOpen && <MapSkipLink targetId="ski-results-pane" label="Skip to results" />}
        {detailsOpen && <MapSkipLink targetId="ski-area-details" label="Skip to resort details" />}
        <header className="ski-header">
            <div className="ski-topbar">
                <div className="ski-brand">
                    <IntentLink to={SITE_URL} title="rsmb.tv home">rsmb.tv</IntentLink>
                    <h1>ski-status</h1>
                </div>
                <div className="ski-page-actions">
                    <div className="ski-search">
                        <label htmlFor="ski-area-search" className="sr-only">Search areas</label>
                        <SkiIcon name="search" />
                        <input ref={searchInput} className="ski-input" type="search" id="ski-area-search" value={query}
                            onChange={event => updateQuery(event.target.value, params => params.set('status', status))}
                            onBlur={commitQuery} onKeyDown={event => { if (event.key === 'Enter') commitQuery(); }} placeholder="Search areas" />
                        {query && <SkiIconButton className="ski-search-clear ski-quiet-button" icon="close" label="Clear search" onClick={() => {
                            searchInput.current?.focus({ preventScroll: true });
                            setParam('q');
                        }} />}
                    </div>
                    <SkiIconButton ref={filterButton} icon="filter" label="Filters" showLabel className="ski-filter-button" count={additionalFilters}
                        aria-haspopup="dialog" aria-controls="ski-filters" data-active={additionalFilters > 0 || undefined}
                        aria-description={additionalFilters > 0 ? `${additionalFilters} additional ${additionalFilters === 1 ? 'filter' : 'filters'} active` : undefined}
                        onClick={() => setFiltersOpen(true)} />
                </div>
                <div className="ski-pass-shortcuts" role="group" aria-label="Pass filters" aria-describedby="ski-pass-shortcuts-help">
                    <span className="ski-pass-caption" aria-hidden="true">Passes</span>
                    <span id="ski-pass-shortcuts-help" className="sr-only">Match any selected pass.</span>
                    <div className="ski-pass-buttons">
                        {passFamilySchema.options.map(family => <button key={family} type="button" className="ski-control ski-pass-button"
                            aria-pressed={passes.includes(family)} title={passNames[family]}
                            onClick={() => updateSkiParams(params => toggleSkiPassFilter(params, family))}>
                            <span className="ski-pass-mark">
                                <SkiPassIcon family={family} size={20} />
                                {passes.includes(family) && <span className="ski-pass-check"><SkiIcon name="check" /></span>}
                            </span>
                            <span className="ski-pass-name">{passNames[family]}</span>
                        </button>)}
                    </div>
                </div>
            </div>
            <div className="ski-toolbar">
                <div className="ski-segments ski-mode-switch" role="group" aria-label="Operating status shortcuts">
                    <button ref={allResortsButton} type="button" aria-pressed={status === 'all'} onClick={() => setParam('status', 'all')}>All resorts</button>
                    <button type="button" aria-pressed={status === 'today'} onClick={() => setParam('status', 'today')}>Ski today</button>
                </div>
                <nav aria-label="View" className="ski-segments ski-view-switch">
                    <button type="button" aria-pressed={showMap && !showShortlist} onClick={() => setView('map')}><SkiIcon name="map" />Map</button>
                    <button type="button" className="ski-view-results" aria-pressed={!wide && view === 'results'} onClick={() => setView('results')}>
                        <SkiIcon name="results" />Results
                    </button>
                    <button type="button" aria-label="Compare" aria-pressed={view === 'table' || showShortlist}
                        aria-description={pinned.length ? `${pinned.length} resorts on shortlist` : undefined}
                        onClick={() => setView(pinned.length ? 'shortlist' : 'table')}><SkiIcon name="compare" />Compare
                        {pinned.length > 0 && <span className="ski-shortlist-count">{pinned.length}</span>}
                    </button>
                </nav>
                <div className="ski-context">
                    <div className="ski-context-filters">
                        <div className="ski-counts" aria-live="polite" aria-atomic="true">
                            <span>{resultText}</span>
                            {searchedArea && <span className="sr-only">In the selected map area</span>}
                            {showCoverage && !tripDate && <span>{coverageText}</span>}
                            {checkingReports && <span>Checking resort reports…</span>}
                            {reportRefreshUnavailable && <span>Latest report check failed</span>}
                        </div>
                        {chips.length > 0 && <div aria-label="Applied filters" role="group" className="ski-chips">
                            {chips.map(({ label, key, place }) => <button type="button" key={place ? `${key}:${place}` : key} className="ski-chip"
                                aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => removeFilter(key, place)}>
                                <span>{label}</span><SkiIcon name="close" />
                            </button>)}
                        </div>}
                        {(chips.length > 0 || passes.length > 0) &&
                            <button type="button" className="ski-clear-filters" aria-label="Clear filters" onClick={() => clearFilters('all')}>
                                Clear<span> filters</span>
                            </button>}
                    </div>
                    <div className="ski-context-actions">
                        <SkiShareButton getUrl={getShareUrl} />
                        <SkiProjectInfo conditions={conditions} />
                    </div>
                </div>
            </div>
            {!detailsOpen && product && unverifiedAccess.length > 0 && <div role="status" className="text-sm text-slate-300">
                Access unverified for {unverifiedAccess.length} {unverifiedPartner ? 'resort' : 'resorts'} on {product.name}.{' '}
                {unverifiedPartner && partnerSource
                    ? <a className="ski-status-link" href={partnerSource}>Check {unverifiedPartner.name}</a>
                    : <button type="button" className="ski-status-link" onClick={() => removeFilter('product')}>Browse without product filter</button>}
            </div>}
            {!wide && showMap && !detailsOpen && scoped.length > 1 && !checkingReports &&
                (catalogLookup || chips.length > 0 || passes.length > 0) && browseMatchingResorts}
            {!wide && showMap && !detailsOpen && catalogLookup && scoped.length === 1 && matching.length === 0 &&
                <button type="button" className="ski-control ski-search-match" onClick={() => {
                    nextFocus.current = 'results';
                    setView('results');
                }}>View {scoped[0].name} in Results</button>}
            {legacyArea && !showMap && <p className="text-sm text-slate-300">Open Map to set the area for this link.</p>}
        </header>
        <div className="ski-workspace" data-sidebar={wide && (showList || detailsOpen) || undefined} data-shortlist={showShortlist || undefined}
            data-docked={!wide && detailsOpen && showMap || undefined}>
            <section ref={mapSection} id="ski-results-map" tabIndex={-1} aria-label="Map of ski areas" hidden={!showMap}
                className="flex min-h-0 min-w-0 flex-col">
                {selected && !detailsOpen && !showShortlist && <div className="ski-pane-heading ski-selected-summary">
                    <p className="text-sm font-semibold">{selected.name}</p>
                    {!mountainMode && query.trim() && <button type="button" className="ski-status-link text-sm" onClick={() => {
                        nextFocus.current = 'map';
                        setParam('q');
                    }} title="Clear just the name search">Show nearby resorts <span>(clear search)</span></button>}
                    <button type="button" className="ski-control" onClick={() => {
                        nextFocus.current = 'details';
                        setParam('details');
                    }}>Resort details</button>
                </div>}
                <div className="min-h-0 flex-1">
                    {(mapOpened || showMap) && <ErrorBoundary fallback={<MapMessage failed />}><Suspense fallback={<MapMessage />}>
                        <SkiStatusMap areas={mapAreas} fitResults={shortlist && pinned.length ? pinned : catalogLookup ? scoped : matching}
                            shortlist={shortlist && pinned.length > 0} tripDate={tripDate}
                            hovered={hoveredMarker} onHover={setHoveredMarker} highlighted={highlighted}
                            searchResults={catalogLookup ? catalogMatches : searchResults}
                            searchReportsPending={status !== 'all' && !catalogLookup && conditions.reportsLoading}
                            cameraAreas={catalogMatches} cameraFitKey={cameraFitKey}
                            nearby={nearby} onNearbyChange={setNearby} planning={status === 'all'}
                            selected={selected} colors={colors} units={units} passSelection={passSelection} statuses={statuses} conditions={conditions}
                            archive={archive}
                            terrain={terrain} snowDepth={snowDepth} resortTerrain={resortTerrain} peaks={peaks} visible={showMap} searchedArea={searchedArea}
                            imageryMode={imageryMode} captureId={captureId}
                            layersModified={colors !== defaultColors || imageryMode !== 'terrain' || terrain || snowDepth || !resortTerrain || !peaks || driving}
                            searchedAreaKey={searchedArea ? mapAreaParam : null} initializeArea={legacyArea}
                            terrainRequest={terrainRequest} locationRequest={locationRequest} willDockDetails={!wide && !detailsOpen}
                            mountainMode={mountainMode} onMountainMode={mode => {
                                if (!mode && shortlist) return setView('shortlist');
                                if (!mode) setTerrainRequest(undefined);
                                setParam('mountain', mode);
                            }}
                            driving={driving} drivingData={drivingData} drivingApproach={drivingApproach} drivingRequest={drivingRequest}
                            camera={camera} navigationKey={location.key} restoreHistoryCamera={restoreHistoryCamera}
                            cameraReader={cameraReader} mapRegion={mapSection} onCameraChange={commitMapCamera}
                            onSearchArea={commitMapArea} onClearArea={clearMapArea} onSelect={selectArea} onShowTerrain={showTerrain}
                            onZoomLocation={zoomToLocation} onLayerChange={setParam} />
                    </Suspense></ErrorBoundary>}
                </div>
            </section>
            {shortlist && <aside id="ski-results-pane" tabIndex={-1} ref={resultsSection} aria-label="Regional comparison" hidden={!showShortlist}
                className="ski-sidebar min-h-0 min-w-0">
                <ErrorBoundary fallback={<div className="ski-empty">Shortlist unavailable.
                    <button type="button" className="ski-control" onClick={() => setView('table')}>Full table</button></div>}>
                    <Suspense fallback={<p className="ski-empty" role="status">Loading shortlist…</p>}>
                        <SkiShortlist visible={showShortlist} areas={pinned} results={displayed} units={units} conditions={conditions} driving={drivingData}
                            approaches={tripApproaches} onApproach={rememberApproach}
                            passSelection={passSelection} date={skiDate} weekend={searchParams.get('weekend') === '1'}
                            onDate={(day, weekend) => updateSkiParams(params => writeTripDate(params, day, weekend))}
                            onBrowse={() => { nextFocus.current = 'results'; setView('results'); }}
                            onTable={() => { nextFocus.current = 'results'; setView('table'); }}
                            onRemove={toggleComparison} onSelect={selectArea} onMountain={(id, control) => showTerrain({ id }, control)}
                            highlighted={highlighted} onHover={hoverResult} />
                    </Suspense>
                </ErrorBoundary>
            </aside>}
            {view === 'table' && <section ref={resultsSection} id="ski-results-pane" tabIndex={-1} aria-label="Compare ski areas" hidden={!wide && detailsOpen}
                className="flex min-h-0 min-w-0 flex-col">
                <div className="ski-pane-heading">
                    <h2 className="text-sm font-semibold">Compare ski areas</h2>
                    <div className="ski-actions">
                        <button type="button" className="ski-control" onClick={() => { nextFocus.current = 'results'; setView('shortlist'); }}>Shortlist{pinned.length ? ` (${pinned.length})` : ''}</button>
                        <button type="button" className="ski-control" aria-haspopup="dialog" aria-controls="ski-columns"
                            onClick={() => columnsDialog.current?.showModal()}><SkiIcon name="columns" />Columns</button>
                        <button type="button" className="ski-control" disabled={legacyArea || !displayed.length}
                            onClick={() => downloadSkiAreaCsv(skiAreaCsv(displayed, columnPreference, units, browseConditions))}><SkiIcon name="download" />Export CSV</button>
                    </div>
                </div>
                {browseCatalogAlternative}
                <div className="min-h-0 flex-1">
                    {displayed.length > 0 ?
                        <SkiAreaTable key={JSON.stringify([discoveryFilters, passes, product?.id, skiDate, homeAreaId, status, mapAreaParam])}
                            areas={displayed} units={units} sort={sort} selected={selected} conditions={browseConditions}
                            columnPreference={columnPreference} reportsFirst={status !== 'all'} officialArea={officialArea}
                            onSort={setSort} onSelect={selectArea} onZoomLocation={zoomToLocation} /> : emptyResults}
                </div>
            </section>}
            {!compare && <aside ref={resultsSection} id="ski-results-pane" tabIndex={-1} aria-label="Resort results" hidden={!showList || detailsOpen} className="ski-sidebar flex min-h-0 min-w-0 flex-col">
                {browseCatalogAlternative}
                {displayed.length > 0 ? <SkiAreaList areas={displayed} selectedId={selected?.id} statuses={statuses} conditions={browseConditions} colors={colors} archive={archive}
                    highlightedId={highlighted?.id} revealHighlight={linkResults && !!hoveredMarker}
                    onHover={linkResults ? hoverResult : undefined} onFocus={linkResults ? setFocusedResult : undefined}
                    units={units} passSelection={passSelection} sort={sort} groupByStatus={catalogLookup} officialArea={officialArea}
                    comparisonControl={area => <ComparisonButton area={area} pinned={pinned} onToggle={toggleComparison} />}
                    onSort={setSort} onSelect={selectArea} onZoomLocation={zoomToLocation} /> : emptyResults}
            </aside>}
            {selected && detailsOpen && <aside key={selected.id} className="ski-sidebar min-h-0 min-w-0 overflow-auto overscroll-y-contain">
                <SkiAreaDetails area={selected} sectionRef={detailSection} units={units} onClose={closeDetails} conditions={conditions}
                    archive={archive?.get(selected.id)}
                    comparisonControl={<ComparisonButton area={selected} pinned={pinned} onToggle={toggleComparison} />} tripDate={tripDate}
                    product={product} skiDate={skiDate} homeAreaId={homeAreaId} forecastPending={conditions.reportsLoading}
                    onShowTerrain={() => showTerrain({ id: selected.id })} terrainMapped={canShowTerrain}
                    onZoomLocation={zoomToLocation} onShowDriving={() => showDrivingDetails(selected.id)}
                    driving={<details id="ski-driving-access" ref={drivingSection} className="ski-driving-disclosure" open={drivingExpanded} onToggle={event => {
                        if (event.target === event.currentTarget) {
                            const open = event.currentTarget.open;
                            if (open !== drivingExpanded) setDrivingDisclosure({ area: selected.id, open });
                        }
                    }}>
                        <summary>Driving access</summary>
                        {drivingExpanded && <ErrorBoundary fallback={<SkiDrivingNotice {...roadSources} failed />}>
                            <Suspense fallback={<SkiDrivingNotice {...roadSources} failed={false} />}>
                                <SkiDrivingDetails area={selected} units={units} data={drivingData} approachId={approachId}
                                    onApproach={id => {
                                        setDrivingRequest(undefined);
                                        setParam('approach', id);
                                    }} onFit={showDrivingApproach} />
                            </Suspense>
                        </ErrorBoundary>}
                    </details>} />
            </aside>}
        </div>
        <SkiFilterDialog dialog={filterDialog} open={filtersOpen} filters={filters} locationCandidates={locationCandidates}
            resultCount={displayed.length} units={units}
            canReset={additionalFilters > 0 || passes.length > 0 || status === 'today'} onReset={() => clearFilters('dialog')}
            onClose={() => {
                setFiltersOpen(false);
                if (document.activeElement === document.body || filterDialog.current?.contains(document.activeElement)) {
                    filterButton.current?.focus({ preventScroll: true });
                }
            }}
            onShowResults={() => { if (!wide && view === 'map') setView('results'); }}
            onUnitsChange={setUnits} onChangeLocation={toggleLocationFilter} setParam={setParam} updateParams={updateSkiParams} />
        <SkiDialog dialog={columnsDialog} id="ski-columns" title="Columns">
            <SkiColumnSettings columns={columnPreference} tripDate={tripDate} onChange={columns => {
                setColumns(columns);
                if (!columns.includes(sort.key)) setParam('sort', undefined);
            }} />
        </SkiDialog>
    </main>;
}
