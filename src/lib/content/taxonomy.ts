import { ProjectError } from '../errors';

export function uniqueNames(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

export function mappedSlug(mapping: Record<string, string>, name: string): string {
  return Object.hasOwn(mapping, name) ? mapping[name] : encodeURIComponent(name);
}

export function taxonomyItems(kind: 'categories' | 'tags', groups: string[][], mapping: Record<string, string>) {
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const name of group) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const routes = new Map<string, string>();
  return [...counts]
    .map(([name, count]) => {
      const slug = mappedSlug(mapping, name);
      const path = `/${kind}/${decodeURIComponent(slug)}`;
      const previous = routes.get(path);
      if (previous)
        throw new ProjectError(`taxonomy.${kind} 中 "${previous}" 与 "${name}" 的路径冲突：${path}`, 'src/config/site.ts');
      routes.set(path, name);
      return { name, count, slug, href: `/${kind}/${slug}` };
    })
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
