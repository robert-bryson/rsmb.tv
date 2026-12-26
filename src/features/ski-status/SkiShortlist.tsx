import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { drivingAreaProviders } from '../../../shared/skiDrivingCatalog';
import { formatElevation, formatSkiStat, formatSnowDepth, formatWindSpeed, type SkiPassSelection, type SkiUnits } from './browse';
import { passNames, skiAreaAccessPoint, skiingSuspension, type SkiArea } from './catalog';
import { formatSkiDisplayStat } from './conditionEvidence';
import { skiDayForecast, skiDayStatus, type Conditions } from './conditions';
import { drivingApproachReports, drivingProviderZones, shortlistCamera, roadReportState, selectedApproach } from './drivingView';
import { localSkiDate, nextSkiWeekend, shiftSkiDate } from './localSkiDate';
import { accessLabels, evaluatePass, passTerms, readSkiDate } from './passRules';
import { skiResortAccess } from './resortAccessData';
import { comparisonLimit } from './skiFilters';
import { DrivingCameraDetails, DrivingReport, DrivingTime } from './SkiDrivingContent';
import { AgencyRoadLink, ApproachRoadLinks, DrivingLink } from './SkiDrivingNotice';
import { SkiIcon, SkiIconButton } from './SkiIcon';
import { SkiLiftSummary, SkiStatusLabel } from './SkiStatusLabel';
import type { SkiDriving } from './useSkiDriving';

const dayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

interface Props {
    visible: boolean;
    areas: readonly SkiArea[];
    results: readonly SkiArea[];
    units: SkiUnits;
    conditions: Conditions;
    driving: SkiDriving;
    approaches: Record<string, string>;
    onApproach: (areaId: string, approachId: string) => void;
    passSelection: SkiPassSelection;
    date?: string;
    weekend: boolean;
    highlighted?: SkiArea;
    onDate: (date?: string, weekend?: boolean) => void;
    onRemove: (id: string) => void;
    onBrowse: () => void;
    onTable: () => void;
    onRegions: () => void;
    onSelect: (id: string, control: HTMLElement) => void;
    onMountain: (id: string, control: HTMLElement) => void;
    onHover: (area?: SkiArea) => void;
}

function TripDates({ today, date, weekend, onDate }: Pick<Props, 'date' | 'weekend' | 'onDate'> & { today: string }) {
    const tomorrow = shiftSkiDate(today, 1);
    const [sat, sun] = nextSkiWeekend(today);
    // The URL stores the chosen local day, so a shared weekend stays put after Sunday.
    const weekday = date && new Date(date).getUTCDay();
    const saturday = weekend && date && (weekday === 0 || weekday === 6)
        ? shiftSkiDate(date, weekday === 0 ? -1 : 0) : undefined;
    return <div className="ski-trip-dates">
        <div className="ski-segments" role="group" aria-label="Trip dates">
            <button type="button" aria-pressed={!date} onClick={() => onDate()}>Today</button>
            <button type="button" aria-pressed={!saturday && date === tomorrow} onClick={() => onDate(tomorrow)}>Tomorrow</button>
            <button type="button" aria-pressed={!!saturday && saturday === sat} onClick={() => onDate(sat, true)}
                title={`${dayLabel.format(new Date(sat))} and ${dayLabel.format(new Date(sun))}`}>
                {new Date(today).getUTCDay() === 0 ? 'Next weekend' : 'This weekend'}
            </button>
        </div>
        {saturday ? <div className="ski-segments" role="group" aria-label="Weekend days">
            {[saturday, shiftSkiDate(saturday, 1)].map(day => <button key={day} type="button" aria-pressed={date === day}
                onClick={() => onDate(day, true)}><time dateTime={day}>{dayLabel.format(new Date(day))}</time></button>)}
        </div> : <span className="ski-trip-local">Resort local time</span>}
        <input className="ski-input" aria-label="Choose date" type="date" value={date ?? today}
            onChange={event => onDate(readSkiDate(event.target.value))} />
    </div>;
}

function PassAccess({ area, selection, date }: { area: SkiArea; selection: SkiPassSelection; date?: string }) {
    const product = selection.product;
    if (!product) return area.passes.map(pass => `${passNames[pass.family]}${pass.access === 'included' ? '' :
        pass.access === 'discount' ? ' (discount)' : ' (unconfirmed)'}`).join(', ') || 'No pass listed';
    const access = evaluatePass(product.pass, area, product.now, date, product.homeAreaId);
    const { status, rule } = access;
    return <>
        {rule ? <DrivingLink href={rule.source}>{accessLabels[status]}</DrivingLink> : accessLabels[status]}
        {passTerms(access).map(term => <small key={term}>{term}</small>)}
    </>;
}

