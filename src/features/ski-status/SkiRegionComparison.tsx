import { useState, type ReactNode } from 'react';
import { formatArea, formatElevation, skiingFilterOptions, type SkiUnits } from './browse';
import { passFamilySchema, passNames, passSeason, type SkiArea } from './catalog';
import { accessLabels, getPassProducts, matchesPassProduct, passTerms, readSkiDate, type PassProduct } from './passRules';
import { comparisonPlaces, type AccessStatus, type ProductCoverage, type RegionComparison, type RegionPlan } from './regionComparison';
import { indyHomeAreas } from './skiFilters';
import { SkiIcon } from './SkiIcon';
import { SkiPassIcon } from './SkiPassIcon';
import './skiRegions.css';

const exceptions: Record<Exclude<AccessStatus, 'included'>, string> = {
    blackout: 'blackout', excluded: 'excluded', discount: 'discount only', unknown: 'unverified',
    'home-area': 'home area', 'home-area-required': 'need home area', 'outside-dates': 'outside dates', 'lodging-required': 'need lodging',
};
const exceptionOrder = Object.keys(exceptions) as (keyof typeof exceptions)[];
const products = passFamilySchema.options.map(family => ({
    family, options: [...getPassProducts().values()].filter(product => product.family === family),
}));

interface Props {
    plan: RegionPlan;
    comparison: RegionComparison;
    units: SkiUnits;
    date?: string;
    highlighted?: SkiArea;
    onHover: (area?: SkiArea) => void;
    onSelect: (id: string, control: HTMLElement) => void;
    comparisonControl: (area: SkiArea) => ReactNode;
    onChange: (key: string, value?: string) => void;
    onCoverage: (row: number, column: number) => void;
    onExplore: (column: number, product?: PassProduct) => void;
}

function Coverage({ pass }: { pass: ProductCoverage }) {
    const { included, entries, counts, required } = pass;
    if (!entries.length) return <span>No partners</span>;
    return <>
        <strong>{included} <span>/ {entries.length} included</span></strong>
        <span className="ski-coverage-track" aria-hidden="true"><span style={{ width: `${100 * included / entries.length}%` }} /></span>
        {exceptionOrder.map(status => counts.has(status) && <small key={status} data-access={status}>
            {counts.get(status)} {exceptions[status]}{status === 'blackout' && counts.get(status) !== 1 ? 's' : ''}
        </small>)}
        {required > 0 && <small>{required} {required === 1 ? 'requires' : 'require'} reservations</small>}
    </>;
}

function Partners({ pass, highlighted, onHover, onSelect, comparisonControl }: Pick<Props, 'highlighted' | 'onHover' | 'onSelect' | 'comparisonControl'>
    & { pass: ProductCoverage }) {
    const [status, setStatus] = useState('');
    const filter = [...pass.counts.keys()].find(key => key === status);
    if (!pass.entries.length) return <p>No listed partners in this region. Try a different pass.</p>;
    return <>
        {pass.shared.size > 0 && <div className="ski-shared-days">
            {[...pass.shared].map(([name, count]) => {
                const days = pass.entries.find(item => item.rule?.shared === name)?.rule?.days;
                return <p key={name}><strong>{name}</strong> · {days} shared days{count > 1 ? ` across ${count} included resorts here` : ''}</p>;
            })}
        </div>}
        <select className="ski-input" aria-label="Filter partner access" value={filter ?? ''} onChange={event => setStatus(event.target.value)}>
            <option value="">All partners ({pass.entries.length})</option>
            {[...pass.counts].map(([value, count]) => <option key={value} value={value}>{accessLabels[value]} ({count})</option>)}
        </select>
        <ul className="ski-region-partners">
            {pass.entries.map(entry => {
                const { area, rule, status, membership } = entry;
                if (filter && status !== filter) return null;
                const limits = status === 'included' && passTerms(entry).join(' · ');
                return <li key={area.id} data-highlighted={highlighted === area || undefined}
                    onPointerEnter={() => onHover(area)} onPointerLeave={() => onHover()}
                    onFocus={() => onHover(area)} onBlur={() => onHover()}>
                    <div>
                        <button type="button" className="ski-partner-name" onClick={event => onSelect(area.id, event.currentTarget)}>{area.name}</button>
                        <p data-access={status}>{accessLabels[status]}</p>
                        {limits && <p>{limits}</p>}
                        {rule?.note && <details><summary>Terms</summary>{rule.note}</details>}
                        <a href={rule?.source ?? membership.source} target="_blank" rel="noreferrer">{rule ? 'Pass rules' : 'Partner listing'} ↗</a>
                    </div>
                    {comparisonControl(area)}
                </li>;
            })}
        </ul>
    </>;
}

