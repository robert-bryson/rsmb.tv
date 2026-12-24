// The Skaping player names are stable. Its image folders differ in spelling
// and case, and every capture gets a new dated filename.
const viewer = 'https://www.skaping.com/';
export const skapingImages = 'https://skaping.s3.gra.io.cloud.ovh.net/';
export const skapingFrame = /^\d{4}\/\d{2}\/\d{2}\/\d{2}-\d{2}$/;
// Preserve the original Bromont manifest keys. New sites have distinct
// prefixes even when several galleries use the same viewer name.
const views: [id: string, path: string, folder: string, panorama?: boolean][] = [
    ['avoriaz-fornet', 'avoriaz/fornet', 'avoriaz/fornet', true],
    ['avoriaz-pistes', 'avoriaz/pistes', 'AvoriazPistes'],
    ['pds-avoriaz-arare', 'portes-du-soleil/avoriaz/arare', 'avoriaz/CS3/arare', true],
    ['avoriaz-station', 'avoriaz/station', 'avoriaz/station', true],
    ['chatel-lac-de-vonnes', 'chatel/lac-de-vonnes', 'chatel/lac-de-vonnes'],
    ['pds-les-gets', 'portes-du-soleil/les-gets', 'portes-du-soleil/les-gets', true],
    ['montriond-ardent', 'montriond/ardent', 'MontriondTCArdent', true],
    ['morzine-chamossiere', 'morzine/chamossiere', 'morzine/chamossiere', true],
    ['morzine-pleney', 'morzine/pleney', 'morzine/pleney', true],
    ['pds-morzine', 'portes-du-soleil/morzine', 'PortesDuSoleil/Mozine', true],
    ['rocdenfer', 'rocdenfer', 'rocdenfer/panorama', true],
    ['pds-chatel-torgon-plan-de-croix', 'portes-du-soleil/chatel/torgon/plan-de-croix', 'portes-du-soleil/chatel/1/panoramique', true],
    ['chatel-pierre-longue', 'chatel/pierre-longue', 'chatel/pierre-longue', true],
    ['montriond-lac', 'montriond/lac', 'montriond/lac', true],
    ['montriond-village-des-lindarets', 'montriond/village-des-lindarets', 'montriond/village-des-lindarets', true],
    ['menuires-bruyeres', 'les-menuires/bruyeres/photo', 'les-menuires/bruyeres/photo'],
    ['menuires-video', 'les-menuires/bruyeres/video', 'les-menuires/bruyeres/video'],
    ['menuires-clocher', 'les-menuires/clocher', 'les-menuires/clocher', true],
    ['menuires-depart-masse', 'les-menuires/depart-masse', 'les-menuires/depart-masse'],
    ['menuires-depart-croisette', 'les-menuires/depart-croisette', 'les-menuires/depart-croisette'],
    ['menuires-jardin', 'les-menuires/jardin-enfant', 'les-menuires/jardin-enfant'],
    ['menuires-croisette', 'lesmenuires/croisette', 'menuires_croisette', true],
    ['menuires-masse', 'les-menuires/la-masse', 'menuires/la-masse/2', true],
    ['menuires-lac-du-lou', 'les-menuires/lac-du-lou', 'les-menuires/lac-du-lou'],
    ['menuires-enverses', 'les-menuires/les-enverses', 'menuires/les-enverses', true],
    ['menuires-saint-martin', 'saintmartindebelleville/village', 'Les_Menuires_Saint_Martin', true],
    ['chamonix-lognan', 'chamonix/plateau-de-lognan', 'chamonix/plateau-de-lognan', true],
    ['chamonix-argentiere', 'chamonix/argentiere', 'chamonix-nordique/argentiere'],
    ['houches-prarion', 'les-houches/prarion', 'les-houches/prarion', true],
    ['chamonix-houches', 'chamonix/les-houches', 'chamonix/les-houches', true],
    ['chamonix-plan-praz', 'chamonix/plan-praz', 'chamonix/plan-praz', true],
    ['chamonix-brevent', 'chamonix/brevent', 'chamonix/brevent', true],
    ['chamonix-flegere-base', 'chamonix-flegere-G1', 'chamonix-flegere-G1', true],
    ['chamonix-flegere', 'chamonix/flegere', 'chamonix/flegere', true],
    ['chamonix-charamillon', 'chamonix/balme/charamillon', 'chamonix/balme/charamillon', true],
    ['chamonix-tete-de-balme', 'chamonix/tete-de-balme', 'chamonix/tete-de-balme', true],
    ['chamonix-vallorcine', 'chamonix/vallorcine', 'chamonix-nordique/vallorcine/panoramique', true],
    ['crans-montana-la-tsa', 'crans-montana/la-tsa', 'crans-montana/la-tsa', true],
    ['crans-montana-les-violettes', 'crans-montana/les-violettes', 'crans-montana/les-violettes', true],
    ['crans-montana-plaine-morte', 'crans-montana/plaine-morte', 'crans-montana/plaine-morte', true],
    ['laux-pipay-grand-cerf', 'les7laux/pipay/grand-cerf', 'les-7-laux/pipay/grand-cerf', true],
    ['laux-pleynet-oursiere', 'les7laux/pleynet/oursiere', 'oursiere/panoramique', true],
    ['laux-prapoutel-sommetdesbouquetins', 'les7laux/prapoutel/sommetdesbouquetins', 'sept-laux/prapoutel/bouquetin', true],
    ['megeve-alpette', 'megeve/alpette', 'megeve/alpette/panoramique', true],
    ['megeve-cote-2000', 'megeve/cote-2000', 'megeve/cote-2000', true],
    ['megeve-fontaine', 'megeve/fontaine', 'megeve/fontaine', true],
    ['jaillet-sommet', 'jaillet/sommet', 'les-portes-du-mont-blanc/jaillet/sommet', true],
    ['megeve-la-livraz', 'megeve/la-livraz', 'ot-megeve/la-livraz', true],
    ['megeve-mont-d-arbois', 'megeve/mont-d-arbois', 'megeve/mont-d-arbois/panoramique', true],
    ['megeve-lac-d-arbois', 'megeve/lac-d-arbois', 'megeve/lac-d-arbois', true],
    ['megeve-rochebrune', 'megeve/rochebrune', 'megeve/rochebrune/panoramique-360', true],
    ['megeve-rochebrune-panoramique', 'megeve/rochebrune/panoramique', 'megeve/rochebrune', true],
    ['megeve-village', 'megeve/village', 'ot-megeve/village', true],
    ['combloux-sommet', 'combloux/sommet', 'combloux/sommet', true],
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
    ['norquay', 'banff/mount-norquay', 'banff/mount-norquay', true],
    ['grouse-peak', 'grouse-mountain/peak-cam', 'grouse-mountain/peak-cam', true],
    ['cypress-sky', 'cypress-mountain/mount-strachan', 'bc-canada', true],
    ['val-irene', 'tourisme-gaspesie/parc-regional-val-irene', 'tourisme-gaspesie/val-d-irene'],
    ['bruno-summit', 'ski-saint-bruno/sommet', 'ski-saint-bruno/sommet', true],
    ['bruno-snow', 'ski-saint-bruno/snogo', 'ski-saint-bruno/skigo-snogo'],
    ['bruno-forest', 'ski-saint-bruno/foret-enchantee', 'ski-saint-bruno/foret-enchantee', true],
    ['bruno-chalet', 'ski-saint-bruno/chalet-base', 'ski-saint-bruno/chalet-base', true],
];
const folders = new Map(views.map(([id, , folder]) => [id, folder]));
const players = new Map(views.map(([id, path]) => [viewer + path, id]));
export const skapingPanoramas = views.filter(view => view[3]).map(([, path]) => viewer + path);
export const skapingPhotos = views.filter(view => !view[3]).map(([, path]) => viewer + path);
// Each multi-camera player publishes the entire gallery's Explore menu.
export const skapingGalleries = ['bromont/panoramique-sommet', 'mont-edouard/base', 'mont-rigaud/base-montagne', 'ski-mont-blanc/base',
    'banff/mount-norquay', 'cypress-mountain/mount-strachan', 'tourisme-gaspesie/parc-regional-val-irene', 'ski-saint-bruno/chalet-base', 'grouse-mountain/peak-cam',
    'les7laux/pipay/grand-cerf', 'megeve/village', 'jaillet/sommet', 'combloux/sommet',
    'chamonix/plan-praz', 'crans-montana/les-violettes', 'les-menuires/clocher',
    'avoriaz/fornet', 'chatel/lac-de-vonnes', 'montriond/ardent', 'morzine/chamossiere',
    'portes-du-soleil/les-gets', 'rocdenfer']
    .map(path => viewer + path);

export function skapingId(url: string) {
    return players.get(url);
}

// These fixed views and the video poster have a single size.
const singleSize = new Set(['menuires-video', 'menuires-depart-masse', 'menuires-depart-croisette', 'menuires-jardin']);

export function skapingImage(id: string, frame: string, size: 'mini' | 'large') {
    const folder = folders.get(id);
    if (!folder || !skapingFrame.test(frame)) return;
    const file = singleSize.has(id) ? frame : frame.slice(0, 11) + size + '/' + frame.slice(11);
    return skapingImages + folder + '/' + file + '.jpg';
}
