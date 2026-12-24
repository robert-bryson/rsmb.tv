export const scotlandImagePrefix = '/.cache/ski-driving/traffic-scotland/';
export const scotlandLens = /^([1-9]\d{0,3})-([1-9]\d{0,3})$/;

// These lenses returned the same "Currently Unavailable" graphic on 2026-12-23.
const offline = new Set([
    '2-17', '3-18', '13-32', '24-43', '25-44', '28-47', '54-100', '59-109', '59-110', '61-114',
    '61-115', '62-117', '78-146', '80-148', '130-209', '151-243', '154-247', '154-248', '155-249', '161-259',
    '190-297', '193-300', '231-344', '250-408', '279-449', '305-496', '307-498', '316-507', '325-516', '333-524',
    '351-542', '366-557', '368-559', '377-568', '381-572', '383-574', '386-577', '387-578', '388-579', '394-585',
    '401-592', '415-1082',
]);

export function scotlandImage(id: string, now: number) {
    if (scotlandLens.test(id) && !offline.has(id)) return scotlandImagePrefix + id + '?t=' + Math.floor(now / 300_000);
}
