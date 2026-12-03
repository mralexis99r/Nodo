import { tasksIn } from '../shared/daily-work.js';

export function validateTaskChange(pages, pageId, blocks, previous = []) {
  const old = new Map(tasksIn([{ id: pageId, blocks: previous }]).map((r) => [r.id, r]));
  const all = new Map(
    tasksIn([...pages.filter((p) => p.id !== pageId), { id: pageId, blocks }]).map((r) => [
      r.id,
      r,
    ]),
  );
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 400 });
  };
  for (const row of tasksIn([{ id: pageId, blocks }])) {
    const dependencyChanged =
      row.dependencyId && row.dependencyId !== old.get(row.id)?.dependencyId;
    if (dependencyChanged) {
      const visited = new Set([row.id]);
      let id = row.dependencyId;
      while (id) {
        if (visited.has(id)) fail('DEPENDENCY_CYCLE');
        visited.add(id);
        const target = all.get(id);
        if (!target) fail('INVALID_DEPENDENCY');
        id = target.dependencyId;
      }
    }
    if (
      row.status === 'done' &&
      old.get(row.id)?.status !== 'done' &&
      row.dependencyId &&
      all.get(row.dependencyId)?.status !== 'done'
    )
      fail('DEPENDENCY_INCOMPLETE');
  }
}
