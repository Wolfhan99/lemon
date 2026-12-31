import type { MemoDto, TagDto, UserDto } from '@lemon/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import {
  authApi,
  memosApi,
  reviewApi,
  statsApi,
  tagsApi,
  type MemoFilterParams,
} from './api/client';
import { CommandSearchModal } from './components/CommandSearchModal';
import { DailyReviewView } from './components/DailyReviewView';
import { MemoCard } from './components/MemoCard';
import { MemoComposer, type ComposerLinkItem } from './components/MemoComposer';
import { LightboxModal, LinkPickerModal, SettingsModal, StatsModal } from './components/Modals';
import { RandomWalkView } from './components/RandomWalkView';
import { Sidebar, type MainPage } from './components/Sidebar';
import { TopSearchBar } from './components/TopSearchBar';
import { TrashView } from './components/TrashView';
import { LoginPage } from './pages/LoginPage';

const THEME_KEY = 'lemon_theme';
const RECENT_SEARCH_KEY = 'lemon_recent_searches';

export default function App() {
  const queryClient = useQueryClient();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [activePage, setActivePage] = useState<MainPage>('all');
  const [filters, setFilters] = useState<MemoFilterParams>({ sort: 'desc' });
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCH_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [commentTarget, setCommentTarget] = useState<MemoDto | null>(null);
  const [linkedMemos, setLinkedMemos] = useState<ComposerLinkItem[]>([]);
  const [highlightedMemoId, setHighlightedMemoId] = useState<string | null>(null);

  const [cmdSearchOpen, setCmdSearchOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdSearchOpen(true);
      } else if (e.key === 'Escape') {
        setCmdSearchOpen(false);
        setLinkPickerOpen(false);
        setLightboxImage(null);
        setStatsOpen(false);
        setSettingsOpen(false);
        setZenMode(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2200);
  }

  function saveRecentSearch(kw: string) {
    setRecentSearches((prev) => {
      const next = [kw, ...prev.filter((x) => x !== kw)].slice(0, 6);
      localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
      return next;
    });
  }

  // Auth Query
  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => authApi.session(),
    retry: false,
  });

  const user: UserDto | null = meQuery.data?.user ?? null;
  const authed = Boolean(user);

  // Core Data Queries
  const memosQuery = useQuery({
    queryKey: ['memos', filters],
    queryFn: () => memosApi.list(filters),
    enabled: authed && activePage === 'all',
  });

  const trashQuery = useQuery({
    queryKey: ['memos-trash'],
    queryFn: () => memosApi.list({ trashed: true, limit: 100 }),
    enabled: authed,
  });

  const tagsQuery = useQuery({
    queryKey: ['tags'],
    queryFn: () => tagsApi.list(),
    enabled: authed,
  });

  const overviewQuery = useQuery({
    queryKey: ['stats-overview'],
    queryFn: () => statsApi.overview(),
    enabled: authed,
  });

  const heatmapQuery = useQuery({
    queryKey: ['stats-heatmap'],
    queryFn: () => statsApi.heatmap(84),
    enabled: authed,
  });

  const dailyReviewQuery = useQuery({
    queryKey: ['review-daily'],
    queryFn: () => reviewApi.getDaily(),
    enabled: authed,
  });

  function invalidateWorkspace() {
    void queryClient.invalidateQueries({ queryKey: ['memos'] });
    void queryClient.invalidateQueries({ queryKey: ['memos-trash'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
    void queryClient.invalidateQueries({ queryKey: ['stats-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['stats-heatmap'] });
    void queryClient.invalidateQueries({ queryKey: ['review-daily'] });
  }

  // Mutations
  const createMemoMutation = useMutation({
    mutationFn: memosApi.create,
    onSuccess: () => {
      setCommentTarget(null);
      setLinkedMemos([]);
      setZenMode(false);
      invalidateWorkspace();
      notify('已发送');
    },
    onError: (err) => notify(err instanceof Error ? err.message : '发送失败'),
  });

  const updateMemoMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Parameters<typeof memosApi.update>[1] }) =>
      memosApi.update(id, input),
    onSuccess: () => {
      invalidateWorkspace();
    },
  });

  const deleteMemoMutation = useMutation({
    mutationFn: ({ id, permanent }: { id: string; permanent?: boolean }) =>
      memosApi.remove(id, permanent),
    onSuccess: (_data, vars) => {
      invalidateWorkspace();
      notify(vars.permanent ? '已彻底删除' : '已移入回收站');
    },
  });

  const restoreMemoMutation = useMutation({
    mutationFn: (id: string) => memosApi.restore(id),
    onSuccess: () => {
      invalidateWorkspace();
      notify('已恢复笔记');
    },
  });

  const emptyTrashMutation = useMutation({
    mutationFn: () => memosApi.emptyTrash(),
    onSuccess: () => {
      invalidateWorkspace();
      notify('回收站已清空');
    },
  });

  function jumpToMemo(memoId: string) {
    setActivePage('all');
    setFilters({ sort: 'desc' });
    setHighlightedMemoId(memoId);
    window.setTimeout(() => {
      const el = document.getElementById(`memo-${memoId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    window.setTimeout(() => setHighlightedMemoId(null), 1800);
  }

  async function handleTogglePinTag(tag: TagDto) {
    await tagsApi.update(tag.id, { isPinned: !tag.isPinned });
    invalidateWorkspace();
    notify(tag.isPinned ? '已取消标签置顶' : '已置顶标签');
  }

  async function handleRenameTag(tag: TagDto) {
    const nextName = window.prompt('重命名标签（支持多级路径，如 读书/产品）', tag.name);
    if (!nextName || nextName.trim() === tag.name) return;
    try {
      await tagsApi.update(tag.id, { newName: nextName.trim() });
      invalidateWorkspace();
      notify(`已重命名为 #${nextName.trim()}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '重命名失败');
    }
  }

  async function handleDeleteTag(tag: TagDto, mode: 'remove_tag_only' | 'trash_memos') {
    if (!window.confirm(`确认从笔记中移除标签 #${tag.name}？`)) return;
    await tagsApi.remove(tag.id, mode, false);
    if (filters.tag === tag.name) {
      setFilters((prev) => ({ ...prev, tag: null }));
    }
    invalidateWorkspace();
    notify('标签已移除');
  }

  async function handleLogout() {
    await authApi.logout();
    queryClient.clear();
    setSettingsOpen(false);
    void queryClient.invalidateQueries({ queryKey: ['auth-me'] });
  }

  if (meQuery.isLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-xs"
        style={{ backgroundColor: 'var(--fl-bg)', color: 'var(--fl-text-muted)' }}
      >
        正在连接 Lemon...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSuccess={(loggedInUser) => {
          queryClient.setQueryData(['auth-me'], { user: loggedInUser });
          invalidateWorkspace();
        }}
      />
    );
  }

  const dailyData = dailyReviewQuery.data;
  const dailyProgressLabel =
    dailyData && dailyData.items.length > 0
      ? dailyData.completed
        ? '✓'
        : `${dailyData.currentIndex + 1}/${dailyData.items.length}`
      : '';

  const streamHeading = filters.tag
    ? `#${filters.tag}`
    : filters.date
      ? filters.date
      : 'MEMO';

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 w-full max-w-[960px] mx-auto flex relative px-2 sm:px-5 pt-2 pb-16">
        <div className={zenMode ? 'opacity-15 pointer-events-none transition-opacity' : 'transition-opacity'}>
          <Sidebar
            displayName={user.displayName}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenStats={() => setStatsOpen(true)}
            overview={overviewQuery.data}
            heatmapDays={heatmapQuery.data?.days ?? []}
            tags={tagsQuery.data?.tags ?? []}
            tagTree={tagsQuery.data?.tree ?? []}
            trashCount={trashQuery.data?.total ?? 0}
            dailyProgressLabel={dailyProgressLabel}
            activePage={activePage}
            selectedTag={filters.tag ?? null}
            selectedDate={filters.date ?? null}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSelectPage={(page) => {
              setActivePage(page);
              if (page === 'all') {
                setFilters((prev) => ({ ...prev, tag: null, date: null }));
              }
            }}
            onSelectTag={(tag) => {
              setActivePage('all');
              setFilters((prev) => ({ ...prev, tag }));
            }}
            onSelectDate={(date) => {
              setActivePage('all');
              setFilters((prev) => ({ ...prev, date }));
            }}
            onTogglePinTag={(t) => void handleTogglePinTag(t)}
            onRenameTag={(t) => void handleRenameTag(t)}
            onDeleteTag={(t, mode) => void handleDeleteTag(t, mode)}
          />
        </div>

        <main className="flex-1 min-w-0 max-w-[668px] mx-auto w-full pl-0 md:pl-5 pt-2">
          {activePage === 'all' && (
            <>
              <div className={zenMode ? 'opacity-15 pointer-events-none transition-opacity' : 'transition-opacity'}>
                <TopSearchBar
                  heading={streamHeading}
                  filters={filters}
                  totalCount={memosQuery.data?.total ?? 0}
                  recentSearches={recentSearches}
                  onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
                  onChangeFilters={setFilters}
                  onSaveRecentSearch={saveRecentSearch}
                  onOpenCommandSearch={() => setCmdSearchOpen(true)}
                  onResetFilters={() => setFilters({ sort: 'desc' })}
                />
              </div>

              <MemoComposer
                tags={tagsQuery.data?.tags ?? []}
                commentTarget={commentTarget}
                linkedMemos={linkedMemos}
                zenMode={zenMode}
                submitting={createMemoMutation.isPending}
                onClearCommentTarget={() => setCommentTarget(null)}
                onOpenLinkPicker={() => setLinkPickerOpen(true)}
                onRemoveLink={(id) =>
                  setLinkedMemos((prev) => prev.filter((l) => l.targetMemoId !== id))
                }
                onToggleZenMode={() => setZenMode((z) => !z)}
                onPublish={async (input) => {
                  await createMemoMutation.mutateAsync(input);
                }}
                onNotify={notify}
              />

              <div
                className={`space-y-3 ${
                  zenMode ? 'opacity-15 pointer-events-none transition-opacity' : 'transition-opacity'
                }`}
              >
                {memosQuery.isLoading ? (
                  <div
                    className="fl-card p-10 text-center text-xs"
                    style={{ color: 'var(--fl-text-muted)' }}
                  >
                    加载笔记中...
                  </div>
                ) : memosQuery.data && memosQuery.data.items.length > 0 ? (
                  memosQuery.data.items.map((memo) => (
                    <MemoCard
                      key={memo.id}
                      memo={memo}
                      searchQuery={filters.q}
                      highlighted={highlightedMemoId === memo.id}
                      onTagClick={(tag) => {
                        setActivePage('all');
                        setFilters((prev) => ({
                          ...prev,
                          tag: prev.tag === tag ? null : tag,
                        }));
                      }}
                      onComment={(m) => {
                        setCommentTarget(m);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onTogglePin={(m) => {
                        updateMemoMutation.mutate(
                          { id: m.id, input: { isPinned: !m.isPinned } },
                          { onSuccess: () => notify(m.isPinned ? '已取消置顶' : '已置顶') },
                        );
                      }}
                      onSaveEdit={async (id, content) => {
                        await updateMemoMutation.mutateAsync({ id, input: { content } });
                        notify('已保存修改');
                      }}
                      onDelete={(id) => deleteMemoMutation.mutate({ id, permanent: false })}
                      onJumpToMemo={jumpToMemo}
                      onOpenLightbox={(url, caption) => setLightboxImage({ url, caption })}
                      onNotify={notify}
                    />
                  ))
                ) : (
                  <div className="fl-card py-12 px-6 text-center space-y-2">
                    <div className="text-sm font-medium">
                      {filters.q || filters.tag || filters.date
                        ? '没有找到符合条件的笔记'
                        : '还没有笔记，在上方写下你的第一条闪念吧'}
                    </div>
                    {(filters.q || filters.tag || filters.date) && (
                      <button
                        type="button"
                        onClick={() => setFilters({ sort: 'desc' })}
                        className="mt-2 px-3 py-1.5 rounded-md text-xs text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--fl-green)' }}
                      >
                        查看全部笔记
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {activePage === 'daily' && (
            <DailyReviewView
              data={dailyData}
              loading={dailyReviewQuery.isLoading}
              tags={tagsQuery.data?.tags ?? []}
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              onSaveRules={async (rules) => {
                await reviewApi.saveDailyRules(rules);
                await queryClient.invalidateQueries({ queryKey: ['review-daily'] });
                notify('回顾规则已更新');
              }}
              onSaveProgress={(date, currentIndex, completed) => {
                queryClient.setQueryData(['review-daily'], (old: typeof dailyData) =>
                  old ? { ...old, currentIndex, completed } : old,
                );
                void reviewApi.saveDailyProgress(date, currentIndex, completed);
              }}
              onCreateComment={async (targetMemoId, content) => {
                await createMemoMutation.mutateAsync({
                  content,
                  links: [{ targetMemoId, linkType: 'comment' }],
                });
              }}
              onTagClick={(tag) => {
                setActivePage('all');
                setFilters((prev) => ({ ...prev, tag }));
              }}
              onJumpToMemo={jumpToMemo}
              onOpenLightbox={(url, caption) => setLightboxImage({ url, caption })}
              onGoRandomWalk={() => setActivePage('random')}
            />
          )}

          {activePage === 'random' && (
            <RandomWalkView
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              onCreateComment={async (targetMemoId, content) => {
                await createMemoMutation.mutateAsync({
                  content,
                  links: [{ targetMemoId, linkType: 'comment' }],
                });
              }}
              onTagClick={(tag) => {
                setActivePage('all');
                setFilters((prev) => ({ ...prev, tag }));
              }}
              onOpenLightbox={(url, caption) => setLightboxImage({ url, caption })}
              onGoAllMemos={() => setActivePage('all')}
            />
          )}

          {activePage === 'trash' && (
            <TrashView
              items={trashQuery.data?.items ?? []}
              loading={trashQuery.isLoading}
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              onRestore={(id) => restoreMemoMutation.mutate(id)}
              onHardDelete={(id) => {
                if (window.confirm('彻底删除后无法恢复，确认删除？')) {
                  deleteMemoMutation.mutate({ id, permanent: true });
                }
              }}
              onEmptyTrash={() => {
                if (window.confirm('确认清空回收站中的所有笔记？此操作不可撤销。')) {
                  emptyTrashMutation.mutate();
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <CommandSearchModal
        open={cmdSearchOpen}
        initialFilters={filters}
        tags={tagsQuery.data?.tags ?? []}
        onClose={() => setCmdSearchOpen(false)}
        onApplyToMain={(next) => {
          setActivePage('all');
          setFilters({ ...next, sort: filters.sort ?? 'desc' });
          if (next.q?.trim()) saveRecentSearch(next.q.trim());
        }}
        onJumpToMemo={jumpToMemo}
      />

      <LinkPickerModal
        open={linkPickerOpen}
        selected={linkedMemos}
        onToggle={(item) =>
          setLinkedMemos((prev) =>
            prev.some((x) => x.targetMemoId === item.targetMemoId)
              ? prev.filter((x) => x.targetMemoId !== item.targetMemoId)
              : [...prev, item],
          )
        }
        onClose={() => setLinkPickerOpen(false)}
      />

      <LightboxModal image={lightboxImage} onClose={() => setLightboxImage(null)} />

      <StatsModal
        open={statsOpen}
        overview={overviewQuery.data}
        tags={tagsQuery.data?.tags ?? []}
        onClose={() => setStatsOpen(false)}
        onSelectDate={(date) => {
          setActivePage('all');
          setFilters((prev) => ({ ...prev, date }));
        }}
      />

      <SettingsModal
        open={settingsOpen}
        user={user}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onLogout={() => void handleLogout()}
        onClose={() => setSettingsOpen(false)}
        onNotify={notify}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 py-2 rounded-full text-xs font-medium text-white shadow-lg"
          style={{ backgroundColor: '#262626' }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
