import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PhotoSwipeLightbox from 'photoswipe/lightbox';
import { TripStoryProvider } from '../features/trips/TripStoryProvider';
import { TripFacts } from '../features/trips/components/TripFacts';
import { TripGallery } from '../features/trips/components/TripGallery';
import { TripHeroGallery } from '../features/trips/components/TripHeroGallery';
import { TripPhoto, TripPhotoFigure } from '../features/trips/components/TripPhoto';
import { parseTripManifest } from '../features/trips/tripManifests';
import type { TripManifest } from '../features/trips/types';

const manifest: TripManifest = {
    id: 'coastal-loop',
    dates: { start: '2024-05-01', end: '2024-05-03' },
    ridingDays: 3,
    distanceMiles: 642.6,
    motorcycle: 'Honda CB500X',
    regions: ['Oregon', 'Idaho'],
    hero: 'hero',
    route: { geoJson: '/data/trips/coastal-loop.geojson' },
    stops: [],
    photos: [
        {
            id: 'hero',
            src: '/images/trips/coastal-loop/hero.webp',
            width: 1600,
            height: 1067,
            alt: 'Motorcycle parked above the Pacific coast.',
        },
        {
            id: 'camp',
            src: '/images/trips/coastal-loop/camp.webp',
            width: 1200,
            height: 800,
            alt: 'A tent beside the motorcycle at dusk.',
            caption: 'Camp at the end of the first day.',
        },
    ],
    galleries: { highlights: ['camp'] },
};

function renderStory(children: React.ReactNode, tripManifest = manifest) {
    return render(
        <MemoryRouter>
            <TripStoryProvider manifest={tripManifest}>{children}</TripStoryProvider>
        </MemoryRouter>,
    );
}

