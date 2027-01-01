import assert from 'node:assert/strict';
import test from 'node:test';
import { scopeDiaryAnchors } from '../../src/lib/content/diary-anchors';

test('聚合正文仅改写本篇的标题、脚注、回链和关联属性', () => {
  const script = '<script>const sample = \'<a id="note">\'</script>';
  const html = `<h2 id="标题"><a href="#%E6%A0%87%E9%A2%98"></a></h2><a id="ref" href="#note" aria-describedby="note external"></a><aside id="note"><a href="#ref"></a></aside><a href="#external"></a>${script}`;
  const result = scopeDiaryAnchors(html, '/daily/1');
  const prefix = result.match(/id="(diary-.+?-)标题"/)?.[1];
  assert.ok(prefix);
  assert.ok(result.includes(`href="#${prefix}%E6%A0%87%E9%A2%98"`));
  assert.ok(result.includes(`href="#${prefix}note" aria-describedby="${prefix}note external"`));
  assert.ok(result.includes(`id="${prefix}note"><a href="#${prefix}ref"`));
  assert.ok(result.endsWith(`<a href="#external"></a>${script}`));
  assert.equal(result, scopeDiaryAnchors(html, '/daily/1'));
  assert.notEqual(result, scopeDiaryAnchors(html, '/daily/2'));
});
