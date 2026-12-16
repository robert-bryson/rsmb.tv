import { skiAreas } from '../../../src/features/ski-status/catalog.ts';
import {
    isSkiingStatus, liftService, liftUpdateLabel, localReportTime, recentLiftEvidence, skiDayStatus, statusLabels, type ResortReport,
} from '../../../src/features/ski-status/conditions.ts';
import type { ConditionsRun } from './conditions-publication.ts';

export function formatOperatingStatus(reports: readonly ResortReport[], checkedAt: string, byArea: ConditionsRun['byArea']) {
    const now = Date.parse(checkedAt);
    const lookup = new Map(reports.map(report => [report.areaId, report]));
    const current = skiAreas.flatMap(area => {
        const report = lookup.get(area.id);
        if (!report) return [];
        const status = skiDayStatus(report, now, area.location.timeZone);
        if (status === 'unknown') return [];
        const poll = byArea[area.id]?.resort;
        const source = report.source.name + (poll?.poll === 'rejected' ? ' (cached)' : '');
        const time = report.reportedAt ? localReportTime(report.reportedAt, area) : report.reportedOn;
        const location = [area.country, area.region].filter(Boolean).join('-');
        const service = liftService(report, now);
        const partial = service?.recentOpen === undefined && recentLiftEvidence(report, now);
        const nordic = poll?.nordic;
        const detail = area.skiing === 'cross-country'
            ? nordic ? `Nordic · ${nordic.trackedKm} km classic · ${nordic.skateKm} km skating` : 'Nordic trails'
            : partial ? liftUpdateLabel(partial)
            : service?.recentOpen === undefined ? 'Lift service unverified'
            : `${service.recentOpen} open, ${service.scheduled} scheduled, ${service.held} on hold at ${localReportTime(service.asOf, area)}`;
        return [{ skiing: isSkiingStatus(status), location, name: area.name, status: statusLabels[status], time, source, detail }];
    });
    current.sort((a, b) => Number(b.skiing) - Number(a.skiing) || a.location.localeCompare(b.location) || a.name.localeCompare(b.name));
    const skiing = current.filter(row => row.skiing).length;
    return [
        `${current.length} of ${skiAreas.length} ski areas with a current report at ${checkedAt}`,
        `${skiing} skiing today · ${current.length - skiing} closed · ${skiAreas.length - current.length} unconfirmed`,
        'Status covers the local ski day. Individual lifts can be idle or on hold.',
        '', 'Status\tRegion\tSki area\tReported (local)\tSource\tLift report (last hour) or Nordic distances',
        ...current.map(row => [row.status, row.location, row.name, row.time, row.source, row.detail].join('\t')),
    ].join('\n');
}
