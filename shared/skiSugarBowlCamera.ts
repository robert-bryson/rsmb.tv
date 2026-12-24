// Mt. Disney East Face has a new filename for every capture. Only publish
// the capture token, never an arbitrary image URL from gallery markup.
export const sugarBowlGallery = 'https://www.sugarbowl.com/webcams';
export const sugarBowlImages = 'https://sugar3.sugarbowl.com/graphics/webcams/nobhill/';
export const sugarBowlFrame = /^\d{2}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{2}_\d{5}$/;

export function sugarBowlImage(frame: string) {
    if (sugarBowlFrame.test(frame)) return sugarBowlImages + 'XMasTreeTop' + frame + '.jpg';
}

export function sugarBowlCapture(html: string) {
    for (const match of html.matchAll(/<img\b[^>]*\ssrc="([^"]*XMasTreeTop([\d_-]+)\.jpg)\s*"/gi)) {
        if (sugarBowlImage(match[2]) === match[1]) return match[2];
    }
}
