export const caseResults = [
  'not_run',
  'running',
  'passed',
  'failed',
  'blocked',
  'retest',
  'review',
];
export const caseDispositions = ['active', 'closed', 'cancelled', 'excluded'];
export const bugStates = [
  'active',
  'unconfirmed',
  'ready_retest',
  'fixed',
  'closed',
  'cancelled',
  'not_applicable',
];
export const bugIsUnresolved = (bug) =>
  !['closed', 'cancelled', 'not_applicable'].includes(bug.state || bugStateFromLegacy(bug.status));
// An explicit empty list means unlinked; legacy projections must not restore a removed link.
export const caseBugKeys = (row) => [
  ...new Set(
    Array.isArray(row.bugKeys) ? row.bugKeys : [row.bugKey || row.defect?.id].filter(Boolean),
  ),
];
export const legacyBugState = (state) =>
  ({
    active: 'BUG',
    unconfirmed: 'POR CONFIRMAR',
    ready_retest: 'EN VALIDACIÓN',
    fixed: 'CORREGIDO',
    closed: 'CERRADO',
    cancelled: 'CANCELADO',
    not_applicable: 'NO APLICA',
  })[state] || 'POR CONFIRMAR';
export const bugStateFromLegacy = (status) =>
  ({
    BUG: 'active',
    ACTIVE: 'active',
    'BUG RELACIONADO': 'active',
    CORREGIDO: 'fixed',
    CERRADO: 'closed',
    CANCELADO: 'cancelled',
    'NO APLICA': 'not_applicable',
    'EN VALIDACIÓN': 'ready_retest',
  })[status] || 'unconfirmed';

export function originalCaseState(status = '') {
  const disposition =
    { CERRADO: 'closed', CANCELADO: 'cancelled', 'NO APLICA': 'excluded' }[status] || 'active';
  const result =
    {
      PASS: 'passed',
      FAIL: 'failed',
      BUG: 'failed',
      'BUG RELACIONADO': 'failed',
      BLOQUEADO: 'blocked',
      CORREGIDO: 'retest',
      'EN VALIDACIÓN': 'running',
      PENDIENTE: 'not_run',
      '': 'not_run',
    }[status] || 'review';
  return { result, disposition };
}

export function caseState(row) {
  return {
    ...originalCaseState(row.status),
    ...(row.result ? { result: row.result } : {}),
    ...(row.disposition ? { disposition: row.disposition } : {}),
  };
}

export function normalizeCase(row, previous) {
  let state = caseState(row);
  if (
    previous &&
    row.status !== previous.status &&
    row.result === previous.result &&
    row.disposition === previous.disposition
  )
    state = originalCaseState(row.status);
  const shortId = (reference = '') =>
    reference.match(/^(?:ATC|MTC)(?:[_-][a-z]+)*[_-]?\d+/i)?.[0] || '';
  const automaticId =
    previous &&
    row.reference !== previous.reference &&
    row.caseId === previous.caseId &&
    previous.caseId === shortId(previous.reference);
  return {
    ...row,
    ...state,
    originalStatus: previous?.originalStatus ?? row.originalStatus ?? row.status ?? '',
    caseId: automaticId ? shortId(row.reference) : row.caseId || shortId(row.reference),
    storyId: row.storyId || '',
    storyUrl: row.storyUrl || '',
  };
}

export function caseWorkStatus(row) {
  const { result, disposition } = caseState(row);
  if (disposition !== 'active' || result === 'passed') return 'done';
  if (result === 'failed' || result === 'blocked') return 'blocked';
  return result === 'not_run' ? 'todo' : 'progress';
}

export function caseMetrics(rows) {
  const active = rows.filter(
    (row) => !['cancelled', 'excluded'].includes(caseState(row).disposition),
  );
  const count = (result) => active.filter((row) => caseState(row).result === result).length;
  const passed = count('passed'),
    failed = count('failed');
  const resolved = rows.filter((row) => caseWorkStatus(row) === 'done').length;
  const percentage = (n, d) => (d ? Math.round((n / d) * 100) : null);
  return {
    total: rows.length,
    applicable: active.length,
    passed,
    failed,
    blocked: count('blocked'),
    retest: count('retest'),
    review: count('review'),
    running: count('running'),
    notRun: count('not_run'),
    cancelled: rows.filter((row) => caseState(row).disposition === 'cancelled').length,
    excluded: rows.filter((row) => caseState(row).disposition === 'excluded').length,
    executed: passed + failed,
    resolved,
    executionRate: percentage(passed + failed, active.length),
    approvalRate: percentage(passed, active.length),
    resolvedRate: percentage(resolved, rows.length),
  };
}
