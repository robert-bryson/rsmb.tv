import { lazy, Suspense, useState, type ReactNode, type Ref } from 'react';
import { forecastLevel } from '../../../shared/skiConditionsScope';
import { reportOrigin } from '../../../shared/skiReportOrigin';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { conditionColumns, mountainColumns, formatElevation, formatSkiStat, formatSnowDepth, formatTemperature, formatWindSpeed, type SkiUnits } from './browse';
import { passNames, passSeason, type SkiArea } from './catalog';
import { formatSkiDisplayStat, snowEvidence, tripForecastSummary } from './conditionEvidence';
import { areaForecast, dailyStatus, isFreshReport, localReportTime, reportAgeHours, reportAgeLabel, skiDayStatus, statusLabels, terrainStatusText, type BaseForecast, type Conditions, type ResortReport } from './conditions';
import { localSkiDate, tomorrowSkiDate } from './localSkiDate';
import type { MarkerFacts } from './markerFacts';
import { accessLabels, evaluatePass, hasPassFamily, passTerms, type PassProduct } from './passRules';
import { skiResortIconCandidates } from './resortDetailsData';
import { SkiIconButton } from './SkiIcon';
import { SkiLocation } from './SkiLocation';
import { SkiPassIcon } from './SkiPassIcon';
import { SkiAssetIcon } from './SkiAssetIcon';
import { SkiResortLinks } from './SkiResortLinks';
import { SkiSeasonDetails } from './SkiSeasonDetails';
import { SkiLiftSummary, SkiStatusLabel } from './SkiStatusLabel';
import type { SkiArchiveResort } from './useSkiArchive';

const SkiVisitorInformation = lazy(() => import('./SkiVisitorInformation'));
const SkiResortCameras = lazy(() => import('./SkiResortCameras'));

export function ResortCameraControl({ area, compact }: { area: SkiArea; compact?: boolean }) {
    return <ErrorBoundary fallback={null}><Suspense fallback={null}>
        <SkiResortCameras key={area.id} area={area} compact={compact} />
    </Suspense></ErrorBoundary>;
}

const linkClass = 'inline-flex min-h-11 items-center text-cyan-300 underline decoration-cyan-700 underline-offset-4 hover:text-cyan-100';
const passAccessNotes = { included: '', discount: ' (discount only)', listed: ' (lift access unconfirmed)' };
const detailColumns = mountainColumns.slice(2);

const seasonLabel = 'Published season window';
const difficultyLabel = 'Published difficulty';
const difficultyBasis = { terrain: 'terrain', trails: 'trails', length: 'trail length' };
const reportDisclosureClass = 'min-h-11 cursor-pointer py-3 text-zinc-200 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-300';
const snowFields = [
    ['baseCm', 'Snow depth'], ['overnightCm', 'Overnight total'], ['snow24HoursCm', '24-hour total'],
    ['snow48HoursCm', '48-hour total'], ['snow72HoursCm', '72-hour total'], ['snow7DaysCm', '7-day total'],
    ['seasonTotalCm', 'Season total'],
] as const;
const forecastDayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const reportedColumns = conditionColumns.filter(({ key }) => key !== 'operatingStatus' && !key.startsWith('forecast'));
const coreReportColumns = new Set<string>(['reportLifts', 'reportTrails', 'baseSnow', 'measuredSnow']);
const forecastColumns = conditionColumns.filter(({ key }) => key.startsWith('forecast'));
const statisticLabels = new Map<string, string>([
    ...detailColumns.map(({ key, label }) => [key, label] as const),
    ['seasonWindow', seasonLabel], ['grades', difficultyLabel],
    ['acresQualifier', 'Skiable area lower bound'], ['trailCountQualifier', 'Trail count lower bound'],
    ['nightAcresQualifier', 'Night area lower bound'], ['nordicKmQualifier', 'Nordic trail length lower bound'],
]);

