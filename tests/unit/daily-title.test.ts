import assert from 'node:assert/strict';
import test from 'node:test';

import { siteConfig } from '../../src/config/site';
import { t } from '../../src/i18n/current';
import { formatDisplayDate } from '../../src/lib/content/date';
import { getEntryTitle, renderDailyTitleFallback } from '../../src/lib/content/title';
import type { AnyEntry } from '../../src/types/content';

const date = new Date('2026-10-20T16:00:00.000Z');

function makeEntry(collection: 'daily' | 'post', title: string): AnyEntry {
  return {
    collection,
    slug: '2026/10/21-night',
    url: '/daily/2026/10/21-night',
    body: '窗外有桂花香。明天再出去走走。',
    format: 'md',
    data: { title, date },
  } as unknown as AnyEntry;
}

test('fallback template replaces known placeholders and keeps unknown braces', () => {
  const values = { date: '2026-10-21', slug: '2026/10/21-night', diary: '日记', untitled: '未命名' };

  assert.equal(
    renderDailyTitleFallback('{diary} · {date} / {slug} ({untitled})', values),
    '日记 · 2026-10-21 / 2026/10/21-night (未命名)',
  );
  assert.equal(renderDailyTitleFallback('{unknown} { {date} }', values), '{unknown} { 2026-10-21 }');
});

test('untitled diary uses its configured fallback by position', () => {
  const entry = makeEntry('daily', '  ');
  const displayDate = formatDisplayDate(date, siteConfig.timezone);

  assert.equal(siteConfig.dailyTitleFallback.detail, 'date');
  assert.equal(siteConfig.dailyTitleFallback.archive, 'excerpt');
  assert.equal(siteConfig.dailyTitleFallback.feed, 'date');
  assert.equal(getEntryTitle(entry, 'detail'), displayDate);
  assert.equal(getEntryTitle(entry, 'archive'), '窗外有桂花香。');
  assert.equal(getEntryTitle(entry, 'feed'), displayDate);
});

test('short opening sentences are joined until the archive title has enough letters or digits', () => {
  const entry = makeEntry('daily', '');
  const examples = [
    ['嗯。窗外的桂花开了。明天再去看。', '嗯。窗外的桂花开了。'],
    ['嗯？！好。到了。开始写。还有一段。', '嗯？！好。到了。开始写。'],
    ['Hi! OK. We made it. More later.', 'Hi! OK. We made it.'],
    ['雨停了\n\n我去散步', '雨停了 我去散步'],
  ];
  for (const [body, expected] of examples) {
    entry.body = body;
    assert.equal(getEntryTitle(entry, 'archive'), expected);
  }
});

test('a short public description gets the local entry date if there is no more public summary text', () => {
  const entry = makeEntry('daily', '');
  const displayDate = formatDisplayDate(date, siteConfig.timezone);
  entry.body = '嗯。';
  assert.equal(getEntryTitle(entry, 'archive'), `嗯。 · ${displayDate}`);
  entry.data.description = '小记。';
  assert.equal(getEntryTitle(entry, 'archive'), `小记。 · ${displayDate}`);
  entry.data.title = '晴';
  assert.equal(getEntryTitle(entry, 'archive'), '晴');
});

test('continuing a short sentence respects the archive length limit and image-only fallback', () => {
  const entry = makeEntry('daily', '');
  entry.body = `嗯。${'晴'.repeat(55)}。下一句。`;
  assert.equal(getEntryTitle(entry, 'archive'), `嗯。${'晴'.repeat(46)}…`);
  entry.body = '![风景](photo.webp)';
  assert.equal(getEntryTitle(entry, 'archive'), t('description.emptyDaily', { diary: siteConfig.labels.diary }));
});

test('locked archive previews only use the public description or lock label', () => {
  const entry = makeEntry('daily', '');
  entry.data.password = 'test';
  assert.equal(getEntryTitle(entry, 'archive'), t('description.lockedDaily', { diary: siteConfig.labels.diary }));
  entry.data.description = '一封信。';
  assert.equal(getEntryTitle(entry, 'archive'), `一封信。 · ${formatDisplayDate(date, siteConfig.timezone)}`);
});

test('titled entries keep their title and untitled posts keep the untitled label', () => {
  assert.equal(getEntryTitle(makeEntry('daily', '  夜里散步  '), 'detail'), '夜里散步');
  assert.equal(getEntryTitle(makeEntry('post', ''), 'detail'), t('common.untitled'));
});
