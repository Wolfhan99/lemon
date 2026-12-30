import {
  buildMemoSnippet,
  extractTags,
  type AttachmentDto,
  type LinkedMemoSummaryDto,
  type MemoDto,
  type MemoLinkType,
} from '@lemon/shared';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { searchMemoIdsByKeyword, syncMemoFts, type DatabaseContext } from '../db/client.js';
import { attachments, memoLinks, memos, memoTags, tags } from '../db/schema.js';
import { formatLocalDate, localDateRangeToUtc } from '../lib/dateUtils.js';

export interface ListMemosParams {
  q?: string;
  tag?: string;
  date?: string;
  tzOffsetMinutes: number;
  fromDate?: string;
  toDate?: string;
  hasImages?: boolean;
  hasLinks?: boolean;
  pinnedOnly?: boolean;
  untaggedOnly?: boolean;
  onThisDay?: boolean;
  trashed?: boolean;
  sort: 'desc' | 'asc';
  limit: number;
  offset: number;
}

export function hydrateMemos(
  dbCtx: DatabaseContext,
  memoRows: Array<typeof memos.$inferSelect>,
): MemoDto[] {
  if (memoRows.length === 0) return [];
  const memoIds = memoRows.map((m) => m.id);

  // Batch fetch tags
  const tagRows = dbCtx.db
    .select({
      memoId: memoTags.memoId,
      tagName: tags.name,
    })
    .from(memoTags)
    .innerJoin(tags, eq(memoTags.tagId, tags.id))
    .where(inArray(memoTags.memoId, memoIds))
    .all();

  const tagsByMemo = new Map<string, string[]>();
  for (const row of tagRows) {
    const arr = tagsByMemo.get(row.memoId) ?? [];
    arr.push(row.tagName);
    tagsByMemo.set(row.memoId, arr);
  }

  // Batch fetch attachments
  const attachmentRows = dbCtx.db
    .select()
    .from(attachments)
    .where(inArray(attachments.memoId, memoIds))
    .all();

  const attachmentsByMemo = new Map<string, AttachmentDto[]>();
  for (const att of attachmentRows) {
    if (!att.memoId) continue;
    const arr = attachmentsByMemo.get(att.memoId) ?? [];
    arr.push({
      id: att.id,
      memoId: att.memoId,
      filename: att.filename,
      mimeType: att.mimeType,
      size: att.size,
      width: att.width,
      height: att.height,
      url: `/api/v1/attachments/${att.id}/file`,
      createdAt: att.createdAt,
    });
    attachmentsByMemo.set(att.memoId, arr);
  }

  // Batch fetch outgoing links
  const outgoingRows = dbCtx.db
    .select({
      id: memoLinks.id,
      sourceMemoId: memoLinks.sourceMemoId,
      targetMemoId: memoLinks.targetMemoId,
      linkType: memoLinks.linkType,
      targetContent: memos.content,
      targetCreatedAt: memos.createdAt,
      targetDeletedAt: memos.deletedAt,
    })
    .from(memoLinks)
    .innerJoin(memos, eq(memoLinks.targetMemoId, memos.id))
    .where(inArray(memoLinks.sourceMemoId, memoIds))
    .all();

  const outgoingByMemo = new Map<string, LinkedMemoSummaryDto[]>();
  for (const row of outgoingRows) {
    if (row.targetDeletedAt !== null) continue;
    const arr = outgoingByMemo.get(row.sourceMemoId) ?? [];
    arr.push({
      id: row.id,
      linkType: row.linkType as MemoLinkType,
      memoId: row.targetMemoId,
      snippet: buildMemoSnippet(row.targetContent),
      createdAt: row.targetCreatedAt,
    });
    outgoingByMemo.set(row.sourceMemoId, arr);
  }

  // Batch fetch incoming backlinks
  const incomingRows = dbCtx.db
    .select({
      id: memoLinks.id,
      sourceMemoId: memoLinks.sourceMemoId,
      targetMemoId: memoLinks.targetMemoId,
      linkType: memoLinks.linkType,
      sourceContent: memos.content,
      sourceCreatedAt: memos.createdAt,
      sourceDeletedAt: memos.deletedAt,
    })
    .from(memoLinks)
    .innerJoin(memos, eq(memoLinks.sourceMemoId, memos.id))
    .where(inArray(memoLinks.targetMemoId, memoIds))
    .all();

  const incomingByMemo = new Map<string, LinkedMemoSummaryDto[]>();
  for (const row of incomingRows) {
    if (row.sourceDeletedAt !== null) continue;
    const arr = incomingByMemo.get(row.targetMemoId) ?? [];
    arr.push({
      id: row.id,
      linkType: row.linkType as MemoLinkType,
      memoId: row.sourceMemoId,
      snippet: buildMemoSnippet(row.sourceContent),
      createdAt: row.sourceCreatedAt,
    });
    incomingByMemo.set(row.targetMemoId, arr);
  }

  return memoRows.map((m) => ({
    id: m.id,
    content: m.content,
    isPinned: m.isPinned,
    tags: (tagsByMemo.get(m.id) ?? []).sort(),
    attachments: attachmentsByMemo.get(m.id) ?? [],
    outgoingLinks: outgoingByMemo.get(m.id) ?? [],
    incomingLinks: incomingByMemo.get(m.id) ?? [],
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    deletedAt: m.deletedAt,
  }));
}