function detailSourceLinks(area: SkiArea) {
    const seen = new Set<string>();
    const links: { url: string; label: string }[] = [];
    const addLink = (url: string | undefined, label: string) => {
        if (!url || seen.has(url)) return;
        seen.add(url);
        links.push({ url, label });
    };
    addLink(area.website, area.website === area.reportUrl ? 'Resort website and conditions' : 'Resort website');
    addLink(area.reportUrl, 'Official conditions');
    for (const pass of area.passes) seen.add(pass.source);
    for (const group of area.statSources ?? []) seen.add(group.source);
    addLink(area.statsUrl, 'Mountain stats source');
    addLink(area.location.mappedTerrain?.source, 'OpenSkiMap terrain');
    const base = area.location.base;
    if (base && base.source !== area.location.lodge?.source) {
        addLink(base.source, base.kind === 'entrance' ? base.name : 'Mapped lift base');
    }
    let extra = 0;
    for (const url of area.additionalSources ?? []) {
        if (seen.has(url)) continue;
        addLink(url, `Additional source ${++extra}`);
    }
    return links;
}

interface Props {
    facts?: MarkerFacts;
    area: SkiArea;
    units: SkiUnits;
    sectionRef?: Ref<HTMLElement>;
    onClose: () => void;
    onShowTerrain?: () => void;
    onExplore3d?: () => void;
    terrainMapped?: boolean;
    onZoomLocation?: (place: string) => void;
    conditions?: Conditions;
    archive?: SkiArchiveResort;
    product?: PassProduct;
    skiDate?: string;
    tripDate?: string;
    homeAreaId?: string;
    driving?: ReactNode;
    forecastPending?: boolean;
    onShowDriving?: () => void;
    comparisonControl?: ReactNode;
}

function ReportedTerrain({ report, area, now }: { report: ResortReport; area: SkiArea; now: number }) {
    const [expanded, setExpanded] = useState(false);
    if (!report.terrain) return null;
    const { items, source } = report.terrain;
    const sortedItems = expanded ? [...items].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open')) : [];
    const showRecordTime = source || sortedItems.some(item => item.updatedAt);
    return <details className="mt-2 border-t border-zinc-800" onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary className={reportDisclosureClass}>Reported lifts and trails ({items.length})</summary>
        {expanded && <>
            {source && <a href={source.url} className={linkClass}>{source.name} terrain records</a>}
            <div role="region" aria-label="Lift and trail status records" tabIndex={0}
                className="max-h-52 overflow-auto focus-visible:outline-2 focus-visible:outline-cyan-300">
                <table className="w-full text-left text-xs">
                    <caption className="sr-only">Reported lift and trail status</caption>
                    <thead className="sticky top-0 bg-zinc-950 text-zinc-400"><tr>
                        <th scope="col" className="py-1 font-medium">Name</th>
                        <th scope="col" className="py-1 font-medium">Type</th>
                        <th scope="col" className="py-1 font-medium">Status</th>
                        {showRecordTime && <th scope="col" className="py-1 font-medium">Record time</th>}
                    </tr></thead>
                    <tbody>{sortedItems.map(item => <tr key={item.id} className="border-t border-zinc-800">
                        <th className="py-1 pr-2 font-medium" scope="row">
                            {item.name}
                            {(item.area || item.liftType || item.difficulty || item.groomed || item.snowmaking) &&
                                <span className="block font-normal text-zinc-400">{[
                                    item.area, item.liftType, item.difficulty, item.groomed && 'Groomed', item.snowmaking && 'Snowmaking',
                                ].filter(Boolean).join(' · ')}</span>}
                        </th>
                        <td className="py-1 pr-2">{item.kind === 'lift' ? 'Lift' : 'Trail'}</td>
                        <td className="py-1 pr-2">{terrainStatusText(item, report, now)}</td>
                        {showRecordTime && <td className="py-1">{item.updatedAt
                            ? <time dateTime={item.updatedAt}>{localReportTime(item.updatedAt, area)}</time> : 'Unknown'}</td>}
                    </tr>)}</tbody>
                </table>
            </div>
        </>}
    </details>;
}

function ReportedSnow({ report, area, units, now }: { report: ResortReport; area: SkiArea; units: SkiUnits; now: number }) {
    const locations = report.snowByLocation;
    if (!locations) return null;
    const hasLocationTimes = locations.some(location => location.observedAt !== undefined);
    return <details className="mt-2 border-t border-zinc-800">
        <summary className={reportDisclosureClass}>Snow by location</summary>
        {!hasLocationTimes && <p className="pb-2 text-xs text-zinc-300">{snowEvidence(report, now, area)}</p>}
        <ul className="space-y-3 pb-2">{locations.map(location => <li key={location.location}>
            <h3 className="mb-1 font-medium text-zinc-200">{location.location}</h3>
            {hasLocationTimes && <p className="pb-1 text-xs text-zinc-300">{snowEvidence(report, now, area, { observedAt: location.observedAt })}
                {location.source && <> · <a className="ski-status-link" href={location.source.url}>{location.source.name}</a></>}</p>}
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-2 text-xs">
                {snowFields.map(([field, label]) => {
                    const depth = location[field];
                    return depth !== undefined && <div key={field}>
                        <dt className="text-zinc-400">{label}</dt><dd>{formatSnowDepth(depth, units)}</dd>
                    </div>;
                })}
                {location.surface && <div><dt className="text-zinc-400">Surface</dt><dd>{location.surface}</dd></div>}
            </dl>
        </li>)}</ul>
    </details>;
}

