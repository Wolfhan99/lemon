import { createMemoSchema, listMemosQuerySchema, updateMemoSchema } from '@lemon/shared';
import { Hono } from 'hono';
import type { DatabaseContext } from '../db/client.js';
import {
  createMemo,
  emptyTrash,
  getMemoById,
  hardDeleteMemo,
  listMemos,
  restoreMemo,
  softDeleteMemo,
  updateMemo,
} from '../services/memoService.js';

export function createMemoRoutes(dbCtx: DatabaseContext) {
  const router = new Hono();

  router.get('/', (c) => {
    const parsed = listMemosQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const q = parsed.data;
    const result = listMemos(dbCtx, {
      q: q.q,
      tag: q.tag,
      date: q.date,
      tzOffsetMinutes: q.tzOffsetMinutes,
      fromDate: q.fromDate,
      toDate: q.toDate,
      hasImages: q.hasImages === 'true',
      hasLinks: q.hasLinks === 'true',
      pinnedOnly: q.pinnedOnly === 'true',
      untaggedOnly: q.untaggedOnly === 'true',
      onThisDay: q.onThisDay === 'true',
      trashed: q.trashed === 'true',
      sort: q.sort,
      limit: q.limit,
      offset: q.offset,
    });
    return c.json(result);
  });

  router.post('/', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = createMemoSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const hasContent = parsed.data.content.trim().length > 0;
    const hasAttachments = (parsed.data.attachmentIds?.length ?? 0) > 0;
    if (!hasContent && !hasAttachments) {
      return c.json({ error: 'ValidationError', message: '笔记内容和图片不能同时为空' }, 400);
    }
    const memo = createMemo(dbCtx, parsed.data);
    return c.json({ memo }, 201);
  });

  router.delete('/trash/empty', (c) => {
    const deletedCount = emptyTrash(dbCtx);
    return c.json({ deletedCount });
  });

  router.get('/:id', (c) => {
    const memo = getMemoById(dbCtx, c.req.param('id'));
    if (!memo) {
      return c.json({ error: 'NotFound', message: '笔记不存在' }, 404);
    }
    return c.json({ memo });
  });

  router.patch('/:id', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = updateMemoSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const memo = updateMemo(dbCtx, c.req.param('id'), parsed.data);
    if (!memo) {
      return c.json({ error: 'NotFound', message: '笔记不存在' }, 404);
    }
    return c.json({ memo });
  });

  router.post('/:id/restore', (c) => {
    const memo = restoreMemo(dbCtx, c.req.param('id'));
    if (!memo) {
      return c.json({ error: 'NotFound', message: '回收站中未找到该笔记' }, 404);
    }
    return c.json({ memo });
  });

  router.delete('/:id', (c) => {
    const id = c.req.param('id');
    const permanent = c.req.query('permanent') === 'true';
    const ok = permanent ? hardDeleteMemo(dbCtx, id) : softDeleteMemo(dbCtx, id);
    if (!ok) {
      return c.json({ error: 'NotFound', message: '笔记不存在' }, 404);
    }
    return c.json({ ok: true, permanent });
  });

  return router;
}
