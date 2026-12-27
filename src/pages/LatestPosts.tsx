import { IntentLink } from '../components/IntentLink';
import { TripThumbnail } from '../features/trips/components/TripThumbnail';
import { getAllPosts } from '../content/posts';
import { getTripSummary } from '../features/trips/tripSummaries';
import { formatDate } from '../utils/formatDate';
import { articlePath } from '../utils/siteMetadata';

export default function LatestPosts() {
  const recentPosts = getAllPosts().slice(0, 3);
  if (!recentPosts.length) return null;

  return (
    <section>
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wide">
          Latest
        </h2>
        <IntentLink to="/posts" className="text-sm text-zinc-400 hover:text-violet-400">
          All posts →
        </IntentLink>
      </div>
      <ul className="divide-y divide-zinc-800/70">
        {recentPosts.map((post) => {
          const isTrip = post.format === 'trip';
          const manifest = isTrip ? getTripSummary(post.tripId) : undefined;
          const hero = manifest?.hero;

          return (
            <li key={post.slug} className="py-5 first:pt-0 last:pb-0">
              <IntentLink prefetchMode="destination" to={articlePath(post)} className="group flex items-start gap-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
                    <time dateTime={post.date}>{formatDate(post.date)}</time>
                    <span className="text-xs uppercase">{isTrip ? 'Trip report' : 'Writing'}</span>
                  </div>
                  <h3 className="mt-1 text-lg font-medium leading-snug text-zinc-100 group-hover:text-violet-400">
                    {post.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-400">{post.description}</p>
                </div>
                {hero && (
                  <TripThumbnail
                    photo={hero}
                    sizes="(min-width: 640px) 128px, 96px"
                    className="aspect-[4/3] w-24 sm:w-32 shrink-0 rounded-md border border-zinc-800 object-cover"
                  />
                )}
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
