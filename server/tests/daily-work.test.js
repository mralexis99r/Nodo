import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp, headers, registerVerified } from './helpers.js';
import {
  dailyRecords,
  dailySummary,
  localDate,
  workMatches,
  pageSection,
  caseViewMatches,
} from '../../shared/daily-work.js';
import { clonePageBlocks } from '../../shared/clone-pages.js';
import { moduleBlocks } from '../../shared/module-template.js';

const task = (patch = {}) => ({
  id: randomUUID(),
  title: 'Task',
  status: 'todo',
  priority: 'medium',
  ...patch,
});
async function setup(t) {
  const app = createTestApp({ authLimit: 500 });
  await app.locals.ready;
  t.after(() => app.locals.db.close());
  const owner = request.agent(app),
    other = request.agent(app);
  for (const [agent, email] of [
    [owner, 'daily@example.test'],
    [other, 'other-daily@example.test'],
  ])
    await registerVerified(app, agent, {
      name: 'Daily owner',
      email,
      password: 'Daily-work-password-2026',
    });
  const project = (
    await owner.post('/api/projects').set(headers).send({ title: 'Daily project' }).expect(201)
  ).body;
  const add = async (blocks, title = 'Feature') =>
    (
      await owner
        .post(`/api/projects/${project.id}/pages`)
        .set(headers)
        .send({ title, blocks })
        .expect(201)
    ).body;
  const table = (rows) => ({ id: randomUUID(), type: 'table', title: 'Tasks', rows });
  return { app, owner, other, project, add, table };
}

test('daily dates use calendar days, preserve legacy reminders and bound upcoming to seven days', () => {
  const date = '2026-12-03';
  const pending = { pending: true };
  assert.equal(workMatches({ ...pending, date: '2026-12-02' }, 'overdue', date), true);
  assert.equal(workMatches({ ...pending, date }, 'today', date), true);
  assert.equal(workMatches({ ...pending, date: '2026-12-10' }, 'upcoming', date), true);
  assert.equal(workMatches({ ...pending, date: '2026-12-11' }, 'upcoming', date), false);
  assert.equal(workMatches({ pending: false, date }, 'today', date), false);
  assert.equal(localDate(new Date(2026, 11, 3, 0, 1)), '2026-12-03');
  const rows = dailyRecords([
    {
      id: 'p',
      title: 'P',
      pages: [
        {
          id: 'page',
          title: 'Page',
          blocks: [{ type: 'table', rows: [task({ reminderDate: date })] }],
        },
      ],
    },
  ]);
  assert.equal(rows[0].date, date);
  assert.equal(dailySummary(rows, date).views.today, 1);
});

test('work lists separate tasks, cases and canonical bugs and exclude private or trashed work', async (t) => {
  const { app, owner, other, project, add, table } = await setup(t);
  const overdue = task({
    title: 'Overdue',
    dueDate: '2026-12-02',
    owner: 'QA',
    nextAction: 'Review',
  });
  const feature = await add([
    table([
      overdue,
      task({ title: 'Today', dueDate: '2026-12-03' }),
      task({ title: 'Upcoming', dueDate: '2026-12-10' }),
      task({ title: 'Waiting', waitingFor: 'PO' }),
      task({ title: 'Done', status: 'done', dueDate: '2026-12-02' }),
    ]),
    {
      id: randomUUID(),
      type: 'qa',
      kind: 'cases',
      title: 'Cases',
      rows: [
        { id: randomUUID(), title: 'Retest', reference: 'ATC_FT001_Retest', result: 'retest' },
      ],
    },
    {
      id: randomUUID(),
      type: 'bug-report',
      title: 'Bugs',
      rows: [
        {
          id: randomUUID(),
          title: 'Ready bug',
          state: 'ready_retest',
          status: 'EN VALIDACIÓN',
          workItemId: '42',
        },
      ],
    },
  ]);
  const query = '/api/work?date=2026-12-03';
  const pending = (await owner.get(query + '&view=pending').expect(200)).body;
  assert.equal(pending.counts.tasks.total, 5);
  assert.equal(pending.counts.tasks.pending, 4);
  assert.equal(pending.counts.cases.total, 1);
  assert.equal(pending.counts.bugs.total, 1);
  assert.equal(pending.total, 6);
  assert.equal((await owner.get(query + '&view=retest').expect(200)).body.total, 2);
  assert.equal(
    (await owner.get(query + '&view=overdue').expect(200)).body.items[0].title,
    'Overdue',
  );
  assert.equal((await owner.get(query + '&view=upcoming').expect(200)).body.total, 1);
  assert.equal(
    (await owner.get(query + '&kind=tasks&view=retest').expect(200)).body.views.retest,
    0,
  );
  const first = (await owner.get(query + '&view=all&limit=2&page=1').expect(200)).body;
  const second = (await owner.get(query + '&view=all&limit=2&page=2').expect(200)).body;
  assert.equal(first.total, 7);
  assert.equal(new Set([...first.items, ...second.items].map((r) => r.id)).size, 4);
  assert.equal((await other.get(query).expect(200)).body.total, 0);
  await request(app).get(query).expect(401);
  await owner.get(query + '&view=invalid').expect(400);
  const dashboard = (await owner.get('/api/dashboard?date=2026-12-03').expect(200)).body;
  assert.equal(dashboard.daily.counts.tasks.total, 5);
  await owner.delete(`/api/pages/${feature.id}`).set(headers).expect(204);
  assert.equal((await owner.get(query + '&view=all').expect(200)).body.total, 0);
  await owner.post(`/api/pages/${feature.id}/restore`).set(headers).expect(204);
  await owner.delete(`/api/projects/${project.id}`).set(headers).expect(204);
  assert.equal((await owner.get(query + '&view=all').expect(200)).body.total, 0);
});

