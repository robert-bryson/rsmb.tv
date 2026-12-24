import { parseArgs } from 'node:util';
import { cameraListOrigins, drivingDirectory, drivingPrefix, type CameraListProvider } from '../../../shared/skiDriving.ts';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { alaskaCameras, collectCameraList, montanaCameras } from './driving-camera-lists.ts';
import { collectWyomingCameras } from './wyoming-cameras.ts';
import { collectNewMexicoCameras } from './new-mexico-cameras.ts';
import { northDakotaCameras, northDakotaDirectory } from './north-dakota-cameras.ts';
import { scotlandCameras, scotlandDirectory, snowgateCameras } from './scotland-cameras.ts';
import { tirolCameras, tirolDirectory } from './tirol-cameras.ts';
import { collectKentuckyCameras } from './kentucky-cameras.ts';
import { fintrafficCameras } from './finland-cameras.ts';
import { roadMapProviders, roadMapQuery, roadMapCameras, virginiaCameras, virginiaDirectory } from './road-map-cameras.ts';
import { collectMichiganCameras } from './michigan-cameras.ts';
import { sugarBowlCapture, sugarBowlGallery } from '../../../shared/skiSugarBowlCamera.ts';
import { sunPeaksIndex } from '../../../shared/skiSunPeaksCamera.ts';
import { rusutsuGallery } from '../../../shared/skiRusutsuCamera.ts';
import { bigWhiteGallery } from '../../../shared/skiBigWhiteCameras.ts';
import { skapingGalleries } from '../../../shared/skiSkapingCameras.ts';
import { readResponseBytes } from '../../../shared/readResponseBytes.ts';
import { decodeConditionsJson, decodeConditionsText } from '../../../src/features/ski-status/conditions-response.ts';
import { withConditionsStore } from './conditions-store.ts';
import { publishDriving, type DrivingCollectors } from './driving-publication.ts';
import { rusutsuFrames, bigWhiteFrames, skapingFrames, caltransCameras, caltransChains, caltransClosures, cotripCameras, driveBcCameras, driveBcEvents, tripCheckCameras, udotCameras, udotEvents,
    mobilitatCameras, publicMapCameras, southDakotaCameras, sunPeaksCapture, wsdotAlerts, wsdotCameras, wsdotPasses } from './driving-parsers.ts';

