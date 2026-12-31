import type {
  AttachmentDto,
  DailyReviewResponseDto,
  DailyReviewRulesDto,
  HeatmapDayDto,
  MemoDto,
  MemoLinkType,
  RandomWalkPostcardDto,
  RandomWalkStepDto,
  StatsOverviewDto,
  TagDto,
  TagTreeNode,
  UserDto,
} from '@lemon/shared';
import * as SecureStore from 'expo-secure-store';
import { getLocalTzOffsetMinutes } from './format';

const KEY_SERVER_URL = 'lemon_server_url';
const KEY_ACCESS_TOKEN = 'lemon_access_token';
const KEY_REFRESH_TOKEN = 'lemon_refresh_token';
const KEY_THEME = 'lemon_theme';

export interface StoredSession {
  serverUrl: string;
  accessToken: string;
  refreshToken: string;
}

let sessionCache: StoredSession | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  const [serverUrl, accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(KEY_SERVER_URL),
    SecureStore.getItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.getItemAsync(KEY_REFRESH_TOKEN),
  ]);
  if (!serverUrl || !accessToken || !refreshToken) return null;
  sessionCache = { serverUrl, accessToken, refreshToken };
  return sessionCache;
}

export async function loadSavedServerUrl(): Promise<string> {
  return (await SecureStore.getItemAsync(KEY_SERVER_URL)) || '';
}

export async function saveSession(session: StoredSession): Promise<void> {
  sessionCache = session;
  await Promise.all([
    SecureStore.setItemAsync(KEY_SERVER_URL, session.serverUrl),
    SecureStore.setItemAsync(KEY_ACCESS_TOKEN, session.accessToken),
    SecureStore.setItemAsync(KEY_REFRESH_TOKEN, session.refreshToken),
  ]);
}

export async function clearSession(): Promise<void> {
  sessionCache = null;
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
  ]);
}

export async function loadStoredTheme(): Promise<'light' | 'dark'> {
  const v = await SecureStore.getItemAsync(KEY_THEME);
  return v === 'dark' ? 'dark' : 'light';
}

export async function saveStoredTheme(mode: 'light' | 'dark'): Promise<void> {
  await SecureStore.setItemAsync(KEY_THEME, mode);
}

export function getActiveSession(): StoredSession | null {
  return sessionCache;
}

export function buildImageSource(attachmentUrl: string): {
  uri: string;
  headers?: Record<string, string>;
} {
  const s = sessionCache;
  if (!s) return { uri: attachmentUrl };
  return {
    uri: `${s.serverUrl}${attachmentUrl}`,
    headers: { Authorization: `Bearer ${s.accessToken}` },
  };
}

export async function testServerHealth(serverUrl: string): Promise<{
  status: string;
  ftsTrigram: boolean;
}> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/v1/health`);
  if (!res.ok) throw new Error(`服务器响应异常 (HTTP ${res.status})`);
  return (await res.json()) as { status: string; ftsTrigram: boolean };
}

async function refreshTokens(): Promise<boolean> {
  if (!sessionCache) return false;
  if (!refreshInFlight) {
    const current = sessionCache;
    refreshInFlight = fetch(`${current.serverUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken, mode: 'token' }),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json()) as { accessToken: string; refreshToken: string };
        await saveSession({
          serverUrl: current.serverUrl,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        });
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function apiRequest<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
  const s = sessionCache;
  if (!s) throw new Error('未登录');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${s.accessToken}`,
  };
  if (init.headers) {
    Object.assign(headers, init.headers);
  }
  if (init.body && !(init.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${s.serverUrl}/api/v1${path}`, {
    ...init,
    headers,
  });

  if (res.status === 401 && retryOn401) {
    const ok = await refreshTokens();
    if (ok) return apiRequest<T>(path, init, false);
    await clearSession();
    throw new Error('登录已过期，请重新登录');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `请求失败 (${res.status})`);
  }
  return data as T;
}

