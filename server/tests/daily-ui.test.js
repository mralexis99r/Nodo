import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, useState } from 'react';
import { translate } from '../../src/i18n.js';
import { pageSchema } from '../schema.js';
import { caseMetrics } from '../../shared/qa-model.js';

async function screen(t) {
  await mkdir(resolve('node_modules/.cache'), { recursive: true });
  const dir = await mkdtemp(resolve('node_modules/.cache/nodo-daily-ui-'));
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const keys = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'IS_REACT_ACT_ENVIRONMENT',
    'fetch',
  ];
  const before = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys.slice(0, 4))
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: key === 'window' ? dom.window : dom.window[key],
    });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  const outfile = resolve(dir, 'components.mjs');
  await build({
    stdin: {
      contents:
        "export {default as DailyWork} from './src/DailyWork.jsx'; export {default as TaskTable} from './src/editor/TaskTable.jsx'; export {default as QATracker} from './src/editor/QATracker.jsx'; export {default as CaseListImport} from './src/CaseListImport.jsx'; export {default as ImportProject} from './src/ImportProject.jsx'; export {default as Editor} from './src/editor/Editor.jsx'; export {default as Project} from './src/Project.jsx'; export {default as AccentPicker} from './src/AccentPicker.jsx'; export {default as RichText} from './src/editor/RichText.jsx'; export {default as BugReport} from './src/editor/BugReport.jsx'; export {default as QASummary} from './src/editor/QASummary.jsx'; export {default as ProgressDetails} from './src/editor/ProgressDetails.jsx';",
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    jsx: 'automatic',
    logLevel: 'silent',
  });
  const components = await import(pathToFileURL(outfile).href);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  t.after(async () => {
    await act(async () => root.unmount());
    // Tiptap defers editor destruction by one timer tick for React's strict-mode remounts.
    await new Promise((resolve) => setTimeout(resolve, 5));
    dom.window.close();
    for (const [key, value] of before) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
    await rm(dir, { recursive: true, force: true });
  });
  const tr = (key, values) => translate('en', key, values);
  const button = (text) =>
    [...document.querySelectorAll('button')].find((node) => node.textContent.trim() === text);
  return { dom, root, ...components, t: tr, button };
}

