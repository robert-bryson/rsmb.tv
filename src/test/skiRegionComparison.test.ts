import { expect, it } from 'vitest';
import { skiAreas } from '../features/ski-status/catalog';
import { compareRegions, readRegionPlan, writeRegionPlan } from '../features/ski-status/regionComparison';
import { readSkiFilters } from '../features/ski-status/skiFilters';
import { groupSkiAreas, groupWeight, regionZoom, splitInterval } from '../features/ski-status/skiGroupLayout';

function compare(search = '', date = '2027-01-16') {
    const params = new URLSearchParams(search);
    const plan = readRegionPlan(params, readSkiFilters(params));
    return compareRegions(plan, Date.parse('2026-12-18T19:00:00Z'), date);
}

it('compares holiday and non-holiday access separately from mountain statistics', () => {
    const { columns: [colorado, east] } = compare();
    expect(colorado.areas).toHaveLength(27);
    expect(east.areas).toHaveLength(51);
    expect(colorado.vertical).toMatchObject({ median: 2092, count: 27 });
    expect(east.vertical).toMatchObject({ median: 1340, count: 51 });
    expect(colorado.passes[0].counts).toEqual(new Map([['excluded', 3], ['blackout', 6]]));
    expect(east.passes[0].counts).toEqual(new Map([['excluded', 3], ['blackout', 7]]));
    expect(colorado.passes[1].included).toBe(9);
    expect(colorado.passes[1].shared.get('Aspen Snowmass')).toBe(4);
    expect(east.passes[1].counts).toEqual(new Map([['included', 7], ['blackout', 3]]));
    const ordinary = compare('', '2027-01-09');
    expect(ordinary.columns.map(region => region.passes[0].included)).toEqual([6, 7]);
});

it('counts border resorts in each relevant region and only once on the combined map', () => {
    const result = compare('placeA=region:US:CA&placeB=region:US:NV&passA=epic-pass');
    expect(result.columns.every(column => column.areas.some(area => area.id === 'heavenly'))).toBe(true);
    expect(result.partners.filter(area => area.id === 'heavenly')).toHaveLength(1);
    expect(result.coverage.size).toBe(result.partners.length);
});

it('keeps unverified partners distinct from nonpartners and asks for the home area on an add-on', () => {
    const { columns: [us] } = compare('placeA=country:US&passA=indy-base-addon');
    const indy = us.passes[0];
    expect(indy.entries.length).toBeLessThan(us.areas.length);
    expect(indy.counts.get('unknown')).toBeGreaterThan(0);
    expect(indy.counts.get('home-area-required')).toBeGreaterThan(0);
    expect(indy.included).toBe(0);
    expect(compare('placeA=country:US&passA=indy-base-addon&baseArea=white-pass-ski-area').coverage.get('white-pass-ski-area')).toBe('home-area');
});

it('initializes from filters, accepts only known distinct choices and keeps a shareable comparison', () => {
    const params = new URLSearchParams('pass=epic&pass=ikon&region=region:US:UT&passA=garbage&placeB=missing');
    const plan = readRegionPlan(params, readSkiFilters(params));
    expect(plan.places[0].label).toBe('Utah');
    expect(plan.products.map(product => product.family).sort()).toEqual(['epic', 'ikon']);
    writeRegionPlan(params, plan);
    params.delete('pass');
    params.delete('region');
    expect(readRegionPlan(params, readSkiFilters(params))).toEqual(plan);
    const partial = compare('placeB=region:US:UT&passB=epic-pass');
    expect(partial.columns[1].place.label).toBe('Utah');
    expect(partial.columns[1].passes[1].product.id).toBe('epic-pass');
    const link = new URLSearchParams();
    const selection = { ...plan, active: 1, column: 1 };
    writeRegionPlan(link, selection);
    expect(readRegionPlan(link, readSkiFilters(link))).toEqual(selection);
});

it('accounts for each area exactly once from globe to individual pins, keeping the selection independent', () => {
    const selected = skiAreas.find(area => area.id === 'alta')!;
    expect(selected).toBeDefined();
    const { groups, appear } = groupSkiAreas(skiAreas, selected);
    expect(appear.has(selected.id)).toBe(false);
    const ids = skiAreas.map(area => area.id).sort();
    for (let zoom = 0; zoom <= regionZoom; zoom++) {
        const counts = groups.filter(group => groupWeight(group, zoom) > 0.99);
        const pins = skiAreas.filter(area => (appear.get(area.id) ?? -2) <= zoom);
        expect([...pins, ...counts.flatMap(group => group.areas)].map(area => area.id).sort()).toEqual(ids);
        if (zoom === regionZoom) expect(counts).toHaveLength(0);
    }
    const finalGroup = groups.find(group => group.split === regionZoom)!;
    expect(groupWeight(finalGroup, regionZoom - splitInterval / 2)).toBeCloseTo(0.5);
    expect(groupWeight(finalGroup, regionZoom)).toBe(0);
});
