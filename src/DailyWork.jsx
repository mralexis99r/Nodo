import { useEffect, useState } from 'react';
import { api } from './api';
import { useResource } from './hooks';
import { ErrorMessage, Loading } from './ui';
import { dailyViews, localDate } from '../shared/daily-work';
import { pageTitle } from '../shared/page-title';

export default function DailyWork({ t, locale, refresh, navigate }) {
  const [view, setView] = useState('today'),
    [kind, setKind] = useState('all'),
    [page, setPage] = useState(1);
  const date = localDate();
  const [state] = useResource(
    () => api(`/work?${new URLSearchParams({ date, view, kind, page })}`),
    [date, view, kind, page, refresh],
  );
  const data = state.data;
  const count = Math.max(1, Math.ceil((data?.total || 0) / 20));
  useEffect(() => {
    if (page > count && data) setPage(count);
  }, [page, count, data]);
  function select(nextView, nextKind = kind) {
    setView(nextView);
    setKind(nextKind);
    setPage(1);
  }
  return (
    <section className="daily-work" aria-label={t('dailyTitle')}>
      <h2>{t('dailyTitle')}</h2>
      <p className="muted">{t('dailyHelp')}</p>
      <div className="daily-kind-cards">
        {['tasks', 'cases', 'bugs'].map((key) => (
          <button key={key} aria-pressed={kind === key} onClick={() => select('pending', key)}>
            <strong>{t(`workKinds.${key}`)}</strong>
            <span>{t('pendingCount', { count: data?.counts[key].pending ?? 0 })}</span>
            <small>{t('totalCount', { count: data?.counts[key].total ?? 0 })}</small>
          </button>
        ))}
      </div>
      <div className="daily-view-buttons" role="group" aria-label={t('dailyTitle')}>
        {dailyViews.map((key) => (
          <button key={key} aria-pressed={view === key} onClick={() => select(key)}>
            {t(`dailyViews.${key}`)} <span>{data?.views[key] ?? 0}</span>
          </button>
        ))}
      </div>
      <label className="daily-kind-filter">
        {t('workKind')}
        <select value={kind} onChange={(e) => select(view, e.target.value)}>
          {['all', 'tasks', 'cases', 'bugs'].map((key) => (
            <option key={key} value={key}>
              {t(`workKinds.${key}`)}
            </option>
          ))}
        </select>
      </label>
      <ErrorMessage error={state.error} t={t} />
      {state.loading && !data ? (
        <Loading t={t} />
      ) : (
        <div className="daily-records" aria-busy={state.loading}>
          {data?.items.map((row) => (
            <button
              className="daily-record"
              disabled={state.loading}
              key={`${row.projectId}/${row.kind}/${row.id}`}
              onClick={() =>
                navigate(`project/${row.projectId}/${row.pageId}/${row.kind}/${row.id}`)
              }
            >
              <span>
                <small>
                  {t(`workKinds.${row.kind}`)} / {row.projectTitle} /{' '}
                  {pageTitle(
                    { title: row.pageTitle, titleTranslations: row.pageTitleTranslations },
                    locale,
                  )}
                </small>
                <strong>
                  {row.reference && `${row.reference} / `}
                  {row.title || t('task')}
                </strong>
                <span>
                  {t(
                    row.kind === 'cases'
                      ? `caseResults.${row.result}`
                      : row.kind === 'bugs'
                        ? `bugStates.${row.result}`
                        : row.result === 'progress'
                          ? 'inProgress'
                          : row.result,
                  )}
                </span>
                {(row.nextAction || row.actionKey) && (
                  <span>
                    {t('taskNext')}: {row.nextAction || t(row.actionKey)}
                  </span>
                )}
                {row.blockedReason && row.blocked && (
                  <span>
                    {t('taskBlockedReason')}: {row.blockedReason}
                  </span>
                )}
                {row.waitingFor && (
                  <span>
                    {t('taskWaiting')}: {row.waitingFor}
                  </span>
                )}
              </span>
              <span className="daily-record-meta">
                {row.owner && <span>{row.owner}</span>}
                {row.date && (
                  <time dateTime={row.date}>
                    {new Date(`${row.date}T12:00:00`).toLocaleDateString(locale)}
                  </time>
                )}
              </span>
            </button>
          ))}
          {data && !data.items.length && <p>{t('dailyEmpty')}</p>}
        </div>
      )}
      {count > 1 && (
        <div className="table-pagination">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t('previous')}
          </button>
          <span>
            {page} / {count}
          </span>
          <button disabled={page === count} onClick={() => setPage(page + 1)}>
            {t('next')}
          </button>
        </div>
      )}
    </section>
  );
}
