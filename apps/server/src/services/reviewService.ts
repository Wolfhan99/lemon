import {
  extractTags,
  type DailyReviewResponseDto,
  type DailyReviewRulesDto,
  type RandomWalkPostcardDto,
  type RandomWalkStepDto,
} from '@lemon/shared';
import { eq, isNull } from 'drizzle-orm';
import type { DatabaseContext } from '../db/client.js';
import { memos, settings } from '../db/schema.js';
import { daysBetweenDates, formatLocalDate } from '../lib/dateUtils.js';
import { hydrateMemos } from './memoService.js';

const RULES_KEY = 'daily_review_rules';
const PROGRESS_KEY = 'daily_review_progress';

const DEFAULT_RULES: DailyReviewRulesDto = {
  scope: 'all',
  tag: null,
  rangeDays: null,
  count: 8,
};

interface StoredProgress {
  date: string;
  currentIndex: number;
  completed: boolean;
}

function getSettingJson<T>(dbCtx: DatabaseContext, key: string, fallback: T): T {
  const row = dbCtx.db.select().from(settings).where(eq(settings.key, key)).get();
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function setSettingJson(dbCtx: DatabaseContext, key: string, value: unknown): void {
  const now = Date.now();
  dbCtx.db
    .insert(settings)
    .values({ key, value: JSON.stringify(value), updatedAt: now })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(value), updatedAt: now },
    })
    .run();
}

/**
 * Deterministic string hash (FNV-1a 32-bit) for stable daily review ordering per date.
 */