test('task details survive save and copy; dependencies reject cycles, foreign targets and premature completion', async (t) => {
  const { owner, other, project, add, table } = await setup(t);
  const prerequisite = task({ title: 'Prepare environment' });
  const page = await add([
    table([
      prerequisite,
      task({
        title: 'Validate',
        dependencyId: prerequisite.id,
        dueDate: '2026-12-04',
        owner: 'QA',
        blockedReason: 'Missing credentials',
        waitingFor: 'Dev',
        nextAction: 'Request access',
      }),
    ]),
  ]);
  let edit = structuredClone(page);
  edit.blocks[0].rows[1].status = 'done';
  assert.equal(
    (await owner.put(`/api/pages/${page.id}`).set(headers).send(edit).expect(400)).body.error,
    'DEPENDENCY_INCOMPLETE',
  );
  edit = structuredClone(page);
  edit.blocks[0].rows[0].dependencyId = edit.blocks[0].rows[1].id;
  assert.equal(
    (await owner.put(`/api/pages/${page.id}`).set(headers).send(edit).expect(400)).body.error,
    'DEPENDENCY_CYCLE',
  );
  edit = structuredClone(page);
  edit.blocks[0].rows[1].dependencyId = randomUUID();
  assert.equal(
    (await owner.put(`/api/pages/${page.id}`).set(headers).send(edit).expect(400)).body.error,
    'INVALID_DEPENDENCY',
  );
  edit = structuredClone(page);
  edit.blocks[0].rows.forEach((r) => (r.status = 'done'));
  const saved = (await owner.put(`/api/pages/${page.id}`).set(headers).send(edit).expect(200)).body;
  assert.equal(saved.blocks[0].rows[1].blockedReason, 'Missing credentials');
  assert.equal(saved.blocks[0].rows[1].dueDate, '2026-12-04');
  await other.put(`/api/pages/${page.id}`).set(headers).send(saved).expect(404);
  const copied = (
    await owner.post(`/api/projects/${project.id}/duplicate`).set(headers).expect(201)
  ).body;
  const duplicate = (await owner.get(`/api/projects/${copied.id}`).expect(200)).body.pages[0]
    .blocks[0].rows;
  assert.equal(duplicate[1].dependencyId, duplicate[0].id);
  assert.notEqual(duplicate[0].id, prerequisite.id);
});

test('favorites and named case views persist without replacing one another or crossing account boundaries', async (t) => {
  const { owner, other, project, add } = await setup(t);
  const block = { id: randomUUID(), type: 'qa', kind: 'cases', title: 'Cases', rows: [] };
  const page = await add([block]);
  const url = `/api/projects/${project.id}/workspace`;
  const view = {
    type: 'save-view',
    id: randomUUID(),
    blockId: block.id,
    name: 'Release blockers',
    query: 'Login',
    status: 'all',
    preset: 'blocked',
  };
  await other.patch(url).set(headers).send(view).expect(404);
  await Promise.all([
    owner.patch(url).set(headers).send(view).expect(200),
    owner
      .patch(url)
      .set(headers)
      .send({ type: 'favorite', pageId: page.id, favorite: true })
      .expect(200),
  ]);
  const stored = (await owner.get(`/api/projects/${project.id}`).expect(200)).body.workspace;
  assert.deepEqual(stored.favorites, [page.id]);
  assert.equal(stored.views[0].name, view.name);
  await owner
    .patch(url)
    .set(headers)
    .send({ ...view, blockId: randomUUID() })
    .expect(404);
  await owner
    .patch(url)
    .set(headers)
    .send({ type: 'favorite', pageId: randomUUID(), favorite: true })
    .expect(404);
  await owner.patch(url).set(headers).send({ type: 'delete-view', id: view.id }).expect(200);
  assert.equal(
    (await owner.get(`/api/projects/${project.id}`).expect(200)).body.workspace.favorites.length,
    1,
  );
});

test('module templates and quick views keep QA, development and documentation distinct', () => {
  for (const template of ['qa', 'development']) {
    const blocks = moduleBlocks(template, (key) => key, randomUUID);
    assert.equal(pageSection({ blocks }), 'modules');
    assert.equal(blocks.find((b) => b.type === 'report').scope, 'page');
    assert.ok(blocks.some((b) => b.type === 'bug-report'));
    assert.ok(blocks.some((b) => b.type === 'text'));
  }
  assert.equal(pageSection({ blocks: moduleBlocks('docs', (k) => k, randomUUID) }), 'docs');
  assert.equal(pageSection({ blocks: moduleBlocks('summary', (k) => k, randomUUID) }), 'reports');
  assert.equal(caseViewMatches({ result: 'failed', automation: 'Por ajustar' }, 'script'), true);
  assert.equal(caseViewMatches({ result: 'review', disposition: 'cancelled' }, 'questions'), false);
  const first = task(),
    second = task();
  second.dependencyId = first.id;
  const copied = clonePageBlocks(
    [{ blocks: [{ type: 'table', rows: [first, second] }] }],
    randomUUID,
  )[0].blocks[0].rows;
  assert.equal(copied[1].dependencyId, copied[0].id);
});
