import type { SiteConfig } from '../types/config';

export function feedRoutes(rss: SiteConfig['rss']) {
  return [
    { name: 'feed', enabled: rss.default.enabled, scope: rss.default.scope },
    { name: 'feed-diary', enabled: rss.diary.enabled, scope: 'diary' as const },
    { name: 'feed-posts', enabled: rss.posts.enabled, scope: 'post' as const },
  ]
    .filter((route) => rss.enabled && route.enabled)
    .map(({ name, scope }) => ({ name, scope, path: `/${name}.xml` }));
}
