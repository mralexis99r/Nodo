import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, FilePlus2, Settings, Star, Trash2 } from 'lucide-react';
import { api } from './api';
import { useResource } from './hooks';
import {
  ConfirmDelete,
  Empty,
  ErrorMessage,
  IconButton,
  IconPicker,
  IconTile,
  Loading,
  Menu,
  Modal,
  Progress,
  Status,
} from './ui';
import Editor from './editor/Editor';
import { QASummary } from './editor/QATracker';
import ImportProject from './ImportProject';
import CaseListImport from './CaseListImport';
import { pageTitle } from '../shared/page-title';
import { summarize } from '../shared/progress';
import { pageSection } from '../shared/daily-work';
import { bugReport } from '../shared/bugs';
import ProjectNavigation, { ProjectSections } from './ProjectNavigation';
import BugReport from './editor/BugReport';
import { moduleBlocks } from '../shared/module-template';

export function summarizePages(pages) {
  return summarize(pages);
}

export default function Project({
  projectId,
  pageId,
  focusId,
  focusKind,
  t,
  locale,
  navigate,
  refresh,
  invalidate,
  run,
  saveGuard,
  actionProject,
}) {
  const [state, setData] = useResource(() => api(`/projects/${projectId}`), [projectId, refresh]);
  const [modal, setModal] = useState(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const project = state.data;
  const [translationError, setTranslationError] = useState(false);
  const [section, setSection] = useState('modules');
  const titleSignature = project?.pages.map((page) => `${page.id}:${page.title}`).join('|');
  useEffect(() => {
    if (!project) return;
    let active = true;
    setTranslationError(false);
    api(`/projects/${projectId}/translate-titles`, { method: 'POST', body: { language: locale } })
      .then((result) => {
        if (!active) return;
        setTranslationError(result.failures.length > 0);
        setData((current) => ({
          ...current,
          pages: current.pages.map((page) => {
            const translated = result.pages.find(
              (item) => item.id === page.id && item.title === page.title,
            );
            return translated ? { ...page, titleTranslations: translated.titleTranslations } : page;
          }),
        }));
      })
      .catch(() => active && setTranslationError(true));
    return () => {
      active = false;
    };
  }, [projectId, locale, titleSignature]);
  const requestedPage =
    project?.pages.find((item) => item.id === pageId) || (!pageId ? project?.pages[0] : null);
  useEffect(() => {
    if (focusKind === 'section' && ['modules', 'bugs', 'reports', 'docs'].includes(focusId))
      setSection(focusId);
    else if (requestedPage) setSection(focusKind === 'bugs' ? 'bugs' : pageSection(requestedPage));
  }, [requestedPage?.id, focusKind, focusId]);
  const page =
    requestedPage && pageSection(requestedPage) === section
      ? requestedPage
      : project?.pages.find((p) => pageSection(p) === section);
  const PageContainer = section === 'bugs' ? 'details' : 'section';
  const summary = useMemo(() => (project ? summarizePages(project.pages) : null), [project]);
  async function newPage() {
    if (saveGuard.current) await saveGuard.current();
    setModal({
      type: 'page',
      template: section === 'docs' ? 'docs' : section === 'reports' ? 'summary' : 'qa',
    });
  }
  async function onWorkspace(input) {
    if (saveGuard.current) await saveGuard.current();
    const workspace = await api(`/projects/${projectId}/workspace`, {
      method: 'PATCH',
      body: input,
    });
    setData((current) => ({ ...current, workspace }));
  }
  async function updateBug(bug, input) {
    if (saveGuard.current) await saveGuard.current();
    const result = await api(`/projects/${projectId}/bugs`, {
      method: 'PUT',
      body: { key: bug.key, revision: bug.revision, ...input },
    });
    setData((current) => ({ ...current, ...result }));
    invalidate();
  }
  async function addProjectBug(patch) {
    if (!patch.rows?.length) return;
    if (saveGuard.current) await saveGuard.current();
    const fresh = await api(`/projects/${projectId}`);
    const target = fresh.pages.find((p) => p.blocks.some((b) => b.type === 'bug-report'));
    if (target) {
      const block = target.blocks.find((b) => b.type === 'bug-report');
      await api(`/pages/${target.id}`, {
        method: 'PUT',
        body: {
          ...target,
          blocks: target.blocks.map((b) =>
            b.id === block.id ? { ...b, rows: [...b.rows, ...patch.rows] } : b,
          ),
        },
      });
    } else
      await api(`/projects/${projectId}/pages`, {
        method: 'POST',
        body: {
          title: t('bugReport'),
          titleLanguage: locale,
          icon: 'code',
          blocks: [
            {
              id: crypto.randomUUID(),
              type: 'bug-report',
              title: t('bugReport'),
              scope: 'project',
              rows: patch.rows,
            },
          ],
        },
      });
    setData(await api(`/projects/${projectId}`));
    invalidate();
  }
  async function pageAction(action) {
    if (saveGuard.current) await saveGuard.current();
    if (action === 'delete') return setModal({ type: 'delete' });
    if (action === 'duplicate') {
      const result = await api(`/pages/${page.id}/duplicate`, { method: 'POST' });
      invalidate();
      await navigate(`project/${projectId}/${result.id}`);
    }
  }
  if (!project && state.loading) return <Loading t={t} />;
  if (state.error)
    return (
      <div className="page">
        <button className="text-link" onClick={() => navigate('projects')}>
          <ArrowLeft size={15} />
          {t('back')}
        </button>
        <ErrorMessage error={state.error} t={t} />
        <button className="button secondary" onClick={invalidate}>
          {t('tryAgain')}
        </button>
      </div>
    );
  return (
    <div className="page project-page">
      <button className="back-link" onClick={() => navigate('projects')}>
        <ArrowLeft size={14} />
        {t('projects')}
      </button>
      <div className="project-title-row">
        <IconTile name={project.icon} color={project.color} size="large" />
        <div className="project-header-actions">
          <IconButton
            label={t(project.favorite ? 'unfavorite' : 'favorite')}
            onClick={() => run(() => actionProject(project, 'favorite'))}
          >
            <Star size={18} className={project.favorite ? 'star-filled' : ''} />
          </IconButton>
          <IconButton
            label={t('editProject')}
            onClick={() => run(() => actionProject(project, 'edit'))}
          >
            <Settings size={18} />
          </IconButton>
          <Menu label={t('more')}>
            <button onClick={() => run(() => actionProject(project, 'duplicate'))}>
              <Copy size={15} />
              {t('duplicate')}
            </button>
            <button
              className="danger-text"
              onClick={() => run(() => actionProject(project, 'delete'))}
            >
              <Trash2 size={15} />
              {t('delete')}
            </button>
          </Menu>
        </div>
      </div>
      <div className="project-title">
        <h1>{project.title}</h1>
        <p>{project.description || t('pageSubtitle')}</p>
      </div>
      <div className="project-meta">
        <Status value={summary.status} t={t} />
        <span>{t('pageCount', { count: summary.pages })}</span>
        <span>{t('tasksCount', { count: summary.taskCount })}</span>
        <span>{t('casesCount', { count: summary.caseCount })}</span>
        <span>{t('bugsCount', { count: bugReport(project.pages).length })}</span>
        <div className="project-meta-progress" title={t('statusHint')}>
          <Progress value={summary.progress} color={project.color} />
          <strong>
            {summary.progress}% <small>{t('qaResolved')}</small>
          </strong>
        </div>
      </div>
      {translationError && (
        <p role="status" className="qa-warning">
          {t('translationUnavailable')}
        </p>
      )}
      <div className="project-view-bar">
        <ProjectSections
          section={section}
          t={t}
          onSelect={(next) =>
            run(async () => {
              if (saveGuard.current) await saveGuard.current();
              setSection(next);
              const target = project.pages.find((p) => pageSection(p) === next);
              await navigate(`project/${projectId}/${target?.id || 'overview'}/section/${next}`);
            })
          }
        />
        <details className="project-import">
          <summary>{t('importOptions')}</summary>
          <div className="import-options">
            <button
              className="button secondary import-cases-button"
              onClick={() =>
                run(async () => {
                  if (saveGuard.current) await saveGuard.current();
                  setModal({ type: 'case-list' });
                })
              }
            >
              {t('caseListTitle')}
            </button>
            <button
              className="button secondary import-cases-button"
              onClick={() =>
                run(async () => {
                  if (saveGuard.current) await saveGuard.current();
                  setModal({ type: 'import' });
                })
              }
            >
              {t('importCases')}
            </button>
          </div>
        </details>
      </div>
      <div className="project-workspace">
        <ProjectNavigation
          pages={project.pages}
          section={section}
          selectedId={page?.id}
          workspace={project.workspace}
          locale={locale}
          t={t}
          onSelect={(id) => navigate(`project/${projectId}/${id}`)}
          onFavorite={(id, favorite) =>
            run(() => onWorkspace({ type: 'favorite', pageId: id, favorite }))
          }
          onNew={() => run(newPage)}
        />
        <div className="project-workspace-content">
          {section === 'reports' && summary.qa && (
            <QASummary
              summary={summary.qa}
              pages={project.pages}
              locale={locale}
              onNavigate={(id) => run(() => navigate(`project/${projectId}/${id}`))}
              t={t}
            />
          )}
          {section === 'modules' && (
            <p className="module-blocked-scope">
              {t('moduleBlockedScope', {
                blocked: project.pages.filter(
                  (p) => pageSection(p) === 'modules' && summarizePages([p]).blocked,
                ).length,
                total: project.pages.filter((p) => pageSection(p) === 'modules').length,
              })}
            </p>
          )}
          {section === 'bugs' && (
            <BugReport
              standalone
              locale={locale}
              block={{ title: t('bugReport'), scope: 'project', rows: [] }}
              pages={project.pages}
              currentPage={page || requestedPage || { id: 'project', blocks: [] }}
              projectId={projectId}
              focusId={focusKind === 'bugs' ? focusId : null}
              t={t}
              onChange={addProjectBug}
              onUpdateBug={updateBug}
              onNavigate={(id) => run(() => navigate(`project/${projectId}/${id}`))}
            />
          )}
          {page ? (
            <PageContainer id="page-panel" className={section === 'bugs' ? 'bug-source-page' : ''}>
              {section === 'bugs' && (
                <summary>
                  {t('page')}: {pageTitle(page, locale)}
                </summary>
              )}
              <Editor
                projectPages={project.pages}
                projectId={projectId}
                key={`${page.id}-${editorEpoch}`}
                initial={page}
                t={t}
                locale={locale}
                summary={summary}
                onNavigate={(target) => run(() => navigate(`project/${projectId}/${target}`))}
                onUpdateBug={updateBug}
                workspace={project.workspace}
                onWorkspace={onWorkspace}
                focusKind={focusKind}
                focusId={focusId}
                onShareNote={async (blockId, rowId, bugKey) => {
                  if (saveGuard.current) await saveGuard.current();
                  const result = await api(`/projects/${projectId}/bugs/share-note`, {
                    method: 'POST',
                    body: { pageId: page.id, blockId, rowId, bugKey },
                  });
                  setData((current) => ({ ...current, ...result }));
                  invalidate();
                }}
                color={project.color}
                saveGuard={saveGuard}
                onSaved={async (saved) => {
                  setData((current) => ({
                    ...current,
                    pages: current.pages.map((item) => (item.id === saved.id ? saved : item)),
                  }));
                  if (
                    saved.blocks.some(
                      (block) =>
                        block.type === 'bug-report' ||
                        (block.type === 'qa' && ['bugs', 'cases'].includes(block.kind)),
                    )
                  ) {
                    try {
                      const fresh = await api(`/projects/${projectId}`);
                      setData((current) => ({
                        ...current,
                        pages: current.pages.map((page) => {
                          const latest = fresh.pages.find((item) => item.id === page.id);
                          return latest && latest.version >= page.version ? latest : page;
                        }),
                      }));
                    } catch {
                      /* Keep the saved page when refreshing other connections fails. */
                    }
                  }
                }}
                onReload={() =>
                  run(async () => {
                    if (window.confirm(t('conflictReload'))) {
                      const fresh = await api(`/projects/${projectId}`);
                      saveGuard.current = null;
                      setData(fresh);
                      setEditorEpoch((value) => value + 1);
                    }
                  })
                }
                onPageAction={(action) => run(() => pageAction(action))}
              />
            </PageContainer>
          ) : section !== 'bugs' ? (
            <Empty icon="file" title={t('emptyProject')} body={t('emptyProjectBody')}>
              <button className="button primary" onClick={() => run(newPage)}>
                <FilePlus2 size={17} />
                {t('newPage')}
              </button>
            </Empty>
          ) : null}
        </div>
      </div>
      {modal?.type === 'case-list' && (
        <CaseListImport
          projectId={projectId}
          pages={project.pages}
          initialPageId={page?.id}
          locale={locale}
          t={t}
          onClose={() => {
            setModal(null);
            invalidate();
          }}
          onImported={async (id) => {
            setModal(null);
            invalidate();
            await navigate(`project/${projectId}/${id}`);
          }}
        />
      )}
      {modal?.type === 'import' && (
        <ImportProject
          t={t}
          projectId={projectId}
          onClose={() => setModal(null)}
          onImported={async (id) => {
            setModal(null);
            invalidate();
            await navigate(`project/${projectId}/${id}`);
          }}
        />
      )}
      {modal?.type === 'page' && (
        <PageForm
          t={t}
          locale={locale}
          initialTemplate={modal.template}
          onClose={() => setModal(null)}
          onSubmit={async (input) => {
            const result = await api(`/projects/${projectId}/pages`, {
              method: 'POST',
              body: input,
            });
            setData((current) => ({ ...current, pages: [...current.pages, result] }));
            setModal(null);
            invalidate();
            await navigate(`project/${projectId}/${result.id}`);
          }}
        />
      )}
      {modal?.type === 'delete' && (
        <ConfirmDelete
          t={t}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await api(`/pages/${page.id}`, { method: 'DELETE' });
            saveGuard.current = null;
            setModal(null);
            setData((current) => ({
              ...current,
              pages: current.pages.filter((item) => item.id !== page.id),
            }));
            invalidate();
            await navigate(`project/${projectId}`);
          }}
        />
      )}
    </div>
  );
}