function tripArea(area: SkiArea, conditions: Conditions, date: string | undefined, driving: SkiDriving, approachId?: string) {
    const { now, reports } = conditions;
    const today = area.location.timeZone && localSkiDate(now, area.location.timeZone);
    const report = reports.get(area.id);
    const status = skiDayStatus(report, now, area.location.timeZone);
    const daily = skiDayForecast(conditions, area, date);
    const routes = driving.catalog?.approaches[area.id];
    const approach = selectedApproach(routes, approachId);
    const visitor = skiResortAccess.get(area.id);
    const arrival = approach?.arrivalId ? driving.catalog?.arrivals[approach.arrivalId] : undefined;
    const lot = arrival ? visitor?.parking?.find(item => item.name === arrival.parkingRecord) : undefined;
    return { area, today, report, status, daily, visitor, lot, routes, approach, arrival,
        suspension: skiingSuspension(area), provider: drivingAreaProviders[area.id] };
}

type Candidate = ReturnType<typeof tripArea>;
type Metric = { label: string; value: (item: Candidate) => ReactNode; numeric?: (item: Candidate) => number | undefined };

function RoadCheck({ item, data }: { item: Candidate; data: SkiDriving }) {
    const { provider, approach, area, arrival } = item;
    if (!approach) return provider ? <AgencyRoadLink provider={provider} /> : 'No road reports';
    const state = provider && roadReportState(data, provider);
    const checkedAt = provider && data.feed.providers[provider]?.reports?.data.checkedAt;
    const point = skiAreaAccessPoint(area);
    const reports = drivingApproachReports(data, area.id, point, approach).exact;
    const camera = shortlistCamera(data, area, arrival?.point ?? point, approach);
    return <>
        {state === 'checking' && <p>Checking roads…</p>}
        {state === 'stale' && <p>Road reports out of date</p>}
        {state === 'unavailable' && <p>Road reports unavailable</p>}
        {state === 'current' && !reports.length && <p>Check the agency for this route.</p>}
        {checkedAt && provider && <small>Last checked <DrivingTime value={checkedAt} zone={drivingProviderZones[provider]} /></small>}
        {reports.length > 0 && <DrivingReport report={reports[0]} />}
        {reports.length > 1 && <details>
            <summary>{reports.length - 1} more</summary>
            {reports.slice(1).map(report => <DrivingReport key={report.entry.id} report={report} />)}
        </details>}
        {provider && <AgencyRoadLink provider={provider} />}
        <ApproachRoadLinks approach={approach} provider={provider} />
        {!provider && !approach.statusUrls?.length && <DrivingLink href={approach.source}>Check approach</DrivingLink>}
        {camera && <div><strong>Road camera · {camera.entry.name}</strong>
            <DrivingCameraDetails key={camera.entry.id} camera={camera} now={data.now} /></div>}
    </>;
}

