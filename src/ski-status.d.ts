declare module 'virtual:ski-place-files' {
    const files: Readonly<Record<string, string | undefined>>;
    export default files;
}

declare module 'virtual:ski-feature-directory' {
    const directory: string | import('../shared/skiFeatureDirectory').FeatureDirectory;
    export default directory;
}

declare module 'virtual:ski-mountain-base' {
    const base: string;
    export default base;
}

declare module 'virtual:ski-visitor-data' {
    import type { ResortAccess } from '../shared/skiResortAccess';
    const records: [string, ResortAccess][];
    export default records;
}

declare module 'virtual:ski-driving-data' {
    const catalog: import('../shared/skiDrivingCatalog').DrivingCatalog;
    export default catalog;
}
