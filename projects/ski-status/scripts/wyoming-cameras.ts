import { isWyomingImageUrl, wyomingStationPage, type DrivingCamera, type DrivingPoint } from '../../../shared/skiDriving.ts';
import { cameraDirection } from './driving-parsers.ts';

// Approximate road positions by interpolating the published mileposts on
// WYDOT's measured highway centerlines (2026-12-18, see batch 144).
// https://www.wyoroad.info/Highway/webcameras/all?route=NonInterstateCameras
// https://www.wyoroad.info/Highway/webcameras/all?route=I80Cameras
// https://services3.arcgis.com/HVjI8GKrRtjcQ4Ry/ArcGIS/rest/services/WyDOT_Highways_OpenData/FeatureServer/0
const stations: Record<string, { road: string; mile: number; point: DrivingPoint }> = {
    I80EvanstonPOE: { road: 'I 80', mile: 0.06, point: [-111.04569, 41.24724] },
    I80Evanston: { road: 'I 80', mile: 4.2, point: [-110.97284, 41.25918] },
    I80BearRiverDr: { road: 'I 80', mile: 6.94, point: [-110.9256, 41.26689] },
    I80FirstDivide: { road: 'I 80', mile: 13.6, point: [-110.80507, 41.27371] },
    I80US189Interchange: { road: 'I 80', mile: 18, point: [-110.73646, 41.30888] },
    I80Arlington: { road: 'I 80', mile: 271.8, point: [-106.21489, 41.59761] },
    I80ArlingtonEast: { road: 'I 80', mile: 273.85, point: [-106.17919, 41.58746] },
    I80CooperCove: { road: 'I 80', mile: 279.36, point: [-106.0893, 41.54854] },
    I80CooperCoveEast: { road: 'I 80', mile: 280.36, point: [-106.0776, 41.53705] },
    I80StroussHill: { road: 'I 80', mile: 283.75, point: [-106.04602, 41.49622] },
    I80QuealyDome: { road: 'I 80', mile: 289.5, point: [-105.96134, 41.44363] },
    I80HerrickLn: { road: 'I 80', mile: 297.66, point: [-105.82438, 41.39503] },
    I80LaramieWest: { road: 'I 80', mile: 311.1, point: [-105.61518, 41.31856] },
    I80Laramie: { road: 'I 80', mile: 317.2, point: [-105.52201, 41.28598] },
    I80TelephoneCanyon: { road: 'I 80', mile: 320.2, point: [-105.47572, 41.2665] },
    I80Summit: { road: 'I 80', mile: 323, point: [-105.43839, 41.24066] },
    I80SummitEast: { road: 'I 80', mile: 325.8, point: [-105.43572, 41.20199] },
    I80SummitTavern: { road: 'I 80', mile: 326.9, point: [-105.42383, 41.18882] },
    I80VedauwooWest: { road: 'I 80', mile: 329.6, point: [-105.39955, 41.15494] },
    I80Vedauwoo: { road: 'I 80', mile: 330.7, point: [-105.38199, 41.14625] },
    I80LoneTree: { road: 'I 80', mile: 333.32, point: [-105.33869, 41.1281] },
    I80Buford: { road: 'I 80', mile: 335.3, point: [-105.30152, 41.1244] },
    I80BufordEast: { road: 'I 80', mile: 336.1, point: [-105.28706, 41.12056] },
    I80Remount: { road: 'I 80', mile: 340.5, point: [-105.20983, 41.09826] },
    I80Harriman: { road: 'I 80', mile: 343.24, point: [-105.15889, 41.09878] },
    I80HarrimanEast: { road: 'I 80', mile: 343.8, point: [-105.14834, 41.09973] },
    I80Warren: { road: 'I 80', mile: 345, point: [-105.12552, 41.09865] },
    US14BurgessJct: { road: 'US 14', mile: 47.75, point: [-107.51809, 44.77012] },
    US14Dayton: { road: 'US 14', mile: 82.59, point: [-107.2713, 44.86727] },
    US14GranitePass: { road: 'US 14', mile: 38.95, point: [-107.49682, 44.65267] },
    US16PowderRiverPass: { road: 'US 16', mile: 55.6, point: [-107.08442, 44.15223] },
    US191DanielJct: { road: 'US 191', mile: 110.47, point: [-110.06953, 42.89043] },
    US191HobackRim: { road: 'US 191', mile: 129.1, point: [-110.19171, 43.13037] },
    US191Pinedale: { road: 'US 191', mile: 105.5, point: [-109.97374, 42.88067] },
    US191SandDraw: { road: 'US 191', mile: 76.75, point: [-109.63772, 42.6045] },
    US191WarrenBridge: { road: 'US 191', mile: 119.9, point: [-110.11506, 43.01576] },
    US26287BlackrockRS: { road: 'US 26', mile: 8.1, point: [-110.3545, 43.82474] },
    US26287Dubois: { road: 'US 26', mile: 53.25, point: [-109.66945, 43.54865] },
    US26287WindRiverLake: { road: 'US 26', mile: 26.05, point: [-110.05976, 43.74781] },
    US2689HobackJct: { road: 'US 89', mile: 141.3, point: [-110.73018, 43.32349] },
    US89AlpineJct: { road: 'US 89', mile: 118.3, point: [-111.01848, 43.172] },
    US89SaltPass: { road: 'US 89', mile: 69, point: [-110.9084, 42.50587] },
    US89Thayne: { road: 'US 89', mile: 99, point: [-110.99741, 42.907] },
    US89WYO22Jct: { road: 'US 89', mile: 153.045, point: [-110.78861, 43.47349] },
    WYO130CountyRoad406: { road: 'WY 130', mile: 8.3, point: [-105.77733, 41.31489] },
    WYO130GreenrockTH: { road: 'WY 130', mile: 33.9, point: [-106.21657, 41.34882] },
    WYO22IDStateLine: { road: 'WY 22', mile: 17.3, point: [-111.0424, 43.54189] },
    WYO22TetonPass: { road: 'WY 22', mile: 11.2, point: [-110.9562, 43.49872] },
    WYO22Wilson: { road: 'WY 22', mile: 6.9, point: [-110.89965, 43.49977] },
    WYO22WYO390Jct: { road: 'WY 22', mile: 4.055, point: [-110.84585, 43.49979] },
    WYO251CasperMtnRd: { road: 'WY 251', mile: 5.25, point: [-106.32852, 42.77548] },
    WYO258OuterDrive: { road: 'WY 258', mile: 13.77, point: [-106.30821, 42.80626] },
};

