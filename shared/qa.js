import { bugReport } from './bugs.js';
import { caseMetrics, caseState, caseWorkStatus } from './qa-model.js';

export const qaStatuses = [
  'PENDIENTE',
  'EN VALIDACIÓN',
  'PASS',
  'CORREGIDO',
  'CERRADO',
  'BUG',
  'FAIL',
  'BUG RELACIONADO',
  'CANCELADO',
  'NO APLICA',
  'BLOQUEADO',
  'POSIBLE BUG',
  'ACTIVE',
  'POR CONFIRMAR',
];

export function caseNameFromReference(reference = '') {
  return reference.trim().match(/^(?:ATC|MTC)(?:[_-][a-z]+)*[_-]?\d+[_-](.+)$/i)?.[1] || '';
}

export function referenceNamePatch(row, reference) {
  const automatic =
    !row.title?.trim() ||
    row.title === row.reference ||
    row.title === caseNameFromReference(row.reference);
  return { reference, ...(automatic ? { title: caseNameFromReference(reference) } : {}) };
}

export function completeReferenceNames(blocks, previous = []) {
  const oldRows = new Map(
    previous
      .filter((block) => block.type === 'qa' && block.kind === 'cases')
      .flatMap((block) => block.rows.map((row) => [row.id, row])),
  );
  return blocks.map((block) =>
    block.type !== 'qa' || block.kind !== 'cases'
      ? block
      : {
          ...block,
          rows: block.rows.map((row) => {
            const old = oldRows.get(row.id);
            const changed = !old || old.reference !== row.reference;
            if (!row.title.trim()) return { ...row, title: caseNameFromReference(row.reference) };
            if (changed && row.title === row.reference)
              return { ...row, title: caseNameFromReference(row.reference) || row.title };
            if (changed && old && row.title === old.title)
              return { ...row, ...referenceNamePatch(old, row.reference) };
            return row;
          }),
        },
  );
}

export function qaCategory(status) {
  if (['PASS', 'CORREGIDO'].includes(status)) return 'validated';
  if (['CERRADO', 'CANCELADO', 'NO APLICA'].includes(status)) return 'closed';
  if (['BUG', 'FAIL', 'BUG RELACIONADO'].includes(status)) return 'bug';
  if (status === 'BLOQUEADO') return 'blocked';
  return 'pending';
}

export function qaWorkStatus(status) {
  const category = qaCategory(status);
  if (['validated', 'closed'].includes(category)) return 'done';
  if (['bug', 'blocked'].includes(category)) return 'blocked';
  return status === 'PENDIENTE' || !status ? 'todo' : 'progress';
}

export function summarizeQA(pages) {
  const blocks = pages.flatMap((page) =>
    page.blocks.filter((block) => block.type === 'qa' || block.type === 'bug-report'),
  );
  if (!blocks.length) return null;
  const cases = blocks.filter((block) => block.kind === 'cases').flatMap((block) => block.rows);
  const bugs = bugReport(pages);
  const metrics = caseMetrics(cases);
  return {
    total: cases.length,
    ...metrics,
    passed: metrics.passed,
    corrected: metrics.retest,
    closed: cases.filter((row) => caseState(row).disposition !== 'active').length,
    pending: metrics.notRun + metrics.running + metrics.review,
    affected: metrics.failed,
    missingReference: cases.filter((row) => !row.reference.trim()).length,
    bugs: bugs.length,
    openBugs: bugs.filter((row) => (row.state ? row.state === 'active' : row.status === 'BUG'))
      .length,
    retestBugs: bugs.filter((row) => row.state === 'ready_retest').length,
    unconfirmedBugs: bugs.filter((row) =>
      row.state
        ? row.state === 'unconfirmed'
        : ['POR CONFIRMAR', 'POSIBLE BUG', 'PENDIENTE', 'ACTIVE'].includes(row.status),
    ).length,
  };
}

export function workUnits(pages) {
  return pages.flatMap((page) =>
    page.blocks.flatMap((block) =>
      block.type === 'table'
        ? block.rows
        : block.type === 'qa' && block.kind === 'cases'
          ? block.rows.map((row) => ({ ...row, status: caseWorkStatus(row) }))
          : [],
    ),
  );
}
