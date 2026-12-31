import {
  buildMemoSnippet,
  buildTagTree,
  extractTags,
  type AttachmentDto,
  type DailyReviewResponseDto,
  type DailyReviewRulesDto,
  type HeatmapDayDto,
  type LinkedMemoSummaryDto,
  type MemoDto,
  type MemoLinkType,
  type RandomWalkPostcardDto,
  type RandomWalkStepDto,
  type StatsOverviewDto,
  type TagDto,
  type TagTreeNode,
  type UserDto,
} from '@lemon/shared';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  FIREBASE_DATABASE_ID,
  MOBILE_AUTH_BRIDGE_URL,
  MOBILE_AUTH_REDIRECT_URI,
  auth,
  db,
} from './firebase';

const KEY_THEME = 'lemon_theme';

export interface StoredSession {
  serverUrl: string;
}

export function toUserDto(u: User): UserDto {
  const created = u.metadata?.creationTime ? Date.parse(u.metadata.creationTime) : Date.now();
  return {
    id: u.uid,
    username: u.email || u.uid,
    displayName: u.displayName || u.email?.split('@')[0] || 'Lemon',
    createdAt: Number.isFinite(created) ? created : Date.now(),
  };
}

export function subscribeAuth(cb: (user: UserDto | null) => void): () => void {
  return onAuthStateChanged(auth, (fbUser) => {
    cb(fbUser ? toUserDto(fbUser) : null);
  });
}

export function getActiveSession(): StoredSession | null {
  if (!auth.currentUser) return null;
  return { serverUrl: `Firestore · ${FIREBASE_DATABASE_ID}` };
}

export async function loadStoredTheme(): Promise<'light' | 'dark'> {
  const v = await SecureStore.getItemAsync(KEY_THEME);
  return v === 'dark' ? 'dark' : 'light';
}

export async function saveStoredTheme(mode: 'light' | 'dark'): Promise<void> {
  await SecureStore.setItemAsync(KEY_THEME, mode);
}

export function buildImageSource(attachmentUrl: string): { uri: string } {
  return { uri: attachmentUrl };
}

function parseIdTokenFromRedirect(url: string): string | null {
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  const raw =
    hashIdx >= 0
      ? url.slice(hashIdx + 1)
      : queryIdx >= 0
        ? url.slice(queryIdx + 1)
        : '';
  const params = new URLSearchParams(raw);
  return params.get('id_token');
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return '邮箱或密码错误（首次使用请先切换「注册新账号」）';
    case 'auth/invalid-email':
      return '邮箱格式不正确';
    case 'auth/email-already-in-use':
      return '该邮箱已注册，请直接切换到「邮箱登录」';
    case 'auth/weak-password':
      return '密码至少需要 6 位字符';
    case 'auth/too-many-requests':
      return '尝试过于频繁，请稍后再试';
    case 'auth/operation-not-allowed':
      return '尚未在 Firebase Console 启用 Email/Password 登录方式，请先启用后重试';
    case 'auth/network-request-failed':
      return '网络连接失败，请检查网络或代理设置';
    default:
      return err instanceof Error ? err.message : '登录失败，请重试';
  }
}

export async function signInWithEmailNative(
  email: string,
  password: string,
): Promise<{ user: UserDto }> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return { user: toUserDto(cred.user) };
}

export async function registerWithEmailNative(
  email: string,
  password: string,
): Promise<{ user: UserDto }> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return { user: toUserDto(cred.user) };
}

export async function signInWithGoogleNative(): Promise<{ user: UserDto }> {
  const res = await WebBrowser.openAuthSessionAsync(
    MOBILE_AUTH_BRIDGE_URL,
    MOBILE_AUTH_REDIRECT_URI,
  );
  if (res.type !== 'success' || !res.url) {
    throw new Error('已取消 Google 登录');
  }
  const idToken = parseIdTokenFromRedirect(res.url);
  if (!idToken) {
    throw new Error('未收到 Google 授权凭证，请重试');
  }
  const cred = GoogleAuthProvider.credential(idToken);
  const signedIn = await signInWithCredential(auth, cred);
  return { user: toUserDto(signedIn.user) };
}

