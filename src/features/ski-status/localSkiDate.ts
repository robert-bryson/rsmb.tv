import { skiTimeZone } from '../../../shared/skiTimeZone';

const formatters = new Map<string, Intl.DateTimeFormat>();

export function localSkiDate(now: number, timeZone: string) {
    const zone = skiTimeZone(timeZone, now);
    let formatter = formatters.get(zone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
        formatters.set(zone, formatter);
    }
    const parts = formatter.formatToParts(now);
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export function tomorrowSkiDate(now: number, timeZone: string) {
    const date = new Date(`${localSkiDate(now, timeZone)}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}
