import idle from 'astro/runtime/client/idle.prebuilt.js';
import load from 'astro/runtime/client/load.prebuilt.js';
import media from 'astro/runtime/client/media.prebuilt.js';
import only from 'astro/runtime/client/only.prebuilt.js';
import visible from 'astro/runtime/client/visible.prebuilt.js';
import island from 'astro/runtime/server/astro-island.prebuilt.js';
import islandDev from 'astro/runtime/server/astro-island.prebuilt-dev.js';
import { ISLAND_STYLES } from 'astro/runtime/server/astro-island-styles.js';

// Astro 每页只输出一次水合运行时。若它恰好出现在某个受保护的 slot 内，
// 搜索面板和其他日记就会依赖这篇日记先解锁。只提取当前 Astro 自带的
// 固定脚本与样式，不把正文脚本、组件参数或其他用户内容移到公开区域。
const sharedTags = [
  `<style>${ISLAND_STYLES}</style>`,
  ...[idle, load, media, only, visible, island, islandDev].map((script) => `<script>${script}</script>`),
];

export function encodeCapContent(html: string) {
  let shared = '';
  for (const tag of sharedTags) {
    if (!html.includes(tag)) continue;
    shared += tag;
    html = html.replaceAll(tag, '');
  }
  return { shared, encoded: Buffer.from(html, 'utf8').toString('base64') };
}

/** 只切分指令生成的边界，保留 Astro 渲染后的组件、脚本与空白。嵌套的块共用外层验证。 */
export function splitCapBlocks(html: string, wholeEntry = false) {
  const parts: { html: string; gated: boolean }[] = [];
  let depth = 0;
  let offset = 0;
  let current = '';
  for (const marker of html.matchAll(/<(\/?)daybook-cap-block>/g)) {
    current += html.slice(offset, marker.index);
    offset = marker.index + marker[0].length;
    const closing = Boolean(marker[1]);
    if (!wholeEntry && depth === (closing ? 1 : 0) && current) {
      parts.push({ html: current, gated: closing });
      current = '';
    }
    depth += closing ? -1 : 1;
    if (depth < 0) throw new Error('多余的 :::cap 结束标记');
  }
  if (depth || html.includes('<daybook-cap-block ')) throw new Error('无法识别 :::cap 内容边界');
  parts.push({ html: current + html.slice(offset), gated: false });
  return parts;
}
