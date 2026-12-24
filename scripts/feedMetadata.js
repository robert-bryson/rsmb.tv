import { fileURLToPath } from 'node:url';
import { filterPublishedPosts, loadJsonFile, sortByDateDescending } from './siteMetadata.js';
import { articlePath, SITE_URL } from '../src/utils/siteMetadata.ts';

export const FEED_SITE = {
    url: SITE_URL,
    title: 'rsmb',
    description: 'Summaries of writing and trip stories by Robby Bryson — projects, engineering, maps, and things I find interesting.',
    language: 'en-US',
    authorName: 'Robby Bryson',
};

export function postUrl(post) {
    return FEED_SITE.url + articlePath(post);
}

// Preserve subscriber identity across the move to the serving hostname.
export function postId(post) {
    return 'https://rsmb.tv' + articlePath(post);
}

export function loadFeedPosts(postsPath = fileURLToPath(new URL('../src/content/posts.json', import.meta.url))) {
    return sortByDateDescending(filterPublishedPosts(loadJsonFile(postsPath, { defaultValue: [] })));
}
