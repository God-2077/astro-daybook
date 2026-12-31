import assert from 'node:assert/strict';
import test from 'node:test';
import visible from 'astro/runtime/client/visible.prebuilt.js';
import island from 'astro/runtime/server/astro-island.prebuilt.js';
import { t } from '../../src/i18n/current';
import { encodeCapContent, splitCapBlocks } from '../../src/lib/content/cap';
import { extractDescription, getDescription } from '../../src/lib/content/description';
import { publicMarkdown } from '../../src/lib/content/public-markdown';
import { getEntryTitle } from '../../src/lib/content/title';
import { itemFromEntry } from '../../src/lib/feed';
import { renderMarkdown } from '../../src/lib/markdown';
import type { DailyEntry } from '../../src/types/content';

test('only shared Astro runtime is public, including when hydration scripts are interleaved with MDX', () => {
  const body = '<p>隐私日记 · café</p><astro-island props="示例"></astro-island><script>console.log("正文")</script>';
  const runtime = `<script>${visible}</script><script>${island}</script>`;
  const { shared, encoded } = encodeCapContent(`<div>${runtime}${body}</div>`);
  assert.equal(shared, runtime);
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), `<div>${body}</div>`);
  assert.equal(encodeCapContent(body).shared, '');
});

test('Cap protects summaries, untitled archive excerpts and full-text RSS', () => {
  const entry: DailyEntry = {
    collection: 'daily',
    slug: 'rain',
    url: '/daily/rain',
    filePath: 'daily/rain.mdx',
    id: 'rain',
    format: 'mdx',
    body: '不可公开的日记正文',
    data: {
      title: '',
      date: new Date('2026-10-28'),
      hasExplicitTime: false,
      slug: 'rain',
      comments: true,
      pin: false,
      draft: false,
      hideFrom: [],
      hideHomeTitle: false,
      cap: true,
    },
  };
  const feed = () => itemFromEntry(entry, { fullText: true, html: entry.body, timeZone: 'Asia/Shanghai' });
  assert.equal(getDescription(entry), t('cap.note'));
  assert.equal(getEntryTitle(entry, 'archive'), t('cap.note'));
  assert.equal(feed().content, `<p>${t('cap.feed')}</p>`);
  assert.doesNotMatch(JSON.stringify(feed()), /不可公开/);
  entry.data.description = '公开的摘要';
  entry.format = 'md';
  entry.filePath = 'daily/rain.md';
  entry.data.password = 'paper';
  assert.equal(getDescription(entry), '公开的摘要');
  assert.match(feed().description, /公开的摘要/);
  assert.doesNotMatch(JSON.stringify(feed()), /不可公开|paper/);
});

test('Cap blocks are omitted before building excerpts and full-text RSS, including nested containers', async () => {
  const body = [
    '公开开头',
    '',
    '::::cap',
    '## 隐藏标题',
    '',
    ':::note',
    '隐藏提示',
    ':::',
    '隐藏结尾',
    '::::',
    '',
    '中间可见',
    '',
    '> :::cap',
    '> 仅验证后可见',
    '> :::',
    '',
    '公开结尾',
  ].join('\r\n');
  const description = extractDescription(body);
  assert.equal(description, '公开开头 中间可见 公开结尾');
  const rss = await renderMarkdown(publicMarkdown(body));
  assert.match(rss.html, /公开开头[\s\S]*中间可见[\s\S]*公开结尾/);
  assert.doesNotMatch(rss.html, /隐藏|仅验证|cap/);
});

test('MDX imports, nested JSX and code samples do not leak or create a Cap block', () => {
  const example = ['```md', ':::cap', '语法示例', ':::', '```'].join('\n');
  assert.equal(publicMarkdown(example), example);
  assert.equal(publicMarkdown(example, 'mdx'), example);
  const mdx = [
    "import Timer from './Timer'",
    '',
    '公开内容',
    '',
    ':::cap',
    '<Timer label="私密参数" />',
    '',
    '私密文字',
    ':::',
    '',
    '后续文字',
  ].join('\n');
  assert.equal(extractDescription(mdx, 200, 'mdx'), '公开内容 后续文字');
  assert.doesNotMatch(publicMarkdown(mdx, 'mdx'), /私密|cap/);
});

test('Cap blocks protect rendered Markdown and hoisted footnotes, whole-entry Cap removes inner gates', async () => {
  const body = [
    '普通段落',
    '',
    '::::cap',
    '## 内部标题',
    '内容[^n]',
    '',
    ':::cap',
    '**内层**',
    ':::',
    '',
    '[^n]: 内部脚注',
    '::::',
    '',
    '外部尾声',
  ].join('\n');
  const { html } = await renderMarkdown(body);
  const parts = splitCapBlocks(html);
  const visible = parts
    .filter((part) => !part.gated)
    .map((part) => part.html)
    .join('');
  assert.doesNotMatch(visible, /内部|内层|内容|daybook-cap-block/);
  assert.match(visible, /普通段落[\s\S]*外部尾声/);
  const hidden = parts.filter((part) => part.gated);
  assert.equal(hidden.length, 2);
  assert.match(hidden[0].html, /内部标题[\s\S]*<strong>内层<\/strong>/);
  assert.match(hidden[1].html, /内部脚注/);
  const whole = splitCapBlocks(html, true);
  assert.equal(whole.length, 1);
  assert.equal(whole[0].gated, false);
  assert.match(whole[0].html, /普通段落[\s\S]*内部标题[\s\S]*外部尾声[\s\S]*内部脚注/);
  assert.doesNotMatch(whole[0].html, /daybook-cap-block/);
  assert.throws(() => splitCapBlocks('before<daybook-cap-block>missing closing tag'));
});
