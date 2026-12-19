import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { mapObstacles, previewPosition, type MapPreview } from './mapPreview';

const obstacles = mapObstacles + ', .ski-map-search-tools > *, .ski-mountain-labels rect, .ski-camera-pin, .ski-place-pin, '
    + '.ski-feature-floating, .ski-driving-map-card, .ski-area-group:not([inert]), .ski-map :focus-visible:not(canvas)';

export function SkiMapPreview({ preview, children }: { preview: MapPreview; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const element = ref.current;
        const root = element?.closest<HTMLElement>('.ski-map');
        if (!root || !element) return;
        const gap = preview.trigger || preview.kind === 'road' ? 26 : preview.kind === 'area' ? 22 : 12;
        const media = preview.kind === 'camera' || preview.kind === 'road';
        const position = () => {
            const frame = root.getBoundingClientRect();
            const blocked = Array.from(root.querySelectorAll(obstacles)).filter(node => !element.contains(node))
                .map(node => node.getBoundingClientRect()).filter(box => box.width && box.height)
                .map(box => ({ left: box.left - frame.left, top: box.top - frame.top,
                    right: box.right - frame.left, bottom: box.bottom - frame.top }));
            const fit = () => previewPosition(preview.anchor, frame.width, frame.height, element.offsetWidth, element.offsetHeight, blocked, gap, media);
            let box = fit();
            if (!box && !element.hasAttribute('data-compact')) {
                element.setAttribute('data-compact', '');
                box = fit();
            }
            element.style.visibility = box ? 'visible' : 'hidden';
            if (box) {
                element.style.left = box.left + 'px';
                element.style.top = box.top + 'px';
            }
        };
        position();
        const resize = new ResizeObserver(position);
        resize.observe(element);
        for (const obstacle of root.querySelectorAll(obstacles)) if (!element.contains(obstacle)) resize.observe(obstacle);
        const observer = new MutationObserver(position);
        for (const region of root.querySelectorAll('.ski-mountain-labels, .ski-map-notices, .ski-camera-pins, .ski-place-pins')) {
            observer.observe(region, { childList: true, subtree: true, attributes: true });
        }
        return () => { resize.disconnect(); observer.disconnect(); };
    }, [preview]);
    return <div className="ski-preview" data-type={preview.kind} ref={ref}>{children}</div>;
}
