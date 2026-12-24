import { matchesSkiPass, type BrowseConditions, type SkiPassSelection, type SkiUnits } from './browse';
import type { SkiArea } from './catalog';
import { formatSkiDisplayStat, tripForecastSummary } from './conditionEvidence';
import { localSkiDate } from './localSkiDate';
import { markerModes, passAccessAppearance, type MarkerMode } from './mapAppearance';
import { accessLabels, evaluatePass, hasPassFamily, matchesPassProduct } from './passRules';
import type { AccessStatus } from './regionComparison';

export function markerFacts(area: SkiArea, mode: MarkerMode, units: SkiUnits, conditions: BrowseConditions,
    selection?: SkiPassSelection, coverage?: AccessStatus, coverageName?: string) {
    const { tripDate, now } = conditions;
    const day = tripDate ?? ((mode === 'dailySnow' || coverage) && area.location.timeZone ? localSkiDate(now, area.location.timeZone) : undefined);
    const metric = mode === 'default' || mode === 'operatingStatus' || mode === 'pass' || mode === 'dailySnow' ? undefined :
        { label: markerModes[mode], value: formatSkiDisplayStat(area, mode, units, conditions) ?? 'Unknown' };
    const forecast = !coverage && (tripDate || mode === 'dailySnow') && day ? tripForecastSummary(area, day, units, conditions) : undefined;
    // Combined filters form a union. A matching Epic resort does not acquire
    // an Ikon product restriction merely because both filters are active.
    const product = selection?.product && hasPassFamily(area, selection.product.pass)
        ? selection.product : undefined;
    const access = product && evaluatePass(product.pass, area, now, product.date, product.homeAreaId);
    const productAccess = coverage ? [coverageName, day, accessLabels[coverage]].filter(Boolean).join(' · ')
        : access && product ? [product.pass.name, access.date, accessLabels[access.status]].filter(Boolean).join(' · ') : undefined;
    // A second pass can include a resort on the product's blackout date.
    const alternative = !coverage && selection?.product && (!access || !matchesPassProduct(access.status)) &&
        selection.passes?.some(filter => filter !== selection.product?.pass.family && matchesSkiPass(area, filter));
    const badge = alternative || (!productAccess && mode === 'pass') ? passAccessAppearance(area, selection) : undefined;
    const pass = badge ? { family: badge.family, label: badge.label + (badge.multiple && !alternative ? ' + other passes' : '') } : undefined;
    const hideDaily = !!tripDate && mode !== 'operatingStatus';
    return { metric, forecast, pass, productAccess, hideDaily };
}

export type MarkerFacts = ReturnType<typeof markerFacts>;
