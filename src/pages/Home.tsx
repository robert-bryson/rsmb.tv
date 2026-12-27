import { lazy, Suspense } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { IntentLink } from '../components/IntentLink';
import { ProjectPreview } from '../components/ProjectPreview';
import { homeProjects, HOME_PROJECT_IMAGE_SIZES } from '../content/projects';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { staticPageMetadata } from '../utils/pageMetadata';
import { trackAnalyticsEvent } from '../utils/analytics';

const LatestPosts = lazy(() => import('./LatestPosts'));

export function Home() {
  usePageMetadata(staticPageMetadata('/'));

  return (
    <div className="space-y-14">
      <section>
        <h1 className="text-2xl font-semibold text-zinc-100 mb-4">
          Hi, I'm Robby
        </h1>
        <div className="prose">
          <p>
            I build maps, data visualizations, and tools for exploring the world.
          </p>
        </div>
      </section>

      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wide">
            Selected projects
          </h2>
          <IntentLink to="/projects" className="text-sm text-zinc-400 hover:text-violet-400">
            All projects →
          </IntentLink>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2">
          {homeProjects.map((project, index) => {
            const linkUrl = `/projects/${project.slug}`;

            return (
              <li key={project.slug} className={`min-w-0 ${index === 0 ? 'sm:col-span-2' : ''}`}>
                <IntentLink
                  prefetchMode="destination" to={linkUrl}
                  onClick={() => trackAnalyticsEvent('project-link-click', { project: project.slug, destination: 'details', placement: 'home' })}
                  className="group flex h-full flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/30 hover:border-zinc-700 hover:bg-zinc-900/60"
                >
                  {project.previewImage && (
                    <ProjectPreview
                      src={project.previewImage}
                      alt=""
                      className="aspect-video w-full border-b border-zinc-800 object-cover"
                      priority={index === 0}
                      sizes={index === 0 ? HOME_PROJECT_IMAGE_SIZES : '(min-width: 768px) 352px, (min-width: 640px) calc(50vw - 2rem), calc(100vw - 3rem)'}
                    />
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="mb-2 flex items-baseline justify-between gap-4">
                      <h3 className="text-lg font-medium text-zinc-100 group-hover:text-violet-400">
                        {project.title}
                      </h3>
                      <span className="shrink-0 text-sm text-zinc-400">{project.year}</span>
                    </div>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      {project.summary ?? project.description}
                    </p>
                    <ul className="mt-auto flex flex-wrap gap-x-2 gap-y-1 pt-3" aria-label="Technologies">
                      {project.tech.slice(0, 3).map((technology) => (
                        <li key={technology} className="text-xs text-zinc-400">
                          {technology}
                        </li>
                      ))}
                    </ul>
                  </div>
                </IntentLink>
              </li>
            );
          })}
        </ul>
      </section>

      <ErrorBoundary fallback={
        <p className="text-sm text-zinc-400">
          Recent posts could not load. <IntentLink to="/posts" className="hover:text-violet-400">All posts →</IntentLink>
        </p>
      }>
        <Suspense fallback={<span hidden data-search-pending />}>
          <LatestPosts />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
