import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { mapObstacles, previewPosition, type MapPreview } from './mapPreview';
import { PreviewMedia } from './previewMedia';

const obstacles = mapObstacles + ', .ski-map-search-tools > *, .ski-mountain-labels rect, .ski-camera-pin, .ski-place-pin, '
    + '.ski-feature-floating, .ski-driving-map-card, .ski-area-group:not([inert]), .ski-map :focus-visible:not(canvas)';

export function SkiMapPreview({ preview, children }: { preview: MapPreview; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const [showMedia, setShowMedia] = useState(false);
    useLayoutEffect(() => {
        const element = ref.current;
        const root = element?.closest<HTMLElement>('.ski-map');
        if (!root || !element) return;
        const gap = preview.trigger || preview.kind === 'road' ? 26 : preview.kind === 'area' ? 22 : 12;
        const media = preview.kind === 'camera' || preview.kind === 'road';
        let width = 0, height = 0;
        const position = () => {
            const frame = root.getBoundingClientRect();
            if (frame.width !== width || frame.height !== height) {
                width = frame.width;
                height = frame.height;
                element.removeAttribute('data-compact');
                element.removeAttribute('data-text-only');
            }
            const blocked = Array.from(root.querySelectorAll(obstacles)).filter(node => !element.contains(node))
                .map(node => node.getBoundingClientRect()).filter(box => box.width && box.height)
                .map(box => ({ left: box.left - frame.left, top: box.top - frame.top,
                    right: box.right - frame.left, bottom: box.bottom - frame.top }));
            const fit = () => previewPosition(preview.anchor, frame.width, frame.height, element.offsetWidth, element.offsetHeight,
                blocked, gap, media && element.hasAttribute('data-compact') ? 'compact' : media);
            let box = fit();
            if (!box && !element.hasAttribute('data-compact')) {
                element.setAttribute('data-compact', '');
                box = fit();
            }
            // Try the smaller card with its photo before falling back to captions alone.
            if (!box && media && !element.hasAttribute('data-text-only')) {
                element.setAttribute('data-text-only', '');
                box = fit();
            }
            element.style.visibility = box ? 'visible' : 'hidden';
            if (media) setShowMedia(!!box && !element.hasAttribute('data-text-only'));
            if (box) {
                element.style.left = box.left + 'px';
                element.style.top = box.top + 'px';
            }
        };
        position();
        // A weather update can force a compact card, changing the dimensions
        // we are observing. Finish the current resize delivery before fitting it.
        let pending: number | undefined;
        const resize = new ResizeObserver(() => {
            if (pending !== undefined) return;
            pending = requestAnimationFrame(() => {
                pending = undefined;
                position();
            });
        });
        resize.observe(element);
        resize.observe(root);
        for (const obstacle of root.querySelectorAll(obstacles)) if (!element.contains(obstacle)) resize.observe(obstacle);
        const observer = new MutationObserver(position);
        for (const region of root.querySelectorAll('.ski-mountain-labels, .ski-map-notices, .ski-camera-pins, .ski-place-pins')) {
            observer.observe(region, { childList: true, subtree: true, attributes: true });
        }
        return () => {
            resize.disconnect();
            observer.disconnect();
            if (pending !== undefined) cancelAnimationFrame(pending);
        };
    }, [preview]);
    return <div className="ski-preview" data-type={preview.kind} ref={ref}>
        <PreviewMedia value={showMedia}>{children}</PreviewMedia>
    </div>;
}
