import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { createPostgresStorage, postgresOptions, postgresSql, createStorage } from '../storage.js';
import { createTestApp, registerVerified, headers } from './helpers.js';
import { openDatabase } from '../db.js';
import { importSQLite } from '../import-sqlite.js';
import { qaPackage } from './qa-fixture.js';
import { bugReport } from '../../shared/bugs.js';
import { randomUUID } from 'node:crypto';

// Run the same tests against real PostgreSQL in CI and embedded PostgreSQL locally.
async function embeddedPool() {
  const engine = new PGlite();
  let tail = Promise.resolve();
  function enqueue(action) {
    const next = tail.then(action);
    tail = next.catch(() => {});
    return next;
  }
  async function query(sql, params) {
    const result = await engine.query(sql, params);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  }
  return {
    query: (sql, params) => enqueue(() => query(sql, params)),
    connect() {
      let acquired, unlock;
      const ready = new Promise((resolve) => {
        acquired = resolve;
      });
      const held = new Promise((resolve) => {
        unlock = resolve;
      });
      enqueue(async () => {
        acquired({ query, release: unlock });
        await held;
      });
      return ready;
    },
    async end() {
      await tail;
      await engine.close();
    },
  };
}

let store, app, owner, other, projectId;
const password = 'Postgres-test-password-2026';
const post = (agent, path, body) => agent.post(path).set(headers).send(body);
before(async () => {
  store = createPostgresStorage(
    process.env.TEST_DATABASE_URL
      ? { connectionString: process.env.TEST_DATABASE_URL }
      : { pool: await embeddedPool() },
  );
  await store.ready;
  app = createTestApp({ storage: { store, debugDb: store }, authLimit: 500 });
  owner = request.agent(app);
  other = request.agent(app);
  await registerVerified(app, owner, {
    name: 'Postgres owner',
    email: 'pg.owner@example.test',
    password,
  });
  await registerVerified(app, other, {
    name: 'Other user',
    email: 'pg.other@example.test',
    password,
  });
  projectId = (await post(owner, '/api/projects/sample').expect(201)).body.id;
});
after(async () => {
  await store?.close();
});

test('PostgreSQL preserves project pages, summaries, favorites, and user privacy', async () => {
  const detail = (await owner.get(`/api/projects/${projectId}`).expect(200)).body;
  assert.equal(detail.pages.length, 3);
  assert.equal(detail.summary.tasks, 5);
  assert.equal(detail.summary.progress, 20);
  await other.get(`/api/projects/${projectId}`).expect(404);
  await other
    .put(`/api/pages/${detail.pages[0].id}`)
    .set(headers)
    .send(detail.pages[0])
    .expect(404);
  await owner.patch(`/api/projects/${projectId}`).set(headers).send({ favorite: true }).expect(200);
  assert.equal((await owner.get('/api/projects?favorite=true').expect(200)).body.total, 1);
  assert.equal((await owner.get('/api/dashboard').expect(200)).body.completed, 1);
});

test('PostgreSQL imports QA atomically, serializes repeated imports and preserves private summaries', async () => {
  const data = qaPackage();
  const results = await Promise.all([
    post(owner, '/api/projects/import', data),
    post(owner, '/api/projects/import', data),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 201]);
  const id = results[0].body.id;
  assert.equal(results[1].body.id, id);
  const project = (await owner.get(`/api/projects/${id}`).expect(200)).body;
  assert.equal(project.summary.qa.total, 3);
  assert.equal(project.summary.qa.openBugs, 1);
  await other.get(`/api/projects/${id}`).expect(404);
});

test('PostgreSQL rejects stale edits and recalculates task summaries', async () => {
  const detail = (await owner.get(`/api/projects/${projectId}`)).body;
  const page = detail.pages[1];
  const changed = {
    ...page,
    blocks: page.blocks.map((block) =>
      block.type === 'table'
        ? { ...block, rows: block.rows.map((row) => ({ ...row, status: 'done' })) }
        : block,
    ),
  };
  await owner.put(`/api/pages/${page.id}`).set(headers).send(changed).expect(200);
  await owner.put(`/api/pages/${page.id}`).set(headers).send(changed).expect(409);
  assert.equal((await owner.get(`/api/projects/${projectId}`)).body.summary.progress, 60);
});

