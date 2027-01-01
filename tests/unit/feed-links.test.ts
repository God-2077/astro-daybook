import assert from 'node:assert/strict';
import test from 'node:test';
import { absoluteLinks } from '../../src/lib/feed';

test('全文订阅按文章规范地址解析链接与图片', () => {
  const base = 'https://example.org/post/series/current';
  for (const [href, expected] of [
    ['target', '/post/series/target'],
    ['./target', '/post/series/target'],
    ['../target', '/post/target'],
    ['?page=2', '/post/series/current?page=2'],
    ['/target', '/target'],
  ]) {
    assert.equal(absoluteLinks(`<a href="${href}">`, base), `<a href="https://example.org${expected}">`);
  }
  assert.equal(absoluteLinks('<img src="./cover.jpg">', base), '<img src="https://example.org/post/series/cover.jpg">');
  const links = '<a href="#note"><a href="mailto:test@example.org"><img src="//example.net/image">';
  assert.equal(absoluteLinks(links, base), links);
});
