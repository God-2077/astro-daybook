import path from 'node:path';
import type { StudioConfig } from '../../types/config';
import { ContentError } from '../errors';
import { isContentRepoEnabled, resolveContentRoot } from './paths';

export function studioEditUrl(
  studio: StudioConfig,
  filePath: string,
  root = process.cwd(),
  raw = process.env.CONTENT_REPO,
): string {
  const content = resolveContentRoot(root, raw);
  const file = path.resolve(root, filePath.replaceAll('\\', '/'));
  const relative = path.relative(content, file).split(path.sep).join('/');
  if (!/^(daily|post)\/.+\.mdx?$/i.test(relative)) {
    throw new ContentError(filePath, '无法定位 Studio 源文件');
  }
  const repoRoot = isContentRepoEnabled(raw) ? content : root;
  const source = path.relative(repoRoot, file).split(path.sep).join('/');
  const url = new URL(studio.url);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  url.hash = `/edit?${new URLSearchParams({ path: source, repo: studio.repo })}`;
  return url.href;
}
