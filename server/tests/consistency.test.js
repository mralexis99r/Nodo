import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp, headers, registerVerified } from './helpers.js';
import { caseMetrics, normalizeCase } from '../../shared/qa-model.js';
import { bugReport } from '../../shared/bugs.js';
import { summarizeQA } from '../../shared/qa.js';

test('execution, approval and resolved work use separate denominators and never turn a fix into a pass', () => {
  const rows = ['PASS', 'FAIL', 'CORREGIDO', 'CERRADO', 'CANCELADO', 'NO APLICA', 'BLOQUEADO'].map(
    (status) => normalizeCase({ status }),
  );
  const result = caseMetrics(rows);
  assert.deepEqual([result.executionRate, result.approvalRate, result.resolvedRate], [40, 20, 57]);
  assert.equal(rows[2].result, 'retest');
  assert.equal(rows[3].result, 'review');
  assert.equal(result.passed, 1);
  assert.equal(result.executed, 2);
  assert.equal(result.cancelled, 1);
  assert.equal(result.excluded, 1);
  assert.equal(caseMetrics(rows.slice(4, 6)).approvalRate, null);
  assert.equal(caseMetrics([]).resolvedRate, null);
  const modern = summarizeQA([
    {
      blocks: [
        {
          type: 'qa',
          kind: 'cases',
          rows: [{ reference: '', status: 'PASS', result: 'blocked', disposition: 'active' }],
        },
      ],
    },
  ]);
  assert.equal(modern.blocked, 1);
  assert.equal(modern.passed, 0);
});

