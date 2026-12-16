import { forecastLevel } from '../../../shared/skiConditionsScope';
import { formatSkiStat, formatSnowDepth, type ColumnKey, type SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import { areaForecast, isSkiingStatus, localReportTime, reportAgeLabel, type Conditions, type ResortReport, type ResortStatus } from './conditions';
import { localSkiDate } from './localSkiDate';

const observationDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

export function formatObservationDate(date: string) {
    return observationDate.format(new Date(`${date}T00:00:00Z`));
}

export function skiResultStatusGroup(status: ResortStatus) {
    if (status === 'unknown') return 'No current operating report';
    if (!isSkiingStatus(status)) return 'Reported closed';
}

/** Snow can have its own date even when an operator's terrain report is current. */
export function snowEvidence(report: ResortReport, now: number, area: SkiArea, { snowfall = false, observedAt }: {
    snowfall?: boolean; observedAt?: string;
} = {}) {
    const zone = area.location.timeZone;
    const snowTime = observedAt ?? report.snowReportedAt;
    // A separate inventory can supply undated snow. Its feed clock is not a measurement.
    if (!snowTime && !report.snowReportedOn && report.feedUpdatedAt && report.terrain?.source &&
        report.terrain.source.url !== report.source.url) return 'Observation time unknown';
    const reportTime = snowTime ?? (report.snowReportedOn ? undefined : report.reportedAt);
    const observedOn = snowTime ? localSkiDate(Date.parse(snowTime), zone ?? 'UTC') : report.snowReportedOn;
    const measurementDay = snowfall ? report.snowfallOn : undefined;
    const date = measurementDay ?? observedOn ?? report.reportedOn
        ?? (reportTime && localSkiDate(Date.parse(reportTime), zone ?? 'UTC'));
    if (!date || Date.parse(report.retrievedAt) > now || (reportTime && Date.parse(reportTime) > now)) return 'Observation time unknown';
    const label = snowTime && date === observedOn ? `${localReportTime(snowTime, area)}${zone ? '' : ' UTC'}` : formatObservationDate(date);
    if (!zone) return `Dated ${label}`;
    const today = localSkiDate(now, zone);
    if (date > today) return 'Observation time unknown';
    if (date < today) return measurementDay ? `Measured for ${label}` : `Last reported ${label}`;
    if (measurementDay || observedOn) return `Reported ${label}`;
    return reportAgeLabel(report, now, zone) === 'stale' ? `Last reported ${label}` : `Report dated ${label}`;
}

/** Keep the export format independent of the labels used in the interface. */
export function formatSkiDisplayStat(area: SkiArea, key: ColumnKey, units: SkiUnits, conditions?: Conditions) {
    if (key.startsWith('forecast') && forecastLevel(areaForecast(conditions, area.id)) === 'Area') {
        const value = formatSkiStat(area, key, units, conditions);
        return value === undefined ? undefined : `${value} · Area estimate`;
    }
    const report = conditions?.reports.get(area.id);
    if (!conditions || !report || (key !== 'baseSnow' && key !== 'measuredSnow')) return formatSkiStat(area, key, units, conditions);
    const snowfall = key === 'measuredSnow';
    const depth = snowfall ? report.snowfallCm : report.baseCm;
    if (depth === undefined) return;
    return [formatSnowDepth(depth, units), snowfall && report.snowfallHours ? `${report.snowfallHours} h total` : undefined,
        snowEvidence(report, conditions.now, area, { snowfall }), snowfall ? report.snowfallLocation ?? report.snowLocation : report.snowLocation]
        .filter(Boolean).join(' · ');
}
