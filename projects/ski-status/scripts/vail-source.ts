import { z } from 'zod';
import { reportSnapshotSchema, type ResortReport } from '../../../src/features/ski-status/conditions.ts';
import { decodeConditionsText, readConditionsBytes } from '../../../src/features/ski-status/conditions-response.ts';
import { isoTime } from '../../../src/features/ski-status/schemas.ts';
import { pollResult, ProviderResponseError, type TerrainPolls } from './conditions-diagnostics.ts';
import { withConditionsResponse } from './conditions-http.ts';
import { drivingLocalTime } from './driving-parsers.ts';

// Each ID belongs to one mountain. Shared resort feeds require a mountain-level mapping first.
export const vailAreas = [
    { areaId: 'whistler-blackcomb', id: 19 }, { areaId: 'park-city-mountain', id: 14 },
    { areaId: 'vail-mountain', id: 15 }, { areaId: 'heavenly', id: 7 },
    { areaId: 'northstar-california-resort', id: 12 }, { areaId: 'keystone-resort', id: 8 },
    { areaId: 'breckenridge-ski-resort', id: 4 }, { areaId: 'kirkwood-mountain-resort', id: 9 },
] as const;

type Item = NonNullable<ResortReport['terrain']>['items'][number];
const text = z.string().trim().min(1).max(250);
const feature = z.object({ Id: z.int().positive(), Name: text });
const inventory = z.object({
    IsSuccessful: z.literal(true), ResortId: z.int(), Date: isoTime,
    Lifts: z.array(feature.extend({ Type: text, Mountain: text, Status: text })),
    GroomingAreas: z.array(z.object({
        Name: text, Trails: z.array(feature.extend({ IsOpen: z.boolean(), IsGroomed: z.boolean().nullable(), TrailType: text, Difficulty: text })),
    })),
});
const numeric = z.string().regex(/^\d{1,4}(?:\.\d{1,2})?$/).transform(Number);
const depth = z.object({ Inches: numeric, Centimeters: numeric })
    .refine(row => Math.abs(row.Inches * 2.54 - row.Centimeters) <= 1.27, 'Snow units disagree')
    .transform(row => row.Centimeters);
const snow = z.object({ LastUpdatedText: text, BaseDepth: depth, TwentyFourHourSnowfall: depth });
const liftStates = new Map<string, Item['status']>([
    ['open', 'open'], ['closed', 'closed'], ['scheduled', 'scheduled'], ['onhold', 'on-hold'], ['delayed', 'on-hold'],
]);

// The pages contain a legacy numeric feed and a named JSON feed. Never run page scripts.
function assignments(html: string, name: 'TerrainStatusFeed' | 'snowReportData') {
    const pattern = new RegExp(`(?:^|;)\\s*FR\\.${name}\\s*=\\s*(\\{.*?\\})\\s*(?=;)`, 'gms');
    const values: unknown[] = [];
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        for (const match of script[1].matchAll(pattern)) values.push(JSON.parse(match[1]));
    }
    if (!values.length) {
        if (/<title[^>]*>\s*(access denied|forbidden|just a moment|security check|request rejected)/i.test(html)) {
            throw new ProviderResponseError('access denied page');
        }
        throw new ProviderResponseError(name === 'TerrainStatusFeed' ? 'missing terrain data' : 'missing snow data', html);
    }
    return values;
}

export function vailTerrain(html: string, resortId: number, retrievedAt: string) {
    const feeds = assignments(html, 'TerrainStatusFeed').filter(value => z.object({ Date: isoTime }).safeParse(value).success);
    if (feeds.length !== 1) throw new ProviderResponseError('ambiguous terrain data');
    const parsed = inventory.safeParse(feeds[0]);
    if (!parsed.success) throw new ProviderResponseError('terrain schema');
    const feed = parsed.data;
    if (feed.ResortId !== resortId) throw new ProviderResponseError('wrong resort');
    if (Date.parse(feed.Date) > Date.parse(retrievedAt)) throw Error('Future Vail feed time');
    const items: Item[] = [];
    const seen = new Set<string>();
    function unique(kind: Item['kind'], number: number) {
        const id = `${kind}:${number}`;
        if (seen.has(id)) throw Error('Duplicate Vail terrain ID');
        seen.add(id);
        return id;
    }
    for (const lift of feed.Lifts) {
        const id = unique('lift', lift.Id);
        if (/\b(tubing|tube lift|parking|transport|highlands gondola|cabriolet)\b/i.test(lift.Name)) continue;
        items.push({ id, kind: 'lift', name: lift.Name, area: lift.Mountain, liftType: lift.Type,
            status: liftStates.get(lift.Status.toLowerCase().replace(/[- ]/g, '')) ?? 'unknown' });
    }
    for (const group of feed.GroomingAreas) {
        for (const trail of group.Trails) {
            const id = unique('trail', trail.Id);
            // Kirkwood marks the cross-country center as Skiing. "Tube" is also a downhill run at Park City.
            if (trail.TrailType !== 'Skiing' || /\b(summer|nordic|cross[ -]country|uphill|tubing)\b/i.test(group.Name)
                || /^(tubing run|uphill access)$/i.test(trail.Name)) continue;
            items.push({ id, kind: 'trail', name: trail.Name, area: group.Name, difficulty: trail.Difficulty,
                status: trail.IsOpen ? 'open' : 'closed', groomed: trail.IsGroomed ?? undefined });
        }
    }
    if (!items.length) throw new ProviderResponseError('empty terrain');
    return { feedUpdatedAt: feed.Date, items };
}

const months = 'January February March April May June July August September October November December'.split(' ');
const offsets = new Map([['PST', '-08:00'], ['PDT', '-07:00'], ['MST', '-07:00'], ['MDT', '-06:00']]);

