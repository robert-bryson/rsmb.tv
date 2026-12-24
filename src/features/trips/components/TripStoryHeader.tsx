import { Link } from 'react-router-dom';
import { CopyShortLink } from '../../../components/CopyShortLink';
import type { BlogPostMeta } from '../../../content/posts';
import { formatMonthYear } from '../../../utils/formatDate';
import { TripHeroGallery } from './TripHeroGallery';
import { tripAtlasUrl } from '../atlas/tripAtlasView';
import { isDevelopmentContent } from '../../../utils/developmentContent';
import type { PostReturnDestination } from '../../../blog/postReturnDestination';

export function TripStoryHeader({ post, returnDestination }: { post: BlogPostMeta; returnDestination: PostReturnDestination }) {
    return (
        <header className="mb-6">
            <TripHeroGallery>
                <div className="absolute inset-x-6 top-4 z-2 flex flex-wrap items-start justify-between gap-4 text-sm text-zinc-100">
                    <Link to={returnDestination.to} state={returnDestination.returnState} className="inline-flex min-h-11 max-w-full shrink-0 items-center hover:text-violet-300">
                        ← {returnDestination.label}
                    </Link>
                    <time dateTime={post.date} className="ml-auto py-3 text-right">{formatMonthYear(post.date, 'long')}</time>
                </div>
                <div className="trip-hero-content">
                    <h1 className="trip-hero-title font-bold text-white">{post.title}</h1>
                    <p className="mt-4 text-lg leading-relaxed text-zinc-100">{post.description}</p>
                </div>
            </TripHeroGallery>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
                {post.tripId && (isDevelopmentContent() || post.development?.published !== false) && <Link to={tripAtlasUrl(post.tripId)} className="inline-flex min-h-11 items-center text-sm text-violet-300 hover:underline">Explore this trip and all others in ADV Atlas →</Link>}
                {post.development?.published !== false && <CopyShortLink article slug={post.slug} title={post.title} />}
            </div>
        </header>
    );
}
