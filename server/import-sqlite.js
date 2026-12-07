import { DatabaseSync } from 'node:sqlite';

// Import application content only. Sessions and pending codes never leave the source database.
export async function importSQLite(source, destination) {
  const version = source.prepare('PRAGMA user_version').get().user_version;
  if (version > 6) throw new Error('UNSUPPORTED_SQLITE_VERSION');
  let users, projects, pages;
  const extra = {};
  source.exec('BEGIN');
  try {
    users = source.prepare('SELECT * FROM users ORDER BY created_at').all();
    projects = source.prepare('SELECT * FROM projects ORDER BY created_at').all();
    pages = source.prepare('SELECT * FROM pages ORDER BY position, created_at').all();
    if (version >= 4)
      for (const table of ['project_bugs', 'audit_events', 'consistency_migrations'])
        extra[table] = source.prepare(`SELECT * FROM ${table}`).all();
    if (version >= 5)
      extra.project_workspace = source.prepare('SELECT * FROM project_workspace').all();
  } finally {
    source.exec('ROLLBACK');
  }
  await destination.ready;
  return destination.transaction(async () => {
    await destination.prepare('SELECT pg_advisory_xact_lock(77501342)').get();
    const existing = await destination.prepare('SELECT COUNT(*) AS count FROM users').get();
    if (Number(existing.count)) throw new Error('IMPORT_REQUIRES_EMPTY_DATABASE');
    for (const user of users)
      await destination
        .prepare(
          `INSERT INTO users
      (id, email, password_hash, name, avatar, language, theme, created_at, email_verified_at, accent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          user.email,
          user.password_hash,
          user.name,
          user.avatar,
          user.language,
          user.theme,
          user.created_at,
          user.email_verified_at || null,
          user.accent || '#2383e2',
        );
    for (const project of projects)
      await destination
        .prepare(
          `INSERT INTO projects
      (id, user_id, title, description, icon, color, favorite, deleted_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          project.id,
          project.user_id,
          project.title,
          project.description,
          project.icon,
          project.color,
          project.favorite,
          project.deleted_at,
          project.created_at,
          project.updated_at,
        );
    for (const page of pages)
      await destination
        .prepare(
          `INSERT INTO pages
      (id, project_id, title, icon, status, blocks, position, version, deleted_at, created_at, updated_at, title_language, title_translations)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          page.id,
          page.project_id,
          page.title,
          page.icon,
          page.status,
          page.blocks,
          page.position,
          page.version,
          page.deleted_at,
          page.created_at,
          page.updated_at,
          page.title_language || 'es',
          page.title_translations || '{}',
        );
    for (const [table, rows] of Object.entries(extra))
      for (const row of rows) {
        const allowed = {
          project_bugs:
            'id project_id identity_key external_key local_key title state external_id url note history classification source_page_id requires_review source_conflicts version created_at updated_at',
          audit_events:
            'id project_id entity_type entity_id actor_id action previous_value next_value created_at',
          consistency_migrations: 'project_id applied_at',
          project_workspace: 'project_id settings',
        };
        const columns = allowed[table].split(' ');
        await destination
          .prepare(
            `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          )
          .run(...columns.map((column) => row[column]));
      }
    return { users: users.length, projects: projects.length, pages: pages.length };
  });
}

export function readSQLite(filename) {
  return new DatabaseSync(filename, { readOnly: true });
}
