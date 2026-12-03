import { useState } from 'react';
import { api } from './api';
import { ErrorMessage, Modal } from './ui';
import { azureSuite, caseList } from '../shared/case-list';
import { pageTitle } from '../shared/page-title';

export default function CaseListImport({
  projectId,
  pages,
  initialPageId,
  locale,
  t,
  onClose,
  onImported,
}) {
  const [mode, setMode] = useState('azure'),
    [url, setUrl] = useState(''),
    [token, setToken] = useState(''),
    [raw, setRaw] = useState('');
  const [rows, setRows] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [outcome, setOutcome] = useState(null);
  const [target, setTarget] = useState(initialPageId || ''),
    [title, setTitle] = useState(''),
    [previewPage, setPreviewPage] = useState(1);
  const locked = busy || !!outcome;
  async function load() {
    setBusy(true);
    setError('');
    setRows([]);
    setPreviewPage(1);
    try {
      const source = azureSuite(url);
      const data =
        mode === 'azure'
          ? await api(`/projects/${projectId}/azure-cases/preview`, {
              method: 'POST',
              body: { url, token },
            })
          : { source, cases: caseList(raw, source) };
      setRows(data.cases);
      setTitle((current) => current || data.name || `Suite ${source.suiteId}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setToken('');
      setBusy(false);
    }
  }
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const result = await api(`/projects/${projectId}/import-case-list`, {
        method: 'POST',
        body: {
          url,
          title: title || t('caseListTitle'),
          language: locale,
          ...(target ? { pageId: target } : {}),
          cases: rows.map((row) => ({ id: row.sourceCaseId, title: row.originalTitle })),
        },
      });
      setOutcome(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('caseListTitle')} t={t} onClose={() => !busy && onClose()}>
      <div className="case-list-import">
        <p>{t('caseListHelp')}</p>
        <label>
          {t('caseListSuite')}
          <input
            type="url"
            autoFocus
            maxLength={2048}
            value={url}
            disabled={locked}
            placeholder="https://dev.azure.com/.../_testPlans/execute?planId=...&suiteId=..."
            onChange={(e) => {
              setUrl(e.target.value);
              setRows([]);
            }}
          />
        </label>
        <div className="daily-view-buttons" role="group" aria-label={t('caseListSource')}>
          {['azure', 'file', 'paste'].map((key) => (
            <button
              key={key}
              aria-pressed={mode === key}
              disabled={locked}
              onClick={() => {
                setMode(key);
                setRows([]);
                setError('');
                setToken('');
              }}
            >
              {t(`caseListModes.${key}`)}
            </button>
          ))}
        </div>
        {!rows.length && (
          <>
            {mode === 'azure' ? (
              <>
                <label>
                  {t('caseListToken')}
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={500}
                    value={token}
                    disabled={locked}
                    onChange={(e) => setToken(e.target.value)}
                  />
                </label>
                <p className="muted">{t('caseListTokenHelp')}</p>
              </>
            ) : mode === 'file' ? (
              <label>
                {t('caseListFile')}
                <input
                  type="file"
                  accept=".csv,.tsv,text/csv,text/tab-separated-values"
                  disabled={locked}
                  onChange={async (e) => {
                    setRows([]);
                    setRaw('');
                    setError('');
                    const file = e.target.files[0];
                    if (!file) return;
                    if (file.size > 1000000) {
                      setError('CONTENT_TOO_LARGE');
                      return;
                    }
                    try {
                      setRaw(await file.text());
                    } catch {
                      setError('INVALID_CASE_LIST');
                    }
                  }}
                />
              </label>
            ) : (
              <label>
                {t('caseListPaste')}
                <textarea
                  rows={6}
                  maxLength={1000000}
                  value={raw}
                  disabled={locked}
                  placeholder={'ID\tTitle\n12345\tMTC_FT001_Login'}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setRows([]);
                  }}
                />
              </label>
            )}
            <button
              className="button secondary"
              disabled={
                locked || !url || (mode === 'azure' ? token.trim().length < 20 : !raw.trim())
              }
              onClick={load}
            >
              {t(busy ? 'loading' : 'caseListLoad')}
            </button>
          </>
        )}
        <ErrorMessage error={error} t={t} />
        {rows.length > 0 && (
          <>
            <p>{t('caseListCount', { count: rows.length })}</p>
            <div className="task-table-scroll">
              <table className="record-report-table">
                <thead>
                  <tr>
                    <th>{t('caseListId')}</th>
                    <th>{t('caseListName')}</th>
                    <th>{t('caseResult')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((previewPage - 1) * 10, previewPage * 10).map((row) => (
                    <tr key={row.sourceCaseId}>
                      <td>{row.sourceCaseId}</td>
                      <td>{row.title}</td>
                      <td>{t('caseResults.not_run')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 10 && (
              <div className="table-pagination">
                <button
                  disabled={previewPage === 1 || locked}
                  onClick={() => setPreviewPage(previewPage - 1)}
                >
                  {t('previous')}
                </button>
                <span>
                  {previewPage} / {Math.ceil(rows.length / 10)}
                </span>
                <button
                  disabled={previewPage === Math.ceil(rows.length / 10) || locked}
                  onClick={() => setPreviewPage(previewPage + 1)}
                >
                  {t('next')}
                </button>
              </div>
            )}
            <label>
              {t('caseListTarget')}
              <select disabled={locked} value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{t('caseListNewModule')}</option>
                {pages.map((page) => (
                  <option key={page.id} value={page.id}>
                    {pageTitle(page, locale)}
                  </option>
                ))}
              </select>
            </label>
            {!target && (
              <label>
                {t('pageName')}
                <input
                  maxLength={120}
                  value={title}
                  disabled={locked}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
            )}
            <p className="muted">{t('caseListPreserve')}</p>
          </>
        )}
        {outcome && (
          <p role="status">
            {t('caseListDone', { added: outcome.added, existing: outcome.existing })}
          </p>
        )}
        <div className="modal-actions">
          <button className="button secondary" disabled={busy} onClick={onClose}>
            {t(outcome ? 'close' : 'cancel')}
          </button>
          <button
            className="button primary"
            disabled={busy || !rows.length || (!target && !title.trim())}
            onClick={() => (outcome ? onImported(outcome.pageId) : submit())}
          >
            {t(busy ? 'saving' : outcome ? 'caseListOpen' : 'caseListImport')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
