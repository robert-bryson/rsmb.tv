/** Personal camera previews are restricted to the two supported loopback hosts. */
export function isLocalCameraHost() {
    const host = globalThis.location?.hostname;
    return host === 'localhost' || host === '127.0.0.1';
}
