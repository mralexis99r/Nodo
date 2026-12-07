import { useEffect, useState } from 'react';
import { Plus, Star } from 'lucide-react';
import { Icon, IconButton, Progress } from './ui';
import { pageSection } from '../shared/daily-work';
import { summarize } from '../shared/progress';
import { pageTitle } from '../shared/page-title';

export function ProjectSections({ section, onSelect, t }) {
  return (
    <nav className="project-sections" aria-label={t('moduleNavigation')}>
      {['modules', 'bugs', 'reports', 'docs'].map((key) => (
        <button
          key={key}
          aria-current={section === key ? 'page' : undefined}
          onClick={() => onSelect(key)}
        >
          {t(`moduleSections.${key}`)}
        </button>
      ))}
    </nav>
  );
}
export default function ProjectNavigation({
  pages,
  section,
  selectedId,
  workspace,
  onSelect,
  onFavorite,
  onNew,
  locale,
  t,
}) {
  const [compact, setCompact] = useState(
    () => window.matchMedia?.('(max-width: 800px)').matches || false,
  );
  const [expanded, setExpanded] = useState(
    () => !(window.matchMedia?.('(max-width: 800px)').matches || false),
  );
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 800px)');
    if (!media) return;
    const update = () => {
      setCompact(media.matches);
      setExpanded(!media.matches);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [query, setQuery] = useState(''),
    [order, setOrder] = useState('position'),
    [favoritesOnly, setFavoritesOnly] = useState(false);
  const favorites = new Set(workspace?.favorites || []);
  const visible = pages
    .filter(
      (page) =>
        pageSection(page) === section &&
        (!favoritesOnly || favorites.has(page.id)) &&
        pageTitle(page, locale).toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(favorites.has(b.id)) - Number(favorites.has(a.id)) ||
        (order === 'name'
          ? pageTitle(a, locale).localeCompare(pageTitle(b, locale), locale)
          : order === 'updated'
            ? (b.updated_at || '').localeCompare(a.updated_at || '')
            : (a.position || 0) - (b.position || 0)),
    );
  return (
    <aside className="module-navigator" aria-label={t('features')}>
      <details
        className="module-navigation-panel"
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary>
          {pages.find((page) => page.id === selectedId)
            ? pageTitle(
                pages.find((page) => page.id === selectedId),
                locale,
              )
            : t('features')}
        </summary>
        <div className="module-navigation-controls">
          <input
            aria-label={t('moduleSearch')}
            placeholder={t('moduleSearch')}
            value={query}
            maxLength={120}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label={t('moduleOrder')}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            {['position', 'name', 'updated'].map((key) => (
              <option value={key} key={key}>
                {t(`moduleSort.${key}`)}
              </option>
            ))}
          </select>
          <label className="module-favorites-filter">
            <input
              type="checkbox"
              checked={favoritesOnly}
              onChange={(e) => setFavoritesOnly(e.target.checked)}
            />
            {t('moduleFavoritesOnly')}
          </label>
          <div className="module-list">
            {visible.map((page) => {
              const summary = summarize([page]);
              return (
                <div
                  className={`module-item ${page.id === selectedId ? 'selected' : ''}`}
                  key={page.id}
                >
                  <button
                    className="module-open"
                    aria-current={page.id === selectedId ? 'page' : undefined}
                    onClick={() => {
                      if (compact) setExpanded(false);
                      onSelect(page.id);
                    }}
                  >
                    <Icon name={page.icon} size={16} />
                    <span>{pageTitle(page, locale)}</span>
                  </button>
                  <IconButton
                    label={`${t(favorites.has(page.id) ? 'unfavorite' : 'favorite')}: ${pageTitle(page, locale)}`}
                    onClick={() => onFavorite(page.id, !favorites.has(page.id))}
                  >
                    <Star size={14} className={favorites.has(page.id) ? 'star-filled' : ''} />
                  </IconButton>
                  {section === 'modules' && (
                    <div className="module-item-progress">
                      <Progress
                        value={summary.progress}
                        color={summary.blocked ? 'orange' : 'blue'}
                      />
                      <small>
                        {summary.progress}% <span>{t('qaResolved')}</span>
                      </small>
                    </div>
                  )}
                </div>
              );
            })}
            {!visible.length && <p className="muted">{t('moduleEmpty')}</p>}
          </div>
          <button className="button secondary" onClick={onNew}>
            <Plus size={15} />
            {t('moduleNew')}
          </button>
        </div>
      </details>
    </aside>
  );
}
