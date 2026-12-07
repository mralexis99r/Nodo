import { useState } from 'react';
import { Modal } from '../ui';
import { caseMetrics, caseState, caseWorkStatus } from '../../shared/qa-model';
import { pageTitle } from '../../shared/page-title';

export default function QASummary({ summary, pages = [], onNavigate, locale = 'es', t }) {
  const [selection, setSelection] = useState(null),
    [page, setPage] = useState(1);
  const modules = pages
    .map((p) => ({
      ...p,
      cases: p.blocks.filter((b) => b.type === 'qa' && b.kind === 'cases').flatMap((b) => b.rows),
    }))
    .filter((p) => p.cases.length);
  const rows = modules.flatMap((p) =>
    p.cases.map((row) => ({ ...row, pageId: p.id, pageTitle: pageTitle(p, locale) })),
  );
  const matches = (row, filter) =>
    filter === 'executionRate'
      ? ['passed', 'failed'].includes(caseState(row).result) &&
        !['cancelled', 'excluded'].includes(caseState(row).disposition)
      : filter === 'approvalRate'
        ? caseState(row).result === 'passed' &&
          !['cancelled', 'excluded'].includes(caseState(row).disposition)
        : filter === 'resolvedRate'
          ? caseWorkStatus(row) === 'done'
          : ['cancelled', 'excluded'].includes(filter)
            ? caseState(row).disposition === filter
            : caseState(row).result === filter &&
              (caseState(row).disposition === 'active' ||
                (filter === 'review' && caseState(row).disposition === 'closed'));
  const visible = selection
    ? rows.filter(
        (row) =>
          (!selection.pageId || row.pageId === selection.pageId) &&
          (!selection.filter || matches(row, selection.filter)),
      )
    : [];
  const pagesCount = Math.max(1, Math.ceil(visible.length / 20)),
    current = Math.min(page, pagesCount);
  const open = (filter, pageId, title) => {
    setSelection({ filter, pageId, title });
    setPage(1);
  };
  const updated = pages
    .map((p) => p.updated_at)
    .filter(Boolean)
    .sort()
    .at(-1);
  return (
    <section className="qa-overview" aria-label={t('qaSummary')}>
      <p className="qa-provenance">
        {t('qaScopeProject')}{' '}
        {updated && `${t('qaLastUpdated')}: ${new Date(updated).toLocaleString(locale)}`}
      </p>
      <div className="qa-metric-cards">
        {[
          ['executionRate', 'qaExecution', 'qaExecutionFormula'],
          ['approvalRate', 'qaApproval', 'qaApprovalFormula'],
          ['resolvedRate', 'qaResolved', 'qaResolvedFormula'],
        ].map(([key, label, formula]) => (
          <button key={key} className="qa-metric-card" onClick={() => open(key, null, t(label))}>
            <span>{t(label)}</span>
            <strong>{summary[key] == null ? '—' : `${summary[key]}%`}</strong>
            <small>
              {key === 'executionRate'
                ? summary.executed
                : key === 'approvalRate'
                  ? summary.passed
                  : summary.resolved}
              {' / '}
              {key === 'resolvedRate' ? summary.total : summary.applicable}
            </small>
            <small>{t(formula)}</small>
            {summary[key] == null && <small>{t('qaNoDenominator')}</small>}
          </button>
        ))}
      </div>
      <h3>{t('qaAttention')}</h3>
      <div className="qa-attention">
        {['blocked', 'retest', 'review', 'failed', 'not_run'].map((key) => (
          <button
            key={key}
            className="button secondary"
            onClick={() => open(key, null, t(`caseResults.${key}`))}
          >
            {t(`caseResults.${key}`)}{' '}
            <strong>{rows.filter((row) => matches(row, key)).length}</strong>
          </button>
        ))}
      </div>
      <div className="qa-attention" aria-label={t('qaOutsideExecution')}>
        {['cancelled', 'excluded'].map((key) => (
          <button
            key={key}
            className="button secondary"
            onClick={() => open(key, null, t(`caseDispositions.${key}`))}
          >
            {t(`caseDispositions.${key}`)}{' '}
            <strong>{rows.filter((row) => matches(row, key)).length}</strong>
          </button>
        ))}
      </div>
      <p className="qa-provenance">{t('qaOutsideExecutionHelp')}</p>
      {!!modules.length && (
        <div className="task-table-scroll">
          <table className="qa-module-table">
            <caption>{t('qaModuleComparison')}</caption>
            <thead>
              <tr>
                {[
                  'qaModule',
                  'qaTotal',
                  'qaPassed',
                  'qaFailed',
                  'qaBlocked',
                  'qaRetest',
                  'qaPending',
                  'qaCancelled',
                  'qaNotApplicable',
                  'qaNextAction',
                ].map((key) => (
                  <th key={key}>{t(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modules.map((module) => {
                const m = caseMetrics(module.cases);
                const action =
                  ['blocked', 'retest', 'failed', 'review'].find((key) =>
                    module.cases.some((row) => matches(row, key)),
                  ) ||
                  (module.cases.some((row) => matches(row, 'not_run') || matches(row, 'running'))
                    ? 'pending'
                    : 'done');
                return (
                  <tr key={module.id}>
                    <td>
                      <button className="text-link" onClick={() => onNavigate?.(module.id)}>
                        {pageTitle(module, locale)}
                      </button>
                    </td>
                    <td>{m.total}</td>
                    <td>{m.passed}</td>
                    <td>{m.failed}</td>
                    <td>{m.blocked}</td>
                    <td>{m.retest}</td>
                    <td>{m.notRun + m.running + m.review}</td>
                    {['cancelled', 'excluded'].map((key) => (
                      <td key={key}>
                        <button
                          className="text-link"
                          aria-label={`${t(`caseDispositions.${key}`)} / ${pageTitle(module, locale)}: ${m[key]}`}
                          onClick={() =>
                            open(
                              key,
                              module.id,
                              `${pageTitle(module, locale)} / ${t(`caseDispositions.${key}`)}`,
                            )
                          }
                        >
                          {m[key]}
                        </button>
                      </td>
                    ))}
                    <td>
                      <button
                        className="text-link"
                        onClick={() =>
                          open(
                            ['pending', 'done'].includes(action) ? null : action,
                            module.id,
                            module.title,
                          )
                        }
                      >
                        {t(`caseActions.${action}`)}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selection && (
        <Modal
          title={`${selection.title} (${visible.length})`}
          t={t}
          onClose={() => setSelection(null)}
        >
          <div className="report-record-list">
            {visible.slice((current - 1) * 20, current * 20).map((row) => (
              <article key={`${row.pageId}/${row.id}`}>
                <strong>
                  {row.caseId || row.reference} / {row.title}
                </strong>
                <p>
                  {t(`caseResults.${caseState(row).result}`)}
                  {caseState(row).disposition !== 'active' &&
                    ` / ${t(`caseDispositions.${caseState(row).disposition}`)}`}
                </p>
                <button
                  className="text-link"
                  onClick={() => {
                    setSelection(null);
                    onNavigate?.(row.pageId);
                  }}
                >
                  {row.pageTitle} / {t('openPage')}
                </button>
              </article>
            ))}
          </div>
          {!visible.length && <p>{t('qaNoRows')}</p>}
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
        </Modal>
      )}
    </section>
  );
}