function OperatorForecast({ report, area, units, now }: { report: ResortReport; area: SkiArea; units: SkiUnits; now: number }) {
    if (!report.forecastDays || !area.location.timeZone || !isFreshReport(report, now)) return null;
    const today = localSkiDate(now, area.location.timeZone);
    const days = report.forecastDays.filter(day => day.date >= today);
    if (!days.length) return null;
    const temperature = (value: number | undefined) => value === undefined ? '—' : formatTemperature(value, units);
    return <details className="border-t border-zinc-800">
        <summary className={reportDisclosureClass}>Operator forecast</summary>
        <table className="mb-2 w-full text-left text-xs">
            <caption className="sr-only">Daily forecast from {report.source.name}</caption>
            <thead className="text-zinc-400"><tr>
                <th scope="col" className="py-1 font-medium">Day</th>
                <th scope="col" className="py-1 font-medium">High</th>
                <th scope="col" className="py-1 font-medium">Low</th>
            </tr></thead>
            <tbody>{days.map(day => <tr key={day.date} className="border-t border-zinc-800">
                <th scope="row" className="py-1 pr-2 font-medium">
                    <time dateTime={day.date}>{forecastDayLabel.format(Date.parse(`${day.date}T00:00:00Z`))}</time>
                    {day.description && <span className="block font-normal text-zinc-400">{day.description}</span>}
                </th>
                <td className="whitespace-nowrap py-1 pr-2 tabular-nums">{temperature(day.highC)}</td>
                <td className="whitespace-nowrap py-1 tabular-nums">{temperature(day.lowC)}</td>
            </tr>)}</tbody>
        </table>
    </details>;
}

function ForecastOrigin({ forecast, area, units }: { forecast: BaseForecast; area: SkiArea; units: SkiUnits }) {
    return <p>
        <a href={forecast.source.url} className={linkClass}>{forecast.source.name} forecast</a>{' · '}{forecast.location}
        {forecast.elevationM !== undefined && ` (${formatElevation(forecast.elevationM, units, 'metric')})`}{' · '}
        <time dateTime={forecast.startsAt}>{localReportTime(forecast.startsAt, area)}</time>{' to '}
        <time dateTime={forecast.endsAt}>{localReportTime(forecast.endsAt, area)}</time>
        {forecast.issuedAt && <> · Issued <time dateTime={forecast.issuedAt}>{localReportTime(forecast.issuedAt, area)}</time></>}
    </p>;
}

function ForecastWindAndFreezing({ forecast, units }: { forecast: BaseForecast | undefined; units: SkiUnits }) {
    return <>
        {forecast?.maxWindKph !== undefined && <div>
            <dt className="text-zinc-400">Forecast max wind</dt><dd>{formatWindSpeed(forecast.maxWindKph, units)}</dd>
        </div>}
        {forecast?.maxGustKph !== undefined && <div>
            <dt className="text-zinc-400">Forecast max gusts</dt><dd>{formatWindSpeed(forecast.maxGustKph, units)}</dd>
        </div>}
        {forecast?.maxFreezingLevelM !== undefined && <div>
            <dt className="text-zinc-400">Highest forecast freezing level</dt>
            <dd>{formatElevation(forecast.maxFreezingLevelM, units, 'metric')}</dd>
        </div>}
    </>;
}

