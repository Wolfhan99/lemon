import {
  buildTagTree,
  deleteTagQuerySchema,
  normalizeTagName,
  removeTagFromContent,
  renameTagInContent,
  updateTagSchema,
  type TagDto,
} from '@lemon/shared';
import { eq, inArray, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { syncMemoFts, type DatabaseContext } from '../db/client.js';
import { memos, memoTags, tags } from '../db/schema.js';
import { cleanupOrphanTags, syncMemoTags } from '../services/memoService.js';

export function createTagRoutes(dbCtx: DatabaseContext) {
  const router = new Hono();

  router.get('/', (c) => {
    const rows = dbCtx.sqlite
      .prepare(
        `SELECT t.id, t.name, t.is_pinned AS isPinned, t.created_at AS createdAt,
                COUNT(m.id) AS memoCount
         FROM tags t
         LEFT JOIN memo_tags mt ON mt.tag_id = t.id
         LEFT JOIN memos m ON m.id = mt.memo_id AND m.deleted_at IS NULL
         GROUP BY t.id
         HAVING memoCount > 0
         ORDER BY t.name ASC`,
      )
      .all() as Array<{
      id: string;
      name: string;
      isPinned: number;
      createdAt: number;
      memoCount: number;
    }>;

    const tagList: TagDto[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      isPinned: Boolean(r.isPinned),
      memoCount: Number(r.memoCount),
      createdAt: r.createdAt,
    }));

    return c.json({
      tags: tagList,
      tree: buildTagTree(tagList),
    });
  });

  router.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = dbCtx.db.select().from(tags).where(eq(tags.id, id)).get();
    if (!existing) {
      return c.json({ error: 'NotFound', message: '标签不存在' }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = updateTagSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }

    const { isPinned, newName } = parsed.data;
    let targetName = existing.name;

    if (newName !== undefined) {
      const normalized = normalizeTagName(newName);
      if (!normalized) {
        return c.json({ error: 'ValidationError', message: '标签名称不合法' }, 400);
      }
      targetName = normalized;
    }

    dbCtx.sqlite.transaction(() => {
      if (isPinned !== undefined) {
        dbCtx.db.update(tags).set({ isPinned }).where(eq(tags.id, id)).run();
      }

      if (targetName !== existing.name) {
        const prefix = `${existing.name}/%`;
        const affectedTagRows = dbCtx.sqlite
          .prepare('SELECT id FROM tags WHERE name = ? OR name LIKE ?')
          .all(existing.name, prefix) as Array<{ id: string }>;
        const affectedTagIds = affectedTagRows.map((r) => r.id);

        if (affectedTagIds.length > 0) {
          const affectedMemoIds = [
            ...new Set(
              dbCtx.db
                .select({ memoId: memoTags.memoId })
                .from(memoTags)
                .where(inArray(memoTags.tagId, affectedTagIds))
                .all()
                .map((r) => r.memoId),
            ),
          ];

          const now = Date.now();
          for (const memoId of affectedMemoIds) {
            const memo = dbCtx.db.select().from(memos).where(eq(memos.id, memoId)).get();
            if (!memo || memo.deletedAt !== null) continue;
            const updatedContent = renameTagInContent(memo.content, existing.name, targetName);
            dbCtx.db
              .update(memos)
              .set({ content: updatedContent, updatedAt: now })
              .where(eq(memos.id, memoId))
              .run();
            syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, memoId, updatedContent);
            syncMemoTags(dbCtx, memoId, updatedContent);
          }
        }

        // Preserve pinned state on the renamed/merged tag
        const pinValue = isPinned ?? existing.isPinned;
        if (pinValue) {
          dbCtx.db.update(tags).set({ isPinned: true }).where(eq(tags.name, targetName)).run();
        }
        cleanupOrphanTags(dbCtx);
      }
    })();

    const updated = dbCtx.db.select().from(tags).where(eq(tags.name, targetName)).get();
    return c.json({ tag: updated ?? null });
  });

  router.delete('/:id', (c) => {
    const id = c.req.param('id');
    const existing = dbCtx.db.select().from(tags).where(eq(tags.id, id)).get();
    if (!existing) {
      return c.json({ error: 'NotFound', message: '标签不存在' }, 404);
    }

    const parsed = deleteTagQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }

    const includeChildren = parsed.data.includeChildren === 'true';
    const mode = parsed.data.mode;

    dbCtx.sqlite.transaction(() => {
      const targetTagIds = includeChildren
        ? (
            dbCtx.sqlite
              .prepare('SELECT id FROM tags WHERE name = ? OR name LIKE ?')
              .all(existing.name, `${existing.name}/%`) as Array<{ id: string }>
          ).map((r) => r.id)
        : [existing.id];

      const affectedMemoIds = [
        ...new Set(
          dbCtx.db
            .select({ memoId: memoTags.memoId })
            .from(memoTags)
            .where(inArray(memoTags.tagId, targetTagIds))
            .all()
            .map((r) => r.memoId),
        ),
      ];

      const now = Date.now();
      for (const memoId of affectedMemoIds) {
        const memo = dbCtx.db
          .select()
          .from(memos)
          .where(eq(memos.id, memoId))
          .get();
        if (!memo || memo.deletedAt !== null) continue;

        if (mode === 'trash_memos') {
          dbCtx.db
            .update(memos)
            .set({ deletedAt: now, isPinned: false, updatedAt: now })
            .where(eq(memos.id, memoId))
            .run();
        } else {
          const nextContent = removeTagFromContent(memo.content, existing.name, includeChildren);
          dbCtx.db
            .update(memos)
            .set({ content: nextContent, updatedAt: now })
            .where(eq(memos.id, memoId))
            .run();
          syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, memoId, nextContent);
          syncMemoTags(dbCtx, memoId, nextContent);
        }
      }
      cleanupOrphanTags(dbCtx);
    })();

    return c.json({ ok: true });
  });

  return router;
}
