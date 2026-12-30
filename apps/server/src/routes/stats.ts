import type { HeatmapDayDto, MonthlyStatsDto, StatsOverviewDto } from '@lemon/shared';
import { isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import type { DatabaseContext } from '../db/client.js';
import { memos } from '../db/schema.js';
import { formatLocalDate } from '../lib/dateUtils.js';

export function createStatsRoutes(dbCtx: DatabaseContext) {
  const router = new Hono();

  function parseTz(raw?: string): number {
    const n = Number(raw ?? '0');
    if (!Number.isFinite(n)) return 0;
    return Math.max(-840, Math.min(840, Math.trunc(n)));
  }

  router.get('/overview', (c) => {
    const tzOffset = parseTz(c.req.query('tzOffsetMinutes'));
    const activeRows = dbCtx.db
      .select({ content: memos.content, createdAt: memos.createdAt })
      .from(memos)
      .where(isNull(memos.deletedAt))
      .all();

    const activeDaysSet = new Set<string>();
    let totalChars = 0;
    let firstMemoAt: number | null = null;

    for (const r of activeRows) {
      totalChars += r.content.length;
      activeDaysSet.add(formatLocalDate(r.createdAt, tzOffset));
      if (firstMemoAt === null || r.createdAt < firstMemoAt) {
        firstMemoAt = r.createdAt;
      }
    }

    const tagCountRow = dbCtx.sqlite
      .prepare(
        `SELECT COUNT(DISTINCT mt.tag_id) AS cnt
         FROM memo_tags mt
         INNER JOIN memos m ON m.id = mt.memo_id
         WHERE m.deleted_at IS NULL`,
      )
      .get() as { cnt: number } | undefined;

    const overview: StatsOverviewDto = {
      totalMemos: activeRows.length,
      totalTags: Number(tagCountRow?.cnt ?? 0),
      activeDays: activeDaysSet.size,
      totalChars,
      firstMemoAt,
    };

    return c.json(overview);
  });

  router.get('/heatmap', (c) => {
    const tzOffset = parseTz(c.req.query('tzOffsetMinutes'));
    const days = Math.max(7, Math.min(366, Number(c.req.query('days') || '84')));

    const activeRows = dbCtx.db
      .select({ createdAt: memos.createdAt })
      .from(memos)
      .where(isNull(memos.deletedAt))
      .all();

    const countByDate = new Map<string, number>();
    for (const r of activeRows) {
      const d = formatLocalDate(r.createdAt, tzOffset);
      countByDate.set(d, (countByDate.get(d) ?? 0) + 1);
    }

    const todayStr = formatLocalDate(Date.now(), tzOffset);
    const [y, m, d] = todayStr.split('-').map(Number);
    const endUtc = Date.UTC(y, m - 1, d);

    const series: HeatmapDayDto[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const cur = new Date(endUtc - i * 86_400_000);
      const key = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}-${String(cur.getUTCDate()).padStart(2, '0')}`;
      series.push({ date: key, count: countByDate.get(key) ?? 0 });
    }

    return c.json({ days: series });
  });

  router.get('/monthly', (c) => {
    const tzOffset = parseTz(c.req.query('tzOffsetMinutes'));
    const defaultMonth = formatLocalDate(Date.now(), tzOffset).slice(0, 7);
    const month = c.req.query('month') || defaultMonth;
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return c.json({ error: 'ValidationError', message: 'month 格式需为 YYYY-MM' }, 400);
    }

    const activeRows = dbCtx.db
      .select({ content: memos.content, createdAt: memos.createdAt })
      .from(memos)
      .where(isNull(memos.deletedAt))
      .all();

    const dailyMap = new Map<string, number>();
    let memoCount = 0;
    let charCount = 0;

    for (const r of activeRows) {
      const dateStr = formatLocalDate(r.createdAt, tzOffset);
      if (dateStr.startsWith(`${month}-`)) {
        memoCount += 1;
        charCount += r.content.length;
        dailyMap.set(dateStr, (dailyMap.get(dateStr) ?? 0) + 1);
      }
    }

    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dailyCounts: HeatmapDayDto[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${month}-${String(day).padStart(2, '0')}`;
      dailyCounts.push({ date: key, count: dailyMap.get(key) ?? 0 });
    }

    const result: MonthlyStatsDto = {
      month,
      memoCount,
      charCount,
      activeDays: dailyMap.size,
      dailyCounts,
    };

    return c.json(result);
  });

  return router;
}
