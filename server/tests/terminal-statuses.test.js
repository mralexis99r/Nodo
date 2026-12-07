import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp, headers, registerVerified } from './helpers.js';
import { caseMetrics, bugStateFromLegacy, legacyBugState } from '../../shared/qa-model.js';
import { progressDetails } from '../../shared/report-records.js';
import { groupRecords, catalogLabel } from '../../shared/catalogs.js';
import { dailyRecords } from '../../shared/daily-work.js';
import { bugReport } from '../../shared/bugs.js';
import { summarize } from '../../shared/progress.js';
import { translate } from '../../src/i18n.js';

test('cancelled and not applicable cases have distinct report buckets without counting as passed', () => {
  const page = {
    id: 'feature',
    title: 'Feature',
    blocks: [
      {
        id: 'cases',
        type: 'qa',
        kind: 'cases',
        rows: [
          { id: 'pass', status: 'PASS' },
          { id: 'cancelled', status: 'PASS', result: 'passed', disposition: 'cancelled' },
          { id: 'excluded', status: 'BUG', result: 'failed', disposition: 'excluded' },
          { id: 'fail', status: 'FAIL' },
        ],
      },
    ],
  };
  const other = {
    id: 'other',
    title: 'Other',
    blocks: [{ type: 'qa', kind: 'cases', rows: [{ id: 'legacy', status: 'NO APLICA' }] }],
  };
  const metrics = caseMetrics(page.blocks[0].rows);
  assert.deepEqual(
    [metrics.passed, metrics.failed, metrics.cancelled, metrics.excluded],
    [1, 1, 1, 1],
  );
  assert.equal(metrics.executionRate, 100);
  assert.equal(metrics.approvalRate, 50);
  assert.equal(metrics.resolvedRate, 75);
  assert.equal(
    summarize([
      {
        ...page,
        blocks: [
          {
            ...page.blocks[0],
            rows: page.blocks[0].rows.map((row) => ({ reference: '', ...row })),
          },
        ],
      },
    ]).progress,
    75,
  );
  for (const scope of ['page', 'project']) {
    const details = progressDetails({}, [page, other], page, scope);
    assert.equal(details.counts.done, 1);
    assert.equal(details.counts.failed, 1);
    assert.equal(details.counts.cancelled, 1);
    assert.equal(details.counts.excluded, scope === 'page' ? 1 : 2);
    assert.equal(
      Object.values(details.counts).reduce((sum, count) => sum + count, 0),
      details.records.length,
    );
  }
  const grouped = groupRecords([page, other], 'cases', 'status');
  assert.deepEqual(Object.fromEntries(grouped.groups.map((group) => [group.key, group.count])), {
    excluded: 2,
    cancelled: 1,
    failed: 1,
    passed: 1,
  });
  assert.equal(
    catalogLabel('status', 'excluded', 'cases', (key) => translate('es', key)),
    'No aplica',
  );
  assert.equal(
    catalogLabel('status', 'cancelled', 'cases', (key) => translate('en', key)),
    'Cancelled',
  );
  assert.equal(bugStateFromLegacy('NO APLICA'), 'not_applicable');
  assert.equal(legacyBugState('not_applicable'), 'NO APLICA');
});

test('bug terminal states persist independently, retain links and stay out of pending work', async (t) => {
  const app = createTestApp();
  t.after(() => app.locals.db.close());
  const owner = request.agent(app);
  await registerVerified(app, owner, {
    name: 'QA',
    email: 'terminal@example.test',
    password: 'Terminal-states-2026',
  });
  const project = (
    await owner.post('/api/projects').set(headers).send({ title: 'Terminal states' }).expect(201)
  ).body;
  const page = (
    await owner
      .post(`/api/projects/${project.id}/pages`)
      .set(headers)
      .send({
        title: 'Feature',
        blocks: [
          {
            id: randomUUID(),
            type: 'qa',
            title: 'Bugs',
            kind: 'bugs',
            rows: ['CANCELADO', 'NO APLICA', 'BUG'].map((status, i) => ({
              id: randomUUID(),
              title: `Bug ${i}`,
              workItemId: `${100 + i}`,
              status,
            })),
          },
        ],
      })
      .expect(201)
  ).body;
  let detail = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  let bugs = bugReport(detail.pages);
  assert.deepEqual(bugs.map((bug) => bug.state).sort(), ['active', 'cancelled', 'not_applicable']);
  const keys = bugs.filter((bug) => bug.state !== 'active').map((bug) => bug.key);
  page.blocks.push({
    id: randomUUID(),
    type: 'qa',
    title: 'Cases',
    kind: 'cases',
    rows: [
      {
        id: randomUUID(),
        reference: 'MTC_FT_005',
        title: 'Keep failing',
        result: 'failed',
        disposition: 'active',
        bugKeys: keys,
      },
    ],
  });
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  detail = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  bugs = bugReport(detail.pages);
  for (const state of ['cancelled', 'not_applicable']) {
    const bug = bugs.find((bug) => bug.state === state);
    assert.equal(bug.cases.length, 1);
    assert.equal(bug.cases[0].result, 'failed');
  }
  const grouped = groupRecords(detail.pages, 'bugs', 'status');
  assert.deepEqual(Object.fromEntries(grouped.groups.map((group) => [group.key, group.count])), {
    active: 1,
    cancelled: 1,
    not_applicable: 1,
  });
  const records = dailyRecords([detail]);
  assert.deepEqual(
    records.filter((row) => row.kind === 'bugs' && row.pending).map((row) => row.result),
    ['active'],
  );
  const original = bugs.find((bug) => bug.state === 'cancelled');
  await owner
    .put(`/api/projects/${project.id}/bugs`)
    .set(headers)
    .send({
      key: original.key,
      revision: original.revision,
      title: original.title,
      state: 'not_applicable',
      note: 'No aplica al flujo',
      history: '',
    })
    .expect(200);
  detail = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  const changed = bugReport(detail.pages).find((bug) => bug.key === original.key);
  assert.equal(changed.state, 'not_applicable');
  assert.equal(changed.status, 'NO APLICA');
  assert.equal(changed.note, 'No aplica al flujo');
  assert.equal(changed.cases[0].result, 'failed');
  assert.equal(changed.cases.length, 1);
  const history = (
    await owner.get(`/api/projects/${project.id}/history?type=bug&id=${changed.id}`).expect(200)
  ).body.items;
  assert.ok(
    history.some(
      (item) => item.previous.state === 'cancelled' && item.next.state === 'not_applicable',
    ),
  );
});
