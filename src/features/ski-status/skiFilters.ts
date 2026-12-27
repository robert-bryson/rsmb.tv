import { matchesPassFilter, passFilterKeys, readPassFilters, readSkiingFilter, sortSkiAreas, type PassFilter } from './browse';
import { skiAreas } from './catalog';
import { readStatusFilter, type StatusFilter } from './conditions';
import { getPassProducts, readSkiDate } from './passRules';
import { readSeasonMonth } from './seasons';
import { skiLocationOptions, type SkiLocationFilters } from './skiGeography';

export type SkiStatusFilter = 'today' | 'all' | StatusFilter;
export const comparisonLimit = 3;
export const skiLocationGroups = skiLocationOptions(skiAreas);
export const skiLocationLabels = new Map(skiLocationGroups.flatMap(group => group.options.map(({ value, label }) => [value, label] as const)));
export const indyHomeAreas = sortSkiAreas(skiAreas.filter(area => area.skiing !== 'cross-country' && area.passes.some(pass => matchesPassFilter(pass, 'indy'))),
    { key: 'name', direction: 'asc' });

export const skiLocationParams = { include: 'region', exclude: 'excludeRegion' } as const;
export const skiLocationActions = { include: 'Include', exclude: 'Exclude' } as const;
export const skiLocationModes = ['include', 'exclude'] as const;

function readSkiLocations(values: unknown) {
    if (!Array.isArray(values)) return [];
    const valid = new Set<string>();
    for (const value of values) {
        if (typeof value !== 'string') continue;
        if (skiLocationLabels.has(value)) valid.add(value);
        // The old Region filter stored an unqualified state or province code.
        else if (/^[A-Z]{2}$/.test(value)) {
            for (const country of ['US', 'CA']) {
                const key = `region:${country}:${value}`;
                if (skiLocationLabels.has(key)) valid.add(key);
            }
        }
    }
    return [...valid];
}

export function updateSavedSkiExclusions(saved: unknown, place: string, exclude: boolean) {
    const places = readSkiLocations(saved);
    // A shared view can specify other exclusions. Save only the place that the user changes.
    return exclude ? readSkiLocations([...places, place]) : places.filter(value => value !== place);
}

export function removeSkiExclusions(saved: unknown, places: readonly string[]) {
    return readSkiLocations(saved).filter(value => !places.includes(value));
}

export function writeSkiLocations(params: URLSearchParams, mode: keyof SkiLocationFilters, places: readonly string[]) {
    const key = skiLocationParams[mode];
    params.delete(key);
    for (const place of places) params.append(key, place);
    // An explicit empty list lets a shared view override saved exclusions.
    if (mode === 'exclude' && !places.length) params.set(key, '');
}

function selectedProduct(params: URLSearchParams) {
    const id = params.get('product');
    return id ? getPassProducts().get(id) : undefined;
}

function clearSkiPassProduct(params: URLSearchParams) {
    for (const key of ['product', 'skiDate', 'homeArea']) params.delete(key);
}

function writeSkiPasses(params: URLSearchParams, passes: readonly PassFilter[]) {
    params.delete('pass');
    for (const pass of passFilterKeys) {
        if (passes.includes(pass)) params.append('pass', pass);
    }
    const product = selectedProduct(params);
    if (!product || !passes.includes(product.family)) clearSkiPassProduct(params);
}

export function toggleSkiPassFilter(params: URLSearchParams, pass: PassFilter) {
    const product = selectedProduct(params);
    const passes = readPassFilters(params, product?.family);
    writeSkiPasses(params, passes.includes(pass) ? passes.filter(value => value !== pass) : [...passes, pass]);
}

export function writeSkiPassProduct(params: URLSearchParams, value: string) {
    const previous = selectedProduct(params);
    const passes = readPassFilters(params, previous?.family);
    const product = getPassProducts().get(value);
    if (product) {
        params.set('product', product.id);
        if (!product.requiresHomeArea) params.delete('homeArea');
        writeSkiPasses(params, [...passes, product.family]);
    } else {
        clearSkiPassProduct(params);
        writeSkiPasses(params, passes);
    }
}

// Keep the current-operations filter available when the skier returns to today.
export function writeTripDate(params: URLSearchParams, date?: string, weekend = false) {
    params.delete('skiDate');
    const status = params.get('status');
    if (date) {
        if (status && status !== 'all') params.set('returnStatus', status);
        params.set('status', 'all');
        params.set('tripDate', date);
    } else {
        const previous = params.get('returnStatus');
        if (previous && (previous === 'today' || readStatusFilter(previous))) params.set('status', previous);
        params.delete('tripDate');
        params.delete('returnStatus');
    }
    if (weekend && date) params.set('weekend', '1');
    else params.delete('weekend');
}

export function readSkiFilters(params: URLSearchParams, savedExclusions?: unknown) {
    const product = selectedProduct(params);
    const tripDate = readSkiDate(params.get('tripDate'));
    const statusParam = params.get('status');
    const status: SkiStatusFilter = statusParam === 'today' ? 'today' : readStatusFilter(statusParam) ?? 'all';
    return {
        locations: {
            include: readSkiLocations(params.getAll(skiLocationParams.include)),
            exclude: readSkiLocations(params.has(skiLocationParams.exclude) ? params.getAll(skiLocationParams.exclude) : savedExclusions),
        },
        passes: readPassFilters(params, product?.family),
        product,
        tripDate,
        skiDate: tripDate ?? (product && readSkiDate(params.get('skiDate'))),
        homeArea: product?.requiresHomeArea ? indyHomeAreas.find(area => area.id === params.get('homeArea')) : undefined,
        skiing: readSkiingFilter(params),
        night: params.get('night') === '1',
        seasonMonth: readSeasonMonth(params.get('seasonMonth')),
        status: tripDate ? 'all' as const : status,
    };
}

export type SkiFilters = ReturnType<typeof readSkiFilters>;
