import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { translate } from '../../src/i18n.js';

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
        "export {default as DailyWork} from './src/DailyWork.jsx'; export {default as TaskTable} from './src/editor/TaskTable.jsx'; export {default as QATracker} from './src/editor/QATracker.jsx';",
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
  const root = createRoot(document.getElementById('root'));
  t.after(async () => {
    await act(async () => root.unmount());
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
