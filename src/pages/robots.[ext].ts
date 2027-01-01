import type { APIRoute } from 'astro';
import { siteConfig } from '../config/site';
import { isProtected } from '../lib/content/access';
import { getAllEntries } from '../lib/content/entries';
import { absoluteUrl } from '../lib/site';

export function getStaticPaths() {
  return siteConfig.robots.enabled ? [{ params: { ext: 'txt' } }] : [];
}

export const GET: APIRoute = async () => {
  const lines = ['User-agent: *', 'Allow: /'];
  const protectedPaths = (await getAllEntries()).filter(isProtected).map((entry) => entry.url);
  const disallow = [...new Set([...siteConfig.robots.disallow, ...protectedPaths])];
  for (const path of disallow) lines.push(`Disallow: ${path}`);
  if (siteConfig.sitemap.enabled) lines.push('', `Sitemap: ${absoluteUrl('/sitemap.xml')}`);
  lines.push('');

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
