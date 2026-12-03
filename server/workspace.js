import { z } from 'zod';
import { caseViews } from '../shared/daily-work.js';
import { caseResults } from '../shared/qa-model.js';

export const workspaceSchema = `CREATE TABLE IF NOT EXISTS project_workspace (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  settings TEXT NOT NULL DEFAULT '{"favorites":[],"views":[]}'
)`;
export const workspaceAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('favorite'), pageId: z.uuid(), favorite: z.boolean() }),
  z.object({
    type: z.literal('save-view'),
    blockId: z.uuid(),
    id: z.uuid(),
    name: z.string().trim().min(1).max(60),
    query: z.string().max(200),
    status: z.enum(['all', ...caseResults]),
    preset: z.enum(caseViews),
  }),
  z.object({ type: z.literal('delete-view'), id: z.uuid() }),
]);
export function workspaceRepository(db) {
  const read = async (projectId) => {
    const row = await db
      .prepare('SELECT settings FROM project_workspace WHERE project_id = ?')
      .get(projectId);
    return row ? JSON.parse(row.settings) : { favorites: [], views: [] };
  };
  async function apply(projectId, input, pages) {
    const current = await read(projectId);
    if (input.type === 'favorite') {
      if (!pages.some((p) => p.id === input.pageId))
        throw Object.assign(new Error('NOT_FOUND'), { status: 404 });
      current.favorites = current.favorites.filter((id) => id !== input.pageId);
      if (input.favorite) current.favorites.push(input.pageId);
    } else if (input.type === 'delete-view')
      current.views = current.views.filter((v) => v.id !== input.id);
    else {
      if (
        !pages.some((p) =>
          p.blocks.some((b) => b.id === input.blockId && b.type === 'qa' && b.kind === 'cases'),
        )
      )
        throw Object.assign(new Error('NOT_FOUND'), { status: 404 });
      const { type, ...view } = input;
      if (current.views.some((v) => v.id === view.id && v.blockId !== view.blockId))
        throw Object.assign(new Error('NOT_FOUND'), { status: 404 });
      current.views = current.views.filter((v) => v.id !== view.id);
      if (
        current.views.filter((v) => v.blockId === view.blockId).length >= 20 ||
        current.views.length >= 200
      )
        throw Object.assign(new Error('VIEW_LIMIT'), { status: 400 });
      current.views.push(view);
    }
    await db
      .prepare(
        'INSERT INTO project_workspace (project_id, settings) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET settings = excluded.settings',
      )
      .run(projectId, JSON.stringify(current));
    return current;
  }
  return { read, apply };
}
