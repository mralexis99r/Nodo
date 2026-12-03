export function moduleBlocks(template, t, uuid) {
  const notes = () => ({
    id: uuid(),
    type: 'text',
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  if (template === 'blank') return [];
  if (template === 'docs') return [notes()];
  if (template === 'summary')
    return [{ id: uuid(), type: 'report', title: t('reportTitle'), scope: 'project' }, notes()];
  return [
    { id: uuid(), type: 'report', title: t('pageProgressTitle'), scope: 'page' },
    template === 'development'
      ? { id: uuid(), type: 'table', kind: 'development', title: t('developmentTable'), rows: [] }
      : { id: uuid(), type: 'qa', kind: 'cases', title: t('qaCases'), rows: [] },
    { id: uuid(), type: 'bug-report', scope: 'page', title: t('bugReport'), rows: [] },
    { id: uuid(), type: 'table', kind: 'tasks', title: t('tableTitle'), rows: [] },
    notes(),
  ];
}