export default function SkiShortlist({ visible, areas, results, units, conditions, driving, approaches, onApproach, passSelection, date, weekend,
    highlighted, onDate, onRemove, onBrowse, onTable, onRegions, onSelect, onMountain, onHover }: Props) {
    const browseButton = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLElement>(null);
    const scrollTop = useRef(0);
    // WebKit resets the scroll position when the resort panel hides the list.
    useLayoutEffect(() => {
        if (visible && list.current) list.current.scrollTop = scrollTop.current;
    }, [visible]);
    // Road and status rows can grow after focus returns from the mountain.
    // Keep the opener in view until the user moves on.
    useEffect(() => {
        const focused = document.activeElement;
        if (!visible || !(focused instanceof HTMLElement) || !list.current?.contains(focused)) return;
        const content = focused.closest('table, .ski-shortlist-cards');
        if (!content) return;
        const observer = new ResizeObserver(() => focused.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        const stop = () => observer.disconnect();
        observer.observe(content);
        focused.addEventListener('blur', stop, { once: true });
        return () => {
            stop();
            focused.removeEventListener('blur', stop);
        };
    }, [visible]);
    const [order, setOrder] = useState<{ label: string; ascending: boolean }>();
    const candidates = areas.map(area => tripArea(area, conditions, date, driving, approaches[area.id]));
    const today = candidates[0]?.today ?? localSkiDate(conditions.now, 'UTC');
    const current = !date || candidates.every(item => item.today === date);
    const count = ({ area, status }: Candidate, key: 'reportLifts' | 'reportTrails') =>
        status !== 'unknown' && formatSkiStat(area, key, units, conditions) || 'Unavailable';
    const metrics: Metric[] = [];
    if (current) {
        metrics.push(
            { label: 'Operations', value: ({ area, status, report, today }) => <>
                {today && <small><time dateTime={today}>{dayLabel.format(new Date(today))}</time></small>}
                <SkiStatusLabel area={area} status={status} report={report} now={conditions.now} />
            </> },
            { label: 'Lifts open / total', value: item => {
                if (item.area.skiing === 'cross-country') return '—';
                return <>{count(item, 'reportLifts')}
                    {item.report && <SkiLiftSummary area={item.area} report={item.report} now={conditions.now} />}
                </>;
            } },
            { label: 'Trails open / total', value: item => count(item, 'reportTrails') },
            { label: 'Measured snow', value: ({ area }) => formatSkiDisplayStat(area, 'measuredSnow', units, conditions) ?? 'Unavailable' },
        );
    }
    const pass: Metric = { label: passSelection.product?.pass.name ?? 'Passes', value: ({ area }) =>
        <PassAccess area={area} selection={passSelection} date={date} /> };
    if (passSelection.product) metrics.push(pass);
    metrics.push(
        { label: 'Forecast snow', numeric: item => item.daily?.day.snowfallCm, value: ({ daily }) => daily ?
            <><strong>{daily.day.snowfallCm === undefined ? 'Unknown' : formatSnowDepth(daily.day.snowfallCm, units)}</strong>
                <small>{daily.level === 'Area' ? 'Area estimate' : daily.level}{daily.day.hours !== 24 && ` · ${daily.day.hours} h of data`}</small></> :
            'No daily forecast' },
        { label: 'Max gusts', numeric: item => item.daily?.day.maxGustKph, value: ({ daily }) =>
            daily?.day.maxGustKph === undefined ? 'Unknown' : formatWindSpeed(daily.day.maxGustKph, units) },
        { label: 'Highest freezing level', numeric: item => item.daily?.day.maxFreezingLevelM, value: ({ daily }) =>
            daily?.day.maxFreezingLevelM === undefined ? 'Unknown' : formatElevation(daily.day.maxFreezingLevelM, units, 'metric') },
        { label: 'Forecast site', value: ({ daily }) => daily ? <>
            {daily.forecast.location}{daily.forecast.elevationM !== undefined && ` · ${formatElevation(daily.forecast.elevationM, units, 'metric')}`}
            <small><DrivingLink href={daily.forecast.source.url}>{daily.forecast.source.name}</DrivingLink></small>
        </> : 'Unavailable' },
        { label: 'Official report', value: ({ area }) => <DrivingLink href={area.reportUrl ?? area.website}>
            {area.reportUrl ? 'Official conditions' : 'Resort website'}</DrivingLink> },
        { label: 'Getting there', value: ({ area, routes, approach, arrival }) => approach ? <>
            {routes && routes.length > 1 ? <select className="ski-input" aria-label={`Approach to ${area.name}`} value={approach.id}
                onChange={event => onApproach(area.id, event.target.value)}>
                {routes.map(route => <option key={route.id} value={route.id}>
                    {route.from} → {route.arrivalId ? driving.catalog?.arrivals[route.arrivalId]?.name ?? route.to : route.to}
                </option>)}
            </select> : <p>{approach.from} → {arrival?.name ?? approach.to}</p>}
            <DrivingLink href={approach.source}>{approach.roads.join(' → ')}</DrivingLink>
            {approach.restrictions?.map(rule => <small key={rule.description}><DrivingLink href={rule.source}>{rule.description}</DrivingLink></small>)}
        </> : driving.catalogFailed || driving.catalog ? 'No approach information' : 'Loading approach…' },
        { label: 'Parking', value: ({ visitor, lot }) => {
            const policy = visitor?.parkingPolicy;
            if (!lot && !policy && !visitor?.parking) return 'No parking details in the access guide';
            return <>
                {lot && <DrivingLink href={lot.policySource ?? lot.source}>{lot.name}</DrivingLink>}
                {policy && <p><DrivingLink href={policy.source}>Resort parking policy</DrivingLink></p>}
                {(lot?.policy ?? policy?.description) && <details><summary>Parking rules</summary>{lot?.policy ?? policy?.description}</details>}
                {!lot && visitor?.parking && <details><summary>Lots in the access guide</summary>
                    {visitor.parking.map(entry => <p key={entry.name}>
                        <DrivingLink href={entry.policySource ?? entry.source}>{entry.name}</DrivingLink>
                        {entry.policy && <small>{entry.policy}</small>}
                        <small>Checked {entry.checkedOn ?? visitor.checkedOn}</small>
                    </p>)}
                </details>}
            </>;
        } },
        { label: 'Roads now', value: item => <RoadCheck item={item} data={driving} /> },
        { label: 'Cameras now', value: ({ visitor }) => visitor?.webcams ?
            <><DrivingLink href={visitor.webcams.source}>Mountain cameras</DrivingLink><small>Image time unknown</small></> : 'No camera link' },
    );
    if (!passSelection.product) metrics.push(pass);
    metrics.push(
        { label: 'Vertical', value: ({ area }) => formatSkiStat(area, 'verticalFt', units) ?? 'Unavailable' },
        { label: 'Skiable area', value: ({ area }) => formatSkiStat(area, 'acres', units) ?? 'Unavailable' },
        { label: 'Map', value: ({ area }) => <button type="button" className="ski-control" aria-label={`View ${area.name} on mountain map`}
            onClick={event => onMountain(area.id, event.currentTarget)}><SkiIcon name="mountain" />Mountain</button> },
    );
    const sortBy = metrics.find(metric => metric.label === order?.label)?.numeric;
    if (sortBy) candidates.sort((a, b) => {
        const left = sortBy(a), right = sortBy(b);
        if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
        return order?.ascending ? left - right : right - left;
    });
    const name = ({ area, suspension }: Candidate) => <div className="ski-trip-name">
        <button type="button" onClick={event => onSelect(area.id, event.currentTarget)}>{area.name}</button>
        <SkiIconButton icon="close" className="ski-quiet-button" label={`Remove ${area.name} from comparison`} onClick={() => {
            browseButton.current?.focus({ preventScroll: true });
            onRemove(area.id);
        }} />
        {!current && suspension && <small>{suspension}</small>}
        {!results.includes(area) && <small>Outside current results</small>}
    </div>;
    const highlight = ({ area }: Candidate) => ({
        'data-highlighted': area === highlighted || undefined,
        onPointerEnter: () => onHover(area), onPointerLeave: () => onHover(),
        onFocus: () => onHover(area), onBlur: () => onHover(),
    });
    return <section ref={list} aria-label="Selected resorts" className="ski-shortlist"
        onScroll={event => { if (visible) scrollTop.current = event.currentTarget.scrollTop; }}>
        <div className="ski-pane-heading">
            <h2 className="font-semibold">Shortlist <span aria-live="polite">{areas.length}/{comparisonLimit}</span></h2>
            <div className="ski-actions">
                <button type="button" className="ski-control" onClick={onTable}>Full table</button>
                <button type="button" className="ski-control" onClick={onRegions}>Compare regions</button>
                <button ref={browseButton} type="button" className="ski-control" onClick={onBrowse}>Browse resorts</button>
            </div>
        </div>
        {!areas.length ? <div className="ski-empty">Add up to three resorts from Results or resort details.</div> : <>
            <TripDates today={today} date={date} weekend={weekend} onDate={onDate} />
            {!current && <p className="ski-trip-note">Road reports and camera images can change before your trip. Check their times before you leave.</p>}
            <table className="ski-shortlist-metrics" data-count={areas.length}>
                <caption className="sr-only">Compare ski areas for {date ?? 'today'}</caption>
                <thead><tr><th scope="col">{date ? dayLabel.format(new Date(date)) : 'Today'}</th>
                    {candidates.map(item => <th key={item.area.id} scope="col" {...highlight(item)}>{name(item)}</th>)}
                </tr></thead>
                <tbody>{metrics.map(({ label, value, numeric }) => <tr key={label}>
                    <th scope="row" aria-sort={order?.label === label ? order.ascending ? 'ascending' : 'descending' : undefined}>
                        {numeric ? <button type="button" onClick={() => setOrder({ label, ascending: order?.label === label && !order.ascending })}
                        aria-label={`Sort by ${label}`}>{label} <SkiIcon name={order?.label !== label ? 'sortDescending' : order.ascending ? 'ascending' : 'descending'} /></button> : label}</th>
                    {candidates.map(item => <td key={item.area.id} {...highlight(item)}>{value(item)}</td>)}
                </tr>)}</tbody>
            </table>
            {areas.length === 3 && <div className="ski-shortlist-cards">
                {candidates.map(item => <section key={item.area.id} aria-label={item.area.name}>
                    {name(item)}
                    <dl>{metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value(item)}</dd></div>)}</dl>
                </section>)}
            </div>}
        </>}
    </section>;
}
