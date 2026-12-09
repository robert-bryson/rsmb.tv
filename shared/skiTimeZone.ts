export function skiTimeZone(timeZone: string, instant: number) {
    // Keep the B.C. clock consistent on systems with older time-zone data.
    return timeZone === 'America/Vancouver' && instant >= Date.UTC(2026, 10, 1, 9) ? 'Etc/GMT+7' : timeZone;
}
