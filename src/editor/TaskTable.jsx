import { useEffect, useState } from 'react';
import { Check, Plus, Table2, Trash2 } from 'lucide-react';
import { External, IconButton, Modal } from '../ui';
import { validUrl } from '../api';
import { statusKeys } from '../i18n';
import CatalogSelect from './CatalogSelect';
import { tasksIn, dueDate, localDate, workMatches } from '../../shared/daily-work';

export default function TaskTable({ block, pages: projectPages, pageId, focusId, onChange, t }) {
  const [page, setPage] = useState(1),
    [filter, setFilter] = useState('all'),
    [detail, setDetail] = useState(null);
  const development = block.kind === 'development';
  const allTasks = tasksIn(projectPages);
  const dependency = (row) => allTasks.find((task) => task.id === row.dependencyId);
  const canComplete = (row) => !row.dependencyId || dependency(row)?.status === 'done';
  const update = (id, patch) =>
    onChange({ rows: block.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) });
  const rows = block.rows.filter((row) =>
    workMatches(
      {
        ...row,
        date: dueDate(row),
        pending: row.status !== 'done',
        blocked: row.status === 'blocked',
        waiting: !!row.waitingFor,
      },
      filter,
      localDate(),
    ),
  );
  const pages = Math.max(1, Math.ceil(rows.length / 8)),
    current = Math.min(page, pages);
  const open = (row) => setDetail({ ...row, dueDate: dueDate(row) });
  useEffect(() => {
    const row = block.rows.find((r) => r.id === focusId);
    if (row) open(row);
  }, [focusId, block.id]);
  function add() {
    const row = {
      id: crypto.randomUUID(),
      title: '',
      status: 'todo',
      priority: 'medium',
      url: '',
      itemType: 'task',
      classification: '',
      reminderDate: '',
      dueDate: '',
      owner: '',
      dependencyId: '',
      nextAction: '',
      blockedReason: '',
      waitingFor: '',
    };
    onChange({ rows: [...block.rows, row] });
    setFilter('all');
    setPage(Math.ceil((block.rows.length + 1) / 8));
    open(row);
  }
  return (
    <div className="task-block">
      <div className="block-heading">
        <Table2 size={17} />
        <input
          aria-label={t('tableTitle')}
          maxLength={120}
          value={block.title}
          onChange={(e) => onChange({ title: e.target.value })}
        />
        <span className="task-count">{block.rows.length}</span>
      </div>
      <label className="daily-kind-filter">
        {t('dailyTitle')}
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          {['all', 'today', 'overdue', 'upcoming', 'waiting', 'blocked', 'pending'].map((key) => (
            <option key={key} value={key}>
              {t(`dailyViews.${key}`)}
            </option>
          ))}
        </select>
      </label>
      <div className={`task-table-scroll ${!rows.length ? 'empty-task-table' : ''}`}>
        <table className="task-table daily-task-table">
          <thead>
            <tr>
              <th>{t('task')}</th>
              {development && <th>{t('workItemType')}</th>}
              <th>{t('status')}</th>
              <th>{t('priority')}</th>
              <th>{t('taskOwner')}</th>
              <th>{t('taskDue')}</th>
              {development && <th>{t('workArea')}</th>}
              <th>{t('taskNext')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.slice((current - 1) * 8, current * 8).map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="task-name">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={row.status === 'done'}
                      className={`task-check ${row.status === 'done' ? 'checked' : ''}`}
                      aria-label={`${t(row.status === 'done' ? 'taskReopen' : 'taskComplete')}: ${row.title}`}
                      disabled={row.status !== 'done' && !canComplete(row)}
                      title={!canComplete(row) ? t('taskDependencyPending') : undefined}
                      onClick={() =>
                        update(row.id, { status: row.status === 'done' ? 'todo' : 'done' })
                      }
                    >
                      {row.status === 'done' && <Check size={11} />}
                    </button>
                    <button
                      className={`text-link task-title-button ${row.status === 'done' ? 'task-done' : ''}`}
                      onClick={() => open(row)}
                    >
                      {row.title || t('taskPlaceholder')}
                    </button>
                  </div>
                </td>
                {development && (
                  <td>
                    <CatalogSelect
                      dataset="tasks"
                      field="itemType"
                      value={row.itemType || 'task'}
                      label={`${t('workItemType')}: ${row.title}`}
                      onChange={(itemType) => update(row.id, { itemType })}
                      t={t}
                    />
                  </td>
                )}
                <td>
                  <select
                    className={`task-status-select status-${row.status}`}
                    aria-label={`${t('status')}: ${row.title}`}
                    value={row.status}
                    onChange={(e) => update(row.id, { status: e.target.value })}
                  >
                    {Object.keys(statusKeys).map((key) => (
                      <option key={key} value={key} disabled={key === 'done' && !canComplete(row)}>
                        {t(statusKeys[key])}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    className={`priority-select priority-${row.priority}`}
                    aria-label={`${t('priority')}: ${row.title}`}
                    value={row.priority}
                    onChange={(e) => update(row.id, { priority: e.target.value })}
                  >
                    {['low', 'medium', 'high'].map((key) => (
                      <option key={key} value={key}>
                        {t(key)}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`${t('taskOwner')}: ${row.title}`}
                    value={row.owner || ''}
                    maxLength={120}
                    onChange={(e) => update(row.id, { owner: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="date"
                    aria-label={`${t('taskDue')}: ${row.title}`}
                    value={dueDate(row)}
                    onChange={(e) =>
                      update(row.id, { dueDate: e.target.value, reminderDate: e.target.value })
                    }
                  />
                </td>
                {development && (
                  <td>
                    <CatalogSelect
                      dataset="tasks"
                      field="classification"
                      value={row.classification || ''}
                      label={`${t('workArea')}: ${row.title}`}
                      onChange={(classification) => update(row.id, { classification })}
                      t={t}
                    />
                  </td>
                )}
                <td>
                  <button className="text-link task-next-button" onClick={() => open(row)}>
                    {row.nextAction || t('taskEdit')}
                  </button>
                  {row.status === 'blocked' && (
                    <small>{row.blockedReason || t('taskNeedsReason')}</small>
                  )}
                  {row.dependencyId && (
                    <small>
                      {t('taskDependency')}:{' '}
                      {dependency(row)?.title || t('taskUnavailableDependency')}
                    </small>
                  )}
                </td>
                <td>
                  <IconButton
                    label={t('removeTask')}
                    onClick={() => onChange({ rows: block.rows.filter((r) => r.id !== row.id) })}
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={development ? 9 : 7}>{t('dailyEmpty')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="task-table-footer">
        <button onClick={add} disabled={block.rows.length >= 500}>
          <Plus size={15} />
          {t('addTask')}
        </button>
        <div className="table-pagination">
          <button disabled={current === 1} onClick={() => setPage(current - 1)}>
            {t('previous')}
          </button>
          <span>
            {current} / {pages}
          </span>
          <button disabled={current === pages} onClick={() => setPage(current + 1)}>
            {t('next')}
          </button>
        </div>
      </div>
      {detail && (
        <Modal title={t('taskDetails')} t={t} onClose={() => setDetail(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update(detail.id, { ...detail, reminderDate: detail.dueDate });
              setDetail(null);
            }}
          >
            <label>
              {t('task')}
              <input
                required
                maxLength={300}
                value={detail.title}
                onChange={(e) => setDetail({ ...detail, title: e.target.value })}
              />
            </label>
            <p className="muted">{projectPages.find((p) => p.id === pageId)?.title}</p>
            <label>
              {t('status')}
              <select
                value={detail.status}
                onChange={(e) => setDetail({ ...detail, status: e.target.value })}
              >
                {Object.keys(statusKeys).map((key) => (
                  <option key={key} value={key} disabled={key === 'done' && !canComplete(detail)}>
                    {t(statusKeys[key])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('priority')}
              <select
                value={detail.priority}
                onChange={(e) => setDetail({ ...detail, priority: e.target.value })}
              >
                {['low', 'medium', 'high'].map((key) => (
                  <option key={key} value={key}>
                    {t(key)}
                  </option>
                ))}
              </select>
            </label>
            {['owner', 'dueDate', 'nextAction', 'blockedReason', 'waitingFor'].map((field) => (
              <label key={field}>
                {t(
                  {
                    owner: 'taskOwner',
                    dueDate: 'taskDue',
                    nextAction: 'taskNext',
                    blockedReason: 'taskBlockedReason',
                    waitingFor: 'taskWaiting',
                  }[field],
                )}
                <input
                  type={field === 'dueDate' ? 'date' : 'text'}
                  maxLength={field === 'blockedReason' ? 1000 : field === 'nextAction' ? 500 : 120}
                  value={detail[field] || ''}
                  onChange={(e) => setDetail({ ...detail, [field]: e.target.value })}
                />
              </label>
            ))}
            <small>{t('taskWaitingHelp')}</small>
            <label>
              {t('taskDependency')}
              <select
                value={detail.dependencyId || ''}
                onChange={(e) => setDetail({ ...detail, dependencyId: e.target.value })}
              >
                <option value="">{t('taskNoDependency')}</option>
                {detail.dependencyId && !dependency(detail) && (
                  <option value={detail.dependencyId}>{t('taskUnavailableDependency')}</option>
                )}
                {allTasks
                  .filter((r) => r.id !== detail.id)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.pageTitle} / {row.title || t('task')}
                    </option>
                  ))}
              </select>
            </label>
            {!canComplete(detail) && <p className="qa-warning">{t('taskDependencyPending')}</p>}
            <label>
              {t('workLink')}
              <input
                type="url"
                pattern="https?://.*"
                value={detail.url || ''}
                maxLength={2048}
                onChange={(e) => setDetail({ ...detail, url: e.target.value })}
              />
            </label>
            {detail.url && validUrl(detail.url) && (
              <External url={detail.url}>{t('open')}</External>
            )}
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setDetail(null)}>
                {t('cancel')}
              </button>
              <button
                className="button primary"
                disabled={
                  !detail.title.trim() || (detail.status === 'done' && !canComplete(detail))
                }
              >
                {t('save')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
