import { useEffect, useState } from 'react';
import { api } from '../api';
import { ErrorMessage } from '../ui';

export default function AuditHistory({ projectId, entityId, type, t, locale = 'es' }) {
  const [events, setEvents] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    if (!projectId || !entityId) return;
    let active = true;
    api(`/projects/${projectId}/history?type=${type}&id=${entityId}`)
      .then((data) => active && setEvents(data.items))
      .catch((err) => active && setError(err.message));
    const format = (field, value) =>
      value == null
        ? '—'
        : ['result', 'state', 'disposition'].includes(field)
          ? t(
              `${field === 'result' ? 'caseResults' : field === 'state' ? 'bugStates' : 'caseDispositions'}.${value}`,
            )
          : String(value);
    return () => {
      active = false;
    };
  }, [projectId, entityId, type]);
  return (
    <details className="audit-history">
      <summary>{t('changesTitle')}</summary>
      <ErrorMessage error={error} t={t} />
      {events?.length ? (
        events.map((event) => (
          <article key={event.id}>
            <strong>{event.author || t('changesSystem')}</strong>
            <time>{new Date(event.createdAt).toLocaleString(locale)}</time>
            {Object.keys(event.next || {}).map((field) =>
              event.previous?.[field] === event.next[field] ? null : (
                <p key={field}>
                  <strong>{t(`auditFields.${field}`)}</strong>:{' '}
                  {format(field, event.previous?.[field])} / {format(field, event.next[field])}
                </p>
              ),
            )}
          </article>
        ))
      ) : (
        <p>{t(events ? 'changesEmpty' : 'loading')}</p>
      )}
    </details>
  );
}
