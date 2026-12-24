// Land Tirol's map includes both regional highway images and ASFINAG motorway
// images. Only the two published image formats may load from the inventory.
export function isTirolImage(url: string) {
    return /^https:\/\/webcams\.tirol\.gv\.at\/{1,2}(?:ftp)?(?:[bl]\d{1,3}|fernpass)\/aktuell\/[a-z0-9_-]+\.jpg$/.test(url)
        || /^https:\/\/webcams2\.asfinag\.at\/webcamviewer\/CamPicServlet\?user=webcamstartseite&wcsid=[AS]\d{3}_\d{3},\d{3}_[0-9Q]_\d{8}$/.test(url);
}
