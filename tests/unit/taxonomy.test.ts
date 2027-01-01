import assert from 'node:assert/strict';
import test from 'node:test';
import { taxonomyItems, uniqueNames } from '../../src/lib/content/taxonomy';

test('标签和分类按文章去重并保留首次出现的顺序', () => {
  const names = uniqueNames([' B ', 'A', 'B', '  ', ' A']);
  assert.deepEqual(names, ['B', 'A']);
  assert.deepEqual(
    taxonomyItems('tags', [names, ['A']], {}).map((item) => [item.name, item.count]),
    [
      ['A', 2],
      ['B', 1],
    ],
  );
});

for (const kind of ['tags', 'categories'] as const) {
  test(`${kind} 拒绝自定义路径相互冲突或覆盖默认路径`, () => {
    const groups = [['Alpha'], ['Beta']];
    assert.throws(() => taxonomyItems(kind, groups, { Alpha: 'same', Beta: 'same' }), /Alpha.*Beta.*same/);
    assert.throws(() => taxonomyItems(kind, groups, { Alpha: 'Beta' }), /Alpha.*Beta.*冲突/);
    assert.throws(() => taxonomyItems(kind, [['中文', 'Beta']], { Beta: '中文' }), /中文.*Beta.*冲突/);
  });
}
