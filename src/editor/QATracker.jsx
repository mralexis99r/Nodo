import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search, Table2, Trash2 } from 'lucide-react';
import { qaCategory, qaStatuses, referenceNamePatch } from '../../shared/qa';
import { ErrorMessage, External, IconButton, Modal } from '../ui';
import { validUrl } from '../api';
import CatalogSelect from './CatalogSelect';
import { catalogLabel, catalogValues } from '../../shared/catalogs';
import AuditHistory from './AuditHistory';
import {
  caseResults,
  caseDispositions,
  caseState,
  caseBugKeys,
  bugStateFromLegacy,
} from '../../shared/qa-model';
import { bugReport, externalBugKey } from '../../shared/bugs';
import { applyWorkItemPatch, azureWorkItemId } from '../../shared/work-links';
import { caseViews, caseViewMatches } from '../../shared/daily-work';

export { default as QASummary } from './QASummary';

export default function QATracker({
  block,
  pages: projectPages = [],
  onChange,
  projectId,
  pageId,
  onShareNote,
  workspace,
  onWorkspace,
  focusId,
  locale,
  t,
}) {
  const [shareError, setShareError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareBugKey, setShareBugKey] = useState('');
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState('all'),
    [viewName, setViewName] = useState(''),
    [viewError, setViewError] = useState(''),
    [viewBusy, setViewBusy] = useState(false),
    [selectedView, setSelectedView] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [remove, setRemove] = useState(null);
  const [checkedIds, setCheckedIds] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkField, setBulkField] = useState('status');
  const availableBugs = bugReport(projectPages);
  const linkedBugs = (row) => {
    const projections = row.defects || (row.defect ? [row.defect] : []);
    return caseBugKeys(row)
      .map(
        (key) =>
          availableBugs.find((bug) => bug.key === key) || projections.find((bug) => bug.id === key),
      )
      .filter(Boolean);
  };
  const isBug = block.kind !== 'cases';
  const pageSize = 10;
  const rows = block.rows.filter(
    (row) =>
      (isBug || caseViewMatches(row, preset)) &&
      (status === 'all' || (isBug ? row.status : caseState(row).result) === status) &&
      [
        row.reference,
        row.caseId,
        row.sourceCaseId,
        row.storyId,
        row.title,
        azureWorkItemId(row.url) || row.workItemId,
        row.note,
        row.history,
        row.module,
        row.classification,
        row.automation,
        row.bug,
        ...linkedBugs(row).map((bug) => `${bug.workItemId} ${bug.title}`),
      ]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const savedViews = (workspace?.views || []).filter((view) => view.blockId === block.id);
  useEffect(() => {
    const index = block.rows.findIndex((r) => r.id === focusId);
    if (index >= 0) {
      setSelected(focusId);
      setQuery('');
      setStatus('all');
      setPreset('all');
      setSelectedView('');
      setPage(Math.floor(index / pageSize) + 1);
    }
  }, [focusId, block.id]);
  const visibleRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const existingIds = new Set(block.rows.map((row) => row.id));
  const selectedIds = new Set(checkedIds.filter((id) => existingIds.has(id)));
  const selectedOnPage = visibleRows.filter((row) => selectedIds.has(row.id)).length;
  const allOnPageSelected = visibleRows.length > 0 && selectedOnPage === visibleRows.length;
  function toggleRow(id) {
    setCheckedIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  }
  function togglePage() {
    const pageIds = new Set(visibleRows.map((row) => row.id));
    setCheckedIds((ids) =>
      allOnPageSelected ? ids.filter((id) => !pageIds.has(id)) : [...new Set([...ids, ...pageIds])],
    );
  }
  function applyBulkStatus() {
    if (
      !selectedIds.size ||
      !(bulkField === 'status' ? caseResults : catalogValues(bulkField)).includes(bulkStatus)
    )
      return;
    onChange({
      rows: block.rows.map((row) =>
        selectedIds.has(row.id)
          ? { ...row, [bulkField === 'status' ? 'result' : bulkField]: bulkStatus }
          : row,
      ),
    });
    setCheckedIds([]);
    setBulkStatus('');
  }
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const update = (id, patch) =>
    onChange({
      rows: block.rows.map((row) =>
        row.id === id
          ? applyWorkItemPatch(
              row,
              {
                ...(patch.reference !== undefined && !isBug
                  ? referenceNamePatch(row, patch.reference)
                  : {}),
                ...patch,
              },
              block.workItemBase,
            )
          : row,
      ),
    });
  const current = block.rows.find((row) => row.id === selected);
  const relatedBugs = current ? linkedBugs(current) : [];
  const noteBug =
    relatedBugs.find((bug) => bug.key === shareBugKey) ||
    (relatedBugs.length === 1 ? relatedBugs[0] : null);
  function setBugLinks(keys) {
    update(current.id, {
      bugKeys: keys,
      bugKey: keys[0] || '',
      defect: undefined,
      defects: undefined,
    });
  }
  function add() {
    const id = crypto.randomUUID();
    onChange({
      rows: [
        ...block.rows,
        {
          id,
          reference: '',
          title: '',
          status: 'PENDIENTE',
          result: 'not_run',
          disposition: 'active',
          classification: '',
          automation: '',
          bug: '',
          workItemId: '',
          url: '',
          linkLabel: '',
          note: '',
          history: '',
          module: '',
        },
      ],
    });
    setSelected(id);
    setPage(1);
  }
  const statusSelect = (row) => (
    <select
      aria-label={`${t(isBug ? 'qaStatus' : 'caseResult')}: ${row.title || row.reference}`}
      className={`qa-state qa-${isBug ? qaCategory(row.status) : { passed: 'validated', failed: 'bug', blocked: 'blocked' }[caseState(row).result] || 'pending'}`}
      value={isBug ? row.status : caseState(row).result}
      onChange={(e) => update(row.id, { [isBug ? 'status' : 'result']: e.target.value })}
    >
      {(isBug ? qaStatuses : caseResults).map((value) => (
        <option key={value} value={value}>
          {isBug ? value : t(`caseResults.${value}`)}
        </option>
      ))}
    </select>
  );
  return (
    <div className="qa-block">
      <div className="block-heading">
        <Table2 size={17} />
        <input
          aria-label={t('tableTitle')}
          value={block.title}
          maxLength={120}
          onChange={(e) => onChange({ title: e.target.value })}
        />
        <span className="task-count">{block.rows.length}</span>
      </div>
      <div className="qa-toolbar">
        <label className="qa-search">
          <Search size={15} />
          <input
            aria-label={t('qaSearch')}
            maxLength={200}
            placeholder={t('qaSearch')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedView('');
              setPage(1);
              setCheckedIds([]);
            }}
          />
        </label>
        <select
          aria-label={t('qaFilter')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setSelectedView('');
            setPage(1);
            setCheckedIds([]);
          }}
        >
          <option value="all">{t('allStatuses')}</option>
          {(isBug ? qaStatuses : caseResults).map((value) => (
            <option key={value} value={value}>
              {isBug ? value : t(`caseResults.${value}`)}
            </option>
          ))}
        </select>
      </div>
      {!isBug && (
        <div className="saved-case-views">
          <label>
            {t('savedViews')}
            <select
              aria-label={t('savedViews')}
              value={selectedView || preset}
              onChange={(e) => {
                const saved = savedViews.find((view) => view.id === e.target.value);
                setSelectedView(saved?.id || '');
                setPreset(saved?.preset || e.target.value);
                setQuery(saved?.query || '');
                setStatus(saved?.status || 'all');
                setPage(1);
                setCheckedIds([]);
              }}
            >
              {caseViews.map((key) => (
                <option key={key} value={key}>
                  {t(`caseViews.${key}`)}
                </option>
              ))}
              {savedViews.map((view) => (
                <option key={view.id} value={view.id}>
                  {view.name}
                </option>
              ))}
            </select>
          </label>
          <details className="saved-view-actions">
            <summary>{t('saveView')}</summary>
            <div>
              <input
                aria-label={t('savedViewName')}
                placeholder={t('savedViewName')}
                maxLength={60}
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
              />
              <button
                className="button secondary"
                disabled={!viewName.trim() || viewBusy}
                onClick={async () => {
                  setViewBusy(true);
                  setViewError('');
                  try {
                    await onWorkspace({
                      type: 'save-view',
                      blockId: block.id,
                      id: crypto.randomUUID(),
                      name: viewName,
                      query,
                      status,
                      preset,
                    });
                    setViewName('');
                  } catch (error) {
                    setViewError(error.message);
                  } finally {
                    setViewBusy(false);
                  }
                }}
              >
                {t('saveView')}
              </button>
              {selectedView && (
                <button
                  className="text-link"
                  disabled={viewBusy}
                  onClick={async () => {
                    setViewBusy(true);
                    setViewError('');
                    try {
                      await onWorkspace({ type: 'delete-view', id: selectedView });
                      setSelectedView('');
                    } catch (error) {
                      setViewError(error.message);
                    } finally {
                      setViewBusy(false);
                    }
                  }}
                >
                  {t('deleteView')}
                </button>
              )}
              <small>{t('savedViewHelp')}</small>
            </div>
          </details>
          <ErrorMessage error={viewError} t={t} />
        </div>
      )}
      {!isBug && (
        <>
          {selectedIds.size > 0 && <p className="qa-selection-help">{t('qaSelectionHelp')}</p>}
          {selectedIds.size > 0 && (
            <div className="qa-bulk-bar" role="region" aria-label={t('qaBulkActions')}>
              <strong role="status">{t('qaSelectedCount', { count: selectedIds.size })}</strong>
              {rows.some((row) => !selectedIds.has(row.id)) && (
                <button
                  className="text-link"
                  onClick={() => setCheckedIds(rows.map((row) => row.id))}
                >
                  {t('qaSelectFiltered', { count: rows.length })}
                </button>
              )}
              <select
                aria-label={t('catalogBulkField')}
                value={bulkField}
                onChange={(event) => {
                  setBulkField(event.target.value);
                  setBulkStatus('');
                }}
              >
                {['status', 'classification', 'automation'].map((field) => (
                  <option key={field} value={field}>
                    {t(
                      field === 'status'
                        ? 'caseResult'
                        : field === 'classification'
                          ? 'qaClassification'
                          : 'qaAutomation',
                    )}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('catalogBulkValue')}
                value={bulkStatus}
                onChange={(event) => setBulkStatus(event.target.value)}
              >
                <option value="">{t('catalogChooseValue')}</option>
                {(bulkField === 'status' ? caseResults : catalogValues(bulkField)).map((value) => (
                  <option key={value} value={value}>
                    {bulkField === 'status'
                      ? t(`caseResults.${value}`)
                      : catalogLabel(bulkField, value, 'cases', t)}
                  </option>
                ))}
              </select>
              <button className="button primary" disabled={!bulkStatus} onClick={applyBulkStatus}>
                {t('qaApplyStatus', { count: selectedIds.size })}
              </button>
              <button className="text-link" onClick={() => setCheckedIds([])}>
                {t('qaClearSelection')}
              </button>
            </div>
          )}
        </>
      )}
      <div className="task-table-scroll">
        <table className="qa-table">
          <thead>
            <tr>
              {!isBug && (
                <th className="qa-selection-cell">
                  <SelectionCheckbox
                    label={t('qaSelectPage')}
                    checked={allOnPageSelected}
                    indeterminate={selectedOnPage > 0 && !allOnPageSelected}
                    disabled={!visibleRows.length}
                    onChange={togglePage}
                  />
                </th>
              )}
              <th>{isBug ? t('qaWorkItem') : t('qaReference')}</th>
              <th>{t('qaCaseName')}</th>
              <th>{t(isBug ? 'qaStatus' : 'caseResult')}</th>
              <th>{isBug ? t('qaModule') : t('qaClassification')}</th>
              <th>{isBug ? t('qaNote') : t('qaAutomation')}</th>
              {!isBug && <th>{t('storyId')}</th>}
              <th>{t(isBug ? 'qaWorkItem' : 'bugIds')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr
                key={row.id}
                className={!isBug && selectedIds.has(row.id) ? 'qa-row-selected' : undefined}
              >
                {!isBug && (
                  <td className="qa-selection-cell">
                    <SelectionCheckbox
                      label={t('qaSelectRow', {
                        name: row.reference || row.title || t('qaUntitled'),
                      })}
                      checked={selectedIds.has(row.id)}
                      onChange={() => toggleRow(row.id)}
                    />
                  </td>
                )}
                <td>
                  <button className="qa-open" onClick={() => setSelected(row.id)}>
                    {(isBug
                      ? azureWorkItemId(row.url) || row.workItemId
                      : row.caseId ||
                        row.reference?.match(/^(?:ATC|MTC)(?:[_-][a-z]+)*[_-]?\d+/i)?.[0] ||
                        row.reference) || t('qaMissingReference')}
                  </button>
                  {row.sourceCaseUrl && (
                    <div>
                      <External url={row.sourceCaseUrl}>
                        {t('caseListId')} #{row.sourceCaseId}
                      </External>
                    </div>
                  )}
                </td>
                <td>
                  <button className="qa-open qa-case-title" onClick={() => setSelected(row.id)}>
                    {row.title
                      ?.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2')
                      .replaceAll('_', ' ') || t('qaUntitled')}
                  </button>
                </td>
                <td>{statusSelect(row)}</td>
                <td>
                  {isBug ? (
                    row.module
                  ) : (
                    <CatalogSelect
                      field="classification"
                      value={row.classification}
                      label={`${t('qaClassification')}: ${row.title || row.reference}`}
                      onChange={(classification) => update(row.id, { classification })}
                      t={t}
                    />
                  )}
                </td>
                <td>
                  {isBug ? (
                    row.note
                  ) : (
                    <CatalogSelect
                      field="automation"
                      value={row.automation}
                      label={`${t('qaAutomation')}: ${row.title || row.reference}`}
                      onChange={(automation) => update(row.id, { automation })}
                      t={t}
                    />
                  )}
                </td>
                <td>
                  {isBug ? (
                    row.url && <External url={row.url}>{row.workItemId || t('open')}</External>
                  ) : row.storyUrl ? (
                    <External url={row.storyUrl}>{row.storyId || t('storyLink')}</External>
                  ) : (
                    row.storyId || '—'
                  )}
                </td>
                {!isBug && (
                  <td>
                    <div className="qa-bug-links">
                      {linkedBugs(row).map((bug) =>
                        bug.url ? (
                          <External key={bug.key || bug.id} url={bug.url}>
                            {bug.workItemId || bug.title}
                          </External>
                        ) : (
                          <span key={bug.key || bug.id}>{bug.workItemId || bug.title}</span>
                        ),
                      )}
                      {!linkedBugs(row).length && '—'}
                    </div>
                  </td>
                )}
                <td>
                  <IconButton label={t('delete')} onClick={() => setRemove(row.id)}>
                    <Trash2 size={14} />
                  </IconButton>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={isBug ? 7 : 9}>{t('qaNoRows')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="task-table-footer">
        <button onClick={add} disabled={block.rows.length >= 500}>
          <Plus size={15} />
          {t(isBug ? 'qaAddBug' : 'qaAddCase')}
        </button>
        <div className="table-pagination">
          <span>
            {rows.length} {t('qaRecords')}
          </span>
          <IconButton label={t('previous')} disabled={page === 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={14} />
          </IconButton>
          <span>
            {page} / {pages}
          </span>
          <IconButton label={t('next')} disabled={page === pages} onClick={() => setPage(page + 1)}>
            <ChevronRight size={14} />
          </IconButton>
        </div>
      </div>
      {current && (
        <Modal
          title={t(isBug ? 'qaBugDetail' : 'qaCaseDetail')}
          t={t}
          onClose={() => setSelected(null)}
        >
          <div className="qa-detail">
            {current.sourceCaseUrl && (
              <p>
                <External url={current.sourceCaseUrl}>
                  {t('caseListOriginal')} #{current.sourceCaseId}
                </External>
              </p>
            )}
            {block.source && (
              <p className="qa-provenance">
                {block.source}
                {current.sourceRow ? ` · ${t('qaSourceRow', { row: current.sourceRow })}` : ''}
              </p>
            )}
            {[
              'reference',
              'title',
              ...(isBug ? ['module', 'workItemId'] : ['caseId', 'storyId']),
            ].map((field) => (
              <label key={field}>
                <span>
                  {t(
                    field === 'caseId'
                      ? 'caseShortId'
                      : field === 'storyId'
                        ? 'storyId'
                        : `qaFields.${field}`,
                  )}
                </span>
                <input
                  value={current[field]}
                  maxLength={
                    field === 'title'
                      ? 1000
                      : field === 'workItemId'
                        ? 20
                        : field === 'module'
                          ? 300
                          : ['caseId', 'storyId'].includes(field)
                            ? 100
                            : 500
                  }
                  inputMode={field === 'workItemId' ? 'numeric' : undefined}
                  onChange={(e) => {
                    if (field !== 'workItemId' || /^\d*$/.test(e.target.value))
                      update(current.id, { [field]: e.target.value });
                  }}
                />
              </label>
            ))}
            <label>
              <span>{t(isBug ? 'qaStatus' : 'caseResult')}</span>
              {statusSelect(current)}
            </label>
            {!isBug && (
              <>
                <label>
                  {t('caseDisposition')}
                  <select
                    value={caseState(current).disposition}
                    onChange={(e) => update(current.id, { disposition: e.target.value })}
                  >
                    {caseDispositions.map((value) => (
                      <option key={value} value={value}>
                        {t(`caseDispositions.${value}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="qa-provenance">
                  {t('originalState')}: {current.originalStatus ?? current.status}
                </p>
                {caseState(current).result === 'passed' &&
                  relatedBugs.some(
                    (bug) =>
                      !['closed', 'cancelled'].includes(
                        bug.state || bugStateFromLegacy(bug.status),
                      ),
                  ) && <p className="qa-warning">{t('reviewRelatedBug')}</p>}
              </>
            )}
            {['classification', ...(!isBug ? ['automation'] : []), 'note'].map((field) => (
              <label key={field}>
                <span>
                  {t(
                    field === 'caseId'
                      ? 'caseShortId'
                      : field === 'storyId'
                        ? 'storyId'
                        : `qaFields.${field}`,
                  )}
                </span>
                {field !== 'note' ? (
                  <CatalogSelect
                    field={field}
                    value={current[field]}
                    label={t(`qaFields.${field}`)}
                    onChange={(value) => update(current.id, { [field]: value })}
                    t={t}
                  />
                ) : (
                  <input
                    list={`qa-options-${block.id}-${field}`}
                    value={current[field]}
                    maxLength={2000}
                    onChange={(e) => update(current.id, { [field]: e.target.value })}
                  />
                )}
                {field === 'note' && (
                  <datalist id={`qa-options-${block.id}-${field}`}>
                    {block.options[field].map((option) => (
                      <option key={option} value={option} />
                    ))}
                  </datalist>
                )}
              </label>
            ))}
            <QALink
              key={`${current.id}-${isBug ? current.url : current.storyUrl}`}
              url={(isBug ? current.url : current.storyUrl) || ''}
              label={t(isBug ? 'workLink' : 'storyLink')}
              onChange={(url) =>
                update(
                  current.id,
                  isBug
                    ? { url }
                    : { storyUrl: url, storyId: azureWorkItemId(url) || current.storyId || '' },
                )
              }
              t={t}
            />
            {current.linkLabel && <p className="qa-provenance">{current.linkLabel}</p>}
            {['bug', 'history'].map((field) => (
              <label key={field}>
                <span>
                  {t(
                    field === 'caseId'
                      ? 'caseShortId'
                      : field === 'storyId'
                        ? 'storyId'
                        : `qaFields.${field}`,
                  )}
                </span>
                <textarea
                  rows={5}
                  value={current[field]}
                  maxLength={field === 'bug' ? 10000 : 20000}
                  onChange={(e) => update(current.id, { [field]: e.target.value })}
                />
              </label>
            ))}
            {!isBug && (
              <>
                {[
                  'description',
                  'prerequisites',
                  'testData',
                  'requirement',
                  'useCase',
                  'testType',
                  'sourcePriority',
                ].map((field) => (
                  <label key={field}>
                    <span>{t(`caseFields.${field}`)}</span>
                    <textarea
                      rows={3}
                      maxLength={
                        ['testType', 'sourcePriority'].includes(field)
                          ? 200
                          : ['requirement', 'useCase'].includes(field)
                            ? 2000
                            : 20000
                      }
                      value={current[field] || ''}
                      onChange={(e) => update(current.id, { [field]: e.target.value })}
                    />
                  </label>
                ))}
                {current.sourceReference && (
                  <p className="qa-provenance">
                    {t('originalReference')}: {current.sourceReference}
                    <br />
                    {current.originalTitle}
                  </p>
                )}
                <h3>{t('caseSteps')}</h3>
                {(current.steps || []).map((step, index) => (
                  <fieldset className="case-step" key={index}>
                    <legend>
                      {t('caseStep')} {step.number}
                    </legend>
                    <label>
                      {t('caseAction')}
                      <textarea
                        rows={3}
                        maxLength={20000}
                        value={step.action}
                        onChange={(e) =>
                          update(current.id, {
                            steps: current.steps.map((item, i) =>
                              i === index ? { ...item, action: e.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      {t('caseExpected')}
                      <textarea
                        rows={3}
                        maxLength={20000}
                        value={step.expected}
                        onChange={(e) =>
                          update(current.id, {
                            steps: current.steps.map((item, i) =>
                              i === index ? { ...item, expected: e.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                  </fieldset>
                ))}
                <button
                  className="button secondary"
                  disabled={(current.steps?.length || 0) >= 200}
                  onClick={() =>
                    update(current.id, {
                      steps: [
                        ...(current.steps || []),
                        {
                          number: String((current.steps?.length || 0) + 1),
                          action: '',
                          expected: '',
                        },
                      ],
                    })
                  }
                >
                  {t('addStep')}
                </button>
                <section className="case-linked-bugs" aria-label={t('relatedBugs')}>
                  <h3>{t('relatedBugs')}</h3>
                  <p className="muted">{t('multipleBugsHelp')}</p>
                  {relatedBugs.map((bug) => (
                    <article key={bug.key || bug.id}>
                      <strong>
                        {bug.workItemId ? `#${bug.workItemId} ` : ''}
                        {bug.title}
                      </strong>
                      <span className="qa-bug-label">
                        {t(`bugStates.${bug.state || bugStateFromLegacy(bug.status)}`)}
                      </span>
                      {bug.url && (
                        <External url={bug.url}>{bug.workItemId || t('workLink')}</External>
                      )}
                      <button
                        className="text-link"
                        aria-label={t('unlinkBugLabel', { id: bug.workItemId || bug.title })}
                        onClick={() =>
                          setBugLinks(
                            caseBugKeys(current).filter((key) => key !== (bug.key || bug.id)),
                          )
                        }
                      >
                        {t('unlinkBug')}
                      </button>
                    </article>
                  ))}
                  {!relatedBugs.length && <p>{t('noLinkedBugs')}</p>}
                  <label>
                    {t('linkExistingBug')}
                    <select
                      aria-label={t('linkExistingBug')}
                      value=""
                      disabled={relatedBugs.length >= 100}
                      onChange={(e) => {
                        if (e.target.value) setBugLinks([...caseBugKeys(current), e.target.value]);
                      }}
                    >
                      <option value="">{t('chooseBug')}</option>
                      {availableBugs
                        .filter((bug) => !caseBugKeys(current).includes(bug.key))
                        .map((bug) => (
                          <option key={bug.key} value={bug.key}>
                            {bug.workItemId || ''} {bug.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  {!relatedBugs.length && (
                    <button
                      className="button secondary"
                      onClick={() =>
                        update(current.id, {
                          bugKeys: undefined,
                          bugKey: '',
                          defect: {
                            id:
                              externalBugKey(current) ||
                              (current.workItemId
                                ? `wi:${current.workItemId}`
                                : `local:${crypto.randomUUID()}`),
                            url: current.url || '',
                            workItemId: current.workItemId || '',
                            title: current.bug || current.title || current.reference,
                            status: 'BUG',
                            note: '',
                            history: '',
                          },
                        })
                      }
                    >
                      {t('createRelatedBug')}
                    </button>
                  )}
                </section>
                <p className="qa-provenance">{t('bugUpdateHelp')}</p>
              </>
            )}
            {!isBug && (
              <>
                {relatedBugs.length > 1 && (
                  <label>
                    {t('shareNoteTarget')}
                    <select
                      aria-label={t('shareNoteTarget')}
                      value={relatedBugs.some((bug) => bug.key === shareBugKey) ? shareBugKey : ''}
                      onChange={(e) => setShareBugKey(e.target.value)}
                    >
                      <option value="">{t('chooseBug')}</option>
                      {relatedBugs.map((bug) => (
                        <option key={bug.key || bug.id} value={bug.key || bug.id}>
                          {bug.workItemId || ''} {bug.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <ErrorMessage error={shareError} t={t} />
                <button
                  className="button secondary"
                  disabled={sharing || !current.note?.trim() || !noteBug?.key || !onShareNote}
                  onClick={async () => {
                    setSharing(true);
                    setShareError('');
                    try {
                      await onShareNote(block.id, current.id, noteBug.key || noteBug.id);
                    } catch (err) {
                      setShareError(err.message);
                    } finally {
                      setSharing(false);
                    }
                  }}
                >
                  {t('shareCaseNote')}
                </button>
                <p className="qa-provenance">{t('shareCaseNoteHelp')}</p>
                <AuditHistory
                  projectId={projectId}
                  entityId={current.id}
                  type="case"
                  locale={locale}
                  t={t}
                />
              </>
            )}
            <p className="qa-provenance">{t('qaManualState')}</p>
            <button className="button primary" onClick={() => setSelected(null)}>
              {t('close')}
            </button>
          </div>
        </Modal>
      )}
      {remove && (
        <Modal title={t('qaRemoveRow')} t={t} onClose={() => setRemove(null)}>
          <p>{t('qaRemoveWarning')}</p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setRemove(null)}>
              {t('cancel')}
            </button>
            <button
              className="button danger"
              onClick={() => {
                onChange({ rows: block.rows.filter((row) => row.id !== remove) });
                setRemove(null);
              }}
            >
              {t('delete')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SelectionCheckbox({ label, checked, indeterminate = false, disabled = false, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

function QALink({ url, onChange, t, label }) {
  const [value, setValue] = useState(url);
  return (
    <label>
      <span>{label || t('workLink')}</span>
      <input
        type="url"
        value={value}
        maxLength={2048}
        onChange={(e) => {
          setValue(e.target.value);
          e.target.setCustomValidity('');
        }}
        onBlur={(e) => {
          if (!value || validUrl(value)) onChange(value);
          else {
            e.target.setCustomValidity(t('invalidUrl'));
            e.target.reportValidity();
          }
        }}
      />
      {url && <External url={url} aria-label={t('open')} />}
    </label>
  );
}
