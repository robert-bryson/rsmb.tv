import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react';
import { passFilterKeys, passFilterOptions, skiingFilterOptions, type SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import { statusFilterLabels } from './conditions';
import { getPassProducts, readSkiDate } from './passRules';
import { indyHomeAreas, toggleSkiPassFilter, writeSkiPassProduct, type SkiFilters } from './skiFilters';
import { SkiLocationFilter, type ChangeLocationFilter } from './SkiLocationFilter';
import { seasonMonths } from './seasons';
import { SkiIcon, SkiIconButton } from './SkiIcon';
import { SkiPassIcon } from './SkiPassIcon';

interface DialogProps {
    dialog: RefObject<HTMLDialogElement | null>;
    id: string;
    title: string;
    titleRef?: RefObject<HTMLHeadingElement | null>;
    className?: string;
    children: ReactNode;
    footer?: ReactNode;
    onClose?: () => void;
}

export function SkiDialog({ dialog, id, title, titleRef, className = '', children, footer, onClose }: DialogProps) {
    return <dialog ref={dialog} id={id} aria-labelledby={`${id}-title`} className={`ski-dialog ${className}`} onClose={onClose}>
        <div className="ski-dialog-heading">
            <h2 ref={titleRef} id={`${id}-title`} tabIndex={titleRef ? -1 : undefined} className="text-lg font-semibold">{title}</h2>
            <SkiIconButton className="ski-quiet-button" icon="close" label="Close" onClick={() => dialog.current?.close()} />
        </div>
        <div className="ski-dialog-content">{children}</div>
        {footer && <div className="ski-dialog-footer">{footer}</div>}
    </dialog>;
}

function SkiField({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
    return <div className="ski-field"><label htmlFor={id}>{label}</label>{children}</div>;
}

interface FilterProps {
    dialog: DialogProps['dialog'];
    open: boolean;
    locationCandidates: readonly SkiArea[];
    filters: SkiFilters;
    canReset: boolean;
    onReset: () => void;
    resultCount: number;
    units: SkiUnits;
    onClose?: () => void;
    onShowResults: () => void;
    onUnitsChange: (units: SkiUnits) => void;
    onChangeLocation: ChangeLocationFilter;
    setParam: (key: string, value?: string) => void;
    updateParams: (update: (params: URLSearchParams) => void) => void;
}

export function SkiFilterDialog({ dialog, open, filters, locationCandidates, canReset, onReset, resultCount, units, onClose, onShowResults,
    onUnitsChange, onChangeLocation, setParam, updateParams }: FilterProps) {
    const [locationKey, setLocationKey] = useState(0);
    useLayoutEffect(() => {
        if (open) dialog.current?.showModal();
    }, [dialog, open]);

    const { locations, passes, product, skiDate, homeArea, skiing, night, seasonMonth, status } = filters;
    const products = open ? [...getPassProducts().values()].filter(option => !passes.length || passes.includes(option.family)) : [];
    const productFamilyHint = product && passes.length > 1 && `Product rules apply to ${passFilterOptions[product.family]}.`;

    return <SkiDialog dialog={dialog} id="ski-filters" title="Filters" className="ski-filter-dialog" onClose={onClose} footer={<>
        <button type="button" className="ski-control ski-quiet-button ski-filter-reset" aria-disabled={!canReset}
            onClick={() => {
                if (!canReset) return;
                setLocationKey(key => key + 1);
                onReset();
            }}>
            <SkiIcon name="reset" />Reset filters
        </button>
        <button type="button" className="ski-control ski-primary" onClick={() => {
            dialog.current?.close();
            onShowResults();
        }}>
            <span aria-live="polite" aria-atomic="true">Show {resultCount.toLocaleString()} {resultCount === 1 ? 'result' : 'results'}</span>
            <SkiIcon name="forward" />
        </button>
    </>}>
        {open && <div className="ski-filter-layout">
            <SkiLocationFilter key={locationKey} areas={locationCandidates} locations={locations} onChange={onChangeLocation} />
            <div className="ski-filter-settings">
                <section className="ski-fields" aria-labelledby="ski-passes-title" aria-describedby="ski-pass-help">
                    <div className="ski-passes-heading">
                        <h3 id="ski-passes-title"><SkiIcon name="ticket" />Passes</h3>
                        <p id="ski-pass-help" className="ski-filter-hint">Match any selected pass.</p>
                    </div>
                    <div className="ski-pass-options-grid">
                        {passFilterKeys.map(pass => <label key={pass} className="ski-pass-option" data-pass={pass}>
                            <input type="checkbox" checked={passes.includes(pass)}
                                onChange={() => updateParams(params => toggleSkiPassFilter(params, pass))} />
                            {pass !== 'indy-discounts' && <SkiPassIcon family={pass} size={18} />}
                            {passFilterOptions[pass]}
                        </label>)}
                    </div>
                    {products.length > 0 && <div className="col-span-full"><SkiField id="ski-pass-product" label="Pass product">
                        <select id="ski-pass-product" className="ski-input" value={product?.id ?? ''}
                            aria-describedby={productFamilyHint ? 'ski-product-help' : undefined}
                            onChange={event => updateParams(params => writeSkiPassProduct(params, event.target.value))}>
                            <option value="">Any product</option>
                            {products.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                        </select>
                        {productFamilyHint && <p id="ski-product-help" className="ski-filter-hint">{productFamilyHint}</p>}
                    </SkiField></div>}
                    {product?.requiresHomeArea && <SkiField id="ski-home-area" label="Home ski area">
                        <select id="ski-home-area" className="ski-input" value={homeArea?.id ?? ''} onChange={event => setParam('homeArea', event.target.value)}>
                            <option value="">Select your home ski area</option>
                            {indyHomeAreas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
                        </select>
                    </SkiField>}
                </section>
                <section className="ski-fields" aria-labelledby="ski-options-title">
                    <h3 id="ski-options-title"><SkiIcon name="mountain" />Skiing</h3>
                    <SkiField id="ski-ski-date" label="Ski date (local)">
                        <input id="ski-ski-date" className="ski-input" type="date" value={skiDate ?? ''} aria-describedby="ski-date-help"
                            onChange={event => setParam('tripDate', readSkiDate(event.target.value))} />
                    </SkiField>
                    <SkiField id="ski-operating-status" label="Operating status">
                        <select id="ski-operating-status" className="ski-input" value={status} onChange={event => setParam('status', event.target.value)}>
                            <option value="all">Any status</option>
                            <option value="today">Ski today</option>
                            {Object.entries(statusFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                    </SkiField>
                    <p id="ski-date-help" className="col-span-full ski-filter-hint">{filters.tripDate
                        ? 'Choose a current operating status to return to today.' : 'A blank ski date uses today at each area.'}</p>
                    <SkiField id="ski-type" label="Skiing type">
                        <select id="ski-type" className="ski-input" value={skiing ?? ''} onChange={event => setParam('skiing', event.target.value)}>
                            <option value="">All skiing types</option>
                            {Object.entries(skiingFilterOptions).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                        </select>
                    </SkiField>
                    <SkiField id="ski-season-month" label="Typical season in">
                        <select id="ski-season-month" className="ski-input" value={seasonMonth ?? ''} onChange={event => setParam('seasonMonth', event.target.value)}>
                            <option value="">Any month</option>
                            {seasonMonths.map(({ month, label }) => <option key={month} value={month}>{label}</option>)}
                        </select>
                    </SkiField>
                    <SkiField id="ski-units" label="Units">
                        <select id="ski-units" className="ski-input" value={units} onChange={event => onUnitsChange(event.target.value === 'metric' ? 'metric' : 'imperial')}>
                            <option value="imperial">Acres / feet</option><option value="metric">Hectares / meters</option>
                        </select>
                    </SkiField>
                    <label className="ski-check"><input type="checkbox" checked={night}
                        onChange={event => setParam('night', event.target.checked ? '1' : undefined)} /> Night skiing</label>
                </section>
            </div>
        </div>}
    </SkiDialog>;
}
