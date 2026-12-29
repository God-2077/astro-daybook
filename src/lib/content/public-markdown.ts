import { createProcessor } from '@mdx-js/mdx';
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { SKIP, visit } from 'unist-util-visit';
import type { AnyEntry, ContentFormat } from '../../types/content';

// 与正文使用相同的语法解析。通过节点位置删除整块，保留其余原文供摘要和 RSS 使用。
// 代码围栏中的示例、引用、嵌套容器和 MDX 表达式都由解析器判定边界。
const remarkPlugins = [remarkGfm, remarkDirective, remarkMath];
const parsers = {
  md: createProcessor({ format: 'md', remarkPlugins }),
  mdx: createProcessor({ format: 'mdx', remarkPlugins }),
};

export function publicMarkdown(source: string, format: ContentFormat = 'md'): string {
  if (!source.includes(':::cap')) return source;
  const tree = parsers[format].parse(source);
  let result = '';
  let offset = 0;
  visit(tree, 'containerDirective', (node) => {
    if (node.name !== 'cap') return;
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) throw new Error('无法确定 :::cap 的正文范围');
    result += `${source.slice(offset, start)}\n\n`;
    offset = end;
    return SKIP;
  });
  return result + source.slice(offset);
}

// 首页、详情、归档和各路 RSS 会重复读取同一篇内容，复用本次构建的解析结果。
const visibleSources = new WeakMap<AnyEntry, string>();

export function publicEntryMarkdown(entry: AnyEntry): string {
  if (!entry.body.includes(':::cap')) return entry.body;
  const cached = visibleSources.get(entry);
  if (cached !== undefined) return cached;
  const visible = publicMarkdown(entry.body, entry.format);
  visibleSources.set(entry, visible);
  return visible;
}

export function hasCapBlocks(entry: AnyEntry): boolean {
  return publicEntryMarkdown(entry) !== entry.body;
}
