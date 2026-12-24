// Only count named member areas. Loveland and Brighton already have direct
// reports. Keep Park City's separate Vail snow and terrain channel intact.
export type Members = Record<string, readonly [id: string, name: string]>;
export const coloradoMembers: Members = {
    'arapahoe-basin': ['303001', 'Arapahoe Basin'], 'aspen-highlands': ['303004', 'Aspen Highlands'],
    'aspen-mountain': ['303003', 'Aspen Mountain'], buttermilk: ['303027', 'Buttermilk'],
    cooper: ['719003', 'Cooper'], 'copper-mountain': ['303009', 'Copper Mountain'],
    'eldora-mountain-resort': ['303011', 'Eldora'], 'granby-ranch': ['303018', 'Granby Ranch'],
    'howelsen-hill': ['303013', 'Howelsen Hill'], 'monarch-mountain': ['719002', 'Monarch'],
    'powderhorn-mountain-resort': ['303016', 'Powderhorn'], 'purgatory-resort': ['303017', 'Purgatory Resort'],
    snowmass: ['303020', 'Snowmass'], 'steamboat-ski-resort': ['303021', 'Steamboat'],
    'telluride-ski-resort': ['303022', 'Telluride'], 'winter-park-resort': ['303024', 'Winter Park'],
    'echo-mountain': ['720001', 'Echo Mountain'], 'sunlight-mountain-resort': ['303019', 'Sunlight Mountain Resort'],
};
export const utahMembers: Members = {
    alta: ['1072139158', 'Alta Ski Area'], 'beaver-mountain': ['1072140701', 'Beaver Mountain'],
    'brian-head-resort': ['1072141315', 'Brian Head Ski Resort'], 'deer-valley-resort': ['1072139403', 'Deer Valley Resort'],
    'powder-mountain': ['1072140050', 'Powder Mountain'], 'snowbasin-resort': ['1072140134', 'Snowbasin Resort'],
    snowbird: ['1072139134', 'Snowbird'], 'solitude-mountain-resort': ['1072139200', 'Solitude Mountain Resort'],
    'sundance-mountain-resort': ['1072139637', 'Sundance Mountain Resort'], 'cherry-peak': ['1072140845', 'Cherry Peak'],
    'eagle-point': ['1072139260', 'Eagle Point'],
};

export const vermontMembers = {
    'bolton-valley-resort': 'bolton-valley', 'burke-mountain-resort': 'burke-mountain-resort',
    killington: 'killington', 'mad-river-glen': 'mad-river-glen', 'magic-mountain-ski-area': 'magic-mountain',
    'middlebury-snowbowl': 'middlebury-snowbowl', 'mount-snow': 'mount-snow-resort',
    'okemo-mountain-resort': 'okemo', 'pico-mountain': 'pico-mountain', 'saskadena-six-ski-area': 'saskadena-six',
    'smugglers-notch-resort': 'smugglers-notch-resort', stowe: 'stowe-mountain-resort',
    'stratton-mountain-resort': 'stratton', 'sugarbush-resort': 'sugarbush',
} as const;
export const newHampshireMembers = {
    'attitash-mountain-resort': 'attitash-mountain-resort', 'bretton-woods': 'bretton-woods',
    'cannon-mountain': 'cannon-mountain', 'cranmore-mountain-resort': 'cranmore-mountain-resort',
    'crotched-mountain': 'crotched-mountain', 'dartmouth-skiway': 'dartmouth-skiway',
    'gunstock-mountain-resort': 'gunstock-mountain-resort', 'king-pine': 'king-pine',
    'mcintyre-ski-area': 'mcintyre-ski-area', 'mount-sunapee': 'mount-sunapee-resort', 'pats-peak': 'pats-peak',
    'ragged-mountain-resort': 'ragged-mountain-resort', 'tenney-mountain': 'tenney-mountain',
    'waterville-valley-resort': 'waterville-valley-resort', whaleback: 'whaleback-mountain', 'wildcat-mountain': 'wildcat-mountain',
} as const;
