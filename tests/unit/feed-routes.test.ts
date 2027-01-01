import assert from 'node:assert/strict';
import test from 'node:test';
import { defineSiteConfig } from '../../src/config/define';
import { feedRoutes } from '../../src/lib/feed-routes';

test('订阅总开关、子开关与默认页脚保持一致，显式页脚留给路由校验', () => {
  const base = { title: 'Demo', url: 'https://example.org', author: 'Test' };
  const off = defineSiteConfig({ ...base, rss: { enabled: false } });
  assert.deepEqual(feedRoutes(off.rss), []);
  assert.ok(!off.footerNav.some((item) => item.link === '/feed.xml'));
  const posts = defineSiteConfig({ ...base, rss: { default: { enabled: false }, diary: { enabled: false } } });
  assert.deepEqual(
    feedRoutes(posts.rss).map((route) => route.path),
    ['/feed-posts.xml'],
  );
  assert.ok(!posts.footerNav.some((item) => item.link === '/feed.xml'));
  const footerNav = [{ title: 'RSS', link: '/feed.xml' }];
  assert.equal(defineSiteConfig({ ...base, rss: { enabled: false }, footerNav }).footerNav[0].link, '/feed.xml');
});
