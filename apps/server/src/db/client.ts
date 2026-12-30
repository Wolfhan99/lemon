import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

export type LemonDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseContext {
  sqlite: Database.Database;
  db: LemonDb;
  ftsTrigramEnabled: boolean;
  close: () => void;
}

export function createDatabase(dbPath: string): DatabaseContext {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const ftsTrigramEnabled = initSchema(sqlite);
  const db = drizzle(sqlite, { schema });

  return {
    sqlite,
    db,
    ftsTrigramEnabled,
    close: () => sqlite.close(),
  };
}

function initSchema(sqlite: Database.Database): boolean {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      refresh_token_hash TEXT NOT NULL UNIQUE,
      device_name TEXT,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS memos (
      id TEXT PRIMARY KEY NOT NULL,
      content TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_memos_created_at ON memos(created_at);
    CREATE INDEX IF NOT EXISTS idx_memos_deleted_at ON memos(deleted_at);

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memo_tags (
      memo_id TEXT NOT NULL REFERENCES memos(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (memo_id, tag_id)
    );
    CREATE INDEX IF NOT EXISTS idx_memo_tags_tag_id ON memo_tags(tag_id);

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY NOT NULL,
      memo_id TEXT REFERENCES memos(id) ON DELETE SET NULL,
      filename TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_attachments_memo_id ON attachments(memo_id);

    CREATE TABLE IF NOT EXISTS memo_links (
      id TEXT PRIMARY KEY NOT NULL,
      source_memo_id TEXT NOT NULL REFERENCES memos(id) ON DELETE CASCADE,
      target_memo_id TEXT NOT NULL REFERENCES memos(id) ON DELETE CASCADE,
      link_type TEXT NOT NULL DEFAULT 'reference',
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_memo_links_triple
      ON memo_links(source_memo_id, target_memo_id, link_type);
    CREATE INDEX IF NOT EXISTS idx_memo_links_source ON memo_links(source_memo_id);
    CREATE INDEX IF NOT EXISTS idx_memo_links_target ON memo_links(target_memo_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // Initialize FTS5 trigram index for fast Chinese & English substring full-text search
  try {
    sqlite.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS memos_fts USING fts5(
        memo_id UNINDEXED,
        content,
        tokenize='trigram'
      );
    `);
    return true;
  } catch {
    // Fallback cleanly to LIKE if an older SQLite build lacks FTS5 trigram
    return false;
  }
}

export function syncMemoFts(
  sqlite: Database.Database,
  ftsEnabled: boolean,
  memoId: string,
  content: string | null,
): void {
  if (!ftsEnabled) return;
  sqlite.prepare('DELETE FROM memos_fts WHERE memo_id = ?').run(memoId);
  if (content !== null) {
    sqlite.prepare('INSERT INTO memos_fts (memo_id, content) VALUES (?, ?)').run(memoId, content);
  }
}

export function searchMemoIdsByKeyword(
  sqlite: Database.Database,
  ftsEnabled: boolean,
  keyword: string,
): string[] {
  const trimmed = keyword.trim();
  if (!trimmed) return [];

  // FTS5 trigram requires at least 3 characters; for 1-2 char queries use LIKE fallback
  if (ftsEnabled && [...trimmed].length >= 3) {
    const escaped = trimmed.replace(/"/g, '""');
    const rows = sqlite
      .prepare('SELECT memo_id FROM memos_fts WHERE memos_fts MATCH ?')
      .all(`"${escaped}"`) as Array<{ memo_id: string }>;
    return rows.map((r) => r.memo_id);
  }

  const escapedLike = trimmed.replace(/[\\%_]/g, '\\$&');
  const rows = sqlite
    .prepare("SELECT id FROM memos WHERE content LIKE ? ESCAPE '\\'")
    .all(`%${escapedLike}%`) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}
