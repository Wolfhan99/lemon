import {
  buildMemoSnippet,
  buildTagTree,
  extractTags,
  normalizeTagName,
  removeTagFromContent,
  renameTagInContent,
  type AttachmentDto,
  type DailyReviewResponseDto,
  type DailyReviewRulesDto,
  type HeatmapDayDto,
  type LinkedMemoSummaryDto,
  type MemoDto,
  type MemoLinkType,
  type MonthlyStatsDto,
  type RandomWalkPostcardDto,
  type RandomWalkStepDto,
  type StatsOverviewDto,
  type TagDto,
  type TagTreeNode,
  type UserDto,
} from '@lemon/shared';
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
  OperationType,
  auth,
  db,
  handleFirestoreError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutGoogle,
  type User,
} from '../firebase';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getLocalTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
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

function requireUid(): string {
  const u = auth.currentUser;
  if (!u) {
    throw new ApiError(401, '请先使用 Google 账号登录');
  }
  return u.uid;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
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

function formatMonthKey(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function fetchUserMemosRaw(uid: string): Promise<Array<{ id: string; data: StoredMemoDoc }>> {
  try {
    const snap = await getDocs(query(collection(db, 'memos'), where('ownerId', '==', uid)));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() as StoredMemoDoc }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memos');
  }
}

async function fetchUserAttachmentsMap(uid: string): Promise<Map<string, AttachmentDto>> {
  try {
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
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attachments');
  }
}

async function getOrInitSettings(uid: string): Promise<StoredUserSettingsDoc> {
  const ref = doc(db, 'user_settings', uid);
  try {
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
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_settings/${uid}`);
  }
}

async function saveSettings(uid: string, settings: StoredUserSettingsDoc): Promise<void> {
  const ref = doc(db, 'user_settings', uid);
  const payload: StoredUserSettingsDoc = {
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
  };
  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_settings/${uid}`);
  }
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
      .map((link) => {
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

async function compressImageFileToDataUrl(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  size: number;
}> {
  if (!file.type.startsWith('image/')) {
    throw new ApiError(400, '仅支持上传图片文件');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取图片'));
      el.src = bitmapUrl;
    });

    const maxSide = 1280;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxSide || height > maxSide) {
      const scale = maxSide / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ApiError(500, '浏览器不支持图片压缩');
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = 'image/jpeg';
    let quality = 0.82;
    let dataUrl = canvas.toDataURL(mimeType, quality);
    while (dataUrl.length > 850000 && quality > 0.35) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL(mimeType, quality);
    }
    if (dataUrl.length > 890000) {
      throw new ApiError(400, '图片体积过大，请选择更小的图片');
    }
    const approxBytes = Math.min(750000, Math.max(1, Math.round((dataUrl.length * 3) / 4)));
    return { dataUrl, mimeType, size: approxBytes };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const authApi = {
  session: async (): Promise<{ user: UserDto | null }> => {
    const u = auth.currentUser;
    return { user: u ? toUserDto(u) : null };
  },
  signInGoogle: async (): Promise<{ user: UserDto | null }> => {
    const u = await signInWithGoogle();
    return { user: u ? toUserDto(u) : null };
  },
  signInEmail: async (email: string, password: string): Promise<{ user: UserDto }> => {
    const u = await signInWithEmail(email, password);
    return { user: toUserDto(u) };
  },
  registerEmail: async (email: string, password: string): Promise<{ user: UserDto }> => {
    const u = await registerWithEmail(email, password);
    return { user: toUserDto(u) };
  },
  logout: async (): Promise<{ ok: boolean }> => {
    await signOutGoogle();
    return { ok: true };
  },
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
  list: async (params: MemoFilterParams = {}) => {
    const uid = requireUid();
    const [rawList, attMap] = await Promise.all([
      fetchUserMemosRaw(uid),
      fetchUserAttachmentsMap(uid),
    ]);
    const allMemos = hydrateMemos(rawList, attMap);
    const today = new Date();
    const todayMd = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const todayYear = today.getFullYear();

    let filtered = allMemos.filter((m) => (params.trashed ? m.deletedAt !== null : m.deletedAt === null));

    if (params.tag) {
      const target = params.tag;
      filtered = filtered.filter((m) =>
        m.tags.some((t) => t === target || t.startsWith(`${target}/`)),
      );
    }
    if (params.date) {
      filtered = filtered.filter((m) => formatDateKey(m.createdAt) === params.date);
    }
    if (params.hasImages) {
      filtered = filtered.filter((m) => m.attachments.length > 0);
    }
    if (params.hasLinks) {
      filtered = filtered.filter(
        (m) => m.outgoingLinks.length > 0 || m.incomingLinks.length > 0,
      );
    }
    if (params.pinnedOnly) {
      filtered = filtered.filter((m) => m.isPinned);
    }
    if (params.untaggedOnly) {
      filtered = filtered.filter((m) => m.tags.length === 0);
    }
    if (params.onThisDay) {
      filtered = filtered.filter((m) => {
        const d = new Date(m.createdAt);
        const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return md === todayMd && d.getFullYear() < todayYear;
      });
    }
    if (params.q?.trim()) {
      const terms = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      filtered = filtered.filter((m) => {
        const hay = `${m.content} ${m.tags.join(' ')}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
    }

    const dir = params.sort === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      if (!params.trashed && a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      return (a.createdAt - b.createdAt) * dir;
    });

    const offset = params.offset ?? 0;
    const limit = params.limit ?? 50;
    const page = filtered.slice(offset, offset + limit);
    return {
      items: page,
      total: filtered.length,
      hasMore: offset + page.length < filtered.length,
    };
  },

  create: async (input: {
    content: string;
    isPinned?: boolean;
    attachmentIds?: string[];
    links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) => {
    const uid = requireUid();
    const content = input.content.trim().slice(0, 20000);
    const id = generateId();
    const now = Date.now();
    const tags = extractTags(content).slice(0, 50);
    const attachmentIds = (input.attachmentIds ?? []).slice(0, 9);
    const links = (input.links ?? []).slice(0, 30);

    const payload: StoredMemoDoc = {
      ownerId: uid,
      content,
      tags,
      isPinned: Boolean(input.isPinned),
      attachmentIds,
      links,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    try {
      await setDoc(doc(db, 'memos', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memos/${id}`);
    }

    const attMap = attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
    const [memo] = hydrateMemos([{ id, data: payload }], attMap);
    return { memo };
  },

  update: async (
    id: string,
    input: {
      content?: string;
      isPinned?: boolean;
      attachmentIds?: string[];
      links?: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
    },
  ) => {
    const uid = requireUid();
    const ref = doc(db, 'memos', id);
    let existing: StoredMemoDoc;
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new ApiError(404, '笔记不存在');
      existing = snap.data() as StoredMemoDoc;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      handleFirestoreError(err, OperationType.GET, `memos/${id}`);
    }

    const nextContent =
      input.content !== undefined ? input.content.trim().slice(0, 20000) : existing.content;
    const nextDoc: StoredMemoDoc = {
      ownerId: existing.ownerId,
      content: nextContent,
      tags: input.content !== undefined ? extractTags(nextContent).slice(0, 50) : existing.tags,
      isPinned: input.isPinned !== undefined ? Boolean(input.isPinned) : existing.isPinned,
      attachmentIds:
        input.attachmentIds !== undefined
          ? input.attachmentIds.slice(0, 9)
          : existing.attachmentIds,
      links: input.links !== undefined ? input.links.slice(0, 30) : existing.links,
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
      deletedAt: existing.deletedAt ?? null,
    };

    try {
      await updateDoc(ref, { ...nextDoc });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memos/${id}`);
    }

    const attMap = nextDoc.attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
    const [memo] = hydrateMemos([{ id, data: nextDoc }], attMap);
    return { memo };
  },

  remove: async (id: string, permanent = false) => {
    requireUid();
    const ref = doc(db, 'memos', id);
    if (permanent) {
      try {
        await deleteDoc(ref);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `memos/${id}`);
      }
      return { ok: true };
    }

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return { ok: true };
      const existing = snap.data() as StoredMemoDoc;
      await updateDoc(ref, {
        ...existing,
        isPinned: false,
        deletedAt: Date.now(),
        updatedAt: Date.now(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memos/${id}`);
    }
    return { ok: true };
  },

  restore: async (id: string) => {
    const uid = requireUid();
    const ref = doc(db, 'memos', id);
    let existing: StoredMemoDoc;
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new ApiError(404, '笔记不存在');
      existing = snap.data() as StoredMemoDoc;
      const nextDoc: StoredMemoDoc = {
        ...existing,
        deletedAt: null,
        updatedAt: Date.now(),
      };
      await updateDoc(ref, { ...nextDoc });
      const attMap = nextDoc.attachmentIds.length > 0 ? await fetchUserAttachmentsMap(uid) : new Map();
      const [memo] = hydrateMemos([{ id, data: nextDoc }], attMap);
      return { memo };
    } catch (err) {
      if (err instanceof ApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `memos/${id}`);
    }
  },

  emptyTrash: async () => {
    const uid = requireUid();
    const rawList = await fetchUserMemosRaw(uid);
    const trashed = rawList.filter((r) => r.data.deletedAt !== null);
    if (trashed.length === 0) return { deletedCount: 0 };

    try {
      const batch = writeBatch(db);
      for (const item of trashed) {
        batch.delete(doc(db, 'memos', item.id));
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'memos');
    }
    return { deletedCount: trashed.length };
  },
};