function snowTime(label: string, zone: string) {
    const match = /^Updated (\w+) (\d{1,2}), (\d{4}) at (1[0-2]|0?[1-9]):([0-5]\d) (AM|PM) ([MP][DS]T)$/.exec(label);
    if (!match) throw Error('Invalid Vail snow clock');
    const [, month, day, year, hour, minute, half, abbreviation] = match;
    const pad = (value: number) => String(value).padStart(2, '0');
    const local = `${year}-${pad(months.indexOf(month) + 1)}-${pad(Number(day))}T${pad(Number(hour) % 12 + (half === 'PM' ? 12 : 0))}:${minute}`;
    // Whistler still prints Pacific Standard Time after the local civil clock changed.
    const clockZone = zone === 'America/Vancouver' ? 'America/Los_Angeles' : zone;
    const family = clockZone === 'America/Los_Angeles' ? 'P' : 'M';
    if (!abbreviation.startsWith(family)) throw Error('Unexpected Vail snow offset');
    const instant = drivingLocalTime(local, clockZone);
    if (!instant || Date.parse(instant) !== Date.parse(`${local}${offsets.get(abbreviation)}`)) throw Error('Unexpected Vail snow offset');
    return instant;
}

export function vailSnow(html: string, url: string, zone: string, retrievedAt: string) {
    const canonical = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html)?.[1];
    const reports = assignments(html, 'snowReportData');
    if (canonical !== url) throw new ProviderResponseError('weather URL mismatch');
    if (reports.length !== 1) throw new ProviderResponseError('ambiguous snow data');
    const parsed = snow.safeParse(reports[0]);
    if (!parsed.success) throw new ProviderResponseError('snow schema');
    const data = parsed.data;
    const snowReportedAt = snowTime(data.LastUpdatedText, zone);
    if (Date.parse(snowReportedAt) > Date.parse(retrievedAt)) throw Error('Future Vail snow report time');
    return { snowReportedAt, baseCm: data.BaseDepth, snowfallCm: data.TwentyFourHourSnowfall, snowfallHours: 24 };
}

async function page(url: string) {
    return withConditionsResponse(url, {
        accept: 'text/html', 'accept-language': 'en-US,en;q=0.8',
        'user-agent': 'rsmb.tv-ski-status/1.0 (+https://www.rsmb.tv/projects/ski-status/map)',
    }, async response => decodeConditionsText(await readConditionsBytes(response, 2 * 1024 * 1024, 'Vail')));
}

export async function fetchVailReport(area: typeof vailAreas[number], previous: ResortReport | undefined,
    record: (parts: TerrainPolls) => void, zone: string, url: string) {
    const path = area.id === 14 ? 'weather-report.aspx' : 'snow-and-weather-report.aspx';
    const weatherUrl = new URL(path, url).href;
    const [weather, terrain] = await Promise.allSettled([
        page(weatherUrl).then(html => vailSnow(html, weatherUrl, zone, new Date().toISOString())),
        page(url).then(html => vailTerrain(html, area.id, new Date().toISOString())),
    ]);
    record({ snow: pollResult(weather), terrain: pollResult(terrain) });
    if (weather.status === 'rejected' && terrain.status === 'rejected') throw Error('Both Vail sources failed');
    const retrievedAt = new Date().toISOString();
    // Older snapshots used the weather page as the source of the entire row.
    const prior = previous && ([url, weatherUrl].includes(previous.source.url) ||
        previous.snowByLocation?.some(reading => reading.source?.url === weatherUrl)) ? previous : undefined;
    const source = { name: 'Vail Resorts', url, exportable: false };
    const row: ResortReport = { areaId: area.areaId, source, retrievedAt, status: 'unknown' };
    if (weather.status === 'fulfilled' && (!prior?.snowReportedAt || Date.parse(weather.value.snowReportedAt) >= Date.parse(prior.snowReportedAt))) {
        Object.assign(row, weather.value);
    } else if (prior?.snowReportedAt) {
        Object.assign(row, { snowReportedAt: prior.snowReportedAt, baseCm: prior.baseCm, snowfallCm: prior.snowfallCm, snowfallHours: prior.snowfallHours });
    }
    if (row.snowReportedAt) {
        // The parent receipt can change with either page. Keep the weather receipt
        // with its own source so v1 readers can verify it independently.
        const unchanged = prior && prior.snowReportedAt === row.snowReportedAt &&
            prior.baseCm === row.baseCm && prior.snowfallCm === row.snowfallCm;
        const previousSnow = prior?.snowByLocation?.find(reading => reading.source?.url === weatherUrl);
        row.snowLocation = 'Resort snow report';
        row.snowByLocation = [{
            location: row.snowLocation, source: { ...source, url: weatherUrl }, observedAt: row.snowReportedAt,
            retrievedAt: unchanged ? previousSnow?.retrievedAt ?? prior.retrievedAt : retrievedAt,
            baseCm: row.baseCm, snow24HoursCm: row.snowfallCm,
        }];
    }
    if (terrain.status === 'fulfilled' && (!prior?.feedUpdatedAt || Date.parse(terrain.value.feedUpdatedAt) >= Date.parse(prior.feedUpdatedAt))) {
        row.feedUpdatedAt = terrain.value.feedUpdatedAt;
        row.terrain = { source, retrievedAt, items: terrain.value.items };
    } else if (prior?.terrain) {
        row.feedUpdatedAt = prior.feedUpdatedAt;
        row.terrain = prior.terrain;
    }
    return reportSnapshotSchema.parse({ version: 1, generatedAt: retrievedAt, reports: [row] }).reports[0];
}
