// Vite must watch these inputs. The browser must not download them as modules.
export const skiCatalogInputs = [
    /\/ski-status\/data\/areas\.json$/,
    /\/ski-status\/data\/locations\.json$/,
    /\/ski-status\/data\/passes-\d{4}-\d{2}\.json$/,
    /\/ski-status\/data\/resort-bases\.json$/,
    /\/ski-status\/data\/resort-lodges\.json$/,
];
