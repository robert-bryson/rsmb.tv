import { z } from 'zod';
import { fintrafficImage, type DrivingCamera } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';

// Oulu to Ruka, Kittilä to Levi, and the Kemijärvi and Luosto approaches to Pyhä.
// These are the translated presentationName values from the station detail pages
// at https://tie.digitraffic.fi/api/weathercam/v1/stations/{id} on 2026-12-19.
// The last two digits identify the lens. Increasing road numbers do not imply north.
// Source Fintraffic / digitraffic.fi, https://creativecommons.org/licenses/by/4.0/
const views: Record<string, Record<string, string>> = {
    C12503: { '01': 'Toward Kemi', '02': 'Toward Jyväskylä', '03': 'Road 22 to Kajaani', '04': 'Road 22 to Oulu', '09': 'Pavement' },
    C12504: { '01': 'Toward Kemi', '02': 'Toward Jyväskylä', '03': 'Road 20 to Kuusamo', '04': 'Road 20 to Oulu' },
    C12509: { '01': 'Toward Kemijärvi', '02': 'Toward Kuusamo', '03': 'Road 8692 to Ruka', '07': 'Rukatunturi', '09': 'Pavement' },
    C12513: { '01': 'Toward Kemi', '02': 'Toward Jyväskylä' },
    C12514: { '01': 'Toward Kemi', '02': 'Toward Oulu', '03': 'Road 18813 to Viinamäki', '04': 'Road 18811 to Vatunki', '09': 'Pavement' },
    C12517: { '01': 'Toward Kuusamo', '02': 'Toward Kajaani', '09': 'Pavement' },
    C12519: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '04': 'Road 8610 to Posio', '09': 'Pavement' },
    C12522: { '01': 'Roadway (01)', '10': 'Roadway (10)' },
    C12532: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement' },
    C12533: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '03': 'Road 858 to Syöte', '09': 'Pavement' },
    C12534: { '01': 'Toward Pudasjärvi', '02': 'Toward Kajaani', '09': 'Pavement' },
    C12536: { '01': 'Toward Rovaniemi', '02': 'Toward Pudasjärvi', '09': 'Pavement' },
    C12538: { '01': 'Toward Kuusamo', '02': 'Toward Kajaani', '09': 'Pavement' },
    C12544: { '00': 'Road 4 to Tupos' },
    C12552: { '01': 'Toward Oulu', '02': 'Toward Jyväskylä', '03': 'Road 8155 to Äimärautio', '04': 'Road 8155 to Knuutilanranta', '09': 'Pavement' },
    C12553: { '01': 'Toward Pudasjärvi', '02': 'Toward Puolanka', '09': 'Pavement' },
    C12557: { '01': 'Toward Airport', '02': 'Toward Oulu', '03': 'Road 816 to Hailuoto', '04': 'Road 816 to Kempele', '09': 'Pavement' },
    C12559: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '04': 'Road 8300 to Vaala', '09': 'Pavement' },
    C12560: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '03': 'Toward Hiukkavaara', '04': 'Toward Pateniemi', '09': 'Pavement' },
    C12561: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '09': 'Pavement' },
    C12562: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '09': 'Pavement' },
    C12563: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '03': 'Road 833 to Yli-Kiiminki', '08': 'Walking and cycling path', '09': 'Pavement' },
    C12565: { '01': 'Toward Kuusamo', '02': 'Toward Kajaani', '09': 'Pavement' },
    C12570: { '01': 'Toward Oulunsalo', '02': 'Toward Maikkula', '03': 'Road 847 to Oulu', '04': 'Road 847 to Kempele', '09': 'Road 847 pavement' },
    C12571: { '01': 'Toward Kemi', '02': 'Toward Oulu', '07': 'Landscape', '09': 'Pavement' },
    C12572: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement' },
    C12573: { '01': 'Toward Kemijärvi', '02': 'Toward Kuusamo', '08': 'Pavement 2', '09': 'Pavement' },
    C12578: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '09': 'Pavement' },
    C12581: { '01': 'Toward Kemi', '02': 'Toward Oulu (02)', '03': 'Toward Kaijonharju', '04': 'Toward Oulu (04)', '09': 'Pavement' },
    C12583: { '01': 'Toward Pudasjärvi', '02': 'Toward Puolanka', '09': 'Pavement' },
    C12587: { '01': 'Toward Kemi', '02': 'Toward Oulu', '03': 'Toward Ritaharju', '04': 'Toward Pateniemi', '09': 'Pavement' },
    C12589: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '03': 'Toward Rusko', '04': 'Toward City center', '09': 'Pavement' },
    C12590: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '03': 'Road 848 to Alakylä', '04': 'Toward Ylikiiminki', '09': 'Pavement' },
    C12591: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '09': 'Pavement' },
    C12599: { '01': 'Toward Kuusamo', '02': 'Toward Oulu', '06': 'Bridge 4', '09': 'Pavement' },
    C12601: { '01': 'Toward Kemijärvi', '02': 'Toward Kuusamo', '08': 'Lake', '09': 'Pavement' },
    C12609: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement', '13': 'Pavement 2' },
    C12612: { '00': 'Road 4 to Intiö', '02': 'Toward Jyväskylä' },
    C12613: { '01': 'Toward Oulu', '02': 'Toward Jyväskylä' },
    C12614: { '00': 'Road 4 to Kaakkuri' },
    C12615: { '01': 'Toward Kemi', '02': 'Toward Oulu' },
    C12617: { '01': 'Toward Oulu', '02': 'Toward Jyväskylä' },
    C12618: { '01': 'Toward Salla', '02': 'Toward Kuusamo', '09': 'Pavement' },
    C12619: { '01': 'Toward Oulu', '02': 'Toward Jyväskylä' },
    C12620: { '01': 'Toward Kemi', '02': 'Toward Oulu' },
    C12621: { '00': 'Road 4 to Asemakylä' },
    C12622: { '01': 'Toward Ii', '02': 'Toward Oulu', '04': 'Toward Haukipudas', '05': 'Oulu passing lane', '07': 'Landscape', '09': 'Pavement' },
    C12623: { '01': 'Toward Kemi', '02': 'Toward Oulu' },
    C12645: { '01': 'Toward Pudasjärvi', '02': 'Toward Oulu', '09': 'Pavement' },
    C12658: { '02': 'Toward Kuusamo', '09': 'Pavement' },
    C14501: { '01': 'north', '02': 'south', '07': 'Landscape (07)', '08': 'Landscape (08)', '09': 'Pavement' },
    C14502: { '01': 'Toward Rovaniemi', '02': 'Toward Kemi', '08': 'River', '09': 'Pavement' },
    C14503: { '01': 'Toward Salla', '02': 'Toward Kemijärvi', '07': 'Landscape', '08': 'Landscape 1', '09': 'Pavement' },
    C14505: { '01': 'Toward Kittilä', '02': 'Toward Sodankylä', '09': 'Pavement' },
    C14507: { '01': 'Toward Utsjoki', '02': 'Toward Rovaniemi', '07': 'Reservoir', '09': 'Pavement' },
    C14509: { '01': 'Toward Ivalo', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14510: { '01': 'Toward Rovaniemi', '02': 'Toward Kemi', '09': 'Pavement' },
    C14511: { '01': 'Toward Kuusamo', '02': 'Toward Rovaniemi', '07': 'Landscape', '09': 'Pavement' },
    C14515: { '01': 'Toward Muonio', '02': 'Toward Rovaniemi', '08': 'Landscape', '09': 'Pavement' },
    C14517: { '01': 'Toward Tornio', '02': 'Toward Kemi', '09': 'Pavement' },
    C14519: { '01': 'Toward Tornio', '02': 'Toward Kemi', '09': 'Pavement' },
    C14520: { '01': 'Toward Tornio', '02': 'Toward Kemi', '09': 'Pavement' },
    C14526: { '01': 'Toward Sodankylä', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14527: { '01': 'Toward Sodankylä', '02': 'Toward Kemijärvi', '09': 'Pavement' },
    C14528: { '01': 'Toward Kittilä', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14534: { '01': 'Toward Kemijärvi', '02': 'Toward Rovaniemi', '07': 'Landscape', '09': 'Pavement' },
    C14536: { '01': 'Toward Kemijärvi', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14539: { '01': 'Toward Kemijärvi', '02': 'Toward Kuusamo', '09': 'Pavement' },
    C14540: { '01': 'Toward Utsjoki', '02': 'Toward Rovaniemi', '06': 'Lake (06)', '07': 'Lake (07)', '09': 'Pavement' },
    C14543: { '01': 'Toward Salla', '02': 'Toward Kuusamo', '09': 'Pavement' },
    C14545: { '01': 'Toward Posio', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14546: { '01': 'Toward Vuostimo', '02': 'Toward Luosto', '09': 'Pavement' },
    C14547: { '01': 'Revontuli south stop' },
    C14551: { '01': 'Revontuli north', '09': 'Pavement' },
    C14554: { '01': 'Toward Rovaniemi', '02': 'Toward Ranua', '09': 'Pavement' },
    C14555: { '01': 'Toward Kittilä', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14556: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement' },
    C14557: { '01': 'Toward Kemi', '02': 'Toward Oulu', '08': 'Landscape', '09': 'Pavement' },
    C14558: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement' },
    C14559: { '01': 'Toward Tornio', '02': 'Toward Oulu', '09': 'Pavement' },
    C14560: { '01': 'Toward Tornio', '02': 'Toward Oulu', '09': 'Pavement' },
    C14561: { '01': 'Toward Tornio', '02': 'Toward Oulu', '09': 'Pavement' },
    C14562: { '01': 'Toward Rovaniemi' },
    C14564: { '01': 'Toward Sodankylä', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14567: { '01': 'Toward Tornio', '02': 'Toward Kemi', '09': 'Pavement' },
    C14568: { '01': 'Toward Sodankylä', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C14569: { '01': 'Toward Kemijärvi', '02': 'Toward Kuusamo', '09': 'Pavement' },
    C14570: { '01': 'Toward Kemi', '02': 'Toward Oulu', '09': 'Pavement' },
    C14571: { '01': 'Toward Rovaniemi (01)', '02': 'Toward Pudasjärvi', '08': 'Pavement 2', '09': 'Pavement', '11': 'Toward Rovaniemi (11)' },
    C14576: { '08': 'Pavement' },
    C14579: { '01': 'Toward Kuusamo', '02': 'Toward Posio', '03': 'Mourusalmi bridge', '09': 'Pavement' },
    C14582: { '01': 'Toward Kemijärvi', '02': 'Toward Rovaniemi', '07': 'Landscape', '08': 'Landscape 2', '09': 'Pavement' },
    C14583: { '01': 'Toward Muonio', '02': 'Toward Rovaniemi', '09': 'Pavement' },
    C18534: { '09': 'Toward Rovaniemi' },
};

const stationId = z.string().regex(/^C\d{5}$/);
const presetId = z.string().regex(/^C\d{7}$/);
const station = z.object({
    id: stationId,
    geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([
        z.number().min(22).max(31), z.number().min(64).max(69),
    ]).rest(z.number()) }),
    properties: z.object({
        id: stationId, name: z.string(), collectionStatus: z.literal('GATHERING'),
        presets: z.array(z.object({ id: presetId, inCollection: z.boolean() })),
    }),
});
const observations = z.object({
    id: stationId, presets: z.array(z.object({ id: presetId, measuredTime: z.iso.datetime() })),
});

// The inventory's update time describes the directory, not an individual capture.
export function fintrafficCameras(directory: unknown, data: unknown): DrivingCamera[] {
    const times = new Map<string, string>();
    for (const row of z.object({ stations: z.array(z.unknown()).min(1) }).parse(data).stations) {
        const result = observations.safeParse(row);
        if (!result.success || !views[result.data.id]) continue;
        for (const preset of result.data.presets) {
            if (preset.id.startsWith(result.data.id)) times.set(preset.id, preset.measuredTime);
        }
    }
    const cameras: DrivingCamera[] = [];
    for (const row of z.object({ features: z.array(z.unknown()).min(1) }).parse(directory).features) {
        const result = station.safeParse(row);
        if (!result.success) continue;
        const { id, properties, geometry } = result.data;
        const labels = views[id];
        const match = /^(?:vt|kt|st)(\d+)_(.+)$/i.exec(properties.name);
        if (!labels || properties.id !== id || !match) continue;
        const [lon, lat] = geometry.coordinates;
        const road = 'Road ' + match[1];
        const name = match[2].replace(/_K$/, '').replaceAll('_', ' ').replace('Lentoasema', 'Airport');
        for (const preset of properties.presets) {
            const view = labels[preset.id.slice(-2)];
            if (!view || !preset.inCollection || !preset.id.startsWith(id)) continue;
            const imageUpdatedAt = times.get(preset.id);
            cameras.push({ id: preset.id, point: [lon, lat], road, name, view, source: drivingProviderSources.fintraffic,
                image: fintrafficImage(preset.id), imageUpdatedAt });
        }
    }
    if (!cameras.length) throw new Error('No reviewed Fintraffic cameras found');
    return cameras;
}