test('PostgreSQL preserves page trash metadata and recovers nested content', async () => {
  const detail = (await owner.get(`/api/projects/${projectId}`)).body;
  const page = detail.pages[0];
  await owner.delete(`/api/pages/${page.id}`).set(headers).expect(204);
  const trash = (await owner.get('/api/trash').expect(200)).body;
  assert.equal(trash.pages[0].projectTitle, detail.title);
  await post(other, `/api/pages/${page.id}/restore`).expect(404);
  await post(owner, `/api/pages/${page.id}/restore`).expect(204);
  const duplicate = await post(owner, `/api/projects/${projectId}/duplicate`).expect(201);
  const copy = (await owner.get(`/api/projects/${duplicate.body.id}`).expect(200)).body;
  assert.equal(copy.pages.length, 3);
  await owner.delete(`/api/projects/${copy.id}`).set(headers).expect(204);
  await owner.get(`/api/projects/${copy.id}`).expect(404);
  await post(owner, `/api/projects/${copy.id}/restore`).expect(204);
  await owner.get(`/api/projects/${copy.id}`).expect(200);
});

test('PostgreSQL consumes a verification code only once under concurrent requests', async () => {
  const input = {
    name: 'Concurrent',
    email: 'pg.concurrent@example.test',
    emailConfirmation: 'pg.concurrent@example.test',
    password,
  };
  await post(request(app), '/api/auth/register', input).expect(202);
  const code = app.locals.outbox.get(input.email).code;
  const responses = await Promise.all([
    post(request(app), '/api/auth/verify-email', { ...input, code }),
    post(request(app), '/api/auth/verify-email', { ...input, code }),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 400]);
});

test('PostgreSQL rolls back multi-statement changes on failure', async () => {
  await assert.rejects(
    store.transaction(async () => {
      await store
        .prepare('UPDATE projects SET title = ? WHERE id = ?')
        .run('Must roll back', projectId);
      throw new Error('Simulated failure');
    }),
  );
  assert.equal((await owner.get(`/api/projects/${projectId}`)).body.title, 'Nodo');
});

test('SQL parameters and database TLS cannot be weakened by a remote connection string', () => {
  assert.equal(
    postgresSql("SELECT '?' AS literal, ? AS value, 'it''s ?' AS quoted"),
    "SELECT '?' AS literal, $1 AS value, 'it''s ?' AS quoted",
  );
  const options = postgresOptions(
    'postgresql://user:password@db.example.com/nodo?sslmode=require',
    { production: true },
  );
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.ok(!options.connectionString.includes('sslmode'));
  assert.throws(() =>
    postgresOptions('postgres://user:password@db.example.com/nodo?sslmode=disable'),
  );
  assert.throws(
    () => createStorage({ production: true, databasePath: ':memory:' }),
    /DATABASE_URL_REQUIRED/,
  );
});