function PageForm({ t, locale, initialTemplate = 'qa', onClose, onSubmit }) {
  const [title, setTitle] = useState('');
  const [icon, setIcon] = useState('file');
  const [template, setTemplate] = useState(initialTemplate);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <Modal title={t('newPage')} t={t} onClose={() => !busy && onClose()}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await onSubmit({
              title,
              titleLanguage: locale,
              icon,
              status: 'todo',
              blocks: moduleBlocks(template, t, () => crypto.randomUUID()),
            });
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="modal-description">
          {t('pageSubtitle')} {t('titleTranslationHelp')}
        </p>
        <ErrorMessage error={error} t={t} />
        <label>
          {t('moduleTemplate')}
          <select value={template} onChange={(e) => setTemplate(e.target.value)}>
            {['qa', 'development', 'docs', 'summary', 'blank'].map((key) => (
              <option key={key} value={key}>
                {t(`moduleTemplates.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">{t('moduleTemplateHelp')}</p>
        <label>
          {t('pageName')}
          <input
            autoFocus
            required
            maxLength={120}
            placeholder={t('pagePlaceholder')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="field-label">{t('icon')}</div>
        <IconPicker value={icon} onChange={setIcon} t={t} />
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </button>
          <button className="button primary" disabled={busy || !title.trim()}>
            <Check size={16} />
            {t('createPage')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
