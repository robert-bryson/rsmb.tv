// The Skaping player names are stable. Its image folders differ in spelling
// and case, and every capture gets a new dated filename.
const viewer = 'https://www.skaping.com/';
export const skapingImages = 'https://skaping.s3.gra.io.cloud.ovh.net/';
export const skapingFrame = /^\d{4}\/\d{2}\/\d{2}\/\d{2}-\d{2}$/;
// Preserve the original Bromont manifest keys. New sites have distinct
// prefixes even when several galleries use the same viewer name.
const views: [id: string, path: string, folder: string, panorama?: boolean][] = [
    ['panoramique-sommet', 'bromont/panoramique-sommet', 'bromont-sommet', true],
    ['village', 'bromont/village', 'bromont/haut-montagne'],
    ['rm-4', 'bromont/rm-4', 'bromont/rm4'],
    ['rm-5', 'bromont/rm-5', 'Bromont/RM5'],
    ['rm-6', 'bromont/rm-6', 'bromont/rm-6'],
    ['rm-2', 'bromont/rm-2', 'bromont/rm-2'],
    ['edouard-base', 'mont-edouard/base', 'mont-edouard/snap'],
    ['rigaud-base', 'mont-rigaud/base-montagne', 'mont-rigaud/base-montagne', true],
    ['rigaud-summit', 'mont-rigaud/sommet-montagne', 'mont-rigaud/sommet-montagne'],
    ['blanc-base', 'ski-mont-blanc/base', 'ski-mont-blanc/base', true],
    ['blanc-summit', 'ski-mont-blanc/sommet', 'ski-mont-blanc/sommet/panoramique', true],
    ['blanc-faustin', 'ski-mont-blanc/zone-ete', 'ski-mont-blanc/zone-ete', true],
];
const folders = new Map(views.map(([id, , folder]) => [id, folder]));
const players = new Map(views.map(([id, path]) => [viewer + path, id]));
export const skapingPanoramas = views.filter(view => view[3]).map(([, path]) => viewer + path);
export const skapingPhotos = views.filter(view => !view[3]).map(([, path]) => viewer + path);
// Each multi-camera player publishes the entire gallery's Explore menu.
export const skapingGalleries = ['bromont/panoramique-sommet', 'mont-edouard/base', 'mont-rigaud/base-montagne', 'ski-mont-blanc/base']
    .map(path => viewer + path);

export function skapingId(url: string) {
    return players.get(url);
}

export function skapingImage(id: string, frame: string, size: 'mini' | 'large') {
    const folder = folders.get(id);
    if (folder && skapingFrame.test(frame)) return skapingImages + folder + '/' + frame.slice(0, 11) + size + '/' + frame.slice(11) + '.jpg';
}