const inboundLimit = 5 * 1024 * 1024;
export function createDrivingCollectors(fetcher: typeof fetch, key?: string): DrivingCollectors {
    async function read(url: string | URL, accept: string, headers?: Record<string, string>, body?: string) {
        const response = await fetcher(url, { signal: AbortSignal.timeout(15_000), redirect: 'error', headers: { accept, ...headers },
            ...(body ? { method: 'POST', body } : {}) });
        return readResponseBytes(response, inboundLimit, 'Road agency feed');
    }
    const json = async (url: string | URL) => decodeConditionsJson(await read(url, 'application/json'));
    const wsdot = async (feed: string) => decodeConditionsText(await read(
        `https://www.wsdot.wa.gov/traffic/api/${feed}/kml.aspx`, 'application/vnd.google-earth.kml+xml'));

    const collectors: DrivingCollectors = {
        sugarBowlFrame: async () => sugarBowlCapture(decodeConditionsText(await read(sugarBowlGallery, 'text/html'))),
        sunPeaksFrame: async () => sunPeaksCapture(await json(sunPeaksIndex)),
        rusutsuFrames: async () => rusutsuFrames(decodeConditionsText(await read(rusutsuGallery, 'text/html'))),
        bigWhiteFrames: async () => bigWhiteFrames(decodeConditionsText(await read(bigWhiteGallery, 'text/html'))),
        bromontFrames: async () => {
            const galleries = await Promise.allSettled(skapingGalleries.map(async url =>
                skapingFrames(url, decodeConditionsText(await read(url, 'text/html')))));
            const frames: Record<string, string> = {};
            for (const result of galleries) if (result.status === 'fulfilled') Object.assign(frames, result.value);
            if (Object.keys(frames).length) return frames;
        },
        alaska: { cameras: async () => alaskaCameras(await json('https://roadweather.alaska.gov/api/gis')) },
        sd511: { cameras: async () => southDakotaCameras(await json('https://sd.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson')) },
        wydot: { cameras: () => collectWyomingCameras(async url => decodeConditionsText(await read(url, 'text/html'))) },
        nddot: { cameras: async () => northDakotaCameras(await json(northDakotaDirectory)) },
        goky: { cameras: () => collectKentuckyCameras(json) },
        trafficScotland: { cameras: async () => scotlandCameras(await json(scotlandDirectory)) },
        snowgate: { cameras: async () => snowgateCameras },
        tirol: { cameras: async () => tirolCameras(await json(tirolDirectory)) },
        nmroads: { cameras: () => collectNewMexicoCameras(json) },
        midrive: { cameras: () => collectMichiganCameras(json) },
        vdot: { cameras: async () => virginiaCameras(await json(virginiaDirectory)) },
        mobilitat: { cameras: async () => mobilitatCameras(await json('https://app.mobilitat.ad/api/v1/cameras')) },
        fintraffic: {
            async cameras() {
                const stations = 'https://tie.digitraffic.fi/api/weathercam/v1/stations';
                const headers = { 'Digitraffic-User': 'rsmb/ski-status 1.0' };
                const [directory, data] = await Promise.all([stations, stations + '/data'].map(url =>
                    read(url, 'application/json', headers).then(bytes => decodeConditionsJson(bytes))));
                return fintrafficCameras(directory, data);
            },
        },
        '511ny': { cameras: async () => publicMapCameras('511ny', await json('https://api-511x-nysdot.carsprogram.org/cameras/map-features')) },
        '511mn': { cameras: async () => publicMapCameras('511mn', await json('https://api-511x-mn.carsprogram.org/cameras/map-features')) },
        mdt: {
            async cameras() {
                const [map, gallery] = await Promise.all([
                    read('https://www.mdt.mt.gov/travinfo/weather/rwis.xml', 'text/xml'),
                    read(drivingProviderSources.mdt, 'text/html'),
                ]);
                return montanaCameras(decodeConditionsText(map), decodeConditionsText(gallery));
            },
        },
        cotrip: {
            cameras: async () => cotripCameras(await json('https://api-511x-co.carsprogram.org/cameras/map-features')),
        },
        tripcheck: {
            cameras: async () => tripCheckCameras(decodeConditionsJson(await read(
                'https://www.tripcheck.com/Scripts/map/data/cctvinventory.js', 'application/javascript'))),
        },
        wsdot: {
            async reports() {
                const [alerts, passes] = await Promise.all([wsdot('HighwayAlerts'), wsdot('MountainPassConditions')]);
                return [...wsdotAlerts(alerts), ...wsdotPasses(passes)];
            },
            async cameras() {
                const [locations, directions] = await Promise.all([
                    wsdot('HighwayCameras'),
                    json('https://wsdot.com/Travel/Real-time/Service/api/Camera').catch(() => undefined),
                ]);
                return wsdotCameras(locations, directions);
            },
        },
        drivebc: {
            reports: async () => driveBcEvents(await json('https://api.open511.gov.bc.ca/events?road_name=Highway%2099&status=ACTIVE&limit=500')),
            cameras: async () => driveBcCameras(await json('https://www.drivebc.ca/api/webcams/')),
        },
        caltrans: {
            async reports() {
                const [chains, closures] = await Promise.all([
                    json('https://cwwp2.dot.ca.gov/data/d3/cc/ccStatusD03.json'),
                    json('https://cwwp2.dot.ca.gov/data/d3/lcs/lcsStatusD03.json'),
                ]);
                return [...caltransChains(chains), ...caltransClosures(closures)];
            },
            async cameras() {
                // Keep the original Tahoe inventory as the baseline. Additional districts
                // publish independently and may be unavailable during maintenance.
                const districts = [3, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12];
                const results = await Promise.allSettled(districts.map(async district => {
                    const file = 'cctvStatusD' + String(district).padStart(2, '0') + '.json';
                    return caltransCameras(await json(`https://cwwp2.dot.ca.gov/data/d${district}/cctv/${file}`), district);
                }));
                return results.flatMap((result, index) => {
                    if (result.status === 'fulfilled') return result.value;
                    if (districts[index] === 3) throw result.reason;
                    console.warn(`Caltrans district ${districts[index]} cameras unavailable`);
                    return [];
                });
            },
        },
    };

    for (const provider of Object.keys(cameraListOrigins) as CameraListProvider[]) {
        collectors[provider] = { cameras: () => collectCameraList(provider, json) };
    }
    for (const provider of roadMapProviders) {
        collectors[provider] = { cameras: async () => {
            const bytes = await read(drivingProviderSources[provider] + 'api/graphql', 'application/json',
                { 'content-type': 'application/json' }, roadMapQuery(provider));
            return roadMapCameras(provider, decodeConditionsJson(bytes));
        } };
    }
    const udotKey = key?.trim();
    if (udotKey) {
        const utah = (feed: 'event' | 'cameras') => {
            const url = new URL(`https://www.udottraffic.utah.gov/api/v2/get/${feed}`);
            url.searchParams.set('key', udotKey);
            return json(url);
        };
        collectors.udot = {
            reports: async () => udotEvents(await utah('event')),
            cameras: async () => udotCameras(await utah('cameras')),
        };
    }
    return collectors;
}

if (import.meta.main) {
    const { values } = parseArgs({ options: {
        bucket: { type: 'string' }, directory: { type: 'string' }, 'refresh-cameras': { type: 'boolean' },
    } });
    const collectors = createDrivingCollectors(fetch, process.env.UDOT_API_KEY);
    const manifest = await withConditionsStore(values.directory ?? drivingDirectory, values.bucket,
        store => publishDriving(store, collectors, undefined, values['refresh-cameras']), undefined, drivingPrefix);
    const providers = Object.entries(manifest.providers);
    for (const [provider, feeds] of providers) {
        console.log(`${provider} reports=${feeds.reports.status} cameras=${feeds.cameras.status}`);
    }
    if (!providers.some(([, feeds]) => feeds.reports.status === 'available')) {
        console.error('No road agency reports updated. Published the latest feed status.');
        process.exitCode = 1;
    }
}
