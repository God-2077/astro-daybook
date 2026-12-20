import assert from 'node:assert/strict';
import test from 'node:test';
import { defineSiteConfig } from '../../src/config/define';
import { studioEditUrl } from '../../src/lib/content/studio';

const base = { title: 'Daybook', author: 'Test', url: 'https://example.org' };
const studio = { enabled: true, url: 'https://example.org/studio', repo: 'owner/Blog-content' };

test('Studio is opt-in and requires a public base URL and owner/name when enabled', () => {
  assert.equal(defineSiteConfig(base).studio.enabled, false);
  assert.deepEqual(defineSiteConfig({ ...base, studio }).studio, studio);
  for (const url of ['', 'javascript:alert(1)', 'https://user:secret@host/', 'https://x/?token=x', 'https://x/#/edit']) {
    assert.throws(() => defineSiteConfig({ ...base, studio: { ...studio, url } }), /studio\.url/);
  }
  for (const repo of ['', 'owner', 'a/b/c', 'owner/..', 'a/b?token']) {
    assert.throws(() => defineSiteConfig({ ...base, studio: { ...studio, repo } }), /studio\.repo/);
  }
});

test('Studio links preserve repository-relative paths and encode each parameter once', () => {
  for (const [raw, file, expected] of [
    ['', 'src/content/daily/11月-1日.md', 'src/content/daily/11月-1日.md'],
    ['content', 'content\\post\\sub\\C++ & #1%.mdx', 'post/sub/C++ & #1%.mdx'],
    ['../repo', '../repo/daily/日志.md', 'daily/日志.md'],
  ] as const) {
    const url = new URL(studioEditUrl(studio, file, process.cwd(), raw));
    assert.equal(url.pathname, '/studio/');
    assert.ok(url.hash.startsWith('#/edit?'));
    const params = new URLSearchParams(url.hash.slice(7));
    assert.equal(params.get('path'), expected);
    assert.equal(params.get('repo'), studio.repo);
  }
  assert.throws(() => studioEditUrl(studio, 'content/../post/test.md', process.cwd(), 'content'));
});
