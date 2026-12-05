import { sources } from '../sources.js';

// 실패한 출처는 이전 데이터를 유지하고, 성공한 출처만 통째로 갱신합니다.
export function mergeSnapshots(previous, updates, generatedAt) {
  const groups = sources.map((source) => ({
    source,
    items: updates[source.id] ?? (previous?.items || []).filter((item) => (item.sourceId || 'yeoshin') === source.id),
  })).filter((group) => group.items.length);
  const items = [];
  const longest = Math.max(0, ...groups.map((group) => group.items.length));
  for (let index = 0; index < longest; index++)
    for (const group of groups) if (group.items[index]) items.push(group.items[index]);
  return {
    version: 2, generatedAt, sourceCount: groups.length,
    sources: groups.map(({ source, items }) => ({
      id: source.id, name: source.name, kind: source.kind, home: source.origin,
      itemCount: items.length, optionCount: items.reduce((sum, item) => sum + item.options.length, 0),
      collectedAt: items.map((item) => item.crawledAt).sort()[0],
    })),
    items,
  };
}
