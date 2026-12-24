import countryContinents from '../../../projects/ski-status/data/country-continents.json';
import { usStatesAndTerritories } from '../../../shared/geography/usStates';
import type { SkiArea } from './catalog';

type LocationArea = Pick<SkiArea, 'country' | 'otherCountries' | 'locality' | 'region'>;

export interface SkiPlace {
    value: string;
    label: string;
    code?: string;
}

export interface SkiLocationFilters {
    include: readonly string[];
    exclude: readonly string[];
}

const countryNames = new Intl.DisplayNames('en', { type: 'region' });
const continents: Readonly<Record<string, string | undefined>> = countryContinents;
const regionNames: Readonly<Record<string, Readonly<Record<string, string>> | undefined>> = {
    US: Object.fromEntries(usStatesAndTerritories.map(({ abbr, name }) => [abbr, name])),
    CA: {
        AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
        NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island',
        QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
    },
};

export function skiCountryName(code: string) {
    return countryNames.of(code) ?? code;
}

export function skiRegionName(country: string, code: string) {
    return regionNames[country]?.[code] ?? code;
}

export function skiAreaCountries(area: LocationArea) {
    return [area.country, ...(area.otherCountries ?? [])];
}

function skiAreaRegions(area: LocationArea) {
    return area.region?.split('/') ?? [];
}

export function skiLocationParts(area: LocationArea) {
    return {
        regions: skiAreaRegions(area).map(code => ({ value: `region:${area.country}:${code}`, label: skiRegionName(area.country, code), text: code })),
        countries: skiAreaCountries(area).map(code => {
            const label = skiCountryName(code);
            return { value: `country:${code}`, label, text: label };
        }),
    };
}

export function formatSkiLocation(area: LocationArea) {
    const { regions, countries } = skiLocationParts(area);
    return [area.locality, regions.map(({ text }) => text).join(' / '), countries.map(({ text }) => text).join(' / ')].filter(Boolean).join(', ');
}

export function skiLocationCounts(areas: readonly LocationArea[]) {
    const counts = new Map<string, number>();
    for (const area of areas) {
        // A border resort can belong to two countries on the same continent.
        const places = new Set(skiAreaRegions(area).map(code => `region:${area.country}:${code}`));
        for (const code of skiAreaCountries(area)) {
            places.add(`country:${code}`);
            if (continents[code]) places.add(`continent:${continents[code]}`);
        }
        for (const value of places) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
}

export function skiLocationOptions(areas: readonly LocationArea[]) {
    const regions: SkiPlace[] = [];
    const countries: SkiPlace[] = [];
    const continentOptions: SkiPlace[] = [];
    for (const value of skiLocationCounts(areas).keys()) {
        const [kind, country, code] = value.split(':');
        if (kind === 'region') regions.push({ value, code, label: skiRegionName(country, code) });
        if (kind === 'country') countries.push({ value, code: country, label: skiCountryName(country) });
        if (kind === 'continent') continentOptions.push({ value, label: country });
    }
    const alphabetical = (a: SkiPlace, b: SkiPlace) => a.label.localeCompare(b.label);
    return [
        { key: 'continent', label: 'Continents', options: continentOptions.sort(alphabetical) },
        { key: 'country', label: 'Countries', options: countries.sort(alphabetical) },
        { key: 'region', label: 'States & provinces', options: regions.sort(alphabetical) },
    ];
}

export function matchesSkiLocation(area: LocationArea, place: string) {
    const [kind, country, code] = place.split(':');
    switch (kind) {
        case 'continent': return skiAreaCountries(area).some(code => continents[code] === country);
        case 'country': return skiAreaCountries(area).includes(country);
        case 'region': return area.country === country && skiAreaRegions(area).includes(code);
        default: return skiAreaRegions(area).includes(place); // Legacy state and province codes.
    }
}

export function matchesSkiLocations(area: LocationArea, { include, exclude }: SkiLocationFilters) {
    return (!include.length || include.some(place => matchesSkiLocation(area, place)))
        && !exclude.some(place => matchesSkiLocation(area, place));
}
