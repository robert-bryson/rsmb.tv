export const sunPeaksGallery = 'https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/rustys-snow-cam';
export const sunPeaksIndex = 'https://www.sunpeaksresort.com/webcams/rustysnowcam/frames';
export const sunPeaksFrame = /^\d{4}-\d{2}-\d{2}\/\d{6}$/;

const images = 'https://www.sunpeaksresort.com/sites/default/files/styles/';
const archive = '/public/spr_website_data/webcams/archive/rustysnowcam/';
export const sunPeaksImages = [images + '960' + archive, images + '1920' + archive];

export function sunPeaksImage(frame: string, expanded: boolean) {
    if (sunPeaksFrame.test(frame)) return sunPeaksImages[expanded ? 1 : 0] + frame + '.jpg';
}
