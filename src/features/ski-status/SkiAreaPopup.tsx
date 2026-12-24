import type { SkiArea } from './catalog';
import type { MarkerFacts } from './markerFacts';
import type { ResortReport, ResortStatus } from './conditions';
import { SkiLocation } from './SkiLocation';
import { SkiStatusLabel } from './SkiStatusLabel';

interface Props {
    area: SkiArea;
    report?: ResortReport;
    status: ResortStatus;
    now: number;
    facts: MarkerFacts;
}

export function SkiAreaPopup({ area, report, status, now, facts }: Props) {
    const { metric, forecast, pass, productAccess } = facts;
    return <div role="group" aria-label={`${area.name} map preview`} className="ski-area-popup space-y-1">
        <p className="text-base font-semibold">{area.name}</p>
        <p className="text-slate-300"><SkiLocation area={area} /></p>
        {metric && <p className="ski-preview-metric">{metric.label}<strong>{metric.value}</strong></p>}
        {pass && <p className="font-semibold text-cyan-200">{pass.label}</p>}
        {productAccess && <p className="font-semibold text-cyan-200">{productAccess}</p>}
        {forecast && <p className="font-medium">{forecast}</p>}
        <SkiStatusLabel area={area} status={status} report={report} now={now} hideDaily={facts.hideDaily} />
    </div>;
}
