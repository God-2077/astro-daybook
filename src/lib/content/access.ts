import type { AnyEntry } from '../../types/content';

/** 对外输出时共用同一条规则。只有 password 才需要加密。 */
export function isProtected(entry: AnyEntry): boolean {
  return Boolean(entry.data.password || entry.data.cap);
}