test('terminal case reports drill into separate records and bug filters preserve terminal states in both languages', async (t) => {
  const { root, dom, BugReport, QASummary, ProgressDetails } = await screen(t);
  const cases = [
    {
      id: 'cancel',
      title: 'Cancelled case',
      reference: 'MTC_001',
      result: 'failed',
      disposition: 'cancelled',
    },
    {
      id: 'na',
      title: 'Not applicable case',
      reference: 'MTC_002',
      result: 'passed',
      disposition: 'excluded',
    },
    {
      id: 'active',
      title: 'Active case',
      reference: 'MTC_003',
      result: 'failed',
      disposition: 'active',
      bugKeys: ['bug:active'],
    },
  ];
  const page = {
    id: 'feature',
    title: 'Feature',
    blocks: [{ id: 'cases', type: 'qa', kind: 'cases', rows: cases }],
    bugRecords: ['active', 'cancelled', 'not_applicable'].map((state) => ({
      id: state,
      key: `bug:${state}`,
      state,
      title: `Bug ${state}`,
      originPageId: 'feature',
      members: [],
      cases: [],
    })),
  };
  const change = async (node, value) =>
    act(async () => {
      node.value = value;
      node.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
  for (const locale of ['es', 'en']) {
    const tr = (key, values) => translate(locale, key, values);
    const close = async () =>
      act(async () => document.querySelector(`dialog button[aria-label="${tr('close')}"]`).click());
    await act(async () =>
      root.render(
        React.createElement(ProgressDetails, {
          key: `progress-${locale}`,
          block: {},
          pages: [page],
          currentPage: page,
          scope: 'page',
          t: tr,
          onNavigate: () => {},
        }),
      ),
    );
    for (const [state, title] of [
      ['cancelled', 'Cancelled case'],
      ['excluded', 'Not applicable case'],
    ]) {
      await act(async () =>
        document
          .querySelector(`button[aria-label="${tr(`caseDispositions.${state}`)}: 1"]`)
          .click(),
      );
      assert.match(document.querySelector('dialog').textContent, new RegExp(title));
      assert.equal(document.querySelectorAll('dialog article').length, 1);
      assert.ok(!document.querySelector('dialog').textContent.includes('Active case'));
      await close();
    }
    await act(async () =>
      root.render(
        React.createElement(QASummary, {
          key: `summary-${locale}`,
          pages: [page],
          summary: caseMetrics(cases),
          t: tr,
          locale,
        }),
      ),
    );
    await act(async () =>
      document
        .querySelector(`button[aria-label="${tr('caseDispositions.excluded')} / Feature: 1"]`)
        .click(),
    );
    assert.match(document.querySelector('dialog').textContent, /Not applicable case/);
    assert.equal(document.querySelectorAll('dialog article').length, 1);
    await close();
    let updated;
    await act(async () =>
      root.render(
        React.createElement(BugReport, {
          key: `bugs-${locale}`,
          block: { title: 'Bugs', scope: 'page', rows: [] },
          pages: [page],
          currentPage: page,
          t: tr,
          locale,
          onChange: () => {},
          onUpdateBug: async (bug, input) => {
            updated = input;
          },
        }),
      ),
    );
    const filter = document.querySelector(`select[aria-label="${tr('bugFilter')}"]`);
    assert.match(document.querySelector('.report-record-list').textContent, /Bug active/);
    assert.ok(
      !document.querySelector('.report-record-list').textContent.includes('Bug not_applicable'),
    );
    for (const state of ['cancelled', 'not_applicable']) {
      assert.equal(
        [...filter.options].find((option) => option.value === state).textContent.trim(),
        `${tr(`bugStates.${state}`)} (1)`,
      );
      await change(filter, state);
      assert.equal(document.querySelectorAll('.report-record-list article').length, 1);
      assert.ok(document.querySelector('.report-record-list').textContent.includes(`Bug ${state}`));
    }
    await change(filter, 'active');
    await act(async () => document.querySelector('.report-record-list article button').click());
    await change(
      document.querySelector(`dialog select[aria-label="${tr('bugState')}"]`),
      'not_applicable',
    );
    await act(async () =>
      document
        .querySelector('dialog form')
        .dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })),
    );
    assert.equal(updated.state, 'not_applicable');
    assert.equal(cases[2].result, 'failed');
  }
});

test('daily work counters request the right type and open the exact record', async (t) => {
  const { root, DailyWork, t: tr } = await screen(t);
  let lastQuery, navigation;
  globalThis.fetch = async (url) => {
    lastQuery = new URL(url, 'http://localhost').searchParams;
    const cases = lastQuery.get('kind') === 'cases';
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: cases ? 'case' : 'task',
            kind: cases ? 'cases' : 'tasks',
            projectId: 'project',
            pageId: 'page',
            title: cases ? 'Retest login' : 'Due today',
            result: cases ? 'retest' : 'todo',
          },
        ],
        total: 1,
        counts: {
          tasks: { pending: 1, total: 1 },
          cases: { pending: 2, total: 3 },
          bugs: { pending: 1, total: 1 },
        },
        views: { today: 1, pending: 4, retst: 1 },
      }),
    };
  };
  await act(async () =>
    root.render(
      React.createElement(DailyWork, {
        t: tr,
        locale: 'en',
        refresh: 0,
        navigate: (route) => (navigation = route),
      }),
    ),
  );
  assert.equal(lastQuery.get('view'), 'today');
  assert.match(lastQuery.get('date'), /^\d{4}-\d{2}-\d{2}$/);
  const cases = [...document.querySelectorAll('.daily-kind-cards button')].find((node) =>
    node.textContent.includes('QA cases'),
  );
  await act(async () => cases.click());
  assert.equal(lastQuery.get('kind'), 'cases');
  assert.equal(lastQuery.get('view'), 'pending');
  await act(async () => document.querySelector('.daily-record').click());
  assert.equal(navigation, 'project/project/page/cases/case');
});