export function syncMemoTags(dbCtx: DatabaseContext, memoId: string, content: string): void {
  const tagNames = extractTags(content);
  dbCtx.db.delete(memoTags).where(eq(memoTags.memoId, memoId)).run();

  const now = Date.now();
  for (const name of tagNames) {
    let existing = dbCtx.db.select().from(tags).where(eq(tags.name, name)).get();
    if (!existing) {
      const id = ulid();
      dbCtx.db.insert(tags).values({ id, name, isPinned: false, createdAt: now }).run();
      existing = { id, name, isPinned: false, createdAt: now };
    }
    dbCtx.db
      .insert(memoTags)
      .values({ memoId, tagId: existing.id })
      .onConflictDoNothing()
      .run();
  }

  cleanupOrphanTags(dbCtx);
}

export function cleanupOrphanTags(dbCtx: DatabaseContext): void {
  dbCtx.sqlite
    .prepare(
      `DELETE FROM tags WHERE id NOT IN (
         SELECT DISTINCT mt.tag_id
         FROM memo_tags mt
         INNER JOIN memos m ON m.id = mt.memo_id
         WHERE m.deleted_at IS NULL
       )`,
    )
    .run();
}

export function syncMemoLinks(
  dbCtx: DatabaseContext,
  sourceMemoId: string,
  links: Array<{ targetMemoId: string; linkType: MemoLinkType }>,
): void {
  dbCtx.db.delete(memoLinks).where(eq(memoLinks.sourceMemoId, sourceMemoId)).run();
  const now = Date.now();
  for (const link of links) {
    if (link.targetMemoId === sourceMemoId) continue;
    const targetExists = dbCtx.db
      .select({ id: memos.id })
      .from(memos)
      .where(and(eq(memos.id, link.targetMemoId), isNull(memos.deletedAt)))
      .get();
    if (!targetExists) continue;
    dbCtx.db
      .insert(memoLinks)
      .values({
        id: ulid(),
        sourceMemoId,
        targetMemoId: link.targetMemoId,
        linkType: link.linkType,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }
}

export function createMemo(
  dbCtx: DatabaseContext,
  input: {
    content: string;
    isPinned?: boolean;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
    createdAt?: number;
  },
): MemoDto {
  const now = Date.now();
  const id = ulid();
  const createdAt = input.createdAt && input.createdAt <= now ? input.createdAt : now;

  dbCtx.sqlite.transaction(() => {
    dbCtx.db
      .insert(memos)
      .values({
        id,
        content: input.content,
        isPinned: Boolean(input.isPinned),
        createdAt,
        updatedAt: now,
        deletedAt: null,
      })
      .run();

    syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, id, input.content);
    syncMemoTags(dbCtx, id, input.content);

    if (input.attachmentIds && input.attachmentIds.length > 0) {
      dbCtx.db
        .update(attachments)
        .set({ memoId: id })
        .where(inArray(attachments.id, input.attachmentIds))
        .run();
    }

    if (input.links && input.links.length > 0) {
      syncMemoLinks(dbCtx, id, input.links);
    }
  })();

  const created = dbCtx.db.select().from(memos).where(eq(memos.id, id)).get()!;
  return hydrateMemos(dbCtx, [created])[0];
}

export function getMemoById(dbCtx: DatabaseContext, id: string): MemoDto | null {
  const row = dbCtx.db.select().from(memos).where(eq(memos.id, id)).get();
  if (!row) return null;
  return hydrateMemos(dbCtx, [row])[0];
}

export function updateMemo(
  dbCtx: DatabaseContext,
  id: string,
  input: {
    content?: string;
    isPinned?: boolean;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
    createdAt?: number;
  },
): MemoDto | null {
  const existing = dbCtx.db.select().from(memos).where(eq(memos.id, id)).get();
  if (!existing) return null;

  const now = Date.now();
  const nextContent = input.content !== undefined ? input.content : existing.content;
  const nextPinned = input.isPinned !== undefined ? input.isPinned : existing.isPinned;
  const nextCreatedAt =
    input.createdAt !== undefined && input.createdAt <= now ? input.createdAt : existing.createdAt;

  dbCtx.sqlite.transaction(() => {
    dbCtx.db
      .update(memos)
      .set({
        content: nextContent,
        isPinned: nextPinned,
        createdAt: nextCreatedAt,
        updatedAt: now,
      })
      .where(eq(memos.id, id))
      .run();

    if (input.content !== undefined) {
      syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, id, nextContent);
      syncMemoTags(dbCtx, id, nextContent);
    }

    if (input.attachmentIds !== undefined) {
      dbCtx.db.update(attachments).set({ memoId: null }).where(eq(attachments.memoId, id)).run();
      if (input.attachmentIds.length > 0) {
        dbCtx.db
          .update(attachments)
          .set({ memoId: id })
          .where(inArray(attachments.id, input.attachmentIds))
          .run();
      }
    }

    if (input.links !== undefined) {
      syncMemoLinks(dbCtx, id, input.links);
    }
  })();

  return getMemoById(dbCtx, id);
}

