import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { JSDOM } from 'jsdom';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { createTestApp, headers, registerVerified } from './helpers.js';
import { validTextColor } from '../../shared/text-color.js';
import { accentPresets, accentTheme, contrast } from '../../shared/appearance.js';

test('pasted RGB text and highlights round-trip through the page API with their content and headings', async (t) => {
  const dom = new JSDOM('<div></div>');
  const names = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'Element',
    'Node',
    'MutationObserver',
  ];
  const previous = new Map(
    names.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of names)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: key === 'window' ? dom.window : dom.window[key],
    });
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit, TextStyle, Color, Highlight.configure({ multicolor: true })],
    content:
      '<h2>Release note</h2><p><span style="color: rgb(212, 212, 212)">v3.0 baseline, v4.0 to v9.0 changes.</span> <mark style="background-color: rgb(252, 231, 165)">Next cycle</mark></p>',
  });
  t.after(() => {
    editor.destroy();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const app = createTestApp();
  await app.locals.ready;
  t.after(() => app.locals.db.close());
  const agent = request.agent(app);
  await registerVerified(app, agent, {
    name: 'Editor QA',
    email: 'editor@example.test',
    password: 'Editor-test-password-2026',
  });
  const project = (
    await agent.post('/api/projects').set(headers).send({ title: 'Editor' }).expect(201)
  ).body;
  const page = (
    await agent
      .post(`/api/projects/${project.id}/pages`)
      .set(headers)
      .send({ title: 'Notes', blocks: [] })
      .expect(201)
  ).body;
  const content = JSON.parse(JSON.stringify(editor.getJSON()));
  const saved = (
    await agent
      .put(`/api/pages/${page.id}`)
      .set(headers)
      .send({ ...page, blocks: [{ id: randomUUID(), type: 'text', content }] })
      .expect(200)
  ).body;
  const reloaded = (await agent.get(`/api/projects/${project.id}`).expect(200)).body.pages[0];
  assert.deepEqual(saved.blocks[0].content, content);
  assert.deepEqual(reloaded.blocks[0].content, content);
  const unsafe = structuredClone(saved);
  unsafe.blocks[0].content.content[1].content[0].marks[0].attrs.color =
    'red; background:url(https://example.test/leak)';
  await agent.put(`/api/pages/${page.id}`).set(headers).send(unsafe).expect(400);
  const kept = (await agent.get(`/api/projects/${project.id}`).expect(200)).body.pages[0];
  assert.equal(kept.version, saved.version);
  assert.deepEqual(kept.blocks, saved.blocks);
});

test('literal document colors accept browser formats and reject CSS declarations or remote resources', () => {
  for (const color of [
    '#abc',
    '#abcd',
    '#2383e2',
    '#2383e2ff',
    'rgb(35, 131, 226)',
    'rgba(35, 131, 226, .5)',
    'rgb(35 131 226 / 50%)',
    'hsl(210deg 70% 50%)',
    'hsla(210, 70%, 50%, 0.5)',
    'transparent',
    'red',
  ])
    assert.ok(validTextColor(color), color);
  for (const color of [
    'url(https://example.test)',
    'var(--private)',
    'red;opacity:0',
    'expression(alert(1))',
    'rgb(256,0,0)',
    'rgba(1,2,3,2)',
    'rgb(1,2)',
    'hsl(210,70,50)',
    '#12',
    '<script>',
  ])
    assert.equal(validTextColor(color), false, color);
});

test('account accent persists privately and older profile requests preserve it', async (t) => {
  const app = createTestApp();
  await app.locals.ready;
  t.after(() => app.locals.db.close());
  const owner = request.agent(app),
    other = request.agent(app);
  for (const [agent, email] of [
    [owner, 'accent@example.test'],
    [other, 'other-accent@example.test'],
  ])
    await registerVerified(app, agent, {
      name: 'Theme QA',
      email,
      password: 'Appearance-test-password-2026',
    });
  const base = { name: 'Theme QA', avatar: 'user', language: 'es', theme: 'dark' };
  await owner
    .patch('/api/me')
    .set(headers)
    .send({ ...base, accent: '#7c5cc4' })
    .expect(200);
  assert.equal((await owner.get('/api/me').expect(200)).body.accent, '#7c5cc4');
  await owner
    .patch('/api/me')
    .set(headers)
    .send({ ...base, theme: 'light' })
    .expect(200);
  assert.equal((await owner.get('/api/me').expect(200)).body.accent, '#7c5cc4');
  assert.equal((await other.get('/api/me').expect(200)).body.accent, '#2383e2');
  await owner
    .patch('/api/me')
    .set(headers)
    .send({ ...base, accent: 'url(https://example.test)' })
    .expect(400);
  assert.equal((await owner.get('/api/me').expect(200)).body.accent, '#7c5cc4');
});

test('custom accents preserve readable text in light and dark themes', () => {
  for (const color of [...accentPresets, '#ffffff', '#000000', '#ffff00', '#00ffff', '#ff00ff'])
    for (const theme of ['light', 'dark']) {
      const palette = accentTheme(color, theme);
      assert.ok(contrast(palette['--accent'], theme === 'dark' ? '#202020' : '#ffffff') >= 4.5);
      assert.ok(contrast(palette['--accent'], palette['--accent-ink']) >= 4.5);
    }
});