function ModelForecast({ forecast, units, summary, today }: { forecast: BaseForecast; units: SkiUnits; summary: string; today?: string }) {
    const days = forecast.days?.filter(day => !today || day.date >= today);
    if (!days?.length) return null;
    const format = (value: number | undefined, formatValue: (value: number) => string) =>
        value === undefined ? 'Unknown' : formatValue(value);
    const temperature = (value: number | undefined) => format(value, item => formatTemperature(item, units));
    return <details className="border-t border-zinc-800">
        <summary className={reportDisclosureClass}>{summary}</summary>
        <p className="pb-2 text-xs text-zinc-400">
            Dates are local to the resort. The first day may cover fewer than 24 hours.
        </p>
        <div role="region" aria-label="Daily model forecast" tabIndex={0}
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-cyan-300">
            <table className="w-full min-w-80 text-left text-xs">
                <caption className="sr-only">Daily forecast at {forecast.location}</caption>
                <thead className="text-zinc-400"><tr>
                    {['Day', 'Low / high', 'Snow', 'Precipitation chance', 'Max wind', 'Max gusts', 'Highest freezing level'].map(label =>
                        <th key={label} scope="col" className="py-1 pr-2 font-medium">{label}</th>)}
                </tr></thead>
                <tbody>{days.map(day => <tr key={day.date} className="border-t border-zinc-800">
                    <th scope="row" className="py-1 pr-2 font-medium">
                        <time dateTime={day.date}>{forecastDayLabel.format(Date.parse(`${day.date}T00:00:00Z`))}</time>
                        {day.hours !== 24 && <span className="block font-normal text-zinc-400">{day.hours} h</span>}
                    </th>
                    <td className="py-1 pr-2">{temperature(day.lowC)} / {temperature(day.highC)}</td>
                    <td className="py-1 pr-2">{format(day.snowfallCm, value => formatSnowDepth(value, units))}</td>
                    <td className="py-1 pr-2">{format(day.precipitationPct, value => `${value}%`)}</td>
                    <td className="py-1 pr-2">{format(day.maxWindKph, value => formatWindSpeed(value, units))}</td>
                    <td className="py-1 pr-2">{format(day.maxGustKph, value => formatWindSpeed(value, units))}</td>
                    <td className="py-1">{format(day.maxFreezingLevelM, value => formatElevation(value, units, 'metric'))}</td>
                </tr>)}</tbody>
            </table>
        </div>
    </details>;
}

function TomorrowForecast({ date, base, summit, report, now, units, forecastPending }: {
    date?: string; base?: BaseForecast; summit?: BaseForecast; report?: ResortReport; now: number; units: SkiUnits; forecastPending?: boolean;
}) {
    const forecasts = [{ forecast: base, level: forecastLevel(base) }, { forecast: summit, level: 'Summit' }].flatMap(({ forecast, level }) => {
        const day = forecast?.days?.find(item => item.date === date);
        return forecast && day ? [{ forecast, level, day }] : [];
    });
    const operator = date && report && isFreshReport(report, now) && report.forecastDays?.find(day => day.date === date);
    const temperatures = (low: number | undefined, high: number | undefined) => [low, high]
        .map(value => value === undefined ? 'Unknown' : formatTemperature(value, units)).join(' / ');
    return <>
        <h3 className="ski-detail-title">Tomorrow {date && <time dateTime={date} className="ski-detail-date">
            {forecastDayLabel.format(new Date(`${date}T00:00:00Z`))}</time>}</h3>
        {forecasts.map(({ forecast, level, day }) => <div className="ski-forecast-day" key={level}>
            <p><strong>{level} forecast</strong> · {forecast.location}
                {forecast.elevationM !== undefined && ` (${formatElevation(forecast.elevationM, units, 'metric')})`}{' · '}
                <a className="ski-status-link" href={forecast.source.url}>{forecast.source.name}</a>
                {day.hours !== 24 && ` · ${day.hours} h of data`}
            </p>
            <dl className="ski-conditions-grid">
                <div><dt>Low / high</dt><dd>{temperatures(day.lowC, day.highC)}</dd></div>
                <div><dt>Forecast snow</dt><dd>{day.snowfallCm === undefined ? 'Unknown' : formatSnowDepth(day.snowfallCm, units)}</dd></div>
                <div><dt>Max gusts</dt><dd>{day.maxGustKph === undefined ? 'Unknown' : formatWindSpeed(day.maxGustKph, units)}</dd></div>
            </dl>
        </div>)}
        {!forecasts.length && (operator && report ? <div className="ski-forecast-day">
            <p><strong>Forecast from the resort</strong> · <a className="ski-status-link" href={report.source.url}>{report.source.name}</a></p>
            {operator.description && <p>{operator.description}</p>}
            {(operator.lowC !== undefined || operator.highC !== undefined) && <dl className="ski-conditions-grid">
                <div><dt>Low / high</dt><dd>{temperatures(operator.lowC, operator.highC)}</dd></div>
            </dl>}
        </div> : <p className="ski-detail-date" role="status">{forecastPending ? 'Checking forecast…' : 'No daily forecast available for tomorrow.'}</p>)}
    </>;
}

