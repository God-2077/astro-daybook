import type { APIRoute } from 'astro';
import { siteConfig } from '../config/site';
import { buildFeed, feedResponse } from '../lib/feed-build';
import { feedRoutes } from '../lib/feed-routes';

export function getStaticPaths() {
  return feedRoutes(siteConfig.rss).map(({ name, scope, path }) => ({ params: { feed: name }, props: { scope, path } }));
}

export const GET: APIRoute = async ({ props }) => feedResponse(await buildFeed(props.scope, props.path));
