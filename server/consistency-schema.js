export const consistencySchema = [
  `CREATE TABLE IF NOT EXISTS project_bugs (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    identity_key TEXT NOT NULL, external_key TEXT, local_key TEXT, title TEXT NOT NULL, state TEXT NOT NULL, external_id TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', history TEXT NOT NULL DEFAULT '',
    classification TEXT NOT NULL DEFAULT '', source_page_id TEXT REFERENCES pages(id),
    requires_review INTEGER NOT NULL DEFAULT 0, source_conflicts TEXT NOT NULL DEFAULT '[]',
    version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(project_id, identity_key), UNIQUE(project_id, external_key), UNIQUE(project_id, local_key)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, actor_id TEXT REFERENCES users(id),
    action TEXT NOT NULL, previous_value TEXT NOT NULL, next_value TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS audit_entity ON audit_events(project_id, entity_type, entity_id, created_at)',
  `CREATE TABLE IF NOT EXISTS consistency_migrations (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, applied_at TEXT NOT NULL
  )`,
];
