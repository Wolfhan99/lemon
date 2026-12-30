import { count } from 'drizzle-orm';
import { ulid } from 'ulidx';
import type { ServerConfig } from '../config.js';
import type { DatabaseContext } from '../db/client.js';
import { users } from '../db/schema.js';
import { hashPassword } from '../lib/crypto.js';

/**
 * Ensure the single-user admin account exists on first server boot.
 */
export function ensureAdminUser(dbCtx: DatabaseContext, config: ServerConfig): void {
  const existing = dbCtx.db.select({ total: count() }).from(users).get();
  if (existing && existing.total > 0) return;

  const now = Date.now();
  dbCtx.db
    .insert(users)
    .values({
      id: ulid(),
      username: config.adminUsername,
      passwordHash: hashPassword(config.adminPassword),
      displayName: config.adminDisplayName,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}