test('SQLite import preserves content and refuses overwrites without copying sessions or codes', async () => {
  const target = createPostgresStorage({ pool: await embeddedPool() });
  const source = openDatabase(':memory:');
  try {
    source
      .prepare(
        'INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run('import-user', 'import@example.test', 'preserved-hash', 'María', '2026-11-11');
    source
      .prepare(
        'INSERT INTO projects (id, user_id, title, icon, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        'import-project',
        'import-user',
        'Diseño de Nodo',
        'book',
        'blue',
        '2026-11-11',
        '2026-11-11',
      );
    source
      .prepare(
        'INSERT INTO pages (id, project_id, title, icon, blocks, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        'import-page',
        'import-project',
        'Decisiones',
        'file',
        '[]',
        3,
        '2026-11-11',
        '2026-11-11',
      );
    source
      .prepare('INSERT INTO sessions VALUES (?, ?, ?)')
      .run('unused-session', 'import-user', Date.now() + 60000);
    source
      .prepare('INSERT INTO project_workspace VALUES (?, ?)')
      .run('import-project', JSON.stringify({ favorites: ['import-page'], views: [] }));
    source
      .prepare('INSERT INTO email_verifications (user_id, code_hash) VALUES (?, ?)')
      .run('import-user', 'unused-code');
    assert.deepEqual(await importSQLite(source, target), { users: 1, projects: 1, pages: 1 });
    assert.equal((await target.prepare('SELECT name FROM users').get()).name, 'María');
    assert.equal(
      (await target.prepare('SELECT password_hash FROM users').get()).password_hash,
      'preserved-hash',
    );
    assert.equal(
      (await target.prepare('SELECT email_verified_at FROM users').get()).email_verified_at,
      null,
    );
    assert.equal((await target.prepare('SELECT version FROM pages').get()).version, 3);
    assert.deepEqual(
      JSON.parse((await target.prepare('SELECT settings FROM project_workspace').get()).settings),
      { favorites: ['import-page'], views: [] },
    );
    assert.equal(
      Number((await target.prepare('SELECT COUNT(*) AS count FROM sessions').get()).count),
      0,
    );
    assert.equal(
      Number(
        (await target.prepare('SELECT COUNT(*) AS count FROM email_verifications').get()).count,
      ),
      0,
    );
    await assert.rejects(importSQLite(source, target), /IMPORT_REQUIRES_EMPTY_DATABASE/);
    assert.equal(
      Number((await target.prepare('SELECT COUNT(*) AS count FROM users').get()).count),
      1,
    );
  } finally {
    source.close();
    await target.close();
  }
});

test('PostgreSQL synchronizes bug connections atomically while preserving case outcomes', async () => {
  const imported = (await post(owner, '/api/projects/import', qaPackage()).expect(201)).body;
  const project = (await owner.get(`/api/projects/${imported.id}`).expect(200)).body;
  const bug = bugReport(project.pages).find((item) => item.workItemId === '42');
  const before = project.pages[0].blocks[0].rows.map((row) => row.status);
  const response = await owner
    .put(`/api/projects/${imported.id}/bugs`)
    .set(headers)
    .send({
      key: bug.key,
      revision: bug.revision,
      title: 'Validated defect',
      status: 'CERRADO',
      note: 'Retested',
      history: 'QA signoff',
    })
    .expect(200);
  assert.equal(
    bugReport(response.body.pages).find((item) => item.workItemId === '42').status,
    'CERRADO',
  );
  assert.deepEqual(
    response.body.pages[0].blocks[0].rows.map((row) => row.status),
    before,
  );
  await owner
    .put(`/api/projects/${imported.id}/bugs`)
    .set(headers)
    .send({
      key: bug.key,
      revision: bug.revision,
      title: 'Stale edit',
      status: 'BUG',
      note: '',
      history: '',
    })
    .expect(409);
});

test('PostgreSQL persists independent workspace mutations and enforces task dependencies', async () => {
  const project = (await post(owner, '/api/projects', { title: 'Daily work' }).expect(201)).body;
  const prerequisite = randomUUID(),
    dependent = randomUUID();
  const page = (
    await post(owner, `/api/projects/${project.id}/pages`, {
      title: 'Feature',
      blocks: [
        {
          id: randomUUID(),
          type: 'table',
          title: 'Tasks',
          rows: [
            { id: prerequisite, title: 'Prepare', status: 'todo', priority: 'medium' },
            {
              id: dependent,
              title: 'Validate',
              status: 'todo',
              priority: 'high',
              owner: 'QA',
              dueDate: '2026-12-04',
              dependencyId: prerequisite,
            },
          ],
        },
        { id: randomUUID(), type: 'qa', kind: 'cases', title: 'Cases', rows: [] },
      ],
    }).expect(201)
  ).body;
  const path = `/api/projects/${project.id}/workspace`;
  await Promise.all([
    owner
      .patch(path)
      .set(headers)
      .send({ type: 'favorite', pageId: page.id, favorite: true })
      .expect(200),
    owner
      .patch(path)
      .set(headers)
      .send({
        type: 'save-view',
        id: randomUUID(),
        blockId: page.blocks[1].id,
        name: 'Pending',
        query: '',
        preset: 'pending',
        status: 'all',
      })
      .expect(200),
  ]);
  const data = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  assert.deepEqual(data.workspace.favorites, [page.id]);
  assert.equal(data.workspace.views.length, 1);
  page.blocks[0].rows[1].status = 'done';
  const error = (await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(400)).body;
  assert.equal(error.error, 'DEPENDENCY_INCOMPLETE');
  assert.equal(
    (await owner.get(`/api/projects/${project.id}`)).body.pages[0].blocks[0].rows[1].status,
    'todo',
  );
  await other
    .patch(path)
    .set(headers)
    .send({ type: 'favorite', pageId: page.id, favorite: false })
    .expect(404);
});

test('PostgreSQL imports case lists concurrently without duplicates and keeps local validation results', async () => {
  const project = (await post(owner, '/api/projects', { title: 'Azure case list' }).expect(201))
    .body;
  const path = `/api/projects/${project.id}/import-case-list`;
  const input = {
    url: 'https://dev.azure.com/org/project/_testPlans/execute?planId=123&suiteId=456',
    title: 'Manual cases',
    language: 'en',
    cases: [{ id: '42', title: 'MTC_FT001_Login' }],
  };
  const responses = await Promise.all([post(owner, path, input), post(owner, path, input)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
  let data = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  assert.equal(data.pages.length, 1);
  const page = data.pages[0],
    row = page.blocks.find((b) => b.type === 'qa').rows[0];
  assert.equal(row.sourceCaseId, '42');
  assert.deepEqual(row.steps, []);
  row.result = 'passed';
  row.note = 'Retain this result';
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  await post(owner, path, input).expect(200);
  data = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  const kept = data.pages[0].blocks.find((b) => b.type === 'qa').rows[0];
  assert.equal(kept.result, 'passed');
  assert.equal(kept.note, 'Retain this result');
  await post(other, path, input).expect(404);
});

test('PostgreSQL persists multiple bug links per case and unlinking does not delete bugs or change results', async () => {
  const project = (await post(owner, '/api/projects', { title: 'Multiple bugs' }).expect(201)).body;
  const bugPage = (
    await post(owner, `/api/projects/${project.id}/pages`, {
      title: 'Bugs',
      blocks: [
        {
          id: randomUUID(),
          type: 'qa',
          kind: 'bugs',
          title: 'Bugs',
          rows: ['398624', '398626'].map((id) => ({
            id: randomUUID(),
            title: `Bug ${id}`,
            workItemId: id,
            status: 'BUG',
          })),
        },
      ],
    }).expect(201)
  ).body;
  const keys = bugPage.blocks[0].rows.map((row) => row.bugKey);
  let page = (
    await post(owner, `/api/projects/${project.id}/pages`, {
      title: 'Feature',
      blocks: [
        {
          id: randomUUID(),
          type: 'qa',
          kind: 'cases',
          title: 'Cases',
          rows: [
            {
              id: randomUUID(),
              reference: 'MTC_FT_005',
              sourceCaseId: '397932',
              result: 'failed',
              bugKeys: keys,
            },
          ],
        },
      ],
    }).expect(201)
  ).body;
  let report = bugReport((await owner.get(`/api/projects/${project.id}`).expect(200)).body.pages);
  assert.deepEqual(
    ['398624', '398626'].map((id) => report.find((bug) => bug.workItemId === id).cases.length),
    [1, 1],
  );
  assert.equal(page.blocks[0].rows[0].result, 'failed');
  page.blocks[0].rows[0].bugKeys = [keys[1]];
  page = (await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200)).body;
  report = bugReport((await owner.get(`/api/projects/${project.id}`).expect(200)).body.pages);
  assert.deepEqual(
    ['398624', '398626'].map((id) => report.find((bug) => bug.workItemId === id).cases.length),
    [0, 1],
  );
  assert.equal(page.blocks[0].rows[0].result, 'failed');
  assert.deepEqual(page.blocks[0].rows[0].bugKeys, [keys[1]]);
});

test('PostgreSQL keeps cancelled and not applicable bugs distinct through saves and reloads', async () => {
  const project = (await post(owner, '/api/projects', { title: 'Terminal bug states' }).expect(201))
    .body;
  const page = (
    await post(owner, `/api/projects/${project.id}/pages`, {
      title: 'Bugs',
      blocks: [
        {
          id: randomUUID(),
          type: 'qa',
          kind: 'bugs',
          title: 'Bugs',
          rows: ['CANCELADO', 'NO APLICA'].map((status, index) => ({
            id: randomUUID(),
            title: `Terminal ${index}`,
            status,
          })),
        },
      ],
    }).expect(201)
  ).body;
  let bugs = bugReport((await owner.get(`/api/projects/${project.id}`).expect(200)).body.pages);
  assert.deepEqual(bugs.map((bug) => bug.state).sort(), ['cancelled', 'not_applicable']);
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  const cancelled = bugs.find((bug) => bug.state === 'cancelled');
  const input = {
    key: cancelled.key,
    revision: cancelled.revision,
    title: cancelled.title,
    state: 'not_applicable',
    note: 'Does not apply',
    history: '',
  };
  await other.put(`/api/projects/${project.id}/bugs`).set(headers).send(input).expect(404);
  await owner.put(`/api/projects/${project.id}/bugs`).set(headers).send(input).expect(200);
  bugs = bugReport((await owner.get(`/api/projects/${project.id}`).expect(200)).body.pages);
  assert.ok(bugs.every((bug) => bug.state === 'not_applicable' && bug.status === 'NO APLICA'));
  assert.equal(bugs.find((bug) => bug.key === cancelled.key).note, 'Does not apply');
});

test('PostgreSQL persists personal accents and colored notes without losing existing case data', async () => {
  const user = (await owner.get('/api/me').expect(200)).body;
  await owner
    .patch('/api/me')
    .set(headers)
    .send({ ...user, accent: '#278366' })
    .expect(200);
  assert.equal((await owner.get('/api/me').expect(200)).body.accent, '#278366');
  assert.equal((await other.get('/api/me').expect(200)).body.accent, '#2383e2');
  const content = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Colored note',
            marks: [{ type: 'textStyle', attrs: { color: 'rgb(35, 131, 226)' } }],
          },
        ],
      },
    ],
  };
  const page = (
    await post(owner, `/api/projects/${projectId}/pages`, {
      title: 'Notes',
      blocks: [{ id: randomUUID(), type: 'text', content }],
    }).expect(201)
  ).body;
  const saved = (
    await owner
      .put(`/api/pages/${page.id}`)
      .set(headers)
      .send({ ...page, title: 'Updated note' })
      .expect(200)
  ).body;
  assert.deepEqual(saved.blocks[0].content, content);
  const reloaded = (await owner.get(`/api/projects/${projectId}`).expect(200)).body.pages.find(
    (p) => p.id === page.id,
  );
  assert.deepEqual(reloaded.blocks[0].content, content);
});
