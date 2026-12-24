import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { Home } from '../pages/Home';
import { About } from '../pages/About';
import { Posts } from '../pages/Posts';
import { Projects } from '../pages/Projects';
import { NotFound } from '../pages/NotFound';
import { featuredProjects, projects } from '../content/projects';
import { getAllPosts } from '../content/posts';
import { getJsonLdByType } from './helpers/jsonLd';
import { renderWithRouter } from './helpers/router';

vi.mock('virtual:post-content', () => ({
    metadata: [
        { slug: 'test-trip', title: 'Test trip', date: '2024-01-02', description: 'Synthetic trip.', tags: ['coast'], format: 'trip', tripId: 'test-trip' },
        { slug: 'test-post', title: 'Test post', date: '2024-01-01', description: 'Synthetic writing.', tags: ['maps'] },
    ],
    mdxLoaders: {},
}));

vi.mock('virtual:trip-content', () => ({
    summaries: {
        'test-trip': {
            distanceMiles: 100, ridingDays: 2,
            hero: { src: '/test-hero.webp', width: 1600, height: 1000, alt: 'Synthetic coast.' },
        },
    },
}));

describe('Home page', () => {
    it('keeps the original personal introduction', () => {
        renderWithRouter(<Home />);
        expect(screen.getByRole('heading', { level: 1, name: "Hi, I'm Robby" })).toBeInTheDocument();
        expect(screen.getByText('I build maps, data visualizations, and tools for exploring the world.')).toBeInTheDocument();
    });

    it('renders projects section', () => {
        renderWithRouter(<Home />);
        expect(screen.getByRole('heading', { level: 2, name: 'Selected projects' })).toBeInTheDocument();
    });

    it('renders projects index link', () => {
        renderWithRouter(<Home />);
        const projectsLink = screen.getByRole('link', { name: 'All projects →' });
        expect(projectsLink).toHaveAttribute('href', '/projects');
        expect(projectsLink.closest('section')).toContainElement(
            screen.getByRole('heading', { level: 2, name: 'Selected projects' }),
        );
    });

    it('renders only the curated projects with concise summaries', () => {
        renderWithRouter(<Home />);

        for (const project of featuredProjects.slice(0, 3)) {
            expect(screen.getByRole('link', { name: new RegExp(project.title, 'i') })).toBeInTheDocument();
            expect(project.summary).toBeTruthy();
            expect(screen.getByText(project.summary ?? project.description)).toBeInTheDocument();
        }
        expect(screen.queryByRole('link', { name: /Bookend/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /Tornado Tracks/i })).not.toBeInTheDocument();
    });

    it('adds WebSite JSON-LD with shared author', () => {
        renderWithRouter(<Home />);
        const jsonLd = getJsonLdByType('WebSite');
        expect(jsonLd).toMatchObject({
            name: 'rsmb',
            url: 'https://www.rsmb.tv',
            author: { '@type': 'Person', name: 'Robby Bryson', url: 'https://www.rsmb.tv' },
        });
    });
});

describe('About page', () => {
    it('renders about heading', () => {
        renderWithRouter(<About />, { route: '/about' });
        expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    });

    it('adds ProfilePage JSON-LD', () => {
        renderWithRouter(<About />, { route: '/about' });
        const jsonLd = getJsonLdByType('ProfilePage');

        expect(jsonLd).toMatchObject({
            name: 'About Robby Bryson',
            url: 'https://www.rsmb.tv/about',
            mainEntity: { '@type': 'Person', name: 'Robby Bryson' },
        });
    });
});

describe('Projects page', () => {
    it('renders projects heading', () => {
        renderWithRouter(<Projects />, { route: '/projects' });
        expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    });

    it('adds CollectionPage JSON-LD for all projects', () => {
        renderWithRouter(<Projects />, { route: '/projects' });
        const jsonLd = getJsonLdByType<{
            mainEntity: { itemListElement: Array<{ position: number; item: { url: string } }> };
        }>('CollectionPage');

        expect(jsonLd).toMatchObject({
            name: 'Projects',
            url: 'https://www.rsmb.tv/projects',
        });
        const items = jsonLd!.mainEntity.itemListElement;
        expect(items).toHaveLength(projects.length);
        items.forEach((item, index) => {
            expect(item.position).toBe(index + 1);
            expect(item.item.url).toBe(`https://www.rsmb.tv/projects/${projects[index].slug}`);
        });
    });
});

describe('Posts page', () => {
    it('renders the posts heading', () => {
        renderWithRouter(<Posts />, { route: '/posts' });
        expect(screen.getByRole('heading', { level: 1, name: 'Posts' })).toBeInTheDocument();
    });

    it('adds CollectionPage JSON-LD for every post', () => {
        renderWithRouter(<Posts />, { route: '/posts' });
        const jsonLd = getJsonLdByType<{
            mainEntity: { itemListElement: Array<{ position: number; url: string; name: string }> };
        }>('CollectionPage');

        expect(jsonLd).toMatchObject({
            name: 'Posts',
            url: 'https://www.rsmb.tv/posts',
        });

        const posts = getAllPosts();
        expect(jsonLd!.mainEntity.itemListElement).toHaveLength(posts.length);
        jsonLd!.mainEntity.itemListElement.forEach((entry, index) => {
            expect(entry.position).toBe(index + 1);
            expect(entry.name).toBe(posts[index].title);
            expect(entry.url).toBe(
                `https://www.rsmb.tv/${posts[index].format === 'trip' ? 'trips' : 'blog'}/${posts[index].slug}`,
            );
        });
    });
});

describe('NotFound page', () => {
    it('renders 404 message', () => {
        renderWithRouter(<NotFound />, { route: '/nonexistent' });
        expect(screen.getByText('404')).toBeInTheDocument();
        expect(screen.getByText(/doesn't exist/i)).toBeInTheDocument();
    });

    it('renders link back to home', () => {
        renderWithRouter(<NotFound />, { route: '/nonexistent' });
        expect(screen.getByRole('link', { name: /home/i })).toBeInTheDocument();
    });
});
