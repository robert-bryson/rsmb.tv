import { coloradoMembers, newHampshireMembers, utahMembers, vermontMembers } from './skiAssociationMembers.ts';

// Source identities are shared by the collectors and the v1 report display.
export const operatingPages = [
    { areaId: 'big-white-ski-resort', name: 'Big White Ski Resort' },
    { areaId: 'lost-trail', name: 'Lost Trail Ski Area' },
    { areaId: 'montana-snowbowl', name: 'Montana Snowbowl' },
    { areaId: 'jay-peak-resort', name: 'Jay Peak Resort' },
    { areaId: 'red-lodge-mountain', name: 'Red Lodge Mountain' },
    { areaId: 'mount-washington-alpine-resort', name: 'Mount Washington Alpine Resort' },
    { areaId: '49-north-mountain-resort', name: '49° North Mountain Resort' },
    { areaId: 'verbier', name: 'Verbier 4Vallées', sector: 'Verbier' },
    { areaId: 'la-tzoumaz', name: 'La Tzoumaz 4Vallées', sector: 'La Tzoumaz' },
    { areaId: 'great-glen-trails-outdoor-center', name: 'Great Glen Trails' },
    { areaId: 'garnet-hill-xc', name: 'Garnet Hill' },
    { areaId: 'loveland-ski-area', name: 'Loveland Ski Area' },
] as const;

// The Brévent sector can establish limited skiing, never a full-area total or closure.
export const chamonixAreas = [
    { areaId: 'balme-vallorcine', sector: '984', name: 'Domaine de Balme' },
    { areaId: 'grands-montets', sector: '990', name: 'Grands Montets' },
    { areaId: 'brevent-flegere', sector: '981', name: 'Brévent' },
    { areaId: 'les-houches', sector: '81', name: 'Les Houches' },
] as const;

export const japanProvider = 'SNOLIO';
const regional = new Set(['OnTheSnow', 'Mountain News', japanProvider]);

// Only a source check (SNOLIO) or a verified item update (Chamonix) can order
// decisions independently of the report time. A page edit alone cannot.
type ReportTime = { areaId?: string; source?: { name: string }; reportedAt?: string; feedUpdatedAt?: string };
export function decisionFeedTime(row?: ReportTime) {
    if (!row?.feedUpdatedAt || !row.source) return;
    if (row.source.name === japanProvider || (row.areaId && reportOrigin(row.areaId, row.source.name).adapter === 'Chamonix')) {
        return row.feedUpdatedAt;
    }
}

export function decisionTime(row?: ReportTime) {
    return decisionFeedTime(row) ?? row?.reportedAt;
}

const associations = new Map<string, string>();
for (const [name, members] of Object.entries({
    'Ski Vermont': vermontMembers, 'Ski NH': newHampshireMembers, 'Ski Utah': utahMembers, 'Colorado Ski Country': coloradoMembers,
})) {
    for (const id of Object.keys(members)) associations.set(id, name);
}

// Match the v1 publisher as well as the area. An unexpected supplier must not inherit the old label.
const sources = new Map<string, { adapter: string; publisher: string; kind: 'operator' | 'platform' }>();
for (const row of operatingPages) {
    sources.set(row.areaId, { adapter: 'sector' in row ? '4 Vallées' : 'Operator pages', publisher: row.name, kind: 'operator' });
}
for (const row of chamonixAreas) sources.set(row.areaId, { adapter: 'Chamonix', publisher: row.name, kind: 'operator' });
for (const [id, adapter, publisher] of [
    ['banff-sunshine', 'SkiBig3', 'Banff Sunshine'], ['lake-louise', 'Lake Louise', 'Lake Louise Ski Resort'],
    ['mt-bachelor', 'Mt. Bachelor', 'Mt. Bachelor'], ['fernie-alpine-resort', 'Fernie', 'Fernie Alpine Resort'],
]) sources.set(id, { adapter, publisher, kind: 'operator' });

export const reportPalPublishers = {
    'big-sky-resort': 'Big Sky',
    'brighton-resort': 'Brighton',
    'cypress-mountain': 'Cypress Mountain',
    'jackson-hole-mountain-resort': 'Jackson Hole',
    'loon-mountain-resort': 'Loon Mountain',
    'mammoth-mountain': 'Mammoth Mountain',
    'sugarloaf': 'Sugarloaf',
    'sunday-river': 'Sunday River',
    'the-summit-at-snoqualmie': 'Snoqualmie',
} as const;
for (const [id, publisher] of Object.entries(reportPalPublishers)) {
    sources.set(id, { adapter: 'Report Pal', publisher, kind: 'platform' });
}
for (const id of ['3-zinnen-dolomites', 'alta-badia', 'kronplatz', 'val-gardena-alpe-di-siusi']) {
    sources.set(id, { adapter: 'Open Data Hub', publisher: 'Open Data Hub / LTS', kind: 'platform' });
}

export function reportOrigin(areaId: string, source: string) {
    const entry = sources.get(areaId);
    if (regional.has(source)) return { kind: 'regional', adapter: source, publisher: source,
        label: entry || associations.has(areaId) ? 'Regional fallback' : 'Regional report' } as const;
    if (associations.get(areaId) === source) return { kind: 'association', adapter: source, publisher: source, label: 'Association report' } as const;
    if (entry && (source === entry.adapter || source === entry.publisher)) {
        return { ...entry, label: entry.kind === 'operator' ? 'Direct from resort' : 'Via ' + entry.adapter };
    }
    return { kind: 'unknown', label: undefined, adapter: undefined, publisher: undefined } as const;
}
