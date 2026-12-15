import { skiingSuspension, type SkiArea } from './catalog';
import { formatObservationDate } from './conditionEvidence';
import { localReportTime, reportAgeLabel, skiDayStatusText, type ResortReport, type ResortStatus } from './conditions';
import { localSkiDate } from './localSkiDate';
import { statusMarkers } from './mapAppearance';

export function SkiStatusLabel({ area, status, report, now }: { area: SkiArea; status: ResortStatus; report?: ResortReport; now: number }) {
    const suspension = skiingSuspension(area);
    if (suspension) return <span className="ski-status-label">{suspension}</span>;
    const { glyph, color } = statusMarkers[status];
    const zone = area.location.timeZone;
    const age = report && reportAgeLabel(report, now, zone);
    const feedTime = report?.reportedAt || report?.reportedOn ? undefined : report?.feedUpdatedAt;
    const time = report && Date.parse(report.retrievedAt) <= now && (report.reportedAt ?? report.reportedOn ?? feedTime);
    const date = time && time.length === 10 ? time : undefined;
    const timeIsKnown = time && (date ? Boolean(!zone || date <= localSkiDate(now, zone)) : Date.parse(time) <= now);
    const timeText = timeIsKnown && (date ? formatObservationDate(date) : localReportTime(time, area));
    return <span className="ski-status-label">
        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color }}>
            <span aria-hidden="true" className="w-3 text-center">{glyph}</span>{skiDayStatusText(status, report, now)}
        </span>
        {report && <span className="ski-status-evidence">{timeText ? <>
            {feedTime ? 'Feed updated ' : age === 'stale' ? 'Last reported ' : 'Reported '}
            <time dateTime={time || undefined}>{timeText}</time>{!date && !zone && ' UTC'}
        </> : 'Report time unknown'}</span>}
    </span>;
}
