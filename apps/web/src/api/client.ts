import type {
  AttachmentDto,
  DailyReviewResponseDto,
  DailyReviewRulesDto,
  HeatmapDayDto,
  MemoDto,
  MemoLinkType,
  MonthlyStatsDto,
  RandomWalkPostcardDto,
  RandomWalkStepDto,
  StatsOverviewDto,
  TagDto,
  TagTreeNode,
  UserDto,
} from '@lemon/shared';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'cookie' }),
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

async function request<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && !path.startsWith('/auth/')) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return request<T>(path, init, false);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as { message?: string }).message || '请求失败');
  }
  return data as T;
}

export function getLocalTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

export const authApi = {
  session: async (): Promise<{ user: UserDto | null }> => {
    const res = await request<{
      authenticated: boolean;
      user: UserDto | null;
      canRefresh?: boolean;
    }>('/auth/session', {}, false);
    if (!res.user && res.canRefresh) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        const next = await request<{ authenticated: boolean; user: UserDto | null }>(
          '/auth/session',
          {},
          false,
        );
        return { user: next.user };
      }
    }
    return { user: res.user };
  },
  me: () => request<{ user: UserDto }>('/auth/me', {}, true),
  login: (username: string, password: string) =>
    request<{ user: UserDto }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password, mode: 'cookie', deviceName: 'Lemon Web' }),
      },
      false,
    ),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST', body: '{}' }, false),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};

export interface MemoFilterParams {
  q?: string;
  tag?: string | null;
  date?: string | null;
  hasImages?: boolean;
  hasLinks?: boolean;
  pinnedOnly?: boolean;
  untaggedOnly?: boolean;
  onThisDay?: boolean;
  trashed?: boolean;
  sort?: 'desc' | 'asc';
  limit?: number;
  offset?: number;
}

export const memosApi = {
  list: (params: MemoFilterParams = {}) => {
    const qs = new URLSearchParams();
    qs.set('tzOffsetMinutes', String(getLocalTzOffsetMinutes()));
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.tag) qs.set('tag', params.tag);
    if (params.date) qs.set('date', params.date);
    if (params.hasImages) qs.set('hasImages', 'true');
    if (params.hasLinks) qs.set('hasLinks', 'true');
    if (params.pinnedOnly) qs.set('pinnedOnly', 'true');
    if (params.untaggedOnly) qs.set('untaggedOnly', 'true');
    if (params.onThisDay) qs.set('onThisDay', 'true');
    if (params.trashed) qs.set('trashed', 'true');
    if (params.sort) qs.set('sort', params.sort);
    qs.set('limit', String(params.limit ?? 50));
    qs.set('offset', String(params.offset ?? 0));
    return request<{ items: MemoDto[]; total: number; hasMore: boolean }>(`/memos?${qs.toString()}`);
  },
  create: (input: {
    content: string;
    isPinned?: boolean;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) =>
    request<{ memo: MemoDto }>('/memos', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  update: (
    id: string,
    input: {
      content?: string;
      isPinned?: boolean;
      attachmentIds?: string[];
      links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
    },
  ) =>
    request<{ memo: MemoDto }>(`/memos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  remove: (id: string, permanent = false) =>
    request<{ ok: boolean }>(`/memos/${id}${permanent ? '?permanent=true' : ''}`, {
      method: 'DELETE',
    }),
  restore: (id: string) => request<{ memo: MemoDto }>(`/memos/${id}/restore`, { method: 'POST' }),
  emptyTrash: () => request<{ deletedCount: number }>('/memos/trash/empty', { method: 'DELETE' }),
};

export const tagsApi = {
  list: () => request<{ tags: TagDto[]; tree: TagTreeNode[] }>('/tags'),
  update: (id: string, input: { isPinned?: boolean; newName?: string }) =>
    request<{ tag: TagDto | null }>(`/tags/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  remove: (id: string, mode: 'remove_tag_only' | 'trash_memos', includeChildren = false) =>
    request<{ ok: boolean }>(
      `/tags/${id}?mode=${mode}&includeChildren=${includeChildren ? 'true' : 'false'}`,
      { method: 'DELETE' },
    ),
};

export const attachmentsApi = {
  upload: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ attachment: AttachmentDto }>('/attachments', {
      method: 'POST',
      body: form,
    });
  },
  remove: (id: string) => request<{ ok: boolean }>(`/attachments/${id}`, { method: 'DELETE' }),
};

export const statsApi = {
  overview: () =>
    request<StatsOverviewDto>(`/stats/overview?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`),
  heatmap: (days = 84) =>
    request<{ days: HeatmapDayDto[] }>(
      `/stats/heatmap?days=${days}&tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
    ),
  monthly: (month?: string) => {
    const qs = new URLSearchParams({ tzOffsetMinutes: String(getLocalTzOffsetMinutes()) });
    if (month) qs.set('month', month);
    return request<MonthlyStatsDto>(`/stats/monthly?${qs.toString()}`);
  },
};

export const reviewApi = {
  getDaily: () =>
    request<DailyReviewResponseDto>(
      `/review/daily?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
    ),
  saveDailyRules: (rules: DailyReviewRulesDto) =>
    request<{ rules: DailyReviewRulesDto }>('/review/daily/rules', {
      method: 'PUT',
      body: JSON.stringify(rules),
    }),
  saveDailyProgress: (date: string, currentIndex: number, completed: boolean) =>
    request<{ progress: { date: string; currentIndex: number; completed: boolean } }>(
      '/review/daily/progress',
      {
        method: 'PUT',
        body: JSON.stringify({ date, currentIndex, completed }),
      },
    ),
  nextWalk: (input: { currentMemoId?: string; visitedMemoIds: string[]; stepCount: number }) =>
    request<{ step: RandomWalkStepDto | null }>(
      `/review/walk/next?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),
  walkPostcard: (input: {
    memoIds: string[];
    leapStepIndex?: number | null;
    leapFromTag?: string | null;
    leapToTag?: string | null;
  }) =>
    request<{ postcard: RandomWalkPostcardDto }>('/review/walk/postcard', {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        tzOffsetMinutes: getLocalTzOffsetMinutes(),
      }),
    }),
};
