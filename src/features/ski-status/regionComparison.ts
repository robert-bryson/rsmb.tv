import { filterSkiAreas, passFilterFamily, readSkiingFilter } from './browse';
import { skiAreas, type SkiArea } from './catalog';
import { evaluatePass, getPassProducts, type PassProduct } from './passRules';
import { typicalSkiSeason } from './seasons';
import { indyHomeAreas, skiLocationGroups, type SkiFilters } from './skiFilters';
import { matchesSkiLocation, type SkiPlace } from './skiGeography';

const districts = [
    { value: 'new-england', label: 'New England', states: ['CT', 'MA', 'ME', 'NH', 'RI', 'VT'] },
    { value: 'mid-atlantic', label: 'Mid-Atlantic', states: ['DE', 'MD', 'NJ', 'NY', 'PA'] },
    { value: 'great-lakes', label: 'Great Lakes', states: ['IL', 'IN', 'MI', 'MN', 'OH', 'WI'] },
    { value: 'rockies', label: 'US Rockies', states: ['CO', 'ID', 'MT', 'NM', 'UT', 'WY'] },
    { value: 'pacific-northwest', label: 'Pacific Northwest', states: ['OR', 'WA'] },
];
export const comparisonPlaces = [{ key: 'district', label: 'US regions', options: districts }, ...skiLocationGroups.slice().reverse()];
const places = new Map(comparisonPlaces.flatMap(group => group.options.map((place: SkiPlace) => [place.value, place] as const)));

function placeFor(value: string) {
    const district = districts.find(place => place.value === value);
    return { ...places.get(value)!, members: district?.states.map(code => `region:US:${code}`) ?? [value], states: district?.states };
}

export type ComparisonPlace = ReturnType<typeof placeFor>;
export type AccessStatus = ReturnType<typeof evaluatePass>['status'];

function pair<T>(a: T | undefined, b: T | undefined, choices: (T | undefined)[]) {
    // A partial link can specify either column. Each list ends in two
    // distinct known defaults, so neither column needs to move to fill a gap.
    const fallback = (other?: T) => choices.find(item => item !== undefined && item !== other)!;
    const first = a ?? fallback(b);
    return [first, b && b !== first ? b : fallback(first)] as const;
}

// Use the skier's current choices as defaults, then keep both columns stable
// even when the map is filtered down to one of the destinations.
export function readRegionPlan(params: URLSearchParams, filters: SkiFilters) {
    const region = (key: string) => places.get(params.get(key) ?? '')?.value;
    const [left, right] = pair(region('placeA'), region('placeB'), [
        ...filters.locations.include, 'region:US:CO', 'new-england',
    ]);
    const passProducts = getPassProducts();
    const byFamily = filters.passes.map(pass => {
        const family = passFilterFamily(pass);
        return filters.product?.family === family ? filters.product : [...passProducts.values()].find(product => product.family === family);
    });
    const [first, second] = pair(passProducts.get(params.get('passA') ?? ''), passProducts.get(params.get('passB') ?? ''), [
        filters.product, ...byFamily, passProducts.get('ikon-base'), passProducts.get('ikon-pass'),
    ]);
    const kind = params.get('kind');
    const skiing = kind === 'all' ? undefined : kind ? readSkiingFilter(new URLSearchParams({ skiing: kind })) ?? 'downhill' : filters.skiing ?? 'downhill';
    const home = params.get('baseArea') ?? filters.homeArea?.id;
    return {
        places: [placeFor(left), placeFor(right)], products: [first, second], skiing,
        active: params.get('coverage') === 'B' ? 1 : 0,
        column: params.get('destination') === 'B' ? 1 : 0,
        home: indyHomeAreas.find(area => area.id === home)?.id,
    };
}

export type RegionPlan = ReturnType<typeof readRegionPlan>;

export function writeRegionPlan(params: URLSearchParams, plan: RegionPlan) {
    for (const [i, suffix] of ['A', 'B'].entries()) {
        params.set('place' + suffix, plan.places[i].value);
        params.set('pass' + suffix, plan.products[i].id);
    }
    params.set('kind', plan.skiing ?? 'all');
    if (plan.active) params.set('coverage', 'B');
    else params.delete('coverage');
    if (plan.column) params.set('destination', 'B');
    else params.delete('destination');
    if (plan.home || params.has('homeArea')) params.set('baseArea', plan.home ?? '');
    else params.delete('baseArea');
}

function distribution(values: (number | undefined)[]) {
    const sorted = values.filter(value => value !== undefined).sort((a, b) => a - b);
    const n = sorted.length;
    if (!n) return;
    return { count: n, min: sorted[0], max: sorted[n - 1], median: (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2 };
}

function productCoverage(areas: SkiArea[], product: PassProduct, now: number, date?: string, home?: string) {
    const entries = areas.flatMap(area => {
        const membership = area.passes.find(item => item.family === product.family);
        if (!membership) return [];
        const access = evaluatePass(product, area, now, date, home);
        return [{ area, membership, ...access }];
    });
    const counts = new Map<AccessStatus, number>();
    const shared = new Map<string, number>();
    let required = 0;
    for (const { status, rule } of entries) {
        counts.set(status, (counts.get(status) ?? 0) + 1);
        if (status !== 'included') continue;
        if (rule?.reservation === 'required') required++;
        if (rule?.shared) shared.set(rule.shared, (shared.get(rule.shared) ?? 0) + 1);
    }
    return { product, entries, counts, required, shared, included: counts.get('included') ?? 0 };
}

export function compareRegions(plan: RegionPlan, now: number, date?: string) {
    const candidates = filterSkiAreas(skiAreas, { skiing: plan.skiing }).sort((a, b) => a.name.localeCompare(b.name));
    const columns = plan.places.map(place => {
        // Test membership once per catalog entry, even at a state or country border.
        const areas = candidates.filter(area => place.members.some(value => matchesSkiLocation(area, value)));
        return {
            place, areas,
            vertical: distribution(areas.map(area => area.verticalFt)),
            acres: distribution(areas.map(area => area.acresQualifier ? undefined : area.acres)),
            season: distribution(areas.map(area => typicalSkiSeason(area)?.lengthDays)),
            passes: plan.products.map(product => productCoverage(areas, product, now, date, plan.home)),
        };
    });
    const coverage = new Map<string, AccessStatus>();
    for (const column of columns) {
        for (const entry of column.passes[plan.active].entries) coverage.set(entry.area.id, entry.status);
    }
    const areas = [...new Set(columns.flatMap(column => column.areas))];
    return { columns, areas, partners: areas.filter(area => coverage.has(area.id)), coverage };
}
export type RegionComparison = ReturnType<typeof compareRegions>;
export type ProductCoverage = RegionComparison['columns'][number]['passes'][number];
