export const rusutsuGallery = 'https://rusutsu.com/en/live-mountain-cams/';
export const rusutsuImages = 'https://powdercam.net/app/show.php';
export const rusutsuFrame = /^[a-zA-Z0-9]{16}&\d{11,12}$/;

// Powdercam reuses the same three IDs with different labels in summer.
export const rusutsuLenses = new Map([
    ['00000000ba88488c', 'West Mt.'],
    ['00000000996399a2', 'East Mt.'],
    ['00000000edd3eefd', 'Mt. Isola'],
]);
const prefix = rusutsuImages + '?serial_number=';

export function rusutsuLens(url: string) {
    const id = url.startsWith(prefix) && url.slice(prefix.length);
    if (id && rusutsuLenses.has(id)) return id;
}

export function rusutsuImage(url: string, frame?: string) {
    if (rusutsuLens(url) && frame && rusutsuFrame.test(frame)) return url + '&force=' + frame;
}