export function wyomingCameras(site: string, html: string): DrivingCamera[] {
    const station = stations[site];
    const mile = /class="title popUp-title">[^<]+ - mm (\d+(?:\.\d+)?)</.exec(html)?.[1];
    // The gallery rounds some junction mileposts to hundredths.
    if (!Object.hasOwn(stations, site) || !mile || Math.abs(Number(mile) - station.mile) > 0.006) return [];
    const source = wyomingStationPage + site;
    const entries: DrivingCamera[] = [];
    const lens = /<div class="title popUp">([^<]+)<\/div>\s*<img src="(\/web-cam\/cache\?ref=[^"]+)"/g;
    for (const [, title, path] of html.matchAll(lens)) {
        const [name, label] = title.replaceAll('&#x2F;', '/').split(' - ');
        if (!label || label === 'Cabinet') continue;
        // WYDOT serves an outage notice as a successful JPEG for this lens.
        if (site === 'I80Arlington' && label === 'Road Surface') continue;
        const image = 'https://www.wyoroad.info' + path.replaceAll('&#x3D;', '=');
        if (!isWyomingImageUrl(image)) continue;
        // A carriageway (e.g. Northbound Broadway) isn't a lens heading.
        const heading = /^(?:WYO 22 )?((?:North|South)(?:east|west)?|East|West)$/.exec(label)?.[1];
        const view = cameraDirection(label === 'Canyon (East)' ? 'East' : heading) ?? label;
        const road = label === 'WYO 390' ? 'WY 390' : label.startsWith('WYO 22 ') ? 'WY 22' : station.road;
        const id = site + '-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
        entries.push({ id, road, point: station.point, name, view, source, image });
    }
    return entries;
}

export async function collectWyomingCameras(read: (url: string) => Promise<string>) {
    const sites = Object.keys(stations);
    const entries: DrivingCamera[] = [];
    // Limit parallel requests to the individual station pages. A missing
    // station should not take the other corridors offline.
    for (let i = 0; i < sites.length; i += 4) {
        const group = await Promise.allSettled(sites.slice(i, i + 4).map(async site =>
            wyomingCameras(site, await read(wyomingStationPage + site))));
        for (const result of group) if (result.status === 'fulfilled') entries.push(...result.value);
    }
    if (!entries.length) throw Error('No WYDOT camera views found');
    return entries;
}