test('task completion control and status agree and respect dependencies; links open task details', async (t) => {
  const { root, TaskTable, t: tr, dom } = await screen(t);
  const initial = {
    id: 'tasks',
    title: 'Tasks',
    type: 'table',
    rows: [
      { id: 'prepare', title: 'Prepare', status: 'todo', priority: 'medium' },
      {
        id: 'validate',
        title: 'Validate',
        status: 'todo',
        priority: 'high',
        dependencyId: 'prepare',
        owner: 'QA',
        dueDate: '2026-12-04',
        nextAction: 'Run smoke tests',
      },
    ],
  };
  function Harness() {
    const [block, setBlock] = useState(initial);
    return React.createElement(TaskTable, {
      block,
      pages: [{ id: 'page', title: 'Login', blocks: [block] }],
      pageId: 'page',
      focusId: 'validate',
      onChange: (patch) => setBlock({ ...block, ...patch }),
      t: tr,
    });
  }
  await act(async () => root.render(React.createElement(Harness)));
  assert.match(document.querySelector('dialog').textContent, /Task details/);
  assert.ok([...document.querySelectorAll('dialog input')].some((input) => input.value === 'QA'));
  await act(async () => document.querySelector('dialog button[aria-label="Close"]').click());
  assert.equal(
    document.querySelector('button[aria-label="Complete task: Validate"]').disabled,
    true,
  );
  assert.equal(
    document.querySelector('select[aria-label="Status: Validate"] option[value="done"]').disabled,
    true,
  );
  await act(async () =>
    document.querySelector('button[aria-label="Complete task: Prepare"]').click(),
  );
  assert.equal(
    document.querySelector('button[aria-label="Complete task: Validate"]').disabled,
    false,
  );
  await act(async () =>
    document.querySelector('button[aria-label="Complete task: Validate"]').click(),
  );
  assert.equal(document.querySelector('select[aria-label="Status: Validate"]').value, 'done');
  const select = document.querySelector('select[aria-label="Status: Validate"]');
  await act(async () => {
    select.value = 'todo';
    select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.equal(
    document
      .querySelector('button[aria-label="Complete task: Validate"]')
      .getAttribute('aria-checked'),
    'false',
  );
});

test('named case views restore result and preset filters and preserve deep links to filtered-out cases', async (t) => {
  const { root, QATracker, t: tr, dom } = await screen(t);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) });
  const props = {
    block: {
      id: 'cases',
      title: 'Cases',
      type: 'qa',
      kind: 'cases',
      options: { note: [] },
      rows: [
        {
          id: 'passed',
          title: 'Approved login',
          reference: 'ATC_FT001_Login',
          result: 'passed',
          status: 'PASS',
        },
        {
          id: 'retest',
          title: 'Retest login',
          reference: 'ATC_FT002_Retest',
          result: 'retest',
          status: 'CORREGIDO',
        },
      ],
    },
    pages: [],
    workspace: {
      views: [
        {
          id: 'saved',
          blockId: 'cases',
          name: 'Release retest',
          query: '',
          status: 'all',
          preset: 'retest',
        },
      ],
    },
    onChange: () => {},
    onWorkspace: async () => {},
    t: tr,
  };
  await act(async () => root.render(React.createElement(QATracker, props)));
  const select = document.querySelector('select[aria-label="Case views"]');
  await act(async () => {
    select.value = 'saved';
    select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.match(document.querySelector('tbody').textContent, /Retest login/);
  assert.doesNotMatch(document.querySelector('tbody').textContent, /Approved login/);
  await act(async () =>
    root.render(React.createElement(QATracker, { ...props, focusId: 'passed' })),
  );
  assert.match(document.querySelector('dialog').textContent, /Case details/);
  assert.equal(document.querySelector('select[aria-label="Case views"]').value, 'all');
});

async function fill(dom, node, value) {
  await act(async () => {
    const prototype =
      node.tagName === 'TEXTAREA'
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, value);
    node.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
test('case-list dialog imports pasted IDs and names without submitting steps or a credential', async (t) => {
  const { root, CaseListImport, t: tr, dom, button } = await screen(t);
  let submitted, opened;
  globalThis.fetch = async (url, options) => {
    submitted = JSON.parse(options.body);
    return {
      ok: true,
      status: 201,
      json: async () => ({ pageId: 'imported', added: 2, existing: 0 }),
    };
  };
  await act(async () =>
    root.render(
      React.createElement(CaseListImport, {
        projectId: 'project',
        pages: [],
        locale: 'en',
        t: tr,
        onClose: () => {},
        onImported: (id) => (opened = id),
      }),
    ),
  );
  await fill(
    dom,
    document.querySelector('input[type="url"]'),
    'https://dev.azure.com/org/project/_testPlans/execute?planId=123&suiteId=456',
  );
  await act(async () => button('Paste IDs and names').click());
  await fill(dom, document.querySelector('textarea'), 'ID\tTitle\n42\tMTC_FT001_Login\n43\tLogout');
  assert.equal(button('Query cases').disabled, false);
  await act(async () => button('Query cases').click());
  assert.match(document.querySelector('tbody').textContent, /Login/);
  assert.doesNotMatch(document.querySelector('tbody').textContent, /Test steps/);
  await act(async () => button('Load cases').click());
  assert.deepEqual(submitted.cases, [
    { id: '42', title: 'MTC_FT001_Login' },
    { id: '43', title: 'Logout' },
  ]);
  assert.equal(submitted.token, undefined);
  assert.equal(submitted.steps, undefined);
  assert.match(document.querySelector('[role="status"]').textContent, /Added 2 cases/);
  await act(async () => button('Open cases').click());
  assert.equal(opened, 'imported');
});

test('case-list dialog clears a temporary token after an Azure access error', async (t) => {
  const { root, CaseListImport, t: tr, dom, button } = await screen(t);
  globalThis.fetch = async () => ({
    ok: false,
    status: 403,
    json: async () => ({ error: 'AZURE_ACCESS_DENIED' }),
  });
  await act(async () =>
    root.render(
      React.createElement(CaseListImport, {
        projectId: 'project',
        pages: [],
        locale: 'en',
        t: tr,
        onClose: () => {},
        onImported: () => {},
      }),
    ),
  );
  await fill(
    dom,
    document.querySelector('input[type="url"]'),
    'https://dev.azure.com/org/project/_testPlans/execute?planId=123&suiteId=456',
  );
  await fill(
    dom,
    document.querySelector('input[type="password"]'),
    'test-token-not-a-real-credential',
  );
  await act(async () => button('Query cases').click());
  assert.equal(document.querySelector('input[type="password"]').value, '');
  assert.match(document.querySelector('[role="alert"]').textContent, /Azure denied access/);
});

test('existing JSON import accepts a selected file and reaches preview', async (t) => {
  const { root, ImportProject, t: tr, dom } = await screen(t);
  const data = {
    format: 'nodo-project',
    version: 1,
    project: { title: 'Example' },
    pages: [
      {
        title: 'Feature',
        blocks: [
          {
            id: crypto.randomUUID(),
            type: 'qa',
            kind: 'cases',
            title: 'Cases',
            rows: [{ id: crypto.randomUUID(), title: 'Login' }],
          },
        ],
      },
    ],
  };
  await act(async () =>
    root.render(
      React.createElement(ImportProject, {
        t: tr,
        projectId: 'project',
        onClose: () => {},
        onImported: () => {},
      }),
    ),
  );
  const file = document.querySelector('input[type="file"]');
  Object.defineProperty(file, 'files', {
    value: [{ name: 'cases.json', size: 500, text: async () => JSON.stringify(data) }],
  });
  await act(async () => file.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
  assert.match(document.querySelector('.qa-import').textContent, /Example/);
  assert.ok(document.querySelector('.qa-import-pages'));
});

test('a clean editor accepts a newer imported page and keeps filters, while dirty work stays protected', async (t) => {
  const { root, Editor, t: tr, dom } = await screen(t);
  const pageId = crypto.randomUUID(),
    blockId = crypto.randomUUID();
  const initial = {
    ...pageSchema.parse({
      title: 'Feature',
      blocks: [{ id: blockId, type: 'qa', kind: 'cases', title: 'Cases', rows: [] }],
    }),
    id: pageId,
    version: 1,
  };
  const props = {
    initial,
    projectPages: [initial],
    projectId: 'project',
    t: tr,
    locale: 'en',
    summary: { tasks: 0, qa: null },
    color: 'blue',
    saveGuard: { current: null },
    onSaved: () => {},
  };
  await act(async () => root.render(React.createElement(Editor, props)));
  const view = document.querySelector('select[aria-label="Case views"]');
  await act(async () => {
    view.value = 'pending';
    view.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  const next = {
    ...initial,
    version: 2,
    blocks: pageSchema.parse({
      title: 'Feature',
      blocks: [
        {
          id: blockId,
          type: 'qa',
          kind: 'cases',
          title: 'Cases',
          rows: [
            {
              id: crypto.randomUUID(),
              reference: 'MTC_42_Login',
              title: 'Login',
              result: 'not_run',
            },
          ],
        },
      ],
    }).blocks,
  };
  await act(async () =>
    root.render(React.createElement(Editor, { ...props, initial: next, projectPages: [next] })),
  );
  assert.equal(document.querySelector('select[aria-label="Case views"]').value, 'pending');
  const status = document.querySelector('select[aria-label="Case result: Login"]');
  assert.ok(status);
  await act(async () => {
    status.value = 'failed';
    status.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await act(async () =>
    root.render(
      React.createElement(Editor, {
        ...props,
        initial: { ...next, version: 3 },
        projectPages: [next],
      }),
    ),
  );
  assert.equal(document.querySelector('select[aria-label="Case result: Login"]').value, 'failed');
});

test('case details add and remove individual bugs, show all IDs and choose the note recipient', async (t) => {
  const { root, QATracker, t: tr, dom, button } = await screen(t);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) });
  const bugs = ['398624', '398626'].map((id, index) => ({
    id: `bug${index}`,
    key: `bug:${index}`,
    workItemId: id,
    title: index ? 'English message' : 'Missing Local',
    state: index ? 'ready_retest' : 'active',
    url: `https://dev.azure.com/org/project/_workitems/edit/${id}`,
    originPageId: 'bugs',
    members: [],
    cases: [],
  }));
  let latest, shared;
  function Harness() {
    const [block, setBlock] = useState({
      id: 'cases',
      type: 'qa',
      kind: 'cases',
      title: 'Cases',
      options: { note: [] },
      rows: [
        {
          id: 'case',
          reference: 'MTC_FT_005',
          sourceCaseId: '397932',
          title: 'Local search',
          result: 'failed',
          status: 'FAIL',
          bugKeys: bugs.map((bug) => bug.key),
          note: 'Observed again',
        },
      ],
    });
    latest = block.rows[0];
    return React.createElement(QATracker, {
      block,
      focusId: 'case',
      pageId: 'feature',
      projectId: 'project',
      locale: 'en',
      t: tr,
      pages: [
        { id: 'feature', title: 'Feature', blocks: [block], bugRecords: [] },
        { id: 'bugs', title: 'Bugs', blocks: [], bugRecords: bugs },
      ],
      onChange: (patch) => setBlock((current) => ({ ...current, ...patch })),
      onShareNote: async (...args) => {
        shared = args;
      },
    });
  }
  await act(async () => root.render(React.createElement(Harness)));
  assert.match(document.querySelector('tbody').textContent, /398624/);
  assert.match(document.querySelector('tbody').textContent, /398626/);
  const linked = document.querySelector('.case-linked-bugs');
  assert.match(linked.textContent, /Missing Local.*Active/s);
  assert.match(linked.textContent, /English message.*Ready for retest/s);
  assert.equal(linked.querySelectorAll('a').length, 2);
  assert.equal(button('Share latest note with bug').disabled, true);
  await act(async () => document.querySelector('button[aria-label="Unlink 398624"]').click());
  assert.deepEqual(latest.bugKeys, ['bug:1']);
  assert.equal(latest.result, 'failed');
  assert.doesNotMatch(document.querySelector('tbody').textContent, /398624/);
  const selector = document.querySelector('select[aria-label="Link existing bug"]');
  await act(async () => {
    selector.value = 'bug:0';
    selector.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.deepEqual(latest.bugKeys, ['bug:1', 'bug:0']);
  const recipient = document.querySelector('select[aria-label="Bug receiving the note"]');
  await act(async () => {
    recipient.value = 'bug:1';
    recipient.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await act(async () => button('Share latest note with bug').click());
  assert.deepEqual(shared, ['cases', 'case', 'bug:1']);
  const result = document.querySelector('select[aria-label="Case result: Local search"]');
  await act(async () => {
    result.value = 'passed';
    result.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.equal(latest.result, 'passed');
  assert.equal(bugs[0].state, 'active');
  assert.equal(bugs[1].state, 'ready_retest');
  await act(async () => document.querySelector('button[aria-label="Unlink 398626"]').click());
  await act(async () => document.querySelector('button[aria-label="Unlink 398624"]').click());
  assert.deepEqual(latest.bugKeys, []);
  assert.match(document.querySelector('.case-linked-bugs').textContent, /no linked bugs/);
});

test('section navigation retries a failed save and keeps the draft until saving succeeds', async (t) => {
  const { root, Project, t: tr, dom } = await screen(t);
  const id = crypto.randomUUID();
  let fail = true,
    navigated = '',
    caught = '',
    puts = 0;
  const content = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Keep this pasted note',
            marks: [{ type: 'textStyle', attrs: { color: 'rgb(212, 212, 212)' } }],
          },
        ],
      },
    ],
  };
  const data = {
    id: 'project',
    title: 'Example',
    icon: 'code',
    color: 'blue',
    workspace: { favorites: [], views: [] },
    pages: [
      {
        ...pageSchema.parse({
          title: 'Feature',
          blocks: [{ id: crypto.randomUUID(), type: 'text', content }],
        }),
        id,
        version: 1,
        bugRecords: [],
      },
    ],
  };
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/translate-titles'))
      return { ok: true, status: 200, json: async () => ({ pages: [], failures: [] }) };
    if (options.method === 'PUT') {
      puts++;
      if (fail) return { ok: false, status: 400, json: async () => ({ error: 'INVALID_INPUT' }) };
      const input = JSON.parse(options.body);
      const valid = pageSchema.parse(input);
      data.pages[0] = { ...data.pages[0], ...valid, version: data.pages[0].version + 1 };
      return { ok: true, status: 200, json: async () => structuredClone(data.pages[0]) };
    }
    return { ok: true, status: 200, json: async () => structuredClone(data) };
  };
  const guard = { current: null };
  await act(async () =>
    root.render(
      React.createElement(Project, {
        projectId: 'project',
        pageId: id,
        t: tr,
        locale: 'en',
        navigate: async (route) => {
          navigated = route;
        },
        refresh: 0,
        invalidate: () => {},
        run: async (fn) => {
          try {
            await fn();
          } catch (error) {
            caught = error.message;
          }
        },
        saveGuard: guard,
      }),
    ),
  );
  await fill(dom, document.querySelector('input[aria-label="Page name"]'), 'Feature updated');
  const tab = (name) =>
    [...document.querySelectorAll('.project-sections button')].find(
      (node) => node.textContent === name,
    );
  await act(async () => tab('Bugs').click());
  assert.equal(navigated, '');
  assert.equal(caught, 'INVALID_INPUT');
  assert.equal(document.querySelector('input[aria-label="Page name"]').value, 'Feature updated');
  assert.match(
    document.querySelector('.page-editor').textContent,
    /changes are still in this window/,
  );
  assert.doesNotMatch(document.querySelector('.page-editor').textContent, /Password/);
  fail = false;
  await act(async () => tab('Bugs').click());
  assert.match(navigated, /section\/bugs$/);
  assert.ok(puts >= 2);
  assert.equal(data.pages[0].title, 'Feature updated');
  assert.deepEqual(data.pages[0].blocks[0].content, content);
  assert.equal(tab('Bugs').getAttribute('aria-current'), 'page');
});

test('accent picker previews custom colors and keeps the choice until explicitly saved', async (t) => {
  const { root, AccentPicker, t: tr, dom } = await screen(t);
  let chosen = '#2383e2';
  function Harness() {
    const [value, setValue] = useState(chosen);
    return React.createElement(AccentPicker, {
      value,
      theme: 'dark',
      t: tr,
      onChange: (color) => {
        chosen = color;
        setValue(color);
      },
    });
  }
  await act(async () => root.render(React.createElement(Harness)));
  await act(async () => document.querySelector('button[aria-label="Violet"]').click());
  assert.equal(chosen, '#7c5cc4');
  assert.equal(
    document.querySelector('button[aria-label="Violet"]').getAttribute('aria-pressed'),
    'true',
  );
  await fill(dom, document.querySelector('input[type="color"]'), '#11cc55');
  assert.equal(chosen, '#11cc55');
  assert.ok(document.querySelector('.accent-preview').style.getPropertyValue('--accent'));
});

test('rich text follows a clean server refresh without creating an extra edit', async (t) => {
  const { root, RichText, t: tr } = await screen(t);
  let edits = 0;
  const doc = (text) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  const props = {
    value: doc('Saved note'),
    onChange: () => {
      edits++;
    },
    t: tr,
  };
  await act(async () => root.render(React.createElement(RichText, props)));
  await act(async () =>
    root.render(React.createElement(RichText, { ...props, value: doc('Refreshed note') })),
  );
  assert.equal(document.querySelector('.rich-text-content').textContent, 'Refreshed note');
  assert.equal(edits, 0);
});
