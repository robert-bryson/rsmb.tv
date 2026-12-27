import { z } from 'zod';
import linksData from '../../../projects/ski-status/data/resort-links.json';
import runtimeIcons from '../../../projects/ski-status/data/runtime-icons.json';
import { skiAssetUrl, skiRuntimeIconFile } from '../../../shared/skiAssets';
import { formatSkiLocation } from './skiGeography';
import { skiAreas, type SkiArea, type Skiing } from './catalog';
import { httpsUrl, skiId } from './schemas';
import type { SkiArchiveResort } from './useSkiArchive';

const label = z.string().trim().min(1);
const googleMapsUrl = httpsUrl.refine(value => {
    if (!URL.canParse(value)) return false;
    const { origin, pathname } = new URL(value);
    if (origin === 'https://maps.app.goo.gl') return /^\/[\w-]+$/.test(pathname);
    if (origin === 'https://maps.google.com' && pathname === '/') return true;
    return ['https://www.google.com', 'https://google.com', 'https://maps.google.com'].includes(origin)
        && (pathname === '/maps' || pathname.startsWith('/maps/'));
}, 'Use a Google Maps destination URL');
const wikipediaTarget = label.refine(value => {
    const [title, section, ...rest] = value.split('#');
    return Boolean(title.trim() && title !== '.' && title !== '..' && !rest.length && (section === undefined || section.trim()));
}, 'Use a Wikipedia title with an optional section');
const resortLinks = z.strictObject({
    wikipediaTitles: z.record(skiId, wikipediaTarget),
    googleMaps: z.record(skiId, z.strictObject({ url: googleMapsUrl, source: httpsUrl })).default({}),
    iconSources: z.record(skiId, httpsUrl),
});
const serviceIconIds = ['google-maps', 'wikipedia'];

export function readResortDetails(linksInput: unknown, areas: readonly { id: string }[],
    assets: Readonly<Record<string, string>>) {
    const areaIds = new Set(areas.map(area => area.id));
    const { wikipediaTitles, googleMaps, iconSources } = resortLinks.parse(linksInput);
    const articles = new Map(Object.entries(wikipediaTitles));
    const mapDestinations = new Map(Object.entries(googleMaps));
    for (const id of [...articles.keys(), ...mapDestinations.keys()]) {
        if (!areaIds.has(id)) throw new Error(`Resort details have no ski area ${id}`);
    }

    const icons = new Map<string, string>();
    for (const [path, url] of Object.entries(assets)) {
        const id = path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'));
        if (icons.has(id)) throw new Error(`Duplicate resort icon ${id}`);
        if (!Object.hasOwn(iconSources, id)) throw new Error(`No source for resort icon ${id}`);
        icons.set(id, url);
    }
    for (const id of Object.keys(iconSources)) {
        if (!areaIds.has(id) && !serviceIconIds.includes(id)) throw new Error(`Resort icon has no ski area ${id}`);
        if (!icons.has(id)) throw new Error(`Missing resort icon file ${id}`);
    }
    for (const id of serviceIconIds) {
        if (!icons.has(id)) throw new Error(`Missing link icon ${id}`);
    }
    return { articles, mapDestinations, icons };
}

let details: ReturnType<typeof readResortDetails> | undefined;

function resortDetails() {
    if (details) return details;
    const iconAssets = Object.fromEntries(Object.entries(runtimeIcons).filter(([file]) => file.startsWith('resort-icons/'))
        .map(([file, checksum]) => [file, skiAssetUrl(skiRuntimeIconFile(file, checksum))]));
    details = readResortDetails(linksData, skiAreas, iconAssets);
    return details;
}

export function skiResortIcon(id: string) {
    return resortDetails().icons.get(id);
}

export function skiResortIconCandidates(id: string, archive?: SkiArchiveResort, preferred: 'mapIcon' | 'detailsIcon' = 'mapIcon') {
    const runtime = skiResortIcon(id);
    const alternate = preferred === 'mapIcon' ? 'detailsIcon' : 'mapIcon';
    const urls = [archive?.[preferred], archive?.[alternate], runtime].filter(url => url !== undefined);
    return { urls: [...new Set(urls)], runtime };
}

const mapSearchCategories: Record<Skiing, string> = {
    downhill: 'ski area', both: 'ski area', 'cross-country': 'cross-country skiing', indoor: 'indoor skiing',
    'heli-skiing': 'heli-skiing', 'cat-skiing': 'cat skiing', 'ski-touring': 'ski touring',
    'dry-slope': 'dry ski slope', freeride: 'freeride skiing',
};

function wikiPath(value: string) {
    return encodeURIComponent(value.replaceAll(' ', '_'));
}

export function skiMapsSearch(query: string) {
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`;
}

export function skiAreaExternalLinks(area: SkiArea) {
    const { mapDestinations, articles } = resortDetails();
    const destination = mapDestinations.get(area.id);
    const entrance = area.location.base?.kind === 'entrance' ? area.location.base.coordinates : undefined;
    const mapQuery = entrance ? `${entrance[1]},${entrance[0]}`
        : `${area.name}, ${mapSearchCategories[area.skiing]}, ${formatSkiLocation(area)}`;
    const [title, section] = articles.get(area.id)?.split('#') ?? [];
    return {
        maps: destination?.url ?? skiMapsSearch(mapQuery),
        searchesMaps: !destination && !entrance,
        wikipedia: title ? `https://en.wikipedia.org/wiki/${wikiPath(title)}${section ? `#${wikiPath(section)}` : ''}` : undefined,
        article: section ?? title,
    };
}