function requireUid(): string {
  const u = auth.currentUser;
  if (!u) throw new Error('请先登录 Google 账号');
  return u.uid;
}

function generateId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
}

interface StoredMemoLink {
  targetMemoId: string;
  linkType: MemoLinkType;
}

interface StoredMemoDoc {
  ownerId: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  attachmentIds: string[];
  links: StoredMemoLink[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

interface StoredAttachmentDoc {
  ownerId: string;
  originalName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  createdAt: number;
}

interface StoredDailyReviewProgress {
  date: string;
  memoIds: string[];
  currentIndex: number;
  completed: boolean;
}

interface StoredUserSettingsDoc {
  ownerId: string;
  pinnedTags: string[];
  dailyReviewRules: DailyReviewRulesDto;
  dailyReviewProgress: StoredDailyReviewProgress | null;
  updatedAt: number;
}

const DEFAULT_DAILY_RULES: DailyReviewRulesDto = {
  scope: 'all',
  tag: null,
  rangeDays: null,
  count: 5,
};

function formatDateKey(epochMs: number): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function fetchUserMemosRaw(uid: string): Promise<Array<{ id: string; data: StoredMemoDoc }>> {
  const snap = await getDocs(query(collection(db, 'memos'), where('ownerId', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, data: d.data() as StoredMemoDoc }));
}

async function fetchUserAttachmentsMap(uid: string): Promise<Map<string, AttachmentDto>> {
  const snap = await getDocs(query(collection(db, 'attachments'), where('ownerId', '==', uid)));
  const map = new Map<string, AttachmentDto>();
  for (const d of snap.docs) {
    const data = d.data() as StoredAttachmentDoc;
    map.set(d.id, {
      id: d.id,
      memoId: null,
      filename: data.originalName,
      mimeType: data.mimeType,
      size: data.size,
      width: null,
      height: null,
      url: data.dataUrl,
      createdAt: data.createdAt,
    });
  }
  return map;
}

async function getOrInitSettings(uid: string): Promise<StoredUserSettingsDoc> {
  const ref = doc(db, 'user_settings', uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return snap.data() as StoredUserSettingsDoc;
  }
  return {
    ownerId: uid,
    pinnedTags: [],
    dailyReviewRules: { ...DEFAULT_DAILY_RULES },
    dailyReviewProgress: null,
    updatedAt: Date.now(),
  };
}

async function saveSettings(uid: string, settings: StoredUserSettingsDoc): Promise<void> {
  const ref = doc(db, 'user_settings', uid);
  await setDoc(ref, {
    ownerId: uid,
    pinnedTags: settings.pinnedTags.slice(0, 100),
    dailyReviewRules: {
      scope: settings.dailyReviewRules.scope,
      tag: settings.dailyReviewRules.tag ? settings.dailyReviewRules.tag.slice(0, 100) : null,
      rangeDays: settings.dailyReviewRules.rangeDays,
      count: Math.min(50, Math.max(1, settings.dailyReviewRules.count)),
    },
    dailyReviewProgress: settings.dailyReviewProgress,
    updatedAt: Date.now(),
  });
}

function hydrateMemos(
  rawList: Array<{ id: string; data: StoredMemoDoc }>,
  attMap: Map<string, AttachmentDto>,
): MemoDto[] {
  const byId = new Map(rawList.map((r) => [r.id, r.data]));
  const incomingMap = new Map<string, LinkedMemoSummaryDto[]>();

  for (const item of rawList) {
    if (item.data.deletedAt !== null) continue;
    for (const link of item.data.links || []) {
      const target = byId.get(link.targetMemoId);
      if (!target || target.deletedAt !== null) continue;
      const arr = incomingMap.get(link.targetMemoId) ?? [];
      arr.push({
        id: `${item.id}->${link.targetMemoId}`,
        linkType: link.linkType,
        memoId: item.id,
        snippet: buildMemoSnippet(item.data.content),
        createdAt: item.data.createdAt,
      });
      incomingMap.set(link.targetMemoId, arr);
    }
  }

  return rawList.map(({ id, data }) => {
    const attachments: AttachmentDto[] = (data.attachmentIds || [])
      .map((attId): AttachmentDto | null => {
        const a = attMap.get(attId);
        return a ? { ...a, memoId: id } : null;
      })
      .filter((a): a is AttachmentDto => a !== null);

    const outgoingLinks: LinkedMemoSummaryDto[] = (data.links || [])
      .map((link): LinkedMemoSummaryDto | null => {
        const target = byId.get(link.targetMemoId);
        if (!target || target.deletedAt !== null) return null;
        return {
          id: `${id}->${link.targetMemoId}`,
          linkType: link.linkType,
          memoId: link.targetMemoId,
          snippet: buildMemoSnippet(target.content),
          createdAt: target.createdAt,
        };
      })
      .filter((l): l is LinkedMemoSummaryDto => l !== null);

    return {
      id,
      content: data.content,
      isPinned: Boolean(data.isPinned),
      tags: data.tags || [],
      attachments,
      outgoingLinks,
      incomingLinks: incomingMap.get(id) ?? [],
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
      deletedAt: data.deletedAt ?? null,
    };
  });
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = hashSeed(seedStr) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const mobileApi = {
  logout: async () => {
    await signOut(auth);
  },

  listMemos: async (params: {
    q?: string;
    tag?: string | null;
    date?: string | null;
    trashed?: boolean;
    limit?: number;
  }) => {
    const uid = requireUid();
    const [rawList, attMap] = await Promise.all([
      fetchUserMemosRaw(uid),
      fetchUserAttachmentsMap(uid),
    ]);
    let filtered = hydrateMemos(rawList, attMap).filter((m) =>
      params.trashed ? m.deletedAt !== null : m.deletedAt === null,
    );

    if (params.tag) {
      const target = params.tag;
      filtered = filtered.filter((m) =>
        m.tags.some((t) => t === target || t.startsWith(`${target}/`)),
      );
    }
    if (params.date) {
      filtered = filtered.filter((m) => formatDateKey(m.createdAt) === params.date);
    }
    if (params.q?.trim()) {
      const terms = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      filtered = filtered.filter((m) => {
        const hay = `${m.content} ${m.tags.join(' ')}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
    }

    filtered.sort((a, b) => {
      if (!params.trashed && a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      return b.createdAt - a.createdAt;
    });

    const limit = params.limit ?? 50;
    const page = filtered.slice(0, limit);
    return { items: page, total: filtered.length, hasMore: page.length < filtered.length };
  },

  createMemo: async (input: {
    content: string;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) => {
    const uid = requireUid();
    const content = input.content.trim().slice(0, 20000);
    const id = generateId();
    const now = Date.now();
    const attachmentIds = (input.attachmentIds ?? []).slice(0, 9);
    const payload: StoredMemoDoc = {
      ownerId: uid,
      content,
      tags: extractTags(content).slice(0, 50),
      isPinned: false,
      attachmentIds,
      links: (input.links ?? []).slice(0, 30),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await setDoc(doc(db, 'memos', id), payload);
    const attMap = attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
    const [memo] = hydrateMemos([{ id, data: payload }], attMap);
    return { memo };
  },

  updateMemo: async (
    id: string,
    input: { content?: string; isPinned?: boolean; attachmentIds?: string[] },
  ) => {
    const uid = requireUid();
    const ref = doc(db, 'memos', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('笔记不存在');
    const existing = snap.data() as StoredMemoDoc;
    const nextContent =
      input.content !== undefined ? input.content.trim().slice(0, 20000) : existing.content;
    const nextAttachmentIds =
      input.attachmentIds !== undefined
        ? input.attachmentIds.slice(0, 9)
        : existing.attachmentIds;
    const nextDoc: StoredMemoDoc = {
      ...existing,
      content: nextContent,
      tags: input.content !== undefined ? extractTags(nextContent).slice(0, 50) : existing.tags,
      isPinned: input.isPinned !== undefined ? Boolean(input.isPinned) : existing.isPinned,
      attachmentIds: nextAttachmentIds,
      updatedAt: Date.now(),
    };
    await updateDoc(ref, { ...nextDoc });
    const attMap = nextDoc.attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
    const [memo] = hydrateMemos([{ id, data: nextDoc }], attMap);
    return { memo };
  },

  deleteMemo: async (id: string, permanent = false) => {
    requireUid();
    const ref = doc(db, 'memos', id);
    if (permanent) {
      await deleteDoc(ref);
      return { ok: true };
    }
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ok: true };
    const existing = snap.data() as StoredMemoDoc;
    await updateDoc(ref, {
      ...existing,
      isPinned: false,
      deletedAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { ok: true };
  },

  restoreMemo: async (id: string) => {
    const uid = requireUid();
    const ref = doc(db, 'memos', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('笔记不存在');
    const existing = snap.data() as StoredMemoDoc;
    const nextDoc: StoredMemoDoc = {
      ...existing,
      deletedAt: null,
      updatedAt: Date.now(),
    };
    await updateDoc(ref, { ...nextDoc });
    const attMap = nextDoc.attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
    const [memo] = hydrateMemos([{ id, data: nextDoc }], attMap);
    return { memo };
  },

  emptyTrash: async () => {
    const uid = requireUid();
    const rawList = await fetchUserMemosRaw(uid);
    const trashed = rawList.filter((r) => r.data.deletedAt !== null);
    if (trashed.length === 0) return { deletedCount: 0 };
    const batch = writeBatch(db);
    for (const item of trashed) {
      batch.delete(doc(db, 'memos', item.id));
    }
    await batch.commit();
    return { deletedCount: trashed.length };
  },

  uploadImage: async (base64Data: string, mimeType: string, filename: string) => {
    const uid = requireUid();
    const safeMime = /^image\/[a-zA-Z0-9.+_-]+$/.test(mimeType) ? mimeType : 'image/jpeg';
    const cleanBase64 = base64Data.replace(/\s+/g, '');
    const dataUrl = `data:${safeMime};base64,${cleanBase64}`;
    if (dataUrl.length > 890000) {
      throw new Error('图片体积过大，请选择更小的图片或在相机设置中降低分辨率');
    }
    const approxBytes = Math.min(750000, Math.max(1, Math.round((cleanBase64.length * 3) / 4)));
    const id = generateId();
    const now = Date.now();
    const originalName = (filename || 'photo.jpg').slice(0, 255);
    const payload: StoredAttachmentDoc = {
      ownerId: uid,
      originalName,
      mimeType: safeMime,
      size: approxBytes,
      dataUrl,
      createdAt: now,
    };
    await setDoc(doc(db, 'attachments', id), payload);
    return {
      attachment: {
        id,
        memoId: null,
        filename: originalName,
        mimeType: safeMime,
        size: approxBytes,
        width: null,
        height: null,
        url: dataUrl,
        createdAt: now,
      },
    };
  },

  listTags: async (): Promise<{ tags: TagDto[]; tree: TagTreeNode[] }> => {
    const uid = requireUid();
    const [rawList, settings] = await Promise.all([
      fetchUserMemosRaw(uid),
      getOrInitSettings(uid),
    ]);
    const pinnedSet = new Set(settings.pinnedTags);
    const counts = new Map<string, { count: number; firstAt: number }>();

    for (const item of rawList) {
      if (item.data.deletedAt !== null) continue;
      for (const tag of item.data.tags || []) {
        const entry = counts.get(tag);
        if (!entry) counts.set(tag, { count: 1, firstAt: item.data.createdAt });
        else {
          entry.count += 1;
          entry.firstAt = Math.min(entry.firstAt, item.data.createdAt);
        }
      }
    }

    const tags: TagDto[] = [...counts.entries()]
      .map(([name, info]) => ({
        id: name,
        name,
        isPinned: pinnedSet.has(name),
        memoCount: info.count,
        createdAt: info.firstAt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));

    return { tags, tree: buildTagTree(tags) };
  },

  overview: async (): Promise<StatsOverviewDto> => {
    const uid = requireUid();
    const rawList = await fetchUserMemosRaw(uid);
    const active = rawList.filter((r) => r.data.deletedAt === null);
    const tagSet = new Set<string>();
    const daySet = new Set<string>();
    let totalChars = 0;
    let firstMemoAt: number | null = null;
    for (const item of active) {
      totalChars += item.data.content.length;
      daySet.add(formatDateKey(item.data.createdAt));
      for (const t of item.data.tags || []) tagSet.add(t);
      if (firstMemoAt === null || item.data.createdAt < firstMemoAt) {
        firstMemoAt = item.data.createdAt;
      }
    }
    return {
      totalMemos: active.length,
      totalTags: tagSet.size,
      activeDays: daySet.size,
      totalChars,
      firstMemoAt,
    };
  },

  heatmap: async (days = 84): Promise<{ days: HeatmapDayDto[] }> => {
    const uid = requireUid();
    const rawList = await fetchUserMemosRaw(uid);
    const counts = new Map<string, number>();
    for (const item of rawList) {
      if (item.data.deletedAt !== null) continue;
      const key = formatDateKey(item.data.createdAt);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    const result: HeatmapDayDto[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = formatDateKey(d.getTime());
      result.push({ date: key, count: counts.get(key) ?? 0 });
    }
    return { days: result };
  },

  getDailyReview: async (): Promise<DailyReviewResponseDto> => {
    const uid = requireUid();
    const [rawList, attMap, settings] = await Promise.all([
      fetchUserMemosRaw(uid),
      fetchUserAttachmentsMap(uid),
      getOrInitSettings(uid),
    ]);
    const today = formatDateKey(Date.now());
    const rules = settings.dailyReviewRules ?? DEFAULT_DAILY_RULES;
    const activeMemos = hydrateMemos(rawList, attMap).filter((m) => m.deletedAt === null);
    const activeById = new Map(activeMemos.map((m) => [m.id, m]));

    if (settings.dailyReviewProgress && settings.dailyReviewProgress.date === today) {
      const savedItems = settings.dailyReviewProgress.memoIds
        .map((id) => activeById.get(id))
        .filter((m): m is MemoDto => Boolean(m));
      if (savedItems.length > 0 || activeMemos.length === 0) {
        return {
          date: today,
          rules,
          items: savedItems,
          currentIndex: Math.min(
            settings.dailyReviewProgress.currentIndex,
            Math.max(0, savedItems.length - 1),
          ),
          completed: settings.dailyReviewProgress.completed,
        };
      }
    }

    let pool = activeMemos;
    if (rules.rangeDays && rules.rangeDays > 0) {
      const cutoff = Date.now() - rules.rangeDays * 86400000;
      pool = pool.filter((m) => m.createdAt >= cutoff);
    }
    if (rules.scope === 'include_tag' && rules.tag) {
      pool = pool.filter((m) =>
        m.tags.some((t) => t === rules.tag || t.startsWith(`${rules.tag}/`)),
      );
    } else if (rules.scope === 'exclude_tag' && rules.tag) {
      pool = pool.filter(
        (m) => !m.tags.some((t) => t === rules.tag || t.startsWith(`${rules.tag}/`)),
      );
    } else if (rules.scope === 'untagged') {
      pool = pool.filter((m) => m.tags.length === 0);
    }

    const picked = seededShuffle(pool, `${uid}:${today}`).slice(0, rules.count);
    if (picked.length > 0) {
      settings.dailyReviewProgress = {
        date: today,
        memoIds: picked.map((m) => m.id),
        currentIndex: 0,
        completed: false,
      };
      await saveSettings(uid, settings);
    }

    return { date: today, rules, items: picked, currentIndex: 0, completed: false };
  },

  saveDailyRules: async (rules: DailyReviewRulesDto) => {
    const uid = requireUid();
    const settings = await getOrInitSettings(uid);
    settings.dailyReviewRules = rules;
    settings.dailyReviewProgress = null;
    await saveSettings(uid, settings);
    return { rules };
  },

  saveDailyProgress: async (date: string, currentIndex: number, completed: boolean) => {
    const uid = requireUid();
    const settings = await getOrInitSettings(uid);
    const memoIds =
      settings.dailyReviewProgress?.date === date ? settings.dailyReviewProgress.memoIds : [];
    settings.dailyReviewProgress = { date, memoIds, currentIndex, completed };
    await saveSettings(uid, settings);
    return { progress: { date, currentIndex, completed } };
  },

  nextWalk: async (input: {
    currentMemoId?: string;
    visitedMemoIds: string[];
    stepCount: number;
  }): Promise<{ step: RandomWalkStepDto | null }> => {
    const uid = requireUid();
    const [rawList, attMap] = await Promise.all([
      fetchUserMemosRaw(uid),
      fetchUserAttachmentsMap(uid),
    ]);
    const active = hydrateMemos(rawList, attMap).filter((m) => m.deletedAt === null);
    if (active.length === 0) return { step: null };

    const visited = new Set(input.visitedMemoIds);
    const remaining = active.filter((m) => !visited.has(m.id));
    if (remaining.length === 0) return { step: null };

    const current = input.currentMemoId
      ? active.find((m) => m.id === input.currentMemoId)
      : undefined;

    if (!current) {
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      return { step: { memo: pick, reason: '从这条记录开启随机漫步', isLeap: false } };
    }

    const shouldLeap = input.stepCount > 0 && input.stepCount % 3 === 0;
    const currentTags = new Set(current.tags);
    const linkedIds = new Set([
      ...current.outgoingLinks.map((l) => l.memoId),
      ...current.incomingLinks.map((l) => l.memoId),
    ]);

    if (!shouldLeap) {
      const directLinked = remaining.find((m) => linkedIds.has(m.id));
      if (directLinked) {
        return { step: { memo: directLinked, reason: '通过双向引用关联发现', isLeap: false } };
      }
      const sameTag = remaining.find((m) => m.tags.some((t) => currentTags.has(t)));
      if (sameTag) {
        const sharedTag = sameTag.tags.find((t) => currentTags.has(t)) || '';
        return { step: { memo: sameTag, reason: `同标签 #${sharedTag} 延伸`, isLeap: false } };
      }
    }

    const distant = remaining.filter((m) => !m.tags.some((t) => currentTags.has(t)));
    const pool = distant.length > 0 ? distant : remaining;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return {
      step: {
        memo: pick,
        reason: '灵感大跨越 · 碰撞不同主题的思考',
        isLeap: true,
        bridgeFromTag: current.tags[0] ?? null,
        bridgeToTag: pick.tags[0] ?? null,
      },
    };
  },

  walkPostcard: async (input: {
    memoIds: string[];
    leapStepIndex?: number | null;
    leapFromTag?: string | null;
    leapToTag?: string | null;
  }): Promise<{ postcard: RandomWalkPostcardDto }> => {
    const uid = requireUid();
    const rawList = await fetchUserMemosRaw(uid);
    const byId = new Map(rawList.map((r) => [r.id, r.data]));
    const memos = input.memoIds
      .map((id) => byId.get(id))
      .filter((m): m is StoredMemoDoc => Boolean(m));

    let minAt = Infinity;
    let maxAt = -Infinity;
    let totalChars = 0;
    const tagPath: string[] = [];

    for (const m of memos) {
      minAt = Math.min(minAt, m.createdAt);
      maxAt = Math.max(maxAt, m.createdAt);
      totalChars += m.content.length;
      if (m.tags[0] && tagPath[tagPath.length - 1] !== m.tags[0]) {
        tagPath.push(m.tags[0]);
      }
    }

    const spanDays =
      memos.length >= 2 && Number.isFinite(minAt) && Number.isFinite(maxAt)
        ? Math.max(1, Math.round((maxAt - minAt) / 86400000))
        : 0;

    return {
      postcard: {
        date: formatDateKey(Date.now()),
        memoCount: memos.length,
        spanDays,
        totalChars,
        leapStepIndex: input.leapStepIndex ?? null,
        leapFromTag: input.leapFromTag ?? null,
        leapToTag: input.leapToTag ?? null,
        tagPath,
      },
    };
  },
};
