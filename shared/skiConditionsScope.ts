// The site's terms limit downloads to personal use. Keep the official link and independent forecasts.
// https://www.redlodgemountain.com/terms-conditions/
export function isLinkOnlyReport({ areaId }: { areaId: string }) {
    return areaId === 'red-lodge-mountain';
}

// Preserve the v1 wire format. This location label also travels with exported forecasts.
export const mappedForecastLocation = 'Mapped ski area estimate';

export function forecastLevel(forecast?: { location: string }) {
    return forecast?.location.startsWith(mappedForecastLocation) ? 'Area' : 'Base';
}
