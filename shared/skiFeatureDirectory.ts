const placeKinds = ['Lodges', 'Parking', 'Dining', 'Services', 'Access', 'Shelters', 'Lodging'] as const;
export const featureKinds = [...placeKinds, 'Lift', 'Run', 'Peak', 'Base', 'Camera', 'Mountain pass'] as const;
export type PlaceKind = typeof placeKinds[number];
export type FeatureKind = typeof featureKinds[number];

export interface FeatureLocation {
    segment?: number;
    place?: number;
    building?: number;
    camera?: number;
    point?: [number, number];
    listed?: true;
    approximate?: true;
    sector?: string;
    host?: string;
}

// One record per named feature per area, never one per line segment.
export type FeatureRow = [kind: FeatureKind, name: string, location?: FeatureLocation];
export type FeatureDirectory = Record<string, FeatureRow[]>;
