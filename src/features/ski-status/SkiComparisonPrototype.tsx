import { useRef, type ReactNode } from 'react';
import { formatSkiStat, type SkiPassSelection, type SkiUnits } from './browse';
import { passNames, type SkiArea } from './catalog';
import { skiDayStatus, type Conditions } from './conditions';
import { accessLabels, evaluatePass } from './passRules';
import { SkiStatusLabel } from './SkiStatusLabel';

// The existing table, a compact matrix, and resort cards are switchable on the same Compare route in dev.
const comparisonVariants = ['table', 'metrics', 'cards'] as const;
export type ComparisonVariant = typeof comparisonVariants[number];
export const comparisonLimit = 3;

const variantLabels: Record<ComparisonVariant, string> = { table: 'Catalog table', metrics: 'Shortlist by metric', cards: 'Shortlist by resort' };

export function SkiComparisonSwitcher({ variant, onChange }: { variant: ComparisonVariant; onChange: (variant: ComparisonVariant) => void }) {
    function move(offset: number) {
        const index = comparisonVariants.indexOf(variant);
        onChange(comparisonVariants[(index + offset + comparisonVariants.length) % comparisonVariants.length]);
    }
    return <div role="group" aria-label="Comparison prototype variants" className="ski-compare-prototype-switch" onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
        <button className="ski-control" type="button" aria-label="Previous comparison variant" onClick={() => move(-1)}>←</button>
        <span aria-live="polite">{variantLabels[variant]}</span>
        <button className="ski-control" type="button" aria-label="Next comparison variant" onClick={() => move(1)}>→</button>
    </div>;
}

interface ShortlistProps {
    areas: readonly SkiArea[];
    units: SkiUnits;
    conditions: Conditions;
    passSelection: SkiPassSelection;
    planning: boolean;
    variant: 'cards' | 'metrics';
    onRemove: (id: string) => void;
    onBrowse: () => void;
    onExample: () => void;
}

export function SkiComparisonPrototype({ areas, units, conditions, passSelection, planning, variant, onRemove, onBrowse, onExample }: ShortlistProps) {
    const browseButton = useRef<HTMLButtonElement>(null);
    const access = (area: SkiArea) => {
        const selection = passSelection.product;
        if (selection) {
            const result = evaluatePass(selection.pass, area, selection.now, selection.date, selection.homeAreaId);
            return [selection.pass.name, accessLabels[result.status], result.date].filter(Boolean).join(' · ');
        }
        return area.passes.map(pass => `${passNames[pass.family]}${pass.access === 'included' ? '' :
            pass.access === 'discount' ? ' (discount)' : ' (access unconfirmed)'}`).join(', ') || 'Unavailable';
    };
    const status = (area: SkiArea) => skiDayStatus(conditions.reports.get(area.id), conditions.now, area.location.timeZone);
    const reportedCount = (area: SkiArea, key: 'reportLifts' | 'reportTrails') => status(area) === 'unknown' ? 'Unavailable'
        : formatSkiStat(area, key, units, conditions) ?? 'Unavailable';
    const metrics: { label: string; value: (area: SkiArea) => ReactNode }[] = planning ? [
        { label: 'Skiable area', value: area => formatSkiStat(area, 'acres', units) ?? 'Unavailable' },
        { label: 'Vertical', value: area => formatSkiStat(area, 'verticalFt', units) ?? 'Unavailable' },
        { label: 'Pass access', value: access },
    ] : [
        { label: 'Operating status', value: area => <SkiStatusLabel area={area} status={status(area)} report={conditions.reports.get(area.id)} now={conditions.now} /> },
        { label: 'Lifts open / total', value: area => reportedCount(area, 'reportLifts') },
        { label: 'Trails open / total', value: area => reportedCount(area, 'reportTrails') },
    ];
    const remove = (area: SkiArea) => <button type="button" className="ski-control" aria-label={`Remove ${area.name} from comparison`}
        onClick={() => {
            browseButton.current?.focus({ preventScroll: true });
            onRemove(area.id);
        }}>Remove</button>;

    return <section aria-label="Selected resorts" className="ski-shortlist">
        <div className="ski-shortlist-heading">
            <h3>Selected resorts <span aria-live="polite">({areas.length}/{comparisonLimit})</span></h3>
            <button ref={browseButton} type="button" className="ski-control" onClick={onBrowse}>Browse resorts</button>
        </div>
        {!areas.length && <div className="ski-empty">
            <p>Add resorts from Results or resort details.</p>
            <button type="button" className="ski-control" onClick={onExample}>Try Alta and Snowbird</button>
        </div>}
        {areas.length > 0 && variant === 'metrics' && <table className="ski-shortlist-metrics" data-count={areas.length}>
            <caption className="sr-only">{planning ? 'Trip planning' : 'Today’s conditions'} for selected resorts</caption>
            <thead><tr><th scope="col">{planning ? 'Trip planning' : 'Today'}</th>
                {areas.map(area => <th scope="col" key={area.id}>{area.name}{remove(area)}</th>)}
            </tr></thead>
            <tbody>{metrics.map(({ label, value }) => <tr key={label}><th scope="row">{label}</th>
                {areas.map(area => <td key={area.id}>{value(area)}</td>)}
            </tr>)}</tbody>
        </table>}
        {areas.length > 0 && (variant === 'cards' || areas.length === comparisonLimit) && <div className="ski-shortlist-cards"
            data-matrix-fallback={variant === 'metrics' || undefined}>
            {areas.map(area => <section key={area.id} aria-label={area.name}>
                <div className="ski-shortlist-heading"><h4>{area.name}</h4>{remove(area)}</div>
                <dl className="ski-conditions-grid">{metrics.map(({ label, value }) => <div key={label}>
                    <dt>{label}</dt><dd>{value(area)}</dd>
                </div>)}</dl>
            </section>)}
        </div>}
    </section>;
}