export function SkiAreaDetails({ facts, area, units, sectionRef, onClose, onShowTerrain, onExplore3d, terrainMapped = true, onZoomLocation, conditions, archive, product, skiDate,
    homeAreaId, driving, forecastPending, onShowDriving, comparisonControl, tripDate }: Props) {
    const stats = detailColumns.flatMap(({ key, label }) => {
        const value = formatSkiStat(area, key, units);
        return value === undefined && key.startsWith('mapped') ? [] : [{ key, label, value }];
    });
    const report = conditions?.reports.get(area.id);
    const temperature = report?.temperature;
    const forecast = areaForecast(conditions, area.id);
    const summit = areaForecast(conditions, area.id, 'summit');
    const level = forecastLevel(forecast);
    const forecastTitle = `${level} 24-hour forecast`;
    const now = conditions?.now ?? 0;
    const age = reportAgeHours(report, now);
    const ageLabel = report && reportAgeLabel(report, now, area.location.timeZone);
    const operationsAge = ageLabel ? ` (${ageLabel})` : '';
    const status = skiDayStatus(report, now, area.location.timeZone);
    const origin = report && dailyStatus(report) !== 'unknown' && reportOrigin(area.id, report.source.name).label;
    const today = area.location.timeZone && conditions ? localSkiDate(now, area.location.timeZone) : undefined;
    const tomorrow = area.location.timeZone && conditions ? tomorrowSkiDate(now, area.location.timeZone) : undefined;
    const opening = formatSkiStat(area, 'opensOn', units, conditions);
    const access = product && conditions && hasPassFamily(area, product)
        ? evaluatePass(product, area, conditions.now, skiDate, homeAreaId) : undefined;
    const rule = access?.rule;
    const links = detailSourceLinks(area);
    const officialConditions = links.find(({ url }) => url === (area.reportUrl ?? area.website));
    return <section id="ski-area-details" ref={sectionRef} tabIndex={-1} aria-labelledby="ski-area-name" className="ski-details">
        <div className="ski-details-heading">
            <div className="ski-resort-identity">
                <SkiAssetIcon key={area.id} urls={skiResortIconCandidates(area.id, archive, 'detailsIcon').urls}
                    className="ski-resort-icon" size={42} />
                <div>
                    <h2 id="ski-area-name" className="text-xl font-semibold text-zinc-100">{area.name}</h2>
                    <p className="text-sm text-zinc-300"><SkiLocation area={area} onZoom={onZoomLocation} /></p>
                </div>
            </div>
            <SkiIconButton className="ski-quiet-button" icon="close" label="Close details" onClick={onClose} />
        </div>
        <section aria-label="Conditions summary" className="ski-detail-section">
            {facts?.metric && <p className="ski-trip-summary">{facts.metric.label} · {facts.metric.value}</p>}
            {facts?.pass && <p className="ski-trip-summary">Pass access · {facts.pass.label}</p>}
            {product && access && <p className="ski-trip-summary">
                <a href="#ski-details-pass-product" className="ski-status-link">{product.name} access</a> · {accessLabels[access.status]}
                {access.date && <> · <time dateTime={access.date}>{access.date}</time></>}
            </p>}
            {facts?.forecast ? <p className="ski-trip-summary">{facts.forecast}</p> :
                tripDate && conditions && <p className="ski-trip-summary">{tripForecastSummary(area, tripDate, units, conditions)}</p>}
            <h3 className="ski-detail-title">Today</h3>
            <div className="ski-today-status">
                <SkiStatusLabel area={area} status={status} report={report} now={now} />
                {officialConditions && <a className={linkClass} href={officialConditions.url}>{officialConditions.label}</a>}
            </div>
            <div className="ski-today-actions">
                {onShowDriving && <button type="button" className="ski-control" aria-controls="ski-driving-access" onClick={onShowDriving}>Getting there</button>}
                {onShowTerrain && <button type="button" className="ski-control" aria-controls="ski-results-map"
                    onClick={onShowTerrain}>{terrainMapped ? 'Show runs and lifts' : 'Show mountain view'}</button>}
                {onExplore3d && area.skiing !== 'indoor' && <button type="button" className="ski-control"
                    aria-controls="ski-results-map" onClick={onExplore3d}>Explore 3D</button>}
                {comparisonControl}
                {/* Load cameras last so the other buttons stay under the user's finger. */}
                <ResortCameraControl area={area} />
            </div>
            {opening && <p>Planned opening <time dateTime={opening}>{opening}</time></p>}
            {report && <div>
                {ageLabel === 'stale' && <h4 className="ski-detail-title">Last reported conditions</h4>}
                <p className="ski-detail-date">
                    {origin && `${origin} · `}
                    {report.source.url === officialConditions?.url ? `${report.source.name} report` :
                        <a href={report.source.url} className="ski-status-link">{report.source.name} report</a>}
                    {status === 'unknown' && dailyStatus(report) !== 'unknown' && ` · ${ageLabel === 'stale' ? 'Last status' : 'Unverified status'} ${statusLabels[report.status].toLowerCase()}`}
                    {age !== undefined && !ageLabel && ` · ${age < 1 ? 'Less than an hour old' : `${Math.floor(age)} h old`}`}
                    {origin && !report.reportedAt && report.reportedOn && ` · ${report.reportedOn} (time unavailable)`}
                </p>
                {temperature && <p>
                    Measured temperature {formatTemperature(temperature.valueC, units)} at {temperature.location}{' · '}
                    <time dateTime={temperature.measuredAt}>{localReportTime(temperature.measuredAt, area)}</time>
                </p>}
                {report.closedOn && <p>Season closed <time dateTime={report.closedOn}>{report.closedOn}</time></p>}
                <SkiLiftSummary area={area} report={report} now={now} />
                {report.hours && <p>{report.hours}{operationsAge}</p>}
                {report.nightOpen !== undefined && <p>Night operations {report.nightOpen ? 'open' : 'closed'}{operationsAge}</p>}
                <dl className="ski-conditions-grid">
                    {reportedColumns.map(({ key, label }) => {
                        const value = formatSkiDisplayStat(area, key, units, conditions);
                        return (value !== undefined || coreReportColumns.has(key)) &&
                            <div key={key} data-snow={key === 'baseSnow' || key === 'measuredSnow' || undefined}>
                                <dt>{label}</dt><dd>{value ?? 'Unavailable'}</dd>
                        </div>;
                    })}
                </dl>
                <ReportedSnow report={report} area={area} units={units} now={now} />
                {report.terrain && <ReportedTerrain report={report} area={area} now={now} />}
            </div>}
        </section>
        {conditions && <section aria-label="Forecasts" className="ski-detail-section">
            <TomorrowForecast date={tomorrow} base={forecast} summit={summit} report={report} now={now} units={units} forecastPending={forecastPending} />
            {forecast && <section aria-label={forecastTitle}>
                <h4 className="ski-detail-title">{forecastTitle}</h4>
                {level === 'Area' && <p>Weather near the mapped ski area. The exact base location is unknown.</p>}
                <ForecastOrigin forecast={forecast} area={area} units={units} />
                <dl className="ski-conditions-grid">
                    {forecastColumns.map(({ key, label }) => {
                        const value = formatSkiStat(area, key, units, conditions);
                        return value !== undefined && <div key={key}>
                            <dt>{key === 'forecastSnow' ? `24-hour ${level.toLowerCase()} snowfall forecast` : label}</dt><dd>{value}</dd>
                        </div>;
                    })}
                    <ForecastWindAndFreezing forecast={forecast} units={units} />
                </dl>
            </section>}
            {forecast && <ModelForecast forecast={forecast} today={today} units={units} summary={level === 'Area' ? 'Up to 5 days near the ski area' : 'Up to 5 days at the base'} />}
            {summit && <section aria-label="Summit 24-hour forecast">
                <h4 className="ski-detail-title">Summit 24-hour forecast</h4>
                <ForecastOrigin forecast={summit} area={area} units={units} />
                <dl className="ski-conditions-grid">
                    {summit.snowfallCm !== undefined && <div>
                        <dt>24-hour summit snowfall forecast</dt><dd>{formatSnowDepth(summit.snowfallCm, units)}</dd>
                    </div>}
                    {summit.temperatureC !== undefined && <div>
                        <dt>Forecast start temperature</dt><dd>{formatTemperature(summit.temperatureC, units)}</dd>
                    </div>}
                    {summit.precipitationPct !== undefined && <div>
                        <dt>Peak hourly precipitation chance</dt><dd>{summit.precipitationPct}%</dd>
                    </div>}
                    <ForecastWindAndFreezing forecast={summit} units={units} />
                </dl>
            </section>}
            {summit && <ModelForecast forecast={summit} today={today} units={units} summary={`Summit forecast · ${summit.location}`} />}
            {report?.forecastDays && <OperatorForecast report={report} area={area} units={units} now={now} />}
        </section>}
        {driving}
        <ErrorBoundary key={area.id} fallback={<p className="text-sm text-zinc-300">Visitor information unavailable.</p>}>
            <Suspense fallback={null}><SkiVisitorInformation area={area} archivedMaps={archive?.trailMaps} /></Suspense>
        </ErrorBoundary>
        <SkiSeasonDetails area={area} units={units} conditions={conditions} />
        <div className="flex flex-wrap gap-x-5 text-sm">
            <SkiResortLinks area={area} />
            {links.filter(link => link !== officialConditions).map(({ url, label }) => <a key={url} className={linkClass} href={url}>{label}</a>)}
        </div>
        {area.statSources && area.statSources.length > 0 && <details className="border-t border-zinc-800 text-sm">
            <summary className="min-h-11 cursor-pointer py-3 text-zinc-200 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-300">
                Published statistic sources
            </summary>
            <ul className="space-y-2 pb-3">{area.statSources.map(({ fields, source, checkedOn, note }) => <li key={fields[0]}>
                <a className={linkClass} href={source}>{fields.map(field => statisticLabels.get(field) ?? field).join(', ')}</a>
                <p className="text-zinc-400">Checked <time dateTime={checkedOn}>{checkedOn}</time></p>
                {note && <p className="text-zinc-300">{note}</p>}
            </li>)}</ul>
        </details>}
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-3 border-t border-zinc-800 pt-3 text-sm">
            {stats.map(({ key, label, value }) => <div key={key}>
                <dt className="text-zinc-400">{label}</dt>
                <dd className="mt-0.5 tabular-nums text-zinc-100">{value ?? 'Unknown'}</dd>
            </div>)}
            <div>
                <dt className="text-zinc-400">{seasonLabel}</dt>
                <dd className="mt-0.5 text-zinc-100">{area.seasonWindow ?? 'Unknown'}</dd>
            </div>
        </dl>
        {area.grades && <div className="mt-4 border-t border-zinc-800 pt-3">
            <h3 className="text-sm font-medium text-zinc-200">{difficultyLabel}{area.grades.of ? ` by ${difficultyBasis[area.grades.of]}` : ''}</h3>
            <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">{Object.entries(area.grades.values).map(([label, value]) => <div key={label}>
                <dt className="text-zinc-400">{label}</dt><dd className="tabular-nums text-zinc-100">{value}{area.grades?.unit === 'percent' ? '%' : ''}</dd>
            </div>)}</dl>
        </div>}
        {area.passes.length > 0 && <div className="mt-4 border-t border-zinc-800 pt-3">
            <h3 className="text-sm font-medium text-zinc-200">{passSeason} pass access</h3>
            <ul className="flex flex-wrap gap-x-5 text-sm">{area.passes.map(pass => <li key={pass.family}>
                <a className={`${linkClass} gap-2`} href={pass.source}>
                    <SkiPassIcon family={pass.family} />{passNames[pass.family]}{passAccessNotes[pass.access]}
                </a>
            </li>)}</ul>
        </div>}
        {product && access && <section id="ski-details-pass-product" tabIndex={-1} aria-label="Pass product terms" className="mt-4 border-t border-zinc-800 pt-3 text-sm">
            <h3 className="font-medium">{product.name}</h3>
            <p>{accessLabels[access.status]}{access.date && <> · <time dateTime={access.date}>{access.date}</time></>}</p>
            {rule && <ul className="space-y-1 text-zinc-300">
                {passTerms(access).map(term => <li key={term}>{term}</li>)}
                {rule.note && <li>{rule.note}</li>}
                <li><a className={linkClass} href={rule.source}>Official pass terms</a> · Checked <time dateTime={rule.checkedOn}>{rule.checkedOn}</time></li>
            </ul>}
        </section>}
    </section>;
}