export function softDeleteMemo(dbCtx: DatabaseContext, id: string): boolean {
  const existing = dbCtx.db
    .select({ id: memos.id })
    .from(memos)
    .where(and(eq(memos.id, id), isNull(memos.deletedAt)))
    .get();
  if (!existing) return false;

  const now = Date.now();
  dbCtx.sqlite.transaction(() => {
    dbCtx.db
      .update(memos)
      .set({ deletedAt: now, isPinned: false, updatedAt: now })
      .where(eq(memos.id, id))
      .run();
    cleanupOrphanTags(dbCtx);
  })();
  return true;
}

export function restoreMemo(dbCtx: DatabaseContext, id: string): MemoDto | null {
  const existing = dbCtx.db
    .select()
    .from(memos)
    .where(and(eq(memos.id, id), isNotNull(memos.deletedAt)))
    .get();
  if (!existing) return null;

  const now = Date.now();
  dbCtx.sqlite.transaction(() => {
    dbCtx.db
      .update(memos)
      .set({ deletedAt: null, updatedAt: now })
      .where(eq(memos.id, id))
      .run();
    syncMemoTags(dbCtx, id, existing.content);
  })();

  return getMemoById(dbCtx, id);
}

export function hardDeleteMemo(dbCtx: DatabaseContext, id: string): boolean {
  const existing = dbCtx.db.select({ id: memos.id }).from(memos).where(eq(memos.id, id)).get();
  if (!existing) return false;

  dbCtx.sqlite.transaction(() => {
    dbCtx.db.delete(memos).where(eq(memos.id, id)).run();
    syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, id, null);
    cleanupOrphanTags(dbCtx);
  })();
  return true;
}

export function emptyTrash(dbCtx: DatabaseContext): number {
  const trashed = dbCtx.db
    .select({ id: memos.id })
    .from(memos)
    .where(isNotNull(memos.deletedAt))
    .all();

  dbCtx.sqlite.transaction(() => {
    for (const row of trashed) {
      dbCtx.db.delete(memos).where(eq(memos.id, row.id)).run();
      syncMemoFts(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, row.id, null);
    }
    cleanupOrphanTags(dbCtx);
  })();

  return trashed.length;
}

