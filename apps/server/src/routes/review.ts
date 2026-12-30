import {
  dailyReviewProgressSchema,
  dailyReviewRulesSchema,
  randomWalkNextSchema,
  randomWalkPostcardSchema,
} from '@lemon/shared';
import { Hono } from 'hono';
import type { DatabaseContext } from '../db/client.js';
import {
  buildRandomWalkPostcard,
  getDailyReview,
  getNextRandomWalkStep,
  saveDailyReviewProgress,
  saveDailyReviewRules,
} from '../services/reviewService.js';

export function createReviewRoutes(dbCtx: DatabaseContext) {
  const router = new Hono();

  router.get('/daily', (c) => {
    const tzOffset = Number(c.req.query('tzOffsetMinutes') ?? '0') || 0;
    const explicitDate = c.req.query('date');
    const result = getDailyReview(dbCtx, tzOffset, explicitDate || undefined);
    return c.json(result);
  });

  router.put('/daily/rules', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = dailyReviewRulesSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const rules = saveDailyReviewRules(dbCtx, {
      scope: parsed.data.scope,
      tag: parsed.data.tag ?? null,
      rangeDays: parsed.data.rangeDays,
      count: parsed.data.count,
    });
    return c.json({ rules });
  });

  router.put('/daily/progress', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = dailyReviewProgressSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const progress = saveDailyReviewProgress(dbCtx, parsed.data);
    return c.json({ progress });
  });

  router.post('/walk/next', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = randomWalkNextSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const tzOffset = Number(c.req.query('tzOffsetMinutes') ?? '0') || 0;
    const step = getNextRandomWalkStep(dbCtx, {
      ...parsed.data,
      tzOffsetMinutes: tzOffset,
    });
    if (!step) {
      return c.json({ step: null, message: '暂无可漫步的笔记' });
    }
    return c.json({ step });
  });

  router.post('/walk/postcard', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = randomWalkPostcardSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'ValidationError', details: parsed.error.flatten() }, 400);
    }
    const postcard = buildRandomWalkPostcard(dbCtx, parsed.data);
    return c.json({ postcard });
  });

  return router;
}