export default function SkiRegionComparison({ plan, comparison, units, date, onChange, onCoverage, onExplore, ...partners }: Props) {
    const { columns } = comparison;
    const { active, column } = plan;
    const selected = columns[column];
    const pass = selected.passes[active];
    const matches = pass.entries.filter(entry => matchesPassProduct(entry.status)).length;
    const metrics = [
        { key: 'vertical', label: 'Vertical drop', format: (value: number) => formatElevation(value, units) },
        { key: 'acres', label: 'Skiable area', format: (value: number) => formatArea(value, units) },
        { key: 'season', label: 'Typical season', format: (value: number) => `${Math.round(value)} days` },
    ] as const;
    return <section className="ski-regions">
        <div className="ski-region-controls">
            <label>Ski date
                <input className="ski-input" type="date" value={date ?? ''} onChange={event => onChange('tripDate', readSkiDate(event.target.value))} />
            </label>
            <button type="button" className="ski-control" aria-pressed={!date} onClick={() => onChange('tripDate')}>Today</button>
            <label>Terrain
                <select className="ski-input" value={plan.skiing ?? 'all'} onChange={event => onChange('kind', event.target.value)}>
                    <option value="all">All skiing types</option>
                    {Object.entries(skiingFilterOptions).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select>
            </label>
        </div>
        {plan.products.some(product => product.requiresHomeArea) && <label>Indy home area
            <select className="ski-input" value={plan.home ?? ''} onChange={event => onChange('baseArea', event.target.value)}>
                <option value="">Choose home area</option>
                {indyHomeAreas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select>
        </label>}
        <p className="ski-region-note">Full catalog · {passSeason} pass rules · {date ? 'Resort local date' : 'Today at each area'}. Search and map filters stay separate.</p>
        <div className="ski-region-grid ski-region-places">
            {columns.map(({ place, areas }, i) => <div key={i}>
                <select className="ski-input" aria-label={i ? 'Second region' : 'First region'} value={place.value}
                    onChange={event => onChange(i ? 'placeB' : 'placeA', event.target.value)}>
                    {comparisonPlaces.map(group => <optgroup key={group.key} label={group.label}>
                        {group.options.map(option => <option key={option.value} value={option.value} disabled={option.value === columns[1 - i].place.value}>
                            {option.label}
                        </option>)}
                    </optgroup>)}
                </select>
                {place.states && <small>{place.states.join(' · ')}</small>}
                <button type="button" className="ski-region-explore" aria-label={`Explore ${place.label} on map · ${areas.length} ski areas`}
                    disabled={!areas.length} onClick={() => onExplore(i)}>{areas.length} ski areas <SkiIcon name="forward" /></button>
            </div>)}
        </div>
        <h2>Pass access <span>Included / partners</span></h2>
        {plan.products.map((product, row) => <div className="ski-region-pass" key={row}>
            <div className="ski-pass-choice">
                <SkiPassIcon family={product.family} size={23} />
                <select className="ski-input" aria-label={row ? 'Second pass' : 'First pass'} value={product.id}
                    onChange={event => onChange(row ? 'passB' : 'passA', event.target.value)}>
                    {products.map(({ family, options }) => <optgroup key={family} label={passNames[family]}>
                        {options.map(option => <option key={option.id} value={option.id} disabled={option === plan.products[1 - row]}>{option.name}</option>)}
                    </optgroup>)}
                </select>
            </div>
            <div className="ski-region-grid">
                {columns.map(({ place, passes }, i) => <button key={i} type="button" className="ski-coverage-cell"
                    aria-pressed={row === active && i === column} aria-controls="ski-region-access"
                    onClick={() => onCoverage(row, i)}>
                    <span className="sr-only">{product.name} in {place.label} </span>
                    <Coverage pass={passes[row]} />
                </button>)}
            </div>
        </div>)}
        <p className="ski-region-note">Select a count to change the pass on the map. Access does not guarantee a reservation or operation.</p>
        <button type="button" className="ski-region-explore" aria-controls="ski-region-access" onClick={() => {
            const section = document.getElementById('ski-region-access');
            section?.focus({ preventScroll: true });
            section?.scrollIntoView({ block: 'start' });
        }}>View {selected.place.label} partner rules · {pass.product.name} ↓</button>
        <h2>Terrain <span>Median · range · reporting areas</span></h2>
        {metrics.map(({ key, label, format }) => {
            if (key === 'season' && columns.some(c => !c.season || c.season.count < Math.max(3, c.areas.length / 2))) return null;
            return <div key={key} className="ski-region-metric">
                <h3>{label}</h3>
                <div className="ski-region-grid">
                    {columns.map(c => {
                        const stat = c[key];
                        return <div key={c.place.value}><span className="sr-only">{c.place.label} </span>
                            <strong>{stat ? format(stat.median) : 'Unavailable'}</strong>
                            {stat && <small>{stat.min !== stat.max && `${format(stat.min)} – ${format(stat.max)} · `}{stat.count} of {c.areas.length}</small>}
                        </div>;
                    })}
                </div>
            </div>;
        })}
        <section id="ski-region-access" aria-label="Partner access" tabIndex={-1}>
            <h2 aria-live="polite">{selected.place.label} · {pass.product.name}</h2>
            {matches > 0 && <button type="button" className="ski-control ski-primary" onClick={() => onExplore(column, pass.product)}>
                Map {matches} pass {matches === 1 ? 'match' : 'matches'} <SkiIcon name="forward" />
            </button>}
            <p className="ski-region-note">Opening a region or pass search replaces the current search filters. Your shortlist stays available.</p>
            <Partners key={pass.product.id + selected.place.value} pass={pass} {...partners} />
        </section>
    </section>;
}
