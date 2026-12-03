import { bugReport } from './bugs.js';
import { caseState } from './qa-model.js';
import { catalogValue } from './catalogs.js';

export const dailyViews = [
  'today',
  'overdue',
  'upcoming',
  'waiting',
  'retest',
  'blocked',
  'pending',
  'all',
];
export const caseViews = ['all', 'pending', 'retest', 'blocked', 'script', 'questions'];
export const dueDate = (row) => row.dueDate ?? row.reminderDate ?? '';
export const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function caseViewMatches(row, view) {
  const { result, disposition } = caseState(row);
  if (view === 'all') return true;
  if (disposition !== 'active') return false;
  if (view === 'pending') return result !== 'passed';
  if (view === 'retest') return result === 'retest';
  if (view === 'blocked') return result === 'blocked';
  if (view === 'questions') return result === 'review';
  return ['needs_adjustment', 'in_progress'].includes(catalogValue('automation', row.automation));
}
export function tasksIn(pages) {
  return pages.flatMap((page) =>
    page.blocks
      .filter((b) => b.type === 'table')
      .flatMap((b) =>
        b.rows.map((row) => ({ ...row, pageId: page.id, pageTitle: page.title, blockId: b.id })),
      ),
  );
}
export function dailyRecords(projects) {
  return projects.flatMap((project) => {
    const context = (page) => ({
      projectId: project.id,
      projectTitle: project.title,
      pageId: page.id,
      pageTitle: page.title,
      pageTitleTranslations: page.titleTranslations,
    });
    const tasks = tasksIn(project.pages).map((row) => ({
      ...row,
      ...context(project.pages.find((p) => p.id === row.pageId)),
      kind: 'tasks',
      date: dueDate(row),
      pending: row.status !== 'done',
      blocked: row.status === 'blocked',
      waiting: Boolean(row.waitingFor?.trim()),
      retest: false,
      result: row.status,
    }));
    const cases = project.pages.flatMap((page) =>
      page.blocks
        .filter((b) => b.type === 'qa' && b.kind === 'cases')
        .flatMap((block) =>
          block.rows.map((row) => {
            const state = caseState(row);
            return {
              id: row.id,
              title: row.title,
              reference: row.caseId || row.reference,
              ...context(page),
              kind: 'cases',
              blockId: block.id,
              date: '',
              result: state.result,
              pending: state.disposition === 'active' && state.result !== 'passed',
              blocked: state.disposition === 'active' && state.result === 'blocked',
              waiting: state.disposition === 'active' && state.result === 'review',
              retest: state.disposition === 'active' && state.result === 'retest',
              nextAction: '',
              actionKey: `caseActions.${state.disposition !== 'active' ? 'done' : { blocked: 'blocked', retest: 'retest', failed: 'failed', review: 'review', passed: 'done' }[state.result] || 'pending'}`,
            };
          }),
        ),
    );
    const bugs = bugReport(project.pages).map((bug) => {
      const target =
        project.pages.find((page) => page.id === bug.originPageId) ||
        project.pages.find((page) => bug.members.some((m) => m.pageId === page.id));
      return {
        id: bug.id,
        key: bug.key,
        title: bug.title,
        reference: bug.workItemId,
        ...context(target),
        kind: 'bugs',
        result: bug.state,
        date: '',
        pending: !['closed', 'cancelled'].includes(bug.state),
        blocked: bug.state === 'active',
        waiting: bug.state === 'unconfirmed',
        retest: bug.state === 'ready_retest',
        nextAction: '',
        actionKey: `bugActions.${bug.state}`,
        updatedAt: bug.updatedAt,
      };
    });
    return [...tasks, ...cases, ...bugs];
  });
}
export function workMatches(row, view, today) {
  if (view === 'all') return true;
  if (!row.pending) return false;
  if (view === 'today') return row.date === today;
  if (view === 'overdue') return Boolean(row.date && row.date < today);
  if (view === 'upcoming') {
    const end = new Date(`${today}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    return Boolean(row.date && row.date > today && row.date <= end.toISOString().slice(0, 10));
  }
  return view === 'pending' || Boolean(row[view]);
}
export function dailySummary(records, today) {
  return {
    counts: Object.fromEntries(
      ['tasks', 'cases', 'bugs'].map((kind) => [
        kind,
        {
          total: records.filter((r) => r.kind === kind).length,
          pending: records.filter((r) => r.kind === kind && r.pending).length,
          done: records.filter((r) => r.kind === kind && !r.pending).length,
        },
      ]),
    ),
    views: Object.fromEntries(
      dailyViews.map((view) => [view, records.filter((r) => workMatches(r, view, today)).length]),
    ),
  };
}

export function pageSection(page) {
  if (page.blocks.some((b) => b.type === 'table' || (b.type === 'qa' && b.kind === 'cases')))
    return 'modules';
  if (page.blocks.some((b) => b.type === 'report' || b.type === 'record-report')) return 'reports';
  if (page.blocks.some((b) => b.type === 'bug-report' || (b.type === 'qa' && b.kind === 'bugs')))
    return 'bugs';
  return 'docs';
}
