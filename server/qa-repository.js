import { randomUUID } from 'node:crypto';
import { bugReport as legacyBugReport, externalBugKey } from '../shared/bugs.js';
import {
  normalizeCase,
  bugStateFromLegacy,
  legacyBugState,
  caseBugKeys,
} from '../shared/qa-model.js';
import { azureWorkItemId } from '../shared/work-links.js';

const now = () => new Date().toISOString();
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
const sourceBlock = (block) =>
  block.type === 'bug-report' || (block.type === 'qa' && block.kind === 'bugs');
const identity = (row) =>
  externalBugKey(row) || (row.workItemId ? `wi:${row.workItemId}` : `local:${row.id}`);

export function qaRepository(db) {
  const rawPages = async (projectId) =>
    (
      await db
        .prepare('SELECT * FROM pages WHERE project_id = ? ORDER BY position, created_at')
        .all(projectId)
    ).map((page) => ({ ...page, blocks: JSON.parse(page.blocks) }));
  const bugs = (projectId) =>
    db
      .prepare('SELECT * FROM project_bugs WHERE project_id = ? ORDER BY created_at, id')
      .all(projectId);
  async function event(projectId, type, id, actor, action, previous, next) {
    await db
      .prepare(
        'INSERT INTO audit_events (id, project_id, entity_type, entity_id, actor_id, action, previous_value, next_value, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        randomUUID(),
        projectId,
        type,
        id,
        actor || null,
        action,
        JSON.stringify(previous),
        JSON.stringify(next),
        now(),
      );
  }
  async function create(projectId, key, row, pageId, actor) {
    const externalKey = externalBugKey(row) || (row.workItemId ? `wi:${row.workItemId}` : null);
    const localKey = row.local_key || (!externalKey && key.startsWith('local:') ? key : null);
    const existing = await db
      .prepare(
        'SELECT * FROM project_bugs WHERE project_id = ? AND (identity_key = ? OR external_key = ? OR local_key = ?)',
      )
      .get(projectId, key, externalKey, localKey);
    if (existing) return existing;
    const id = randomUUID(),
      date = now();
    const state = row.state || bugStateFromLegacy(row.status);
    await db
      .prepare(
        'INSERT INTO project_bugs (id, project_id, identity_key, external_key, local_key, title, state, external_id, url, note, history, classification, source_page_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        id,
        projectId,
        key.startsWith('bug:') ? key : `bug:${id}`,
        externalKey,
        localKey,
        row.title || '',
        state,
        azureWorkItemId(row.url) || row.workItemId || '',
        row.url || '',
        row.note || '',
        row.history || '',
        row.classification || '',
        pageId || null,
        date,
        date,
      );
    await event(projectId, 'bug', id, actor, 'created', null, { title: row.title || '', state });
    return db.prepare('SELECT * FROM project_bugs WHERE id = ?').get(id);
  }
  async function ensure(projectId) {
    await db.transaction(async () => {
      const project = await db.prepare('SELECT user_id FROM projects WHERE id = ?').get(projectId);
      if (!project) return;
      await db.lockUser(project.user_id);
      if (
        await db
          .prepare('SELECT project_id FROM consistency_migrations WHERE project_id = ?')
          .get(projectId)
      )
        return;
      const pages = await rawPages(projectId);
      const legacy = legacyBugReport(pages);
      const connections = new Map();
      for (const bug of legacy) {
        const origin =
          bug.members.find((member) =>
            sourceBlock(
              pages
                .find((page) => page.id === member.pageId)
                .blocks.find((block) => block.id === member.blockId),
            ),
          )?.pageId || bug.members[0]?.pageId;
        const created = await create(projectId, bug.key, bug, origin, null);
        const sources = bug.members
          .map((member) => {
            const page = pages.find((p) => p.id === member.pageId);
            const block = page.blocks.find((b) => b.id === member.blockId);
            const row = block.rows.find((r) => r.id === member.rowId);
            return sourceBlock(block)
              ? { page: page.title, status: row.status, note: row.note || '' }
              : null;
          })
          .filter(Boolean);
        const conflict =
          new Set(sources.map((row) => bugStateFromLegacy(row.status))).size > 1 ||
          new Set(sources.map((row) => row.note).filter(Boolean)).size > 1;
        if (conflict) {
          await db
            .prepare(
              'UPDATE project_bugs SET requires_review = 1, source_conflicts = ? WHERE id = ?',
            )
            .run(JSON.stringify(sources), created.id);
          await event(projectId, 'bug', created.id, null, 'migration-source-conflict', sources, {
            state: created.state,
          });
        }
        for (const member of bug.members)
          connections.set(
            `${member.pageId}/${member.blockId}/${member.rowId}`,
            created.identity_key,
          );
      }
      for (const page of pages) {
        if (!page.blocks.some((block) => block.type === 'qa' || block.type === 'bug-report'))
          continue;
        await event(
          projectId,
          'page-snapshot',
          page.id,
          null,
          'consistency-migration',
          { blocks: page.blocks, version: page.version },
          null,
        );
        const blocks = page.blocks.map((block) => {
          if (sourceBlock(block))
            return {
              ...block,
              rows: block.rows.map((row) => ({
                id: row.id,
                bugKey: connections.get(`${page.id}/${block.id}/${row.id}`) || identity(row),
              })),
            };
          if (block.type !== 'qa' || block.kind !== 'cases') return block;
          return {
            ...block,
            rows: block.rows.map((row) => {
              const { defect, ...clean } = normalizeCase(row);
              return {
                ...clean,
                ...(connections.has(`${page.id}/${block.id}/${row.id}`)
                  ? { bugKey: connections.get(`${page.id}/${block.id}/${row.id}`) }
                  : {}),
              };
            }),
          };
        });
        await db
          .prepare('UPDATE pages SET blocks = ?, version = version + 1 WHERE id = ?')
          .run(JSON.stringify(blocks), page.id);
      }
      await db
        .prepare('INSERT INTO consistency_migrations (project_id, applied_at) VALUES (?, ?)')
        .run(projectId, now());
    });
  }
  async function hydrate(projectId, pages) {
    const records = await bugs(projectId);
    const map = new Map(records.map((bug) => [bug.identity_key, bug]));
    const hydrated = pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => {
        if (!sourceBlock(block) && !(block.type === 'qa' && block.kind === 'cases')) return block;
        return {
          ...block,
          rows: block.rows.map((row) => {
            const bug = map.get(row.bugKey);
            if (sourceBlock(block))
              return bug
                ? {
                    ...row,
                    title: bug.title,
                    status: legacyBugState(bug.state),
                    state: bug.state,
                    workItemId: bug.external_id,
                    url: bug.url,
                    note: bug.note,
                    history: bug.history,
                    classification: bug.classification,
                    bugVersion: bug.version,
                  }
                : row;
            const linked = caseBugKeys(row)
              .map((key) => map.get(key))
              .filter(Boolean)
              .map((bug) => ({
                id: bug.identity_key,
                title: bug.title,
                state: bug.state,
                status: legacyBugState(bug.state),
                url: bug.url,
                workItemId: bug.external_id,
                note: bug.note,
                history: bug.history,
              }));
            const { defect, defects, bugId, ...clean } = normalizeCase(row);
            return {
              ...clean,
              bugKeys: linked.map((bug) => bug.id),
              bugKey: linked[0]?.id || '',
              defects: linked,
              ...(linked[0] ? { defect: linked[0], bugId: linked[0].workItemId } : {}),
            };
          }),
        };
      }),
    }));
    const activePages = new Set(pages.map((page) => page.id));
    const dtos = records
      .map((bug) => {
        const members = [],
          cases = [];
        for (const page of hydrated)
          for (const block of page.blocks)
            for (const row of block.rows || []) {
              const isCase = block.type === 'qa' && block.kind === 'cases';
              if (
                isCase
                  ? !caseBugKeys(row).includes(bug.identity_key)
                  : row.bugKey !== bug.identity_key
              )
                continue;
              members.push({
                pageId: page.id,
                blockId: block.id,
                rowId: row.id,
                version: page.version,
              });
              if (isCase)
                cases.push({
                  pageId: page.id,
                  pageTitle: page.title,
                  rowId: row.id,
                  reference: row.reference,
                  title: row.title,
                  status: row.status,
                  result: row.result,
                  disposition: row.disposition,
                });
            }
        return {
          id: bug.id,
          key: bug.identity_key,
          title: bug.title,
          state: bug.state,
          status: legacyBugState(bug.state),
          workItemId: bug.external_id,
          url: bug.url,
          note: bug.note,
          history: bug.history,
          classification: bug.classification,
          version: bug.version,
          revision: String(bug.version),
          updatedAt: bug.updated_at,
          originPageId: bug.source_page_id,
          requiresReview: Boolean(bug.requires_review),
          sourceConflicts: JSON.parse(bug.source_conflicts),
          members,
          cases,
        };
      })
      .filter((bug) => bug.members.length || activePages.has(bug.originPageId));
    return hydrated.map((page) => ({
      ...page,
      bugRecords: dtos.filter(
        (bug) =>
          bug.originPageId === page.id || bug.members.some((member) => member.pageId === page.id),
      ),
    }));
  }
  async function update(projectId, key, revision, patch, actor) {
    const bug = await db
      .prepare('SELECT * FROM project_bugs WHERE project_id = ? AND identity_key = ?')
      .get(projectId, key);
    if (!bug) fail('NOT_FOUND', 404);
    if (String(bug.version) !== String(revision)) fail('VERSION_CONFLICT');
    const next = {
      title: patch.title ?? bug.title,
      state:
        patch.status &&
        patch.status !== legacyBugState(bug.state) &&
        (!patch.state || patch.state === bug.state)
          ? bugStateFromLegacy(patch.status)
          : patch.state || bug.state,
      note: patch.note ?? bug.note,
      history: patch.history ?? bug.history,
      external_id: patch.workItemId ?? bug.external_id,
      url: patch.url ?? bug.url,
    };
    const extracted = azureWorkItemId(next.url);
    if (extracted && next.external_id && next.external_id !== extracted)
      fail('BUG_LINK_MISMATCH', 400);
    if (extracted) next.external_id = extracted;
    const candidate =
      externalBugKey({ url: next.url }) || (next.external_id ? `wi:${next.external_id}` : null);
    if (
      candidate &&
      (await db
        .prepare(
          'SELECT id FROM project_bugs WHERE project_id = ? AND external_key = ? AND id <> ?',
        )
        .get(projectId, candidate, bug.id))
    )
      fail('DUPLICATE_BUG');
    const result = await db
      .prepare(
        'UPDATE project_bugs SET title = ?, state = ?, note = ?, history = ?, external_id = ?, url = ?, external_key = ?, requires_review = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?',
      )
      .run(
        next.title,
        next.state,
        next.note,
        next.history,
        next.external_id,
        next.url,
        candidate,
        patch.state || patch.status ? 0 : bug.requires_review,
        now(),
        bug.id,
        bug.version,
      );
    if (!result.changes) fail('VERSION_CONFLICT');
    await event(
      projectId,
      'bug',
      bug.id,
      actor,
      'updated',
      {
        title: bug.title,
        state: bug.state,
        note: bug.note,
        history: bug.history,
        external_id: bug.external_id,
        url: bug.url,
      },
      next,
    );
  }
  async function writeBlocks(projectId, pageId, input, previous, actor) {
    const oldRows = new Map(
      previous.flatMap((block) => (block.rows || []).map((row) => [row.id, row])),
    );
    const stored = [];
    for (const block of input) {
      if (!sourceBlock(block) && !(block.type === 'qa' && block.kind === 'cases')) {
        stored.push(block);
        continue;
      }
      const rows = [];
      for (const incoming of block.rows) {
        const old = oldRows.get(incoming.id);
        if (sourceBlock(block)) {
          let key = incoming.bugKey || old?.bugKey || identity(incoming);
          const existing = await db
            .prepare(
              'SELECT * FROM project_bugs WHERE project_id = ? AND (identity_key = ? OR external_key = ? OR local_key = ?)',
            )
            .get(projectId, key, identity(incoming), identity(incoming));
          if (existing) key = existing.identity_key;
          if (!existing) key = (await create(projectId, key, incoming, pageId, actor)).identity_key;
          else if (!old && existing.state === 'unconfirmed')
            await update(projectId, key, existing.version, incoming, actor);
          else if (old?.bugKey) {
            const changed = ['title', 'status', 'note', 'history'].some(
              (field) =>
                incoming[field] !==
                (field === 'status' ? legacyBugState(existing.state) : existing[field]),
            );
            // A page save with a stale projection must never overwrite a newer bug.
            if (changed) await update(projectId, key, incoming.bugVersion, incoming, actor);
          }
          rows.push({ id: incoming.id, bugKey: key });
          continue;
        }
        const normalized = normalizeCase(incoming, old);
        const explicitLinks = Array.isArray(incoming.bugKeys);
        let key = explicitLinks ? '' : incoming.bugKey;
        if (!explicitLinks) {
          if (!key && !incoming.result && incoming.workItemId) {
            const linked = await db
              .prepare(
                'SELECT identity_key FROM project_bugs WHERE project_id = ? AND (identity_key = ? OR external_key = ?)',
              )
              .get(projectId, identity(incoming), identity(incoming));
            if (linked) key = linked.identity_key;
          }
          if (!key && incoming.defect) {
            key = incoming.defect.id;
            key = (
              await create(
                projectId,
                key,
                {
                  ...incoming.defect,
                  url: incoming.defect.url || incoming.url,
                  workItemId: incoming.defect.workItemId || incoming.workItemId,
                },
                pageId,
                actor,
              )
            ).identity_key;
          }
          // Legacy clients used the work-item column for defects. Modern execution failures do not imply bugs.
          if (
            !key &&
            !incoming.result &&
            ['FAIL', 'BUG', 'BUG RELACIONADO'].includes(incoming.status) &&
            incoming.workItemId
          ) {
            key = identity(incoming);
            key = (
              await create(projectId, key, { ...incoming, status: 'POR CONFIRMAR' }, pageId, actor)
            ).identity_key;
          }
        }
        const keys = [
          ...new Set(
            explicitLinks ? incoming.bugKeys : [...(old?.bugKeys || []), ...(key ? [key] : [])],
          ),
        ];
        for (const linkedKey of keys)
          if (
            !(await db
              .prepare('SELECT id FROM project_bugs WHERE project_id = ? AND identity_key = ?')
              .get(projectId, linkedKey))
          )
            fail('NOT_FOUND', 404);
        const { defect, defects, bugId, bugVersion, bugKey, bugKeys, ...clean } = normalized;
        rows.push({ ...clean, bugKeys: keys, ...(keys.length ? { bugKey: keys[0] } : {}) });
        const fields = [
          'result',
          'disposition',
          'title',
          'reference',
          'caseId',
          'storyId',
          'storyUrl',
          'note',
          'history',
          'bugKey',
          'bugKeys',
        ];
        const before = Object.fromEntries(fields.map((field) => [field, old?.[field] ?? null]));
        const after = Object.fromEntries(
          fields.map((field) => [field, rows.at(-1)[field] ?? null]),
        );
        if (JSON.stringify(before) !== JSON.stringify(after))
          await event(
            projectId,
            'case',
            incoming.id,
            actor,
            old ? 'updated' : 'created',
            old ? before : null,
            after,
          );
      }
      stored.push({ ...block, rows });
    }
    return stored;
  }
  async function copyProject(sourceId, targetId, actor) {
    await ensure(sourceId);
    await ensure(targetId);
    for (const bug of await bugs(sourceId))
      await create(
        targetId,
        bug.identity_key,
        { ...bug, workItemId: bug.external_id },
        null,
        actor,
      );
  }
  async function initialize() {
    for (const project of await db.prepare('SELECT id FROM projects').all())
      await ensure(project.id);
  }
  return { ensure, initialize, hydrate, writeBlocks, update, event, copyProject };
}
