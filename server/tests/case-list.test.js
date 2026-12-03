import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createTestApp, headers, registerVerified } from './helpers.js';
import { azureSuite, caseList, listCase } from '../../shared/case-list.js';
import { fetchCaseList } from '../azure-case-list.js';
import { normalizeCase } from '../../shared/qa-model.js';

const sourceUrl =
  'https://dev.azure.com/org/Project%20QA/_testPlans/execute?planId=123&suiteId=456';
const token = 'test-only-token-not-a-real-credential';
test('case lists read only IDs and titles, ignore step rows and preserve manual references', () => {
  const source = azureSuite(sourceUrl);
  const rows = caseList(
    '\uFEFFID,Work Item Type,Title,Test Step,Step Action,Step Expected\r\n42,Test Case,"MTC_FT001_Login, válido",1,"Do not import this step",Success\r\n,,,,More steps,Expected\r\n42,Test Case,"MTC_FT001_Login, válido",2,Other,Result\r\n43,Test Case,Logout,1,Exit,Out',
    source,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].caseId, 'MTC_FT001');
  assert.equal(rows[0].title, 'Login, válido');
  assert.deepEqual(rows[0].steps, []);
  assert.equal(rows[0].result, 'not_run');
  assert.equal(rows[0].automation, 'not_automated');
  assert.equal(rows[0].sourceCaseUrl, 'https://dev.azure.com/org/Project%20QA/_workitems/edit/42');
  assert.doesNotMatch(JSON.stringify(rows), /Do not import this step|More steps/);
  assert.equal(normalizeCase({ reference: 'MTC_FT001_Login' }).caseId, 'MTC_FT001');
  assert.equal(caseList('ID\tTitle\n44\tMTC_FT002_Payments', source)[0].sourceCaseId, '44');
  assert.equal(caseList('45;Checkout', source)[0].title, 'Checkout');
  assert.equal(caseList('46,"Login; valid"', source)[0].title, 'Login; valid');
  assert.equal(caseList('ID,Title\n00042,Login\n42,Login', source).length, 1);
  assert.throws(() => listCase('0', 'Invalid', source), /INVALID_CASE_LIST/);
  assert.throws(() => caseList('ID,Title\nnot-an-id,Wrong', source), /INVALID_CASE_LIST/);
  assert.throws(() => caseList('ID,Title\n1,"Unclosed', source), /INVALID_CASE_LIST/);
  assert.equal(listCase('46', 'ATC_FT003_AutomatedLogin', source).caseId, 'ATC_FT003');
});

test('suite URLs reject arbitrary destinations, credentials, path escapes and invalid identifiers', () => {
  for (const url of [
    sourceUrl.replace('https:', 'http:'),
    sourceUrl.replace('dev.azure.com', 'localhost'),
    sourceUrl.replace('dev.azure.com', 'dev.azure.com.attacker.test'),
    sourceUrl.replace('org/', 'user:password@org/'),
    sourceUrl.replace('Project%20QA', 'Project%2Fother'),
    sourceUrl.replace('planId=123', 'planId=abc'),
  ])
    assert.throws(() => azureSuite(url), /INVALID_AZURE_SUITE/);
});

test('Azure preview follows bounded pagination, requests titles only and omits steps and credentials', async () => {
  const requests = [];
  const result = await fetchCaseList(sourceUrl, token, async (url, options) => {
    requests.push({ url: new URL(url), options });
    const second = requests.length === 2;
    return new Response(
      JSON.stringify({
        value: [
          {
            workItem: {
              id: second ? 43 : 42,
              name: second ? 'Logout' : 'Login',
              workItemFields: [{ 'Microsoft.VSTS.TCM.Steps': 'PRIVATE_TEST_STEP' }],
            },
            testSuite: { name: 'Login suite' },
          },
        ],
      }),
      { status: 200, headers: second ? {} : { 'x-ms-continuationtoken': 'next page' } },
    );
  });
  assert.equal(result.cases.length, 2);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url.hostname, 'dev.azure.com');
  assert.equal(requests[0].url.searchParams.get('witFields'), 'System.Title');
  assert.equal(requests[1].url.searchParams.get('continuationToken'), 'next page');
  assert.equal(requests[0].options.redirect, 'error');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_TEST_STEP|test-only-token/);
  await assert.rejects(
    fetchCaseList(sourceUrl, token, async () => new Response('', { status: 403 })),
    /AZURE_ACCESS_DENIED/,
  );
  await assert.rejects(
    fetchCaseList(sourceUrl, token, async () => new Response('redirect', { status: 302 })),
    /AZURE_UNAVAILABLE/,
  );
});

async function setup(
  t,
  azureFetch = async () =>
    new Response(JSON.stringify({ value: [{ workItem: { id: 42, name: 'MTC_FT001_Login' } }] }), {
      status: 200,
    }),
) {
  const app = createTestApp({ authLimit: 500, azureFetch });
  await app.locals.ready;
  t.after(() => app.locals.db.close());
  const owner = request.agent(app),
    other = request.agent(app);
  for (const [agent, email] of [
    [owner, 'list@example.test'],
    [other, 'other-list@example.test'],
  ])
    await registerVerified(app, agent, {
      name: 'Test user',
      email,
      password: 'Case-list-password-2026',
    });
  const project = (
    await owner.post('/api/projects').set(headers).send({ title: 'Import list' }).expect(201)
  ).body;
  return { app, owner, other, project, path: `/api/projects/${project.id}/import-case-list` };
}
const payload = {
  url: sourceUrl,
  title: 'Manual cases',
  language: 'en',
  cases: [
    { id: '42', title: 'MTC_FT001_Login' },
    { id: '43', title: 'Logout' },
  ],
};