export const tagsApi = {
  list: async () => {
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
        if (!entry) {
          counts.set(tag, { count: 1, firstAt: item.data.createdAt });
        } else {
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

  update: async (id: string, input: { isPinned?: boolean; newName?: string }) => {
    const uid = requireUid();
    const oldName = id;
    const settings = await getOrInitSettings(uid);

    if (input.isPinned !== undefined) {
      const nextSet = new Set(settings.pinnedTags);
      if (input.isPinned) nextSet.add(oldName);
      else nextSet.delete(oldName);
      settings.pinnedTags = [...nextSet];
      await saveSettings(uid, settings);
    }

    if (input.newName !== undefined) {
      const normalized = normalizeTagName(input.newName);
      if (!normalized) throw new ApiError(400, '标签名称格式无效');

      const rawList = await fetchUserMemosRaw(uid);
      const targets = rawList.filter(
        (r) =>
          r.data.deletedAt === null &&
          (r.data.tags || []).some((t) => t === oldName || t.startsWith(`${oldName}/`)),
      );

      if (targets.length > 0) {
        try {
          const batch = writeBatch(db);
          const now = Date.now();
          for (const item of targets) {
            const nextContent = renameTagInContent(item.data.content, oldName, normalized).slice(
              0,
              20000,
            );
            const nextTags = extractTags(nextContent).slice(0, 50);
            batch.update(doc(db, 'memos', item.id), {
              ...item.data,
              content: nextContent,
              tags: nextTags,
              updatedAt: now,
            });
          }
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'memos');
        }
      }

      if (settings.pinnedTags.includes(oldName)) {
        settings.pinnedTags = settings.pinnedTags.map((t) => (t === oldName ? normalized : t));
        await saveSettings(uid, settings);
      }

      return {
        tag: {
          id: normalized,
          name: normalized,
          isPinned: settings.pinnedTags.includes(normalized),
          memoCount: targets.length,
          createdAt: Date.now(),
        },
      };
    }

    return {
      tag: {
        id: oldName,
        name: oldName,
        isPinned: settings.pinnedTags.includes(oldName),
        memoCount: 0,
        createdAt: Date.now(),
      },
    };
  },

  remove: async (id: string, mode: 'remove_tag_only' | 'trash_memos', includeChildren = false) => {
    const uid = requireUid();
    const targetTag = id;
    const [rawList, settings] = await Promise.all([
      fetchUserMemosRaw(uid),
      getOrInitSettings(uid),
    ]);

    const affected = rawList.filter(
      (r) =>
        r.data.deletedAt === null &&
        (r.data.tags || []).some((t) =>
          includeChildren ? t === targetTag || t.startsWith(`${targetTag}/`) : t === targetTag,
        ),
    );

    if (affected.length > 0) {
      try {
        const batch = writeBatch(db);
        const now = Date.now();
        for (const item of affected) {
          if (mode === 'trash_memos') {
            batch.update(doc(db, 'memos', item.id), {
              ...item.data,
              isPinned: false,
              deletedAt: now,
              updatedAt: now,
            });
          } else {
            const nextContent = removeTagFromContent(
              item.data.content,
              targetTag,
              includeChildren,
            ).slice(0, 20000);
            batch.update(doc(db, 'memos', item.id), {
              ...item.data,
              content: nextContent,
              tags: extractTags(nextContent).slice(0, 50),
              updatedAt: now,
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'memos');
      }
    }

    const nextPinned = settings.pinnedTags.filter((t) =>
      includeChildren ? t !== targetTag && !t.startsWith(`${targetTag}/`) : t !== targetTag,
    );
    if (nextPinned.length !== settings.pinnedTags.length) {
      settings.pinnedTags = nextPinned;
      await saveSettings(uid, settings);
    }

    return { ok: true };
  },
};

export const attachmentsApi = {
  upload: async (file: File) => {
    const uid = requireUid();
    const { dataUrl, mimeType, size } = await compressImageFileToDataUrl(file);
    const id = generateId();
    const now = Date.now();
    const originalName = (file.name || 'image.jpg').slice(0, 255);
    const payload: StoredAttachmentDoc = {
      ownerId: uid,
      originalName,
      mimeType,
      size,
      dataUrl,
      createdAt: now,
    };
    try {
      await setDoc(doc(db, 'attachments', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `attachments/${id}`);
    }
    return {
      attachment: {
        id,
        memoId: null,
        filename: originalName,
        mimeType,
        size,
        width: null,
        height: null,
        url: dataUrl,
        createdAt: now,
      },
    };
  },

  remove: async (id: string) => {
    requireUid();
    try {
      await deleteDoc(doc(db, 'attachments', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attachments/${id}`);
    }
    return { ok: true };
  },
};

export const statsApi = {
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

  monthly: async (month?: string): Promise<MonthlyStatsDto> => {
    const uid = requireUid();
    const targetMonth = month || formatMonthKey(Date.now());
    const [yearStr, monthStr] = targetMonth.split('-');
    const year = Number(yearStr);
    const mIdx = Number(monthStr) - 1;
    const daysInMonth = new Date(year, mIdx + 1, 0).getDate();

    const rawList = await fetchUserMemosRaw(uid);
    const dailyMap = new Map<string, number>();
    let memoCount = 0;
    let charCount = 0;

    for (const item of rawList) {
      if (item.data.deletedAt !== null) continue;
      if (formatMonthKey(item.data.createdAt) !== targetMonth) continue;
      memoCount += 1;
      charCount += item.data.content.length;
      const dk = formatDateKey(item.data.createdAt);
      dailyMap.set(dk, (dailyMap.get(dk) ?? 0) + 1);
    }

    const dailyCounts: HeatmapDayDto[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dk = `${targetMonth}-${String(day).padStart(2, '0')}`;
      dailyCounts.push({ date: dk, count: dailyMap.get(dk) ?? 0 });
    }

    return {
      month: targetMonth,
      memoCount,
      charCount,
      activeDays: dailyMap.size,
      dailyCounts,
    };
  },
};

export const reviewApi = {
  getDaily: async (): Promise<DailyReviewResponseDto> => {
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

    return {
      date: today,
      rules,
      items: picked,
      currentIndex: 0,
      completed: false,
    };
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
    const memoIds = settings.dailyReviewProgress?.date === date
      ? settings.dailyReviewProgress.memoIds
      : [];
    settings.dailyReviewProgress = {
      date,
      memoIds,
      currentIndex,
      completed,
    };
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
      return {
        step: {
          memo: pick,
          reason: '从这条记录开启随机漫步',
          isLeap: false,
        },
      };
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
        return {
          step: {
            memo: directLinked,
            reason: '通过双向引用关联发现',
            isLeap: false,
          },
        };
      }
      const sameTag = remaining.find((m) => m.tags.some((t) => currentTags.has(t)));
      if (sameTag) {
        const sharedTag = sameTag.tags.find((t) => currentTags.has(t)) || '';
        return {
          step: {
            memo: sameTag,
            reason: `同标签 #${sharedTag} 延伸`,
            isLeap: false,
          },
        };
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
