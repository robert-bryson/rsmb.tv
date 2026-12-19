import type { RasterSourceSpecification } from '../../maps/maplibre';
import type { SkiArea } from './catalog';

export const naipEndpoint = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage';
export const usgsTiles = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/';
const naipBounds: [number, number, number, number] = [-125, 24, -66, 50];
// The National Map's pre-rendered overview stays underneath the detailed
// NAIP exports. Reserve on-demand rendering for close looks at a slope.
export const naipImagery: RasterSourceSpecification = {
    type: 'raster', tileSize: 256, maxzoom: 16, bounds: naipBounds,
    tiles: [`${usgsTiles}{z}/{y}/{x}`],
    attribution: '<a href="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer">USDA NAIP · USGS The National Map</a>',
};
export const naipDetail: RasterSourceSpecification = {
    type: 'raster', tileSize: 512, minzoom: 14, maxzoom: 16, bounds: naipBounds,
    tiles: [`${naipEndpoint}?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpgpng&f=image`],
};

export function hasNaip(area: SkiArea) {
    const [lon, lat] = area.location.coordinates;
    return area.country === 'US' && lon >= naipBounds[0] && lon <= naipBounds[2] && lat >= naipBounds[1] && lat <= naipBounds[3];
}