test('bulk case loading is private, atomic and repeatable without resetting edited states or notes', async (t) => {
  const { app, owner, other, project, path } = await setup(t);
  await other.post(path).set(headers).send(payload).expect(404);
  await request(app).post(path).set(headers).send(payload).expect(401);
  const imported = (await owner.post(path).set(headers).send(payload).expect(201)).body;
  assert.equal(imported.added, 2);
  let data = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  let page = data.pages.find((p) => p.id === imported.pageId),
    block = page.blocks.find((b) => b.type === 'qa');
  assert.equal(block.rows[0].result, 'not_run');
  assert.equal(block.rows[0].sourceCaseId, '42');
  assert.deepEqual(block.rows[0].steps, []);
  assert.equal(data.summary.qa.bugs, 0);
  block.rows[0].result = 'passed';
  block.rows[0].note = 'Preserve validation';
  await owner.put(`/api/pages/${page.id}`).set(headers).send(page).expect(200);
  const repeated = (
    await owner
      .post(path)
      .set(headers)
      .send({ ...payload, cases: [...payload.cases, { id: '44', title: 'Checkout' }] })
      .expect(201)
  ).body;
  assert.equal(repeated.added, 1);
  assert.equal(repeated.existing, 2);
  data = (await owner.get(`/api/projects/${project.id}`).expect(200)).body;
  const saved = data.pages.flatMap((p) =>
    p.blocks.filter((b) => b.type === 'qa').flatMap((b) => b.rows),
  );
  assert.equal(saved.length, 3);
  assert.equal(saved.find((r) => r.sourceCaseId === '42').result, 'passed');
  assert.equal(saved.find((r) => r.sourceCaseId === '42').note, 'Preserve validation');
  const replies = await Promise.all([
    owner.post(path).set(headers).send(payload),
    owner.post(path).set(headers).send(payload),
  ]);
  assert.ok(replies.every((r) => r.status === 200 && r.body.added === 0));
  await owner
    .post(path)
    .set(headers)
    .send({ ...payload, pageId: '00000000-0000-4000-8000-000000000000' })
    .expect(404);
  await owner.delete(`/api/pages/${imported.pageId}`).set(headers).expect(204);
  assert.equal(
    (await owner.post(path).set(headers).send(payload).expect(409)).body.error,
    'CASE_LIST_IN_TRASH',
  );
});

test('case lists append to the selected page without replacing its notes or work', async (t) => {
  const { owner, project, path } = await setup(t);
  const id = crypto.randomUUID();
  const page = (
    await owner
      .post(`/api/projects/${project.id}/pages`)
      .set(headers)
      .send({
        title: 'Feature',
        blocks: [
          {
            id,
            type: 'text',
            content: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Keep this note' }] }],
            },
          },
        ],
      })
      .expect(201)
  ).body;
  const result = (
    await owner
      .post(path)
      .set(headers)
      .send({ ...payload, pageId: page.id })
      .expect(201)
  ).body;
  assert.equal(result.pageId, page.id);
  const saved = (await owner.get(`/api/projects/${project.id}`)).body.pages[0];
  assert.equal(saved.blocks[0].id, id);
  assert.match(JSON.stringify(saved.blocks[0]), /Keep this note/);
  assert.equal(saved.blocks[1].rows.length, 2);
  await owner
    .post(path)
    .set(headers)
    .send({
      ...payload,
      pageId: page.id,
      cases: Array.from({ length: 498 }, (_, i) => ({
        id: String(i + 1000),
        title: 'A'.repeat(1000),
      })),
    })
    .expect(413);
  assert.equal(
    (await owner.get(`/api/projects/${project.id}`)).body.pages[0].blocks[1].rows.length,
    2,
  );
});

test('preview requires ownership before consulting Azure and never saves its temporary token', async (t) => {
  let calls = 0;
  const { app, owner, other, project } = await setup(t, async () => {
    calls++;
    return new Response(JSON.stringify({ value: [{ workItem: { id: 42, name: 'Login' } }] }), {
      status: 200,
    });
  });
  const path = `/api/projects/${project.id}/azure-cases/preview`;
  await other.post(path).set(headers).send({ url: sourceUrl, token }).expect(404);
  assert.equal(calls, 0);
  await owner
    .post(path)
    .set(headers)
    .send({ url: sourceUrl.replace('dev.azure.com', 'localhost'), token })
    .expect(400);
  assert.equal(calls, 0);
  const result = (await owner.post(path).set(headers).send({ url: sourceUrl, token }).expect(200))
    .body;
  assert.equal(calls, 1);
  assert.equal(result.cases[0].sourceCaseId, '42');
  assert.doesNotMatch(JSON.stringify(result), /test-only-token/);
  assert.equal(
    app.locals.db.prepare('SELECT count(*) AS n FROM pages WHERE project_id = ?').get(project.id).n,
    0,
  );
});
