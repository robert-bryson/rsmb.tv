import { useRef, useState } from 'react';
import { columnLabel, visibleSkiColumns, type BrowseConditions, type ColumnKey, type SkiSort, type SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import { formatSkiDisplayStat } from './conditionEvidence';
import { skiDayStatus } from './conditions';
import { SkiIcon } from './SkiIcon';
import { SkiLocation } from './SkiLocation';
import { SkiStatusLabel } from './SkiStatusLabel';
import { formatSkiLocation } from './skiGeography';

const mountainOverview = new Set<ColumnKey>(['acres', 'verticalFt', 'liftCount', 'trailCount', 'baseFt', 'summitFt']);
const leadsCatalogComparison = (key: ColumnKey) => key === 'name' || key === 'region' || mountainOverview.has(key);
const numericColumn = (key: ColumnKey) => key === 'typicalSeasonLengthDays' || mountainOverview.has(key);
const pageSize = 50;

interface Props {
    areas: readonly SkiArea[];
    units: SkiUnits;
    sort: SkiSort;
    selected?: SkiArea;
    conditions?: BrowseConditions;
    columnPreference?: readonly ColumnKey[];
    reportsFirst?: boolean;
    officialArea?: string;
    onSort: (key: SkiSort['key']) => void;
    onSelect: (id: string, control: HTMLButtonElement) => void;
    onZoomLocation?: (place: string) => void;
}

export function SkiAreaTable({ areas, units, sort, selected, conditions, columnPreference, reportsFirst,
    officialArea, onSort, onSelect, onZoomLocation }: Props) {
    const scroller = useRef<HTMLDivElement>(null);
    const [requestedPage, setPage] = useState(() => Math.max(0, Math.floor(areas.findIndex(area => area.id === selected?.id) / pageSize)));
    const lastPage = Math.max(0, Math.ceil(areas.length / pageSize) - 1);
    const page = Math.min(requestedPage, lastPage);
    const start = page * pageSize;
    const end = Math.min(start + pageSize, areas.length);
    const columns = visibleSkiColumns(columnPreference);
    const visibleColumns = reportsFirst ? columns : [
        ...columns.filter(({ key }) => leadsCatalogComparison(key)),
        ...columns.filter(({ key }) => !leadsCatalogComparison(key)),
    ];
    function changePage(next: number) {
        setPage(next);
        if (scroller.current) scroller.current.scrollTop = 0;
    }

    return <div className="ski-comparison">
        {lastPage > 0 && <nav className="ski-compare-pages" aria-label="Comparison pages">
            <button type="button" className="ski-control" aria-disabled={page === 0} onClick={() => {
                if (page > 0) changePage(page - 1);
            }}>Previous</button>
            <span role="status">{start + 1}–{end} of {areas.length} areas</span>
            <button type="button" className="ski-control" aria-disabled={page === lastPage} onClick={() => {
                if (page < lastPage) changePage(page + 1);
            }}>Next</button>
        </nav>}
        <div ref={scroller} role="region" aria-label="Ski area comparison table" tabIndex={0} className="ski-compare">
            <table>
                <caption className="sr-only">Compare ski areas</caption>
                <thead><tr>
                    {visibleColumns.map(({ key, label }) => {
                        const direction = sort.key === key ? sort.direction : undefined;
                        return <th key={key} scope="col" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}
                            className={key === 'name' ? 'ski-compare-name' : undefined} data-numeric={numericColumn(key) || undefined}>
                            <button type="button" onClick={() => { changePage(0); onSort(key); }}>
                                {columnLabel(key, label, conditions?.tripDate)}{direction && <SkiIcon name={direction === 'asc' ? 'ascending' : 'descending'} />}
                            </button>
                        </th>;
                    })}
                </tr></thead>
                <tbody>{areas.slice(start, end).map(area => {
                    const active = area.id === selected?.id;
                    const now = conditions?.now ?? 0;
                    const report = conditions?.reports.get(area.id);
                    const status = skiDayStatus(report, now, area.location.timeZone);
                    return <tr key={area.id} data-selected={active || undefined}>
                            <th scope="row" className="ski-compare-name">
                                <button type="button" aria-pressed={active} aria-describedby={`ski-compare-${area.id}`}
                                    onClick={event => onSelect(area.id, event.currentTarget)}>
                                    {area.name}
                                </button>
                                <span id={`ski-compare-${area.id}`} className="sr-only">{formatSkiLocation(area)}</span>
                                {officialArea === area.id && area.reportUrl && <a className="ski-status-link" href={area.reportUrl}>Check official conditions</a>}
                            </th>
                            {visibleColumns.slice(1).map(({ key }) => <td key={key}
                                className={key === 'region' ? 'ski-compare-region' : undefined} data-numeric={numericColumn(key) || undefined}>
                                {key === 'region' ? <SkiLocation area={area} onZoom={onZoomLocation} />
                                    : key === 'operatingStatus' && conditions ? <SkiStatusLabel area={area} status={status} report={report} now={now} />
                                    : formatSkiDisplayStat(area, key, units, conditions) ?? <><span aria-hidden="true" className="ski-compare-missing">—</span><span className="sr-only">Unknown</span></>}
                            </td>)}
                    </tr>;
                })}</tbody>
            </table>
        </div>
    </div>;
}
