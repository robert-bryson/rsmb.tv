import { routes } from 'virtual:post-routes';

export { routes as postRoutes };

export function findPostRoute(slug: string) {
    return routes.find(route => route.slug === slug);
}
