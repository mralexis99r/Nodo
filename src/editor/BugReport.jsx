import { useEffect, useState } from 'react';
import { Bug, Plus } from 'lucide-react';
import { bugReport } from '../../shared/bugs';
import { azureWorkItemId } from '../../shared/work-links';
import {
  bugStates,
  bugStateFromLegacy,
  legacyBugState,
  caseState,
  bugIsUnresolved,
} from '../../shared/qa-model';
import { ErrorMessage, External, Modal } from '../ui';
import AuditHistory from './AuditHistory';

export default function BugReport({
  block,
  pages,
  currentPage,
  projectId,
  t,
  onChange,
  onUpdateBug,
  onNavigate,
  focusId,
  standalone = false,
  locale = 'es',
}) {
  const bugs = bugReport(pages, block.scope, currentPage.id);
  const [selected, setSelected] = useState(null),
    [input, setInput] = useState(null);
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('unresolved'),
    [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const stateOf = (bug) => bug.state || bugStateFromLegacy(bug.status);
  const filtered = bugs.filter(
    (bug) =>
      (filter === 'all' || filter === 'unresolved'
        ? filter === 'all' || bugIsUnresolved(bug)
        : stateOf(bug) === filter) &&
      [
        bug.title,
        bug.workItemId,
        ...bug.cases.map((row) => `${row.reference} ${row.title} ${row.pageTitle}`),
      ]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
  );
  const pagesCount = Math.max(1, Math.ceil(filtered.length / 10)),
    current = Math.min(page, pagesCount);
  function open(bug) {
    setSelected(bug);
    setError('');
    setInput({
      title: bug.title,
      state: stateOf(bug),
      note: bug.note || '',
      history: bug.history || '',
      workItemId: bug.workItemId || '',
      url: bug.url || '',
    });
  }
  useEffect(() => {
    const bug = bugs.find((b) => b.id === focusId);
    if (bug) open(bug);
  }, [focusId, bugs.map((b) => b.id).join('|')]);
  return (
    <div className="bug-report">
      <div className="block-heading">
        <Bug size={18} />
        {standalone ? (
          <h2>{t('bugReport')}</h2>
        ) : (
          <input
            aria-label={t('bugReport')}
            maxLength={120}
            value={block.title}
            onChange={(e) => onChange({ title: e.target.value })}
          />
        )}
      </div>
      <div className="report-controls">
        {!standalone && (
          <label>
            {t('reportScope')}
            <select
              aria-label={t('bugReportScope')}
              value={block.scope}
              onChange={(e) => onChange({ scope: e.target.value })}
            >
              <option value="page">{t('reportPage')}</option>
              <option value="project">{t('reportProject')}</option>
            </select>
          </label>
        )}
        <label>
          {t('bugFilter')}
          <select
            aria-label={t('bugFilter')}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="unresolved">
              {t('bugUnresolved')} ({bugs.filter(bugIsUnresolved).length})
            </option>
            <option value="all">
              {t('bugAll')} ({bugs.length})
            </option>
            {bugStates.map((state) => (
              <option key={state} value={state}>
                {t(`bugStates.${state}`)} ({bugs.filter((bug) => stateOf(bug) === state).length})
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('search')}
          <input
            aria-label={t('searchBugs')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      <p className="qa-provenance">
        {t('bugReportHelp')} {t('bugCount', { count: bugs.length })}
      </p>
      <div className="report-record-list">
        {filtered.slice((current - 1) * 10, current * 10).map((bug) => (
          <article key={bug.key}>
            <button className="text-link" onClick={() => open(bug)}>
              <strong>
                {bug.workItemId ? `#${bug.workItemId} ` : ''}
                {bug.title}
              </strong>
            </button>
            {bug.requiresReview && <p className="qa-warning">{t('bugSourceConflict')}</p>}
            <span className="qa-bug-label">{t(`bugStates.${stateOf(bug)}`)}</span>
            {bug.url && <External url={bug.url}>{bug.workItemId || t('workLink')}</External>}
            <p>
              {t('linkedCases', { count: bug.cases.length })} /{' '}
              {[...new Set(bug.cases.map((row) => row.pageTitle))].join(', ')}
            </p>
            <p>
              {t('qaNextAction')}: {t(`bugActions.${stateOf(bug)}`)}
            </p>
            {bug.updatedAt && (
              <p>
                {t('qaLastUpdated')}: {new Date(bug.updatedAt).toLocaleString(locale)}
              </p>
            )}
            <details>
              <summary>{t('viewLinkedCases')}</summary>
              {bug.cases.map((row) => (
                <p key={`${row.pageId}/${row.rowId}`}>
                  <button className="text-link" onClick={() => onNavigate(row.pageId)}>
                    {row.reference || row.title}
                  </button>{' '}
                  / {t(`caseResults.${caseState(row).result}`)}
                  {caseState(row).disposition !== 'active' &&
                    ` / ${t(`caseDispositions.${caseState(row).disposition}`)}`}{' '}
                  / {row.pageTitle}
                </p>
              ))}
            </details>
          </article>
        ))}
      </div>
      {!filtered.length && <p>{t('noBugs')}</p>}
      <div className="task-table-footer">
        <button onClick={() => open({ key: null, title: '', state: 'active', cases: [] })}>
          <Plus size={15} />
          {t('qaAddBug')}
        </button>
        {pagesCount > 1 && (
          <div className="table-pagination">
            <button disabled={current === 1} onClick={() => setPage(current - 1)}>
              {t('previous')}
            </button>
            <span>
              {current} / {pagesCount}
            </span>
            <button disabled={current === pagesCount} onClick={() => setPage(current + 1)}>
              {t('next')}
            </button>
          </div>
        )}
      </div>
      {input && (
        <Modal title={t('qaBugDetail')} t={t} onClose={() => !busy && setInput(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                if (selected.key) await onUpdateBug(selected, input);
                else
                  await onChange({
                    rows: [
                      ...(block.rows || []),
                      {
                        id: crypto.randomUUID(),
                        reference: '',
                        ...input,
                        status: legacyBugState(input.state),
                        classification: '',
                        automation: '',
                        bug: '',
                      },
                    ],
                  });
                setInput(null);
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <ErrorMessage error={error} t={t} />
            {selected.requiresReview && (
              <div className="qa-warning">
                <p>{t('bugSourceConflict')}</p>
                {selected.sourceConflicts.map((source, index) => (
                  <p key={index}>
                    {source.page} / {source.status}
                    <br />
                    {source.note}
                  </p>
                ))}
              </div>
            )}
            <label>
              {t('qaFields.title')}
              <input
                required
                maxLength={1000}
                value={input.title}
                onChange={(e) => setInput({ ...input, title: e.target.value })}
              />
            </label>
            <label>
              {t('bugId')}
              <input
                maxLength={20}
                inputMode="numeric"
                value={input.workItemId}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value))
                    setInput({ ...input, workItemId: e.target.value });
                }}
              />
            </label>
            <label>
              {t('workLink')}
              <input
                type="url"
                pattern="https?://.*"
                maxLength={2048}
                value={input.url}
                onChange={(e) =>
                  setInput({
                    ...input,
                    url: e.target.value,
                    workItemId: azureWorkItemId(e.target.value) || input.workItemId,
                  })
                }
              />
            </label>
            <label>
              {t('bugState')}
              <select
                aria-label={t('bugState')}
                value={input.state}
                onChange={(e) => setInput({ ...input, state: e.target.value })}
              >
                {bugStates.map((state) => (
                  <option key={state} value={state}>
                    {t(`bugStates.${state}`)}
                  </option>
                ))}
              </select>
            </label>
            {['closed', 'fixed'].includes(input.state) &&
              selected.cases.some(
                (row) =>
                  caseState(row).disposition === 'active' && caseState(row).result !== 'passed',
              ) && <p className="qa-warning">{t('bugPendingCasesWarning')}</p>}
            <label>
              {t('qaFields.note')}
              <textarea
                rows={4}
                maxLength={2000}
                value={input.note}
                onChange={(e) => setInput({ ...input, note: e.target.value })}
              />
            </label>
            <label>
              {t('qaFields.history')}
              <textarea
                rows={4}
                maxLength={20000}
                value={input.history}
                onChange={(e) => setInput({ ...input, history: e.target.value })}
              />
            </label>
            {selected.id && (
              <AuditHistory
                projectId={projectId}
                entityId={selected.id}
                type="bug"
                locale={locale}
                t={t}
              />
            )}
            <p>{t('bugUpdateHelp')}</p>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setInput(null)}
              >
                {t('cancel')}
              </button>
              <button className="button primary" disabled={busy || !input.title.trim()}>
                {t(busy ? 'saving' : 'save')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
