import { skiAreaMapPoint, type SkiArea } from './catalog';

export const regionZoom = 7;
export const splitInterval = 0.4;

export interface SkiGroup {
    center: [number, number];
    areas: SkiArea[];
    appear: number;
    split: number;
}

// Build the hierarchy once per result set in world coordinates. Panning,
// resizing and clipping at a screen edge must never change membership.
export function groupSkiAreas(areas: readonly SkiArea[], selected?: SkiArea) {
    const groups: SkiGroup[] = [];
    const appear = new Map<string, number>();
    let nodes: SkiGroup[] = areas.filter(area => area !== selected).map(area => ({
        center: skiAreaMapPoint(area), areas: [area], appear: -2, split: Infinity,
    }));
    for (let level = regionZoom - 1; level >= -1 && nodes.length > 1; level--) {
        const scale = 512 * 2 ** level / 360;
        const radius = level < 4 ? 62 : 42;
        const buckets: { x: number; y: number; children: SkiGroup[] }[] = [];
        for (const node of nodes) {
            const [lon, lat] = node.center;
            const x = lon * scale, y = Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI * scale;
            let nearest;
            let distance = radius * radius;
            for (const bucket of buckets) {
                const d = (bucket.x - x) ** 2 + (bucket.y - y) ** 2;
                if (d < distance) {
                    nearest = bucket;
                    distance = d;
                }
            }
            if (nearest) nearest.children.push(node);
            else buckets.push({ x, y, children: [node] });
        }
        nodes = buckets.map(({ children }) => {
            if (children.length === 1) return children[0];
            const members = children.flatMap(child => child.areas);
            const center: [number, number] = [0, 0];
            for (const child of children) {
                child.appear = level + 1;
                if (child.areas.length === 1) appear.set(child.areas[0].id, child.appear);
                center[0] += child.center[0] * child.areas.length / members.length;
                center[1] += child.center[1] * child.areas.length / members.length;
            }
            const group = { center, areas: members, appear: -2, split: level + 1 };
            groups.push(group);
            return group;
        });
    }
    return { groups, appear };
}

export function groupWeight({ appear, split }: SkiGroup, zoom: number) {
    return Math.max(0, Math.min(1, (zoom - appear + splitInterval) / splitInterval, (split - zoom) / splitInterval));
}
