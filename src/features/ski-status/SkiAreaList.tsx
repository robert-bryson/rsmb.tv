import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { columnLabel, columns, type BrowseConditions, matchesSkiPass, passFilterOptions, selectedSkiPasses,
    type SkiPassSelection, type SkiSort, type SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import { formatSkiDisplayStat, skiResultStatusGroup, tripForecastSummary } from './conditionEvidence';
import type { ResortReport, ResortStatus } from './conditions';
import { markerModes, passAccessAppearance, type MarkerMode } from './mapAppearance';
import { skiResortIconCandidates } from './resortDetailsData';
import { SkiAssetIcon } from './SkiAssetIcon';
import { SkiIconButton } from './SkiIcon';
import { SkiLocation } from './SkiLocation';
import { SkiPassIcon } from './SkiPassIcon';
import { SkiStatusLabel } from './SkiStatusLabel';
import { localSkiDate } from './localSkiDate';
import type { SkiArchive } from './useSkiArchive';

const pageSize = 40;
const sortOptions = columns.map(({ key, label }) => ({ key, label: key === 'name' ? 'Name' : label }));
const visibleSortFields = new Set<SkiSort['key']>(['name', 'region', 'operatingStatus']);

function openCount(label: string, values: ResortReport['lifts']) {
    if (values?.open === undefined) return;
    return `Reported ${values.open.toLocaleString()}${values.total === undefined ? '' : ` / ${values.total.toLocaleString()}`} ${label} open`;
}

interface ListProps {
    areas: readonly SkiArea[];
    selectedId?: string;
    highlightedId?: string;
    revealHighlight?: boolean;
    onHover?: (area?: SkiArea) => void;
    onFocus?: (area?: SkiArea) => void;
    statuses: ReadonlyMap<string, ResortStatus>;
    conditions: BrowseConditions;
    colors: MarkerMode;
    archive?: SkiArchive;
    passSelection?: SkiPassSelection;
    units: SkiUnits;
    sort: SkiSort;
    groupByStatus?: boolean;
    officialArea?: string;
    comparisonControl?: (area: SkiArea) => ReactNode;
    onSort: (key: SkiSort['key']) => void;
    onSelect: (id: string, control: HTMLButtonElement) => void;
    onZoomLocation?: (place: string) => void;
}

export function SkiAreaList({ areas, selectedId, statuses, conditions, colors, archive, passSelection, units, sort, groupByStatus,
    highlightedId, revealHighlight, onHover, onFocus, officialArea, comparisonControl, onSort, onSelect, onZoomLocation }: ListProps) {
    const { tripDate } = conditions;
    const [visibleCount, setVisibleCount] = useState(pageSize);
    const list = useRef<HTMLUListElement>(null);
    const nextResult = useRef<number>(undefined);
    const highlightedRow = useRef<HTMLLIElement>(null);
    // A marker can be several pages ahead. Only an explicit "Show more" should move focus.
    const markerIndex = revealHighlight ? areas.findIndex(area => area.id === highlightedId) : -1;
    if (markerIndex >= visibleCount) setVisibleCount((Math.floor(markerIndex / pageSize) + 1) * pageSize);
    const sortField = visibleSortFields.has(sort.key) ? undefined : sortOptions.find(({ key }) => key === sort.key);
    const mapMetric = colors === 'default' || colors === 'operatingStatus' || colors === 'pass' || colors === 'dailySnow' || colors === sort.key ? undefined : colors;
    const appliedPasses = selectedSkiPasses(passSelection);
    const sortAction = sort.direction === 'asc' ? 'Sort descending' : 'Sort ascending';

    useLayoutEffect(() => {
        if (markerIndex >= 0) highlightedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [markerIndex, highlightedId]);

    useLayoutEffect(() => {
        if (nextResult.current === undefined) return;
        list.current?.querySelectorAll<HTMLButtonElement>('.ski-result-select').item(nextResult.current)?.focus();
        nextResult.current = undefined;
    }, [visibleCount]);

    return <section aria-label="Ski area list" className="flex min-h-0 flex-1 flex-col">
        <div className="ski-pane-heading">
            <h2 className="text-sm font-semibold">Results</h2>
            <div className="ski-actions ski-result-sort">
                <label className="sr-only" htmlFor="ski-result-sort">Sort results</label>
                <select id="ski-result-sort" className="ski-input" value={sort.key}
                    onChange={event => onSort(sortOptions.find(({ key }) => key === event.target.value)?.key ?? 'name')}>
                    {sortOptions.map(({ key, label }) => <option key={key} value={key}>{columnLabel(key, label, tripDate)}</option>)}
                </select>
                <SkiIconButton icon={sort.direction === 'asc' ? 'sortAscending' : 'sortDescending'} label={sortAction}
                    onClick={() => onSort(sort.key)} />
            </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
            <ul ref={list} className="divide-y divide-slate-700/60">
                {areas.slice(0, visibleCount).map((area, index) => {
                    const status = statuses.get(area.id) ?? 'unknown';
                    const group = groupByStatus && skiResultStatusGroup(status);
                    const previous = index > 0 && skiResultStatusGroup(statuses.get(areas[index - 1].id) ?? 'unknown');
                    const report = conditions.reports.get(area.id);
                    const forecastDate = tripDate ?? (colors === 'dailySnow' && area.location.timeZone && localSkiDate(conditions.now, area.location.timeZone));
                    const selection = selectedId === area.id;
                    const highlighted = highlightedId === area.id;
                    const counts = tripDate || status === 'unknown' ? [] : [
                        sort.key === 'reportLifts' ? undefined : openCount('lifts', report?.lifts),
                        sort.key === 'reportTrails' ? undefined : openCount('trails', report?.trails),
                    ].filter(count => count !== undefined);
                    const matchingPasses = appliedPasses.length > 1
                        ? appliedPasses.filter(pass => matchesSkiPass(area, pass, passSelection?.product)) : [];
                    const access = colors === 'pass' && !matchingPasses.length ? passAccessAppearance(area, passSelection) : undefined;
                    const { urls } = skiResortIconCandidates(area.id, archive?.get(area.id));
                    const metaId = `ski-result-${area.id}`;
                    const sortId = `${metaId}-sort`;
                    const officialConditions = officialArea === area.id ? area.reportUrl : undefined;
                    return <Fragment key={area.id}>
                        {group && group !== previous && <li className="ski-result-group"><h3>{group}</h3></li>}
                        <li className="ski-result" data-selected={selection || undefined} data-highlighted={highlighted || undefined}
                            ref={highlighted ? highlightedRow : undefined}
                            onPointerEnter={event => { if (event.pointerType !== 'touch') onHover?.(area); }}
                            onPointerLeave={event => { if (event.pointerType !== 'touch') onHover?.(); }}
                            onPointerCancel={() => onHover?.()}
                            onFocus={event => { if (event.target.matches(':focus-visible')) onFocus?.(area); }}
                            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onFocus?.(); }}>
                            <button type="button" aria-describedby={sortField ? `${metaId} ${sortId}` : metaId} aria-pressed={selection}
                                className="ski-result-select" onClick={event => onSelect(area.id, event.currentTarget)}>
                                <SkiAssetIcon urls={urls} size={22} className="ski-resort-icon" loading="lazy" />
                                <span>{area.name}</span>
                            </button>
                            <div id={metaId} className="ski-result-meta">
                                <span className="ski-result-location">
                                    <SkiLocation area={area} onZoom={onZoomLocation} />
                                    {matchingPasses.length > 0 && <span className="ski-result-passes">
                                        {matchingPasses.map(pass => <span key={pass}>
                                            {pass !== 'indy-discounts' && <SkiPassIcon family={pass} size={14} />}
                                            {passFilterOptions[pass]}
                                        </span>)}
                                    </span>}
                                </span>
                                {forecastDate && <span>{tripForecastSummary(area, forecastDate, units, conditions)}</span>}
                                <SkiStatusLabel hideDaily={!!tripDate && sort.key !== 'operatingStatus'} area={area} status={status} report={report} now={conditions.now} />
                                {counts.length > 0 && <span className="flex flex-wrap gap-x-2">{counts.map(count => <span key={count}>{count}</span>)}</span>}
                                {mapMetric && <span>{markerModes[mapMetric]} · {formatSkiDisplayStat(area, mapMetric, units, conditions) ?? 'Unknown'}</span>}
                                {access && <span className="flex items-center gap-1.5">
                                    {access.family && <SkiPassIcon family={access.family} />}{access.label}{access.multiple && ' + other passes'}</span>}
                            </div>
                            {sortField && <dl id={sortId} className="ski-result-sort-stat">
                                <dt>{columnLabel(sortField.key, sortField.label, tripDate)}</dt>
                                <dd>{formatSkiDisplayStat(area, sortField.key, units, conditions) ?? 'Unknown'}</dd>
                            </dl>}
                            {(officialConditions || comparisonControl) && <div className="ski-result-actions">
                                {officialConditions && <a className="ski-status-link" href={officialConditions}>Check official conditions</a>}
                                {comparisonControl?.(area)}
                            </div>}
                        </li>
                    </Fragment>;
                })}
            </ul>
            {visibleCount < areas.length && <button type="button" className="ski-control m-3"
                onClick={() => {
                    nextResult.current = visibleCount;
                    setVisibleCount(count => count + pageSize);
                }}>Show {Math.min(pageSize, areas.length - visibleCount)} more</button>}
        </div>
    </section>;
}