describe('trip story primitives', () => {
    it('resolves full-resolution exports through the local trip cache in development', () => {
        const full = { src: 'https://data.rsmb.tv/trips/coastal-loop/photos/camp-full.jpg', width: 6000, height: 4000,
            srcSet: 'https://data.rsmb.tv/trips/coastal-loop/photos/camp-view-1600.jpg 1600w, https://data.rsmb.tv/trips/coastal-loop/photos/camp-full.jpg 6000w' };
        const parsed = parseTripManifest({ ...manifest, photos: manifest.photos.map(photo => ({ ...photo, full })) });
        expect(parsed.photos[0].full).toEqual({ ...full, src: '/data/trips/coastal-loop/photos/camp-full.jpg',
            srcSet: '/data/trips/coastal-loop/photos/camp-view-1600.jpg 1600w, /data/trips/coastal-loop/photos/camp-full.jpg 6000w' });
    });
    it('filter review regressions: scopes identically named regions to their own countries', () => {
        renderStory(<TripFacts />, {
            ...manifest, regions: undefined,
            countries: [{ code: 'US', regions: ['Georgia'] }, { code: 'GE', regions: ['Georgia'] }],
        });
        expect(screen.getByRole('link', { name: 'GE' })).toHaveAttribute('href', '/posts?country=GE');
        expect(screen.getAllByRole('link', { name: 'Georgia' }).map(link => link.getAttribute('href')))
            .toEqual(['/posts?country=US&region=georgia', '/posts?country=GE&region=georgia']);
    });

    it('renders trip facts as readable metadata', () => {
        renderStory(<TripFacts />);

        expect(screen.getByText('Dates')).toBeInTheDocument();
        expect(screen.getByText('May 1–3, 2024')).toBeInTheDocument();
        expect(screen.getByText('Riding days')).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();
        expect(screen.getByText('Distance')).toBeInTheDocument();
        expect(screen.getByText('643 mi · 1,034 km')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Motorcycle' })).toHaveAttribute('href', '/posts?tag=motorcycle');
        expect(screen.getByRole('link', { name: 'Honda CB500X' })).toHaveAttribute('href', '/posts?tag=honda-cb500x');
        expect(screen.getByText('Region')).toBeInTheDocument();
        expect(screen.queryByText('Route')).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Oregon' })).toHaveAttribute('href', '/posts?region=oregon');
        expect(screen.getByRole('link', { name: 'Idaho' })).toHaveAttribute('href', '/posts?region=idaho');
    });

    it('omits optional trip facts when the manifest does not provide them', () => {
        const minimalManifest: TripManifest = {
            id: manifest.id,
            dates: manifest.dates,
            hero: manifest.hero,
            route: manifest.route,
            stops: manifest.stops,
            photos: manifest.photos,
        };
        renderStory(<TripFacts />, minimalManifest);

        expect(screen.getByText('May 1–3, 2024')).toBeInTheDocument();
        expect(screen.queryByText('Riding days')).not.toBeInTheDocument();
        expect(screen.queryByText('Distance')).not.toBeInTheDocument();
        expect(screen.queryByText('Motorcycle')).not.toBeInTheDocument();
        expect(screen.queryByText('Region')).not.toBeInTheDocument();
    });

    it('groups cross-border regions inline with their clickable countries', () => {
        renderStory(<TripFacts />, {
            ...manifest,
            regions: undefined,
            countries: [
                { code: 'US', regions: ['Oregon', 'Idaho'] },
                { code: 'CA', regions: ['British Columbia'] },
                { code: 'JP' },
            ],
        });

        const us = screen.getByRole('link', { name: 'US' });
        const ca = screen.getByRole('link', { name: 'CA' });
        expect(us).toHaveAttribute('href', '/posts?country=US');
        expect(ca).toHaveAttribute('href', '/posts?country=CA');
        expect(screen.getByRole('link', { name: 'JP' })).toHaveAttribute('href', '/posts?country=JP');
        const usRegions = within(us.parentElement!);
        expect(us.parentElement).toHaveTextContent('US · Oregon, Idaho');
        expect(ca.parentElement).toHaveTextContent('CA · British Columbia');
        expect(usRegions.getByRole('link', { name: 'Oregon' })).toHaveAttribute('href', '/posts?country=US&region=oregon');
        expect(usRegions.getByRole('link', { name: 'Idaho' })).toHaveAttribute('href', '/posts?country=US&region=idaho');
        expect(usRegions.queryByText('British Columbia')).not.toBeInTheDocument();
        expect(within(ca.parentElement!).getByRole('link', { name: 'British Columbia' }))
            .toHaveAttribute('href', '/posts?country=CA&region=british-columbia');
    });

    it('keeps legacy-only regions visible beside country groups without repeating shared names', () => {
        renderStory(<TripFacts />, { ...manifest, countries: [{ code: 'US', regions: ['Oregon'] }, { code: 'CA' }] });
        expect(screen.getAllByRole('link', { name: 'Oregon' })).toHaveLength(1);
        expect(screen.getByRole('link', { name: 'Idaho' })).toHaveAttribute('href', '/posts?region=idaho');
        expect(screen.getByRole('link', { name: 'CA' })).toHaveAttribute('href', '/posts?country=CA');
    });

    it('keeps legacy regions when the country list is empty', () => {
        renderStory(<TripFacts />, { ...manifest, countries: [] });
        expect(screen.getByRole('link', { name: 'Oregon' })).toHaveAttribute('href', '/posts?region=oregon');
        expect(screen.getByRole('link', { name: 'Idaho' })).toHaveAttribute('href', '/posts?region=idaho');
    });

    it('renders linked photos with intrinsic dimensions and captions', () => {
        renderStory(<TripPhoto photoId="camp" />, {
            ...manifest,
            photos: manifest.photos.map((photo) => photo.id === 'camp'
                ? { ...photo, location: 'Pacific Beach', date: '2024-05-02' }
                : photo),
        });

        const image = screen.getByRole('img', { name: 'A tent beside the motorcycle at dusk.' });
        const link = image.closest('a');
        const figure = image.closest('figure');
        expect(image).toHaveAttribute('width', '1200');
        expect(image).toHaveAttribute('height', '800');
        expect(image).toHaveAttribute('loading', 'lazy');
        expect(screen.getByText('Camp at the end of the first day.')).toBeInTheDocument();
        expect(screen.getByText('Pacific Beach')).toBeInTheDocument();
        expect(screen.queryByText('2024-05-02')).not.toBeInTheDocument();
        expect(link).toHaveAttribute('href', '/images/trips/coastal-loop/camp.webp');
        expect(link).toHaveAttribute('aria-describedby', screen.getByText('Camp at the end of the first day.').id);
        expect(figure).toHaveClass('image-caption-figure');

        fireEvent.keyDown(link!, { key: 'Escape' });
        expect(figure).toHaveAttribute('data-caption-dismissed', 'true');
        fireEvent.mouseLeave(figure!);
        expect(figure).not.toHaveAttribute('data-caption-dismissed');
    });

    it.each([
        { width: 800, height: 1200, layout: 'default' as const, breakout: false },
        { width: 1200, height: 800, layout: 'default' as const, breakout: false },
        { width: 800, height: 800, layout: 'default' as const, breakout: false },
        { width: 800, height: 1200, layout: 'pano' as const, breakout: false },
    ])('sizes a standalone $width x $height photo in $layout layout', ({ width, height, layout, breakout }) => {
        const photo = { ...manifest.photos[0], width, height };
        renderStory(<TripPhoto photoId={photo.id} layout={layout} />, {
            ...manifest, photos: [photo], galleries: undefined,
        });
        const image = screen.getByRole('img', { name: photo.alt });
        const figure = image.closest('figure')!;
        expect(figure.classList.contains('trip-breakout')).toBe(breakout);
        expect(figure.classList.contains('trip-photo-pano')).toBe(layout === 'pano');
        expect(image).toHaveAttribute('sizes', layout === 'pano' ? 'auto, 100vw' : 'auto, (min-width: 48rem) 45rem, calc(100vw - 3rem)');
    });

    it.each(['auto', 'auto, 50vw'])('retains an explicit %s source size without adding a second auto hint', sizes => {
        renderStory(<TripPhotoFigure photo={manifest.photos[0]} sizes={sizes} />);
        expect(screen.getByRole('img')).toHaveAttribute('sizes', sizes);
    });

    it('reports an unknown standalone photo instead of rendering an empty block', () => {
        expect(() => renderStory(<TripPhoto photoId="missing-photo" />))
            .toThrow('Unknown trip photo: missing-photo');
    });

    it('creates and releases the standalone viewer as links and photo selections change', () => {
        const init = vi.spyOn(PhotoSwipeLightbox.prototype, 'init');
        const destroy = vi.spyOn(PhotoSwipeLightbox.prototype, 'destroy');
        try {
            const story = (photoId: string, linked: boolean) => (
                <TripStoryProvider manifest={manifest}><TripPhoto photoId={photoId} linked={linked} /></TripStoryProvider>
            );
            const { rerender, unmount } = render(story('hero', false));
            expect(init).not.toHaveBeenCalled();
            rerender(story('hero', true));
            expect(init).toHaveBeenCalledTimes(1);
            rerender(story('camp', true));
            expect(destroy).toHaveBeenCalledTimes(1);
            expect(init).toHaveBeenCalledTimes(2);
            expect(screen.getByRole('link')).toHaveAttribute('href', manifest.photos[1].src);
            rerender(story('camp', false));
            expect(destroy).toHaveBeenCalledTimes(2);
            expect(screen.queryByRole('link')).not.toBeInTheDocument();
            unmount();
            expect(destroy).toHaveBeenCalledTimes(2);
        } finally {
            init.mockRestore();
            destroy.mockRestore();
        }
    });

    it('preserves panorama dimensions, responsive sources, and captions in the viewer trigger and failure state', () => {
        const photo = { ...manifest.photos[1], width: 3200, height: 560,
            srcSet: '/camp-960.webp 960w, /camp-3200.webp 3200w' };
        renderStory(<TripPhoto photoId="camp" layout="pano" />, {
            ...manifest, photos: [manifest.photos[0], photo],
        });
        const image = screen.getByRole('img', { name: photo.alt });
        expect(image).toHaveAttribute('width', '3200');
        expect(image).toHaveAttribute('height', '560');
        expect(image).toHaveAttribute('sizes', 'auto, 100vw');
        expect(image).toHaveAttribute('srcset', photo.srcSet);
        expect(image).toHaveAttribute('loading', 'lazy');
        expect(image.closest('a')).toHaveAttribute('data-pswp-width', '3200');
        expect(image.closest('a')).toHaveAccessibleDescription(photo.caption);
        fireEvent.error(image);
        expect(screen.getByRole('img', { name: photo.alt })).toHaveStyle({ aspectRatio: '3200 / 560' });
        expect(screen.getByText('Photo unavailable')).toBeVisible();
    });

    it.each([
        { name: 'fallback URL', source: { src: '/repaired.webp' }, sizes: '50vw' },
        { name: 'responsive sources', source: { srcSet: '/repaired-3200.webp 3200w' }, sizes: '50vw' },
        { name: 'image slot', source: {}, sizes: '100vw' },
    ])('retries failed images when the $name changes, including a return to the original sources', ({ source, sizes }) => {
        const photo = { ...manifest.photos[1], srcSet: '/camp-960.webp 960w' };
        const figure = (updatedPhoto = photo, updatedSizes = '50vw') => (
            <TripPhotoFigure photo={updatedPhoto} sizes={updatedSizes} />
        );
        const { rerender } = render(figure());
        fireEvent.error(screen.getByRole('img', { name: photo.alt }));
        rerender(figure());
        expect(screen.getByText('Photo unavailable')).toBeVisible();

        rerender(figure({ ...photo, ...source }, sizes));
        expect(screen.queryByText('Photo unavailable')).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: photo.alt })).toHaveAttribute('srcset', source.srcSet ?? photo.srcSet);
        rerender(figure());
        expect(screen.queryByText('Photo unavailable')).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: photo.alt })).toHaveAttribute('src', photo.src);
    });

    it.each(['default', 'pano'] as const)('retains the accessible caption when an unlinked %s photo fails', layout => {
        renderStory(<TripPhoto photoId="camp" layout={layout} linked={false} priority />);
        const image = screen.getByRole('img', { name: manifest.photos[1].alt });
        expect(image).toHaveAccessibleDescription(manifest.photos[1].caption);
        expect(image).toHaveAttribute('loading', 'eager');
        expect(image).toHaveAttribute('fetchpriority', 'high');
        expect(image.getAttribute('sizes')).not.toMatch(/^auto/);
        expect(image.closest('figure')).toHaveAttribute('tabindex', '0');
        expect(image.closest('a')).toBeNull();

        fireEvent.error(image);
        expect(screen.getByRole('img', { name: manifest.photos[1].alt }))
            .toHaveAccessibleDescription(manifest.photos[1].caption);
    });

    it('makes the hero a lightbox trigger containing every trip photo', () => {
        const { container } = renderStory(<TripHeroGallery />);

        const links = container.querySelectorAll('a[data-pswp-width]');
        expect(links).toHaveLength(2);
        expect(links[0]).toHaveAttribute('href', '/images/trips/coastal-loop/hero.webp');
        expect(links[1]).toHaveAttribute('href', '/images/trips/coastal-loop/camp.webp');
        expect(screen.getByRole('img', { name: manifest.photos[0].alt }).closest('a')).toBeVisible();
    });

    it('omits hero navigation when the trip has only one photo', () => {
        renderStory(<TripHeroGallery />, { ...manifest, photos: [manifest.photos[0]], galleries: undefined });
        expect(screen.queryByRole('button', { name: 'Previous photo' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Expand photo' })).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('Photo 1 of 1');
    });

    it('keeps each gallery caption inside its own figure', () => {
        const { container } = renderStory(<TripGallery galleryId="highlights" />);

        const figures = container.querySelectorAll('.image-caption-figure');
        expect(figures).toHaveLength(1);
        expect(figures[0].querySelectorAll(':scope > .image-caption-overlay')).toHaveLength(1);
        expect(figures[0].querySelector('.image-caption-overlay')).toHaveTextContent(
            'Camp at the end of the first day.',
        );
    });

    it('rejects gallery references to unknown photos', () => {
        expect(() => parseTripManifest({
            ...manifest,
            galleries: { highlights: ['missing-photo'] },
        })).toThrow(/references unknown photo/);
    });

    it.each(['constructor', 'toString', '__proto__'])('rejects an inherited gallery reference: %s', galleryId => {
        expect(() => parseTripManifest({
            ...manifest, days: [{ id: 'day-one', title: 'Day one', headingId: 'day-one', galleryId }],
        })).toThrow();
        expect(() => renderStory(<TripGallery galleryId={galleryId} />))
            .toThrow(`Unknown trip gallery: ${galleryId}`);
    });

    it('accepts a gallery with an own constructor key', () => {
        const tripManifest = parseTripManifest({ ...manifest, galleries: { constructor: ['camp'] },
            days: [{ id: 'day-one', title: 'Day one', headingId: 'day-one', galleryId: 'constructor' }],
        });
        renderStory(<TripGallery galleryId="constructor" />, tripManifest);
        expect(screen.getByRole('img', { name: manifest.photos[1].alt })).toBeVisible();
    });

    it.each([
        { 'not a slug': ['camp'] }, { highlights: [] }, { highlights: ['camp', 'camp'] },
    ])('rejects invalid gallery definitions: %j', galleries => {
        expect(() => parseTripManifest({ ...manifest, galleries })).toThrow();
    });

    it.each([11, 12, 13])('shows up to twelve photos before offering expansion for a %i-photo gallery', count => {
        const photos = Array.from({ length: count }, (_, index) => ({
            ...manifest.photos[1], id: `photo-${index}`, src: `/photo-${index}.webp`,
        }));
        const { container } = renderStory(<TripGallery galleryId="highlights" />, {
            ...manifest, photos, hero: photos[0].id, galleries: { highlights: photos.map(photo => photo.id) },
        });

        expect(screen.getAllByRole('img')).toHaveLength(Math.min(count, 12));
        expect(container.querySelectorAll('a[data-pswp-width]')).toHaveLength(count);
        if (count > 12) {
            expect(screen.getByRole('button', { name: `Show all ${count} photos` })).toHaveAttribute('aria-expanded', 'false');
            expect(container.querySelectorAll('a[data-pswp-width][hidden]')).toHaveLength(count - 12);
        } else {
            expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
        }
    });

    it.each([0, 480])('preserves the gallery control at viewport position %ipx when collapsing', top => {
        const photos = Array.from({ length: 14 }, (_, index) => ({
            ...manifest.photos[1], id: `photo-${index}`, src: `/photo-${index}.webp`,
        }));
        renderStory(<TripGallery galleryId="highlights" />, {
            ...manifest, photos, hero: photos[0].id, galleries: { highlights: photos.map(photo => photo.id) },
        });
        const button = screen.getByRole('button', { name: 'Show all 14 photos' });
        const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
        const measure = vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => new DOMRect(
            0, button.getAttribute('aria-expanded') === 'true' ? top : top - 9000, 160, 44,
        ));
        try {
            fireEvent.click(button);
            expect(scrollBy).not.toHaveBeenCalled();
            // A pointer click can leave focus outside the gallery.
            expect(button).not.toHaveFocus();
            fireEvent.click(button);
            expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -9000, behavior: 'instant' });
            expect(button).toHaveFocus();
            expect(button).toHaveAttribute('aria-expanded', 'false');
        } finally {
            scrollBy.mockRestore();
            measure.mockRestore();
        }
    });

    it('keeps hidden and expanded gallery captions equal, including locations', () => {
        const photos = Array.from({ length: 14 }, (_, index) => ({
            ...manifest.photos[1], id: `photo-${index}`, src: `/photo-${index}.webp`,
            caption: index === 13 ? '   ' : ' Camp. ', location: ' Coast ',
        }));
        const { container } = renderStory(<TripGallery galleryId="highlights" />, {
            ...manifest, photos, hero: photos[0].id, galleries: { highlights: photos.map(photo => photo.id) },
        });
        const captions = () => Array.from(container.querySelectorAll('a[data-pswp-width]'))
            .map(link => link.getAttribute('data-trip-caption'));
        const collapsed = captions();
        expect(screen.getAllByRole('img')).toHaveLength(12);
        expect(collapsed[12]).toBe('Camp. · Coast');
        expect(collapsed[13]).toBe(`${manifest.photos[1].alt} · Coast`);
        fireEvent.click(screen.getByRole('button', { name: 'Show all 14 photos' }));
        expect(screen.getAllByRole('img')).toHaveLength(14);
        expect(captions()).toEqual(collapsed);
        expect(screen.getByRole('button', { name: 'Show fewer photos' })).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(screen.getByRole('button', { name: 'Show fewer photos' }));
        expect(screen.getAllByRole('img')).toHaveLength(12);
        expect(captions()).toEqual(collapsed);
    });

    it.each([
        { width: 800, height: 1200 },
        { width: 1200, height: 800 },
        { width: 800, height: 800 },
    ])('uses the text column for a single $width × $height photo', ({ width, height }) => {
        const photo = { ...manifest.photos[0], width, height };
        renderStory(<TripGallery galleryId="single" />, {
            ...manifest, photos: [photo], galleries: { single: [photo.id] },
        });
        const image = screen.getByRole('img', { name: photo.alt });
        const gallery = image.closest('section')!;
        expect(gallery).not.toHaveClass('trip-breakout');
        expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
        expect(image.getAttribute('sizes')).toContain('45rem');
        expect(image.getAttribute('sizes')).toContain('calc(100vw - 3rem)');
    });

    it('reports a missing gallery photo instead of silently dropping it', () => {
        expect(() => renderStory(<TripGallery galleryId="missing" />, {
            ...manifest, galleries: { missing: ['unknown-photo'] },
        })).toThrow('Unknown trip photo: unknown-photo');
    });

    it('resets expansion when the gallery changes', () => {
        const photos = Array.from({ length: 13 }, (_, index) => ({
            ...manifest.photos[1], id: `photo-${index}`, src: `/photo-${index}.webp`,
        }));
        const tripManifest = {
            ...manifest, photos, hero: photos[0].id,
            galleries: { first: photos.map(photo => photo.id), second: photos.map(photo => photo.id) },
        };
        const story = (galleryId: string) => (
            <TripStoryProvider manifest={tripManifest}><TripGallery galleryId={galleryId} /></TripStoryProvider>
        );
        const { rerender } = render(story('first'));
        fireEvent.click(screen.getByRole('button', { name: 'Show all 13 photos' }));
        expect(screen.getAllByRole('img')).toHaveLength(13);

        rerender(story('second'));

        expect(screen.getAllByRole('img')).toHaveLength(12);
        expect(screen.getByRole('button', { name: 'Show all 13 photos' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('connects galleries, inline panoramas, and collapsed photos in story order', () => {
        const photos = Array.from({ length: 16 }, (_, index) => ({
            ...manifest.photos[1], id: `photo-${index}`, src: `/photo-${index}.webp`, alt: `Photo ${index}`,
        }));
        const tripManifest = {
            ...manifest, photos, hero: photos[0].id,
            // Deliberately use a different order than the rendered story.
            galleries: { second: ['photo-14', 'photo-15'], unused: ['photo-0'], first: photos.slice(1, 14).map(photo => photo.id) },
        };
        const opened: { index: number; sources: (string | undefined)[] }[] = [];
        const open = vi.spyOn(PhotoSwipeLightbox.prototype, 'loadAndOpen').mockImplementation(function (this: PhotoSwipeLightbox, index, dataSource) {
            this.options.dataSource = dataSource;
            opened.push({
                index,
                sources: Array.from({ length: this.getNumItems() }, (_, index) => this.getItemData(index).src),
            });
            return true;
        });
        try {
            const story = (showFirst: boolean) => <TripStoryProvider manifest={tripManifest}>
                <TripHeroGallery />
                {showFirst && <TripGallery galleryId="first" />}
                <TripPhoto photoId="photo-0" layout="pano" />
                <TripGallery galleryId="second" />
            </TripStoryProvider>;
            const { rerender } = render(story(true));
            fireEvent.click(screen.getByRole('img', { name: 'Photo 14' }));
            const expectedSources = [...photos.slice(1, 14), photos[0], ...photos.slice(14)]
                .map(photo => new URL(photo.src, window.location.href).href);
            expect(opened.at(-1)).toEqual({ index: 14, sources: expectedSources });
            fireEvent.click(document.querySelector('.trip-photo-pano img')!);
            expect(opened.at(-1)).toEqual({ index: 13, sources: expectedSources });
            fireEvent.click(screen.getByRole('img', { name: 'Photo 2' }));
            expect(opened.at(-1)).toEqual({ index: 1, sources: expectedSources });

            fireEvent.click(screen.getByRole('button', { name: 'Show all 13 photos' }));
            fireEvent.click(screen.getByRole('img', { name: 'Photo 13' }));
            expect(opened.at(-1)).toEqual({ index: 12, sources: expectedSources });

            rerender(story(false));
            fireEvent.click(screen.getByRole('img', { name: 'Photo 14' }));
            expect(opened.at(-1)).toEqual({ index: 1, sources: expectedSources.slice(13) });
        } finally {
            open.mockRestore();
        }
    });

    it('shows alt-only captions without repeating them to assistive technology', () => {
        renderStory(<TripPhoto photoId="hero" />);
        const image = screen.getByRole('img', { name: manifest.photos[0].alt });
        const caption = image.closest('figure')!.querySelector('figcaption')!;
        expect(caption).toHaveTextContent(manifest.photos[0].alt);
        expect(caption).not.toHaveClass('sr-only');
        expect(caption).toHaveAttribute('aria-hidden', 'true');
        expect(image.closest('a')).not.toHaveAttribute('aria-describedby');
    });

    it('uses alt text for blank captions in the hero viewer', () => {
        const { container } = renderStory(<TripHeroGallery />, {
            ...manifest, photos: manifest.photos.map(photo => ({ ...photo, caption: '  ', location: ' Coast ' })),
        });
        const captions = Array.from(container.querySelectorAll('a[data-pswp-width]'))
            .map(link => link.getAttribute('data-trip-caption'));
        expect(captions).toEqual(manifest.photos.map(photo => `${photo.alt} · Coast`));
    });

    it('wraps hero navigation, opens the selected photo, and resets selection for a new manifest', () => {
        const open = vi.spyOn(PhotoSwipeLightbox.prototype, 'loadAndOpen').mockReturnValue(true);
        try {
            const story = (tripManifest: TripManifest) => (
                <TripStoryProvider manifest={tripManifest}><TripHeroGallery /></TripStoryProvider>
            );
            const { container, rerender } = render(story(manifest));
            const sources = () => Array.from(container.querySelectorAll('a[data-pswp-width]')).map(link => link.getAttribute('href'));
            const originalSources = sources();
            fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }));
            expect(screen.getByRole('status')).toHaveTextContent('Photo 2 of 2');
            expect(screen.getByRole('img', { name: manifest.photos[1].alt })).toBeInTheDocument();
            expect(sources()).toEqual(originalSources);
            fireEvent.click(screen.getByRole('button', { name: 'Expand photo' }));
            expect(open).toHaveBeenLastCalledWith(1);
            fireEvent.click(screen.getByRole('button', { name: 'View all 2 photos' }));
            expect(open).toHaveBeenLastCalledWith(1);
            fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
            expect(screen.getByRole('status')).toHaveTextContent('Photo 1 of 2');
            fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
            expect(screen.getByRole('status')).toHaveTextContent('Photo 2 of 2');

            const replacement = { ...manifest, hero: 'camp', photos: [manifest.photos[1]] };
            rerender(story(replacement));
            expect(screen.getByRole('status')).toHaveTextContent('Photo 1 of 1');
            expect(screen.queryByRole('button', { name: 'Next photo' })).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Previous photo' })).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Expand photo' }));
            expect(open).toHaveBeenLastCalledWith(0);
        } finally {
            open.mockRestore();
        }
    });

    it('rejects a hero reference to an unknown photo', () => {
        expect(() => parseTripManifest({ ...manifest, hero: 'missing-photo' }))
            .toThrow(/Hero references unknown photo/);
    });

    it.each(['', '   ', '\t\n'])('rejects a trip photo with an empty alt description: %j', alt => {
        expect(() => parseTripManifest({
            ...manifest, photos: [{ ...manifest.photos[0], alt }, manifest.photos[1]],
        })).toThrow();
    });

    it('trims the alt description used to name the photo viewer link', () => {
        const parsed = parseTripManifest({
            ...manifest, photos: [{ ...manifest.photos[0], alt: '  A motorcycle above the coast.  ' }, manifest.photos[1]],
        });
        renderStory(<TripPhoto photoId="hero" />, parsed);
        expect(screen.getByRole('link', { name: 'A motorcycle above the coast.' }).querySelector('img'))
            .toHaveAttribute('alt', 'A motorcycle above the coast.');
    });

    it('rejects invalid and reversed dates', () => {
        expect(() => parseTripManifest({
            ...manifest,
            dates: { start: '2024-05-03', end: '2024-05-01' },
        })).toThrow(/end date must be on or after/);
        expect(() => parseTripManifest({
            ...manifest,
            photos: [{ ...manifest.photos[0], date: 'May 2, 2024' }],
        })).toThrow(/Invalid ISO date/);
    });

    it('rejects duplicate route track IDs', () => {
        expect(() => parseTripManifest({
            ...manifest,
            route: {
                ...manifest.route,
                tracks: [
                    { id: 'outbound', name: 'Outbound' },
                    { id: 'outbound', name: 'Return' },
                ],
            },
        })).toThrow(/Duplicate track ID/);
    });

    it('rejects a non-positive riding-day count', () => {
        expect(() => parseTripManifest({
            ...manifest,
            ridingDays: 0,
        })).toThrow();
    });
});