function fnv1a(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getDailyReviewRules(dbCtx: DatabaseContext): DailyReviewRulesDto {
  return getSettingJson<DailyReviewRulesDto>(dbCtx, RULES_KEY, DEFAULT_RULES);
}

export function saveDailyReviewRules(
  dbCtx: DatabaseContext,
  rules: DailyReviewRulesDto,
): DailyReviewRulesDto {
  const normalized: DailyReviewRulesDto = {
    scope: rules.scope,
    tag: rules.scope === 'include_tag' || rules.scope === 'exclude_tag' ? (rules.tag ?? null) : null,
    rangeDays: rules.rangeDays,
    count: rules.count,
  };
  setSettingJson(dbCtx, RULES_KEY, normalized);
  return normalized;
}

export function saveDailyReviewProgress(
  dbCtx: DatabaseContext,
  progress: StoredProgress,
): StoredProgress {
  setSettingJson(dbCtx, PROGRESS_KEY, progress);
  return progress;
}

export function getDailyReview(
  dbCtx: DatabaseContext,
  tzOffsetMinutes = 0,
  explicitDate?: string,
): DailyReviewResponseDto {
  const today = explicitDate || formatLocalDate(Date.now(), tzOffsetMinutes);
  const rules = getDailyReviewRules(dbCtx);

  const activeRows = dbCtx.db.select().from(memos).where(isNull(memos.deletedAt)).all();
  const hydrated = hydrateMemos(dbCtx, activeRows);

  const filtered = hydrated.filter((m) => {
    const memoDate = formatLocalDate(m.createdAt, tzOffsetMinutes);
    if (rules.rangeDays !== null && daysBetweenDates(today, memoDate) > rules.rangeDays) {
      return false;
    }
    if (rules.scope === 'untagged' && m.tags.length > 0) return false;
    if (rules.scope === 'include_tag' && rules.tag) {
      const matched = m.tags.some((t) => t === rules.tag || t.startsWith(`${rules.tag}/`));
      if (!matched) return false;
    }
    if (rules.scope === 'exclude_tag' && rules.tag) {
      const excluded = m.tags.some((t) => t === rules.tag || t.startsWith(`${rules.tag}/`));
      if (excluded) return false;
    }
    return true;
  });

  // Prioritize "On This Day" (去年今日), then deterministic daily seed order
  const todayMonthDay = today.slice(5);
  const todayYear = today.slice(0, 4);
  filtered.sort((a, b) => {
    const aDate = formatLocalDate(a.createdAt, tzOffsetMinutes);
    const bDate = formatLocalDate(b.createdAt, tzOffsetMinutes);
    const aOtd = aDate.slice(5) === todayMonthDay && aDate.slice(0, 4) !== todayYear ? 1 : 0;
    const bOtd = bDate.slice(5) === todayMonthDay && bDate.slice(0, 4) !== todayYear ? 1 : 0;
    if (aOtd !== bOtd) return bOtd - aOtd;
    return fnv1a(`${today}:${a.id}`) - fnv1a(`${today}:${b.id}`);
  });

  const items = filtered.slice(0, rules.count);
  const stored = getSettingJson<StoredProgress | null>(dbCtx, PROGRESS_KEY, null);
  const isSameDay = stored && stored.date === today;
  const currentIndex =
    isSameDay && items.length > 0 ? Math.min(stored.currentIndex, items.length - 1) : 0;
  const completed = Boolean(isSameDay && stored.completed && items.length > 0);

  return {
    date: today,
    rules,
    items,
    currentIndex,
    completed,
  };
}

/**
 * Compute the next Random Walk memo using local graph associations (bidirectional links,
 * exact tags, root tag branches) with periodic cross-domain "surprise leaps".
 */
export function getNextRandomWalkStep(
  dbCtx: DatabaseContext,
  params: {
    currentMemoId?: string;
    visitedMemoIds: string[];
    stepCount: number;
    tzOffsetMinutes?: number;
  },
): RandomWalkStepDto | null {
  const tzOffset = params.tzOffsetMinutes ?? 0;
  const activeRows = dbCtx.db.select().from(memos).where(isNull(memos.deletedAt)).all();
  if (activeRows.length === 0) return null;

  const allMemos = hydrateMemos(dbCtx, activeRows);

  // First step: pick a random memo
  if (!params.currentMemoId) {
    const start = allMemos[Math.floor(Math.random() * allMemos.length)];
    return {
      memo: start,
      reason: '起点 · 从这条记录开启随机漫步',
      isLeap: false,
    };
  }

  const current = allMemos.find((m) => m.id === params.currentMemoId);
  if (!current) {
    const fallback = allMemos[Math.floor(Math.random() * allMemos.length)];
    return {
      memo: fallback,
      reason: '新起点 · 随心开启随机漫步',
      isLeap: false,
    };
  }

  const visited = new Set([...params.visitedMemoIds, current.id]);
  let candidates = allMemos.filter((m) => !visited.has(m.id));
  if (candidates.length === 0) {
    candidates = allMemos.filter((m) => m.id !== current.id);
    if (candidates.length === 0) {
      return {
        memo: current,
        reason: '当前只有这一条笔记，继续记录更多想法吧',
        isLeap: false,
      };
    }
  }

  const linkedIds = new Set([
    ...current.outgoingLinks.map((l) => l.memoId),
    ...current.incomingLinks.map((l) => l.memoId),
  ]);
  const currTags = current.tags;
  const currRoots = currTags.map((t) => t.split('/')[0]);
  const currDate = formatLocalDate(current.createdAt, tzOffset);

  const related: RandomWalkStepDto[] = [];
  const distant: RandomWalkStepDto[] = [];

  for (const cand of candidates) {
    const candTags = cand.tags;
    const candRoots = candTags.map((t) => t.split('/')[0]);
    const sharedExact = currTags.find((t) => candTags.includes(t));
    const sharedRoot = currRoots.find((r) => candRoots.includes(r));

    if (linkedIds.has(cand.id)) {
      related.push({
        memo: cand,
        reason: '沿着双向批注 / 引用小径来到这里',
        isLeap: false,
      });
    } else if (sharedExact) {
      related.push({
        memo: cand,
        reason: `沿着共同标签 #${sharedExact} 游走到这里`,
        isLeap: false,
      });
    } else if (sharedRoot) {
      related.push({
        memo: cand,
        reason: `沿着主题 #${sharedRoot} 的支流来到这里`,
        isLeap: false,
      });
    } else {
      const candDate = formatLocalDate(cand.createdAt, tzOffset);
      const span = daysBetweenDates(currDate, candDate);
      distant.push({
        memo: cand,
        reason:
          span > 0
            ? `灵感大跨越 · 跨越 ${span} 天遇见不同领域`
            : '灵感大跨越 · 跨标签遇见一条意外记录',
        isLeap: true,
        bridgeFromTag: currTags[0] ?? '无标签',
        bridgeToTag: candTags[0] ?? '无标签',
      });
    }
  }

  // Trigger a cross-domain leap every 3rd step or ~30% of the time when distant candidates exist
  const shouldLeap =
    distant.length > 0 &&
    (related.length === 0 || (params.stepCount > 0 && params.stepCount % 3 === 2) || Math.random() < 0.3);

  const bucket = shouldLeap ? distant : related;
  return bucket[Math.floor(Math.random() * bucket.length)];
}

export function buildRandomWalkPostcard(
  dbCtx: DatabaseContext,
  params: {
    memoIds: string[];
    leapStepIndex?: number | null;
    leapFromTag?: string | null;
    leapToTag?: string | null;
    tzOffsetMinutes: number;
  },
): RandomWalkPostcardDto {
  const uniqueRows = dbCtx.db.select().from(memos).where(isNull(memos.deletedAt)).all();
  const byId = new Map(uniqueRows.map((m) => [m.id, m]));

  const walked = params.memoIds.map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => Boolean(m));
  const dates = walked.map((m) => formatLocalDate(m.createdAt, params.tzOffsetMinutes)).sort();
  const spanDays = dates.length >= 2 ? daysBetweenDates(dates[0], dates[dates.length - 1]) : 0;
  const totalChars = walked.reduce((acc, m) => acc + m.content.length, 0);

  const tagPath: string[] = [];
  for (const m of walked) {
    const firstTag = extractTags(m.content)[0];
    if (firstTag && tagPath[tagPath.length - 1] !== firstTag) {
      tagPath.push(firstTag);
    }
  }

  return {
    date: formatLocalDate(Date.now(), params.tzOffsetMinutes),
    memoCount: walked.length,
    spanDays,
    totalChars,
    leapStepIndex: params.leapStepIndex ?? null,
    leapFromTag: params.leapFromTag ?? null,
    leapToTag: params.leapToTag ?? null,
    tagPath,
  };
}
