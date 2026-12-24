export const bigWhiteGallery = 'https://www.bigwhite.com/mountain-conditions/webcams';
export const bigWhiteImages = 'https://www.bigwhite.com/sites/default/files/';

// The gallery page names are stable. Drupal assigns a different numbered
// filename to each new frame. These stems were checked against the images.
export const bigWhiteSites = new Map([
    ['village-centre', 'village'], ['bullet', 'bullet'], ['pow', 'powpow'], ['cliff', 'cliff'],
    ['snow-ghost-2', 'snowghost'], ['black-forest', 'blackforest'], ['easy-street-3', 'hwy33'],
    ['telus-park-2', 'teluspark'], ['gem-lake-top', 'gemlake'], ['westridge', 'westridge'],
    ['happy-valley-2', 'happyvalley'], ['tube-park-0', 'tubepark'],
]);

export function bigWhiteStem(page: string) {
    if (page.startsWith(bigWhiteGallery + '/')) return bigWhiteSites.get(page.slice(bigWhiteGallery.length + 1));
}
