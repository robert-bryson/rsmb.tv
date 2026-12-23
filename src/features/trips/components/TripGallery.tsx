import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useTripStory } from '../TripStoryContext';
import { TripPhotoFigure } from './TripPhoto';
import { createTripPhotoLightbox } from './tripPhotoSwipe';
import { TripPhotoLink } from './TripPhotoLink';
import { galleryLength, layoutTripGallery, tripGallerySizes, TRIP_GALLERY_GAP } from '../tripGalleryLayout';

const COLLAPSED_PHOTO_COUNT = 12;

export function TripGallery({ galleryId }: { galleryId: string }) {
    return <TripGalleryContent key={galleryId} galleryId={galleryId} />;
}

function TripGalleryContent({ galleryId }: { galleryId: string }) {
    const { manifest, photos, registerGallery, getGalleryPhotos } = useTripStory();
    const elementId = `trip-gallery-${useId().replaceAll(':', '')}`;
    const galleryRef = useRef<HTMLDivElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const collapseTop = useRef<number | null>(null);
    const [expanded, setExpanded] = useState(false);
    const photoIds = manifest.galleries && Object.hasOwn(manifest.galleries, galleryId)
        ? manifest.galleries[galleryId] : undefined;
    useLayoutEffect(() => {
        const top = collapseTop.current;
        collapseTop.current = null;
        if (top === null || !toggleRef.current) return;
        // WebKit does not always focus a button on a pointer click.
        toggleRef.current.focus({ preventScroll: true });
        // Collapsing removes rows above the focused control. Keep the reader
        // at that control even when native scroll anchoring cannot retain it.
        const delta = toggleRef.current.getBoundingClientRect().top - top;
        if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    }, [expanded]);
    useEffect(() => {
        if (!galleryRef.current) return;
        const unregister = registerGallery(galleryRef.current);
        const lightbox = createTripPhotoLightbox(galleryRef.current, getGalleryPhotos);
        return () => {
            lightbox.destroy();
            unregister();
        };
    }, [photoIds, expanded, registerGallery, getGalleryPhotos]);
    if (!photoIds) throw new Error(`Unknown trip gallery: ${galleryId}`);
    const visibleCount = expanded ? photoIds.length : Math.min(photoIds.length, COLLAPSED_PHOTO_COUNT);
    const galleryPhotos = photoIds.map(id => {
        const photo = photos.get(id);
        if (!photo) throw new Error(`Unknown trip photo: ${id}`);
        return photo;
    });
    const visiblePhotos = galleryPhotos.slice(0, visibleCount);
    const narrow = layoutTripGallery(visiblePhotos, false);
    const wide = layoutTripGallery(visiblePhotos, true);
    const singlePhoto = galleryPhotos.length === 1;
    return (
        <section aria-labelledby={elementId} className={`${singlePhoto ? '' : 'trip-breakout'} my-10`}>
            <h2 id={elementId} className="sr-only">{galleryId.replaceAll('-', ' ')} photo gallery</h2>
            <div ref={galleryRef} className="trip-gallery-grid" style={{ gap: TRIP_GALLERY_GAP }}>
                {galleryPhotos.map((photo, index) => {
                    if (index >= visibleCount) return <TripPhotoLink key={photo.id} photo={photo} hidden />;
                    return <TripPhotoFigure key={photo.id} photo={photo}
                        sizes={tripGallerySizes(narrow[index], wide[index], singlePhoto)}
                        className="trip-gallery-photo"
                        style={{
                            '--trip-photo-ratio': `${photo.width} / ${photo.height}`,
                            '--gallery-row': narrow[index].row,
                            '--gallery-span': narrow[index].rowSpan,
                            '--gallery-width': galleryLength(narrow[index].width),
                            '--gallery-offset': galleryLength(narrow[index].offset),
                            '--gallery-wide-row': wide[index].row,
                            '--gallery-wide-span': wide[index].rowSpan,
                            '--gallery-wide-width': galleryLength(wide[index].width),
                            '--gallery-wide-offset': galleryLength(wide[index].offset),
                        } as CSSProperties} />;
                })}
            </div>
            {photoIds.length > COLLAPSED_PHOTO_COUNT && <button ref={toggleRef} type="button" aria-expanded={expanded} onClick={event => {
                if (expanded) collapseTop.current = event.currentTarget.getBoundingClientRect().top;
                setExpanded(value => !value);
            }}
                className="mt-3 min-h-11 rounded-md border border-zinc-700 px-4 text-sm text-zinc-200 hover:bg-zinc-800">
                {expanded ? 'Show fewer photos' : `Show all ${photoIds.length} photos`}
            </button>}
        </section>
    );
}