export function listMemos(
  dbCtx: DatabaseContext,
  params: ListMemosParams,
): { items: MemoDto[]; total: number; hasMore: boolean } {
  const conditions = [params.trashed ? isNotNull(memos.deletedAt) : isNull(memos.deletedAt)];

  // Keyword full-text search (FTS5 trigram + LIKE fallback)
  if (params.q && params.q.trim()) {
    const matchedIds = searchMemoIdsByKeyword(dbCtx.sqlite, dbCtx.ftsTrigramEnabled, params.q);
    if (matchedIds.length === 0) {
      return { items: [], total: 0, hasMore: false };
    }
    conditions.push(inArray(memos.id, matchedIds));
  }

  // Multi-level tag filter (matches exact tag or tag/* children)
  if (params.tag && params.tag.trim()) {
    const targetTag = params.tag.trim();
    const prefix = `${targetTag}/%`;
    const matchedTagRows = dbCtx.sqlite
      .prepare('SELECT id FROM tags WHERE name = ? OR name LIKE ?')
      .all(targetTag, prefix) as Array<{ id: string }>;
    if (matchedTagRows.length === 0) {
      return { items: [], total: 0, hasMore: false };
    }
    const tagIds = matchedTagRows.map((r) => r.id);
    const taggedMemoRows = dbCtx.db
      .select({ memoId: memoTags.memoId })
      .from(memoTags)
      .where(inArray(memoTags.tagId, tagIds))
      .all();
    const taggedMemoIds = [...new Set(taggedMemoRows.map((r) => r.memoId))];
    if (taggedMemoIds.length === 0) {
      return { items: [], total: 0, hasMore: false };
    }
    conditions.push(inArray(memos.id, taggedMemoIds));
  }

  if (params.pinnedOnly) {
    conditions.push(eq(memos.isPinned, true));
  }

  if (params.untaggedOnly) {
    conditions.push(
      sql`NOT EXISTS (SELECT 1 FROM memo_tags mt WHERE mt.memo_id = ${memos.id})`,
    );
  }

  if (params.hasImages) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM attachments a WHERE a.memo_id = ${memos.id})`,
    );
  }

  if (params.hasLinks) {
    conditions.push(
      sql`(EXISTS (SELECT 1 FROM memo_links l WHERE l.source_memo_id = ${memos.id})
        OR EXISTS (SELECT 1 FROM memo_links l WHERE l.target_memo_id = ${memos.id}))`,
    );
  }

  if (params.date) {
    const { startMs, endMs } = localDateRangeToUtc(params.date, params.tzOffsetMinutes);
    conditions.push(sql`${memos.createdAt} >= ${startMs} AND ${memos.createdAt} < ${endMs}`);
  } else {
    if (params.fromDate) {
      const { startMs } = localDateRangeToUtc(params.fromDate, params.tzOffsetMinutes);
      conditions.push(sql`${memos.createdAt} >= ${startMs}`);
    }
    if (params.toDate) {
      const { endMs } = localDateRangeToUtc(params.toDate, params.tzOffsetMinutes);
      conditions.push(sql`${memos.createdAt} < ${endMs}`);
    }
  }

  const whereClause = and(...conditions);

  // For onThisDay ("去年今日"), evaluate month-day match in the user's timezone
  let candidateRows = dbCtx.db
    .select()
    .from(memos)
    .where(whereClause)
    .orderBy(
      desc(memos.isPinned),
      params.sort === 'asc' ? memos.createdAt : desc(memos.createdAt),
    )
    .all();

  if (params.onThisDay) {
    const todayStr = formatLocalDate(Date.now(), params.tzOffsetMinutes);
    const todayYear = todayStr.slice(0, 4);
    const todayMonthDay = todayStr.slice(5);
    candidateRows = candidateRows.filter((row) => {
      const d = formatLocalDate(row.createdAt, params.tzOffsetMinutes);
      return d.slice(5) === todayMonthDay && d.slice(0, 4) !== todayYear;
    });
  }

  const total = candidateRows.length;
  const pageRows = candidateRows.slice(params.offset, params.offset + params.limit);
  return {
    items: hydrateMemos(dbCtx, pageRows),
    total,
    hasMore: params.offset + pageRows.length < total,
  };
}