async function context(t) {
  const app = createTestApp({ authLimit: 500 });
  await app.locals.ready;
  t.after(() => app.locals.db.close());
  const owner = request.agent(app),
    outsider = request.agent(app);
  for (const [agent, email] of [
    [owner, 'consistent@example.test'],
    [outsider, 'outsider@example.test'],
  ])
    await registerVerified(app, agent, {
      name: 'Test owner',
      email,
      password: 'Test-consistency-password-2026',
    });
  const project = (
    await owner.post('/api/projects').set(headers).send({ title: 'Consistency' }).expect(201)
  ).body;
  const add = async (title, blocks) =>
    (
      await owner
        .post(`/api/projects/${project.id}/pages`)
        .set(headers)
        .send({ title, blocks })
        .expect(201)
    ).body;
  const get = async () => (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  const block = (kind, rows) => ({ id: randomUUID(), type: 'qa', title: kind, kind, rows });
  return { app, owner, outsider, project, add, get, block };
}

test('one canonical bug stores the data; cases and source blocks persist references only', async (t) => {
  const { app, owner, project, add, get, block } = await context(t);
  await add('Bugs', [
    block('bugs', [
      {
        id: randomUUID(),
        workItemId: '42',
        url: 'https://dev.azure.com/org/project/_workitems/edit/42',
        title: 'Defect',
        status: 'BUG',
        note: 'Developer note',
      },
    ]),
  ]);
  const bug = bugReport((await get()).pages)[0];
  const page = await add('Feature', [
    block('cases', [
      {
        id: randomUUID(),
        reference: 'ATC_FT001_Login',
        title: 'Login',
        status: 'FAIL',
        result: 'failed',
        storyId: 'HU-17',
        storyUrl: 'https://dev.azure.com/org/project/_workitems/edit/17',
        bugKey: bug.key,
      },
    ]),
  ]);
  const before = page.version;
  const response = await owner
    .put(`/api/projects/${project.id}/bugs`)
    .set(headers)
    .send({
      key: bug.key,
      revision: bug.revision,
      title: 'Defect',
      state: 'ready_retest',
      note: 'Ready in QA',
      history: '',
    })
    .expect(200);
  const latest = response.body.pages.find((p) => p.id === page.id);
  assert.equal(latest.version, before);
  assert.equal(latest.blocks[0].rows[0].result, 'failed');
  assert.equal(latest.blocks[0].rows[0].defect.state, 'ready_retest');
  assert.equal(
    app.locals.db
      .prepare('SELECT count(*) AS n FROM project_bugs WHERE project_id = ?')
      .get(project.id).n,
    1,
  );
  const stored = JSON.parse(
    app.locals.db.prepare('SELECT blocks FROM pages WHERE id = ?').get(page.id).blocks,
  )[0].rows[0];
  assert.equal(stored.defect, undefined);
  assert.equal(stored.bugKey, bug.key);
  assert.equal(stored.storyId, 'HU-17');
  assert.equal(stored.originalStatus, 'FAIL');
  // Saving a case with an old bug projection cannot overwrite the newer bug state or comment.
  page.blocks[0].rows[0].note = 'QA case note';
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  const saved = bugReport((await get()).pages)[0];
  assert.equal(saved.state, 'ready_retest');
  assert.equal(saved.note, 'Ready in QA');
});

test('a modern failed execution and an adjusted script do not create a functional bug or approval', async (t) => {
  const { app, project, add, get, block } = await context(t);
  await add('Automation', [
    block('cases', [
      {
        id: randomUUID(),
        reference: 'ATC_FT001_Login',
        title: 'Login',
        status: 'FAIL',
        result: 'failed',
        classification: 'automation',
        automation: 'fixed',
        storyId: '123',
        storyUrl: 'https://dev.azure.com/org/project/_workitems/edit/123',
      },
    ]),
  ]);
  const data = await get();
  assert.equal(data.summary.qa.failed, 1);
  assert.equal(data.summary.qa.passed, 0);
  assert.equal(data.summary.qa.approvalRate, 0);
  assert.equal(bugReport(data.pages).length, 0);
  assert.equal(
    app.locals.db
      .prepare('SELECT count(*) AS n FROM project_bugs WHERE project_id = ?')
      .get(project.id).n,
    0,
  );
});

test('saving a legacy source without its projected key retains the canonical relationship', async (t) => {
  const { app, owner, project, add, get, block } = await context(t);
  const page = await add('Bugs', [
    block('bugs', [{ id: randomUUID(), title: 'Local defect', status: 'BUG' }]),
  ]);
  const key = page.blocks[0].rows[0].bugKey;
  delete page.blocks[0].rows[0].bugKey;
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  assert.equal(bugReport((await get()).pages)[0].key, key);
  assert.equal(
    app.locals.db
      .prepare('SELECT count(*) AS n FROM project_bugs WHERE project_id = ?')
      .get(project.id).n,
    1,
  );
});

test('correcting a bug link retains its relationships and prevents duplicate external identities', async (t) => {
  const { owner, project, add, get, block } = await context(t);
  await add('Bugs', [
    block('bugs', [
      {
        id: randomUUID(),
        title: 'First',
        status: 'BUG',
        url: 'https://dev.azure.com/org/project/_workitems/edit/42',
      },
      {
        id: randomUUID(),
        title: 'Second',
        status: 'BUG',
        url: 'https://dev.azure.com/org/project/_workitems/edit/43',
      },
    ]),
  ]);
  const bug = bugReport((await get()).pages).find((b) => b.workItemId === '42');
  const input = {
    key: bug.key,
    revision: bug.revision,
    title: bug.title,
    state: 'active',
    note: '',
    history: '',
    workItemId: '123',
    url: 'https://dev.azure.com/org/project/_workitems/edit/123',
  };
  await owner
    .put(`/api/projects/${project.id}/bugs`)
    .set(headers)
    .send({ ...input, workItemId: '124' })
    .expect(400);
  await owner
    .put(`/api/projects/${project.id}/bugs`)
    .set(headers)
    .send({
      ...input,
      workItemId: '43',
      url: 'https://dev.azure.com/org/project/_workitems/edit/43',
    })
    .expect(409);
  await owner.put(`/api/projects/${project.id}/bugs`).set(headers).send(input).expect(200);
  const revised = bugReport((await get()).pages).find((b) => b.id === bug.id);
  assert.equal(revised.key, bug.key);
  assert.equal(revised.workItemId, '123');
  await add('Another view', [
    block('bugs', [{ id: randomUUID(), title: 'Same bug', status: 'BUG', url: input.url }]),
  ]);
  assert.equal(bugReport((await get()).pages).length, 2);
  await add('Previously mistyped ID', [
    block('bugs', [
      {
        id: randomUUID(),
        title: 'Actual 42',
        status: 'BUG',
        url: 'https://dev.azure.com/org/project/_workitems/edit/42',
      },
    ]),
  ]);
  assert.equal(bugReport((await get()).pages).length, 3);
});

test('sharing a case note is explicit, append-only for earlier notes, audited and private', async (t) => {
  const { owner, outsider, project, add, get, block } = await context(t);
  await add('Bugs', [
    block('bugs', [
      {
        id: randomUUID(),
        title: 'Defect',
        status: 'BUG',
        workItemId: '42',
        note: 'Developer note',
      },
    ]),
  ]);
  const bug = bugReport((await get()).pages)[0];
  const page = await add('Feature', [
    block('cases', [
      {
        id: randomUUID(),
        reference: 'ATC_FT001_Login',
        title: 'Login',
        result: 'failed',
        status: 'FAIL',
        bugKey: bug.key,
        note: 'Observed again',
      },
    ]),
  ]);
  const input = { pageId: page.id, blockId: page.blocks[0].id, rowId: page.blocks[0].rows[0].id };
  const path = `/api/projects/${project.id}/bugs/share-note`;
  await outsider.post(path).set(headers).send(input).expect(404);
  await owner.post(path).set(headers).send(input).expect(200);
  await owner.post(path).set(headers).send(input).expect(200);
  const saved = bugReport((await get()).pages)[0];
  assert.equal(saved.note, 'Developer note\n\nATC_FT001: Observed again');
  const historyPath = `/api/projects/${project.id}/history?type=bug&id=${bug.id}`;
  await outsider.get(historyPath).expect(404);
  const history = (await owner.get(historyPath).expect(200)).body.items;
  assert.equal(history.length, 2);
  assert.ok(
    history.every(
      (entry) => entry.author === 'Test owner' && !Number.isNaN(Date.parse(entry.createdAt)),
    ),
  );
  assert.equal(history.find((entry) => entry.previous)?.previous.note, 'Developer note');
});

test('legacy migration snapshots preserve every field, flag conflicting sources and run only once', async (t) => {
  const { app, project, get, block } = await context(t);
  const blocks = [
    block('cases', [
      {
        id: randomUUID(),
        reference: 'ATC_FT001_Login',
        title: 'Login',
        status: 'CORREGIDO',
        history: 'Original history',
        workItemId: '42',
      },
    ]),
    block('bugs', [
      { id: randomUUID(), workItemId: '42', title: 'Defect', status: 'BUG', note: 'Note A' },
      { id: randomUUID(), workItemId: '42', title: 'Defect', status: 'CERRADO', note: 'Note B' },
    ]),
  ];
  const id = randomUUID(),
    date = '2026-01-01T00:00:00Z';
  app.locals.db
    .prepare(
      'INSERT INTO pages (id,project_id,title,icon,status,blocks,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    )
    .run(id, project.id, 'Legacy', 'code', 'todo', JSON.stringify(blocks), 0, date, date);
  const data = await get();
  const row = data.pages[0].blocks[0].rows[0];
  assert.equal(row.result, 'retest');
  assert.equal(row.originalStatus, 'CORREGIDO');
  assert.equal(row.history, 'Original history');
  const migrated = bugReport(data.pages)[0];
  assert.equal(migrated.requiresReview, true);
  assert.equal(migrated.sourceConflicts.length, 2);
  const snapshot = app.locals.db
    .prepare(
      "SELECT previous_value FROM audit_events WHERE entity_type='page-snapshot' AND entity_id=?",
    )
    .get(id);
  assert.deepEqual(JSON.parse(snapshot.previous_value).blocks, blocks);
  const twice = await get();
  assert.equal(twice.pages[0].version, data.pages[0].version);
  assert.equal(twice.pages[0].updated_at, date);
  const stored = JSON.parse(
    app.locals.db.prepare('SELECT blocks FROM pages WHERE id=?').get(id).blocks,
  );
  assert.deepEqual(Object.keys(stored[1].rows[0]).sort(), ['bugKey', 'id']);
});

test('a failed manual case retains two bugs, independent outcomes, per-bug notes and reversible links', async (t) => {
  const { app, owner, outsider, project, add, get, block } = await context(t);
  const ids = ['398624', '398626'];
  await add('Bugs', [
    block(
      'bugs',
      ids.map((id, index) => ({
        id: randomUUID(),
        workItemId: id,
        title: index ? 'English empty-results message' : 'Missing Local option',
        url: `https://dev.azure.com/org/project/_workitems/edit/${id}`,
        status: 'BUG',
        note: `Original ${id}`,
      })),
    ),
  ]);
  const bugs = bugReport((await get()).pages).sort((a, b) =>
    a.workItemId.localeCompare(b.workItemId),
  );
  const keys = bugs.map((bug) => bug.key);
  let page = await add('Feature', [
    block('cases', [
      {
        id: randomUUID(),
        reference: 'MTC_FT_005',
        title: 'Local search',
        sourceCaseId: '397932',
        result: 'failed',
        status: 'FAIL',
        bugKey: keys[0],
        note: 'Still failing',
        history: 'Keep history',
      },
    ]),
  ]);
  const row = () => page.blocks[0].rows[0];
  const save = async () => {
    page = (await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200)).body;
  };
  // Old single-bug records are projected as a list without requiring a database migration.
  assert.deepEqual(row().bugKeys, [keys[0]]);
  row().bugKeys.push(keys[1], keys[1]);
  await save();
  assert.deepEqual(row().bugKeys, keys);
  assert.deepEqual(
    row().defects.map((bug) => bug.workItemId),
    ids,
  );
  let report = bugReport((await get()).pages).sort((a, b) =>
    a.workItemId.localeCompare(b.workItemId),
  );
  assert.deepEqual(
    report.map((bug) => bug.cases.length),
    [1, 1],
  );
  assert.ok(report.every((bug) => bug.cases[0].result === 'failed'));
  const shared = { pageId: page.id, blockId: page.blocks[0].id, rowId: row().id, bugKey: keys[1] };
  await outsider
    .post(`/api/projects/${project.id}/bugs/share-note`)
    .set(headers)
    .send(shared)
    .expect(404);
  await owner
    .post(`/api/projects/${project.id}/bugs/share-note`)
    .set(headers)
    .send({ ...shared, bugKey: undefined })
    .expect(404);
  await owner
    .post(`/api/projects/${project.id}/bugs/share-note`)
    .set(headers)
    .send(shared)
    .expect(200);
  report = bugReport((await get()).pages).sort((a, b) => a.workItemId.localeCompare(b.workItemId));
  assert.equal(report[0].note, 'Original 398624');
  assert.match(report[1].note, /Still failing/);
  const changed = (
    await owner
      .put(`/api/projects/${project.id}/bugs`)
      .set(headers)
      .send({
        key: keys[0],
        revision: report[0].revision,
        title: report[0].title,
        state: 'closed',
        note: report[0].note,
        history: 'Validated fix',
      })
      .expect(200)
  ).body;
  page = changed.pages.find((p) => p.id === page.id);
  assert.equal(row().result, 'failed');
  assert.deepEqual(
    row().defects.map((bug) => bug.state),
    ['closed', 'active'],
  );
  const stale = structuredClone(page);
  row().bugKeys = [keys[1]]; // The stale singular projection must not reattach the first bug.
  await save();
  assert.deepEqual(row().bugKeys, [keys[1]]);
  report = bugReport((await get()).pages).sort((a, b) => a.workItemId.localeCompare(b.workItemId));
  assert.deepEqual(
    report.map((bug) => bug.cases.length),
    [0, 1],
  );
  await owner.put(`/api/pages/${page.id}`).set(headers).send(stale).expect(409);
  row().bugKeys = [];
  await save();
  assert.equal(row().defect, undefined);
  assert.deepEqual(row().defects, []);
  await save();
  assert.ok(
    bugReport((await get()).pages)
      .sort((a, b) => a.workItemId.localeCompare(b.workItemId))
      .every((bug) => bug.cases.length === 0),
  );
  assert.equal(row().result, 'failed');
  assert.equal(row().history, 'Keep history');
  const stored = JSON.parse(
    app.locals.db.prepare('SELECT blocks FROM pages WHERE id = ?').get(page.id).blocks,
  )[0].rows[0];
  assert.equal(stored.defects, undefined);
  assert.equal(
    app.locals.db
      .prepare('SELECT count(*) AS n FROM project_bugs WHERE project_id = ?')
      .get(project.id).n,
    2,
  );
  // Duplicating a page preserves both relationships while the case remains independently failed.
  row().bugKeys = keys;
  await save();
  const copy = await owner
    .post(`/api/pages/${page.id}/duplicate`)
    .set(headers)
    .send({})
    .expect(201);
  assert.deepEqual(copy.body.blocks[0].rows[0].bugKeys, keys);
  assert.ok(
    bugReport((await get()).pages)
      .sort((a, b) => a.workItemId.localeCompare(b.workItemId))
      .every((bug) => bug.cases.length === 2),
  );
  const duplicated = (
    await owner.post(`/api/projects/${project.id}/duplicate`).set(headers).send({}).expect(201)
  ).body;
  const duplicatedPages = (await owner.get(`/api/projects/${duplicated.id}`).expect(200)).body
    .pages;
  assert.ok(bugReport(duplicatedPages).every((bug) => bug.cases.length === 2));
  assert.ok(
    duplicatedPages
      .filter((p) => p.blocks.some((b) => b.kind === 'cases'))
      .every((p) => p.blocks[0].rows[0].result === 'failed'),
  );
});

test('a case cannot link bugs from another project and invalid batches do not drop existing links', async (t) => {
  const { owner, project, add, get, block } = await context(t);
  const source = await add('Bugs', [
    block('bugs', [{ id: randomUUID(), title: 'Local', status: 'BUG' }]),
  ]);
  const key = source.blocks[0].rows[0].bugKey;
  const page = await add('Feature', [
    block('cases', [{ id: randomUUID(), title: 'Case', result: 'failed', bugKeys: [key] }]),
  ]);
  const foreign = (
    await owner.post('/api/projects').set(headers).send({ title: 'Another project' }).expect(201)
  ).body;
  const elsewhere = (
    await owner
      .post(`/api/projects/${foreign.id}/pages`)
      .set(headers)
      .send({
        title: 'Bugs',
        blocks: [block('bugs', [{ id: randomUUID(), title: 'Foreign', status: 'BUG' }])],
      })
      .expect(201)
  ).body;
  page.blocks[0].rows[0].bugKeys.push(elsewhere.blocks[0].rows[0].bugKey);
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(404);
  const saved = (await get()).pages.find((p) => p.id === page.id);
  assert.deepEqual(saved.blocks[0].rows[0].bugKeys, [key]);
  assert.equal(saved.version, page.version);
  assert.equal(bugReport((await get()).pages).length, 1);
});
