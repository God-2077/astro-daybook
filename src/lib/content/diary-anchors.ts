import { type DefaultTreeAdapterTypes, parseFragment } from 'parse5';

const references = new Set([
  'for',
  'headers',
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-details',
  'aria-owns',
  'aria-flowto',
  'aria-activedescendant',
  'aria-errormessage',
]);

/** 仅改正文内互相引用的属性，保留 Astro 水合脚本、组件参数及外部锚点原文。 */
export function scopeDiaryAnchors(html: string, url: string): string {
  if (!/\bid\s*=/i.test(html)) return html;
  const prefix = `diary-${Buffer.from(url).toString('base64url')}-`;
  const ids = new Set<string>();
  const elements: DefaultTreeAdapterTypes.Element[] = [];
  function collect(parent: DefaultTreeAdapterTypes.ParentNode) {
    for (const child of parent.childNodes) {
      if (!('attrs' in child)) continue;
      elements.push(child);
      const id = child.attrs.find((attr) => attr.name === 'id')?.value;
      if (id) ids.add(id);
      collect(child);
    }
  }
  collect(parseFragment(html, { sourceCodeLocationInfo: true }));
  const edits: { start: number; end: number; text: string }[] = [];
  for (const element of elements) {
    for (const { name, value, prefix: namespace } of element.attrs) {
      const location = element.sourceCodeLocation?.attrs?.[name];
      if (!location || namespace || !value) continue;
      let next = value;
      if (name === 'id') next = prefix + value;
      else if (references.has(name)) next = value.replace(/\S+/g, (id) => (ids.has(id) ? prefix + id : id));
      else if (name === 'href' && value.startsWith('#')) {
        let id = value.slice(1);
        try {
          id = decodeURIComponent(id);
        } catch {
          continue;
        }
        if (ids.has(id)) next = `#${prefix}${value.slice(1)}`;
      }
      if (next !== value) {
        const escaped = next.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
        edits.push({ start: location.startOffset, end: location.endOffset, text: `${name}="${escaped}"` });
      }
    }
  }
  let result = '';
  let cursor = 0;
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    result += html.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + html.slice(cursor);
}