export async function loginToServer(
  serverUrl: string,
  username: string,
  password: string,
): Promise<{ user: UserDto; session: StoredSession }> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      password,
      mode: 'token',
      deviceName: 'Lemon Android',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || '登录失败');
  }
  const typed = data as { user: UserDto; accessToken: string; refreshToken: string };
  const session: StoredSession = {
    serverUrl: base,
    accessToken: typed.accessToken,
    refreshToken: typed.refreshToken,
  };
  await saveSession(session);
  return { user: typed.user, session };
}

export const mobileApi = {
  me: () => apiRequest<{ user: UserDto }>('/auth/me'),
  logout: async () => {
    const s = sessionCache;
    if (s) {
      await fetch(`${s.serverUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: s.refreshToken }),
      }).catch(() => {});
    }
    await clearSession();
  },
  listMemos: (params: {
    q?: string;
    tag?: string | null;
    date?: string | null;
    trashed?: boolean;
    limit?: number;
  }) => {
    const qs = new URLSearchParams({
      tzOffsetMinutes: String(getLocalTzOffsetMinutes()),
      limit: String(params.limit ?? 50),
    });
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.tag) qs.set('tag', params.tag);
    if (params.date) qs.set('date', params.date);
    if (params.trashed) qs.set('trashed', 'true');
    return apiRequest<{ items: MemoDto[]; total: number; hasMore: boolean }>(`/memos?${qs}`);
  },
  createMemo: (input: {
    content: string;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) =>
    apiRequest<{ memo: MemoDto }>('/memos', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateMemo: (id: string, input: { content?: string; isPinned?: boolean }) =>
    apiRequest<{ memo: MemoDto }>(`/memos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteMemo: (id: string, permanent = false) =>
    apiRequest<{ ok: boolean }>(`/memos/${id}${permanent ? '?permanent=true' : ''}`, {
      method: 'DELETE',
    }),
  restoreMemo: (id: string) => apiRequest<{ memo: MemoDto }>(`/memos/${id}/restore`, { method: 'POST' }),
  emptyTrash: () => apiRequest<{ deletedCount: number }>('/memos/trash/empty', { method: 'DELETE' }),
  uploadImage: (uri: string, mimeType: string, filename: string) => {
    const form = new FormData();
    form.append('file', {
      uri,
      type: mimeType,
      name: filename,
    } as unknown as Blob);
    return apiRequest<{ attachment: AttachmentDto }>('/attachments', {
      method: 'POST',
      body: form,
    });
  },
  listTags: () => apiRequest<{ tags: TagDto[]; tree: TagTreeNode[] }>('/tags'),
  overview: () =>
    apiRequest<StatsOverviewDto>(`/stats/overview?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`),
  heatmap: (days = 84) =>
    apiRequest<{ days: HeatmapDayDto[] }>(
      `/stats/heatmap?days=${days}&tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
    ),
  getDailyReview: () =>
    apiRequest<DailyReviewResponseDto>(
      `/review/daily?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
    ),
  saveDailyRules: (rules: DailyReviewRulesDto) =>
    apiRequest<{ rules: DailyReviewRulesDto }>('/review/daily/rules', {
      method: 'PUT',
      body: JSON.stringify(rules),
    }),
  saveDailyProgress: (date: string, currentIndex: number, completed: boolean) =>
    apiRequest('/review/daily/progress', {
      method: 'PUT',
      body: JSON.stringify({ date, currentIndex, completed }),
    }),
  nextWalk: (input: { currentMemoId?: string; visitedMemoIds: string[]; stepCount: number }) =>
    apiRequest<{ step: RandomWalkStepDto | null }>(
      `/review/walk/next?tzOffsetMinutes=${getLocalTzOffsetMinutes()}`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
  walkPostcard: (input: {
    memoIds: string[];
    leapStepIndex?: number | null;
    leapFromTag?: string | null;
    leapToTag?: string | null;
  }) =>
    apiRequest<{ postcard: RandomWalkPostcardDto }>('/review/walk/postcard', {
      method: 'POST',
      body: JSON.stringify({ ...input, tzOffsetMinutes: getLocalTzOffsetMinutes() }),
    }),
};
