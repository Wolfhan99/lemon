import { Ionicons } from '@expo/vector-icons';
import type { AttachmentDto, MemoDto, UserDto } from '@lemon/shared';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DrawerMenu, type MobileView } from './components/DrawerMenu';
import { ImageLightboxModal } from './components/ImageLightboxModal';
import { MemoActionSheet } from './components/MemoActionSheet';
import { MemoDetailModal } from './components/MemoDetailModal';
import { MobileComposerModal } from './components/MobileComposerModal';
import { MobileDailyReview } from './components/MobileDailyReview';
import { MobileMemoCard } from './components/MobileMemoCard';
import { MobileRandomWalk } from './components/MobileRandomWalk';
import { ToastBar } from './components/ToastBar';
import {
  loadStoredTheme,
  mobileApi,
  saveStoredTheme,
  subscribeAuth,
} from './lib/api';
import { animateLayout, enableLayoutAnimations, hapticLight } from './lib/feedback';
import { formatTimestamp } from './lib/format';
import { getThemeColors, type ThemeMode } from './lib/theme';
import { AuthScreen } from './screens/AuthScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000 },
  },
});

function LemonMobileApp() {
  const qc = useQueryClient();
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserDto | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');

  const [view, setView] = useState<MobileView>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [commentTarget, setCommentTarget] = useState<MemoDto | null>(null);

  // Detail screen stack (supports traversing linked memos & going back)
  const [detailStack, setDetailStack] = useState<string[]>([]);
  const [detailInitialEdit, setDetailInitialEdit] = useState(false);

  // Custom ActionSheet & Lightbox & Toast
  const [actionMemo, setActionMemo] = useState<MemoDto | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: AttachmentDto[];
    index: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const colors = getThemeColors(themeMode);

  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMsg(msg);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2000);
  }, []);

  useEffect(() => {
    enableLayoutAnimations();
    void loadStoredTheme().then(setThemeMode).catch(() => {});
    const unsubscribe = subscribeAuth((authedUser) => {
      setUser(authedUser);
      setBooting(false);
    });
    return () => {
      unsubscribe();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const authed = Boolean(user);

  const memosQuery = useQuery({
    queryKey: ['m-memos', searchQuery, selectedTag, selectedDate],
    queryFn: () =>
      mobileApi.listMemos({
        q: searchQuery || undefined,
        tag: selectedTag,
        date: selectedDate,
        limit: 200,
      }),
    enabled: authed && view === 'all',
  });

  const allMemosLookupQuery = useQuery({
    queryKey: ['m-memos-all'],
    queryFn: () => mobileApi.listMemos({ limit: 500 }),
    enabled: authed,
  });

  const trashQuery = useQuery({
    queryKey: ['m-trash'],
    queryFn: () => mobileApi.listMemos({ trashed: true, limit: 100 }),
    enabled: authed,
  });

  const tagsQuery = useQuery({
    queryKey: ['m-tags'],
    queryFn: () => mobileApi.listTags(),
    enabled: authed,
  });

  const overviewQuery = useQuery({
    queryKey: ['m-overview'],
    queryFn: () => mobileApi.overview(),
    enabled: authed,
  });

  const heatmapQuery = useQuery({
    queryKey: ['m-heatmap'],
    queryFn: () => mobileApi.heatmap(84),
    enabled: authed,
  });

  const dailyQuery = useQuery({
    queryKey: ['m-daily'],
    queryFn: () => mobileApi.getDailyReview(),
    enabled: authed,
  });

  const memoMap = useMemo(() => {
    const map = new Map<string, MemoDto>();
    for (const m of allMemosLookupQuery.data?.items ?? []) map.set(m.id, m);
    for (const m of memosQuery.data?.items ?? []) map.set(m.id, m);
    return map;
  }, [allMemosLookupQuery.data?.items, memosQuery.data?.items]);

  const activeDetailMemo = useMemo(() => {
    if (detailStack.length === 0) return null;
    const topId = detailStack[detailStack.length - 1];
    return memoMap.get(topId) ?? null;
  }, [detailStack, memoMap]);

  function refreshAll() {
    void qc.invalidateQueries({ queryKey: ['m-memos'] });
    void qc.invalidateQueries({ queryKey: ['m-memos-all'] });
    void qc.invalidateQueries({ queryKey: ['m-trash'] });
    void qc.invalidateQueries({ queryKey: ['m-tags'] });
    void qc.invalidateQueries({ queryKey: ['m-overview'] });
    void qc.invalidateQueries({ queryKey: ['m-heatmap'] });
    void qc.invalidateQueries({ queryKey: ['m-daily'] });
  }

  function toggleTheme() {
    animateLayout();
    const next: ThemeMode = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(next);
    void saveStoredTheme(next);
  }

  function openDetail(memo: MemoDto, startEditing = false) {
    setDetailInitialEdit(startEditing);
    setDetailStack([memo.id]);
  }

  function openLinkedMemoById(memoId: string) {
    if (!memoMap.has(memoId)) {
      showToast('目标笔记已删除或不可见');
      return;
    }
    setDetailInitialEdit(false);
    setDetailStack((prev) => [...prev, memoId]);
  }

  async function handleLogout() {
    await mobileApi.logout();
    qc.clear();
    setUser(null);
    setDrawerOpen(false);
    setDetailStack([]);
  }

  if (booting) {
    return (
      <View style={[styles.centerScreen, { backgroundColor: colors.bg }]}>
        <ActivityIndicator color={colors.green} />
      </View>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        <AuthScreen
          colors={colors}
          onAuthenticated={(u) => {
            setUser(u);
            refreshAll();
          }}
        />
      </SafeAreaView>
    );
  }

  const dailyData = dailyQuery.data;
  const dailyBadge =
    dailyData && dailyData.items.length > 0
      ? dailyData.completed
        ? '✓'
        : `${dailyData.currentIndex + 1}/${dailyData.items.length}`
      : '';

  const headerTitle =
    view === 'daily'
      ? '每日回顾'
      : view === 'random'
        ? '随机漫步'
        : view === 'trash'
          ? '回收站'
          : selectedTag
            ? `#${selectedTag}`
            : selectedDate || '全部笔记';

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.bg }]}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />

      {/* Top App Bar */}
      <View style={[styles.topBar, { backgroundColor: colors.bg }]}>
        <Pressable
          onPress={() => {
            hapticLight();
            setDrawerOpen(true);
          }}
          hitSlop={10}
          style={styles.topIconBtn}
        >
          <Ionicons name="menu-outline" size={24} color={colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.topTitle, { color: colors.text }]}>
          {headerTitle}
        </Text>
        <Pressable
          onPress={() => {
            hapticLight();
            animateLayout();
            setView('all');
            setSearchOpen((v) => !v);
          }}
          hitSlop={10}
          style={styles.topIconBtn}
        >
          <Ionicons
            name={searchOpen ? 'close-outline' : 'search-outline'}
            size={22}
            color={colors.text}
          />
        </Pressable>
      </View>

      {/* Inline Search Bar */}
      {searchOpen && view === 'all' && (
        <View style={styles.searchWrap}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
            placeholder="搜索笔记内容或 #标签..."
            placeholderTextColor={colors.textMuted}
            style={[
              styles.searchInput,
              { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
            ]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} style={styles.searchClear}>
              <Ionicons name="close-circle" size={17} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      )}

      {/* Active Filter Strip */}
      {view === 'all' && (selectedTag || selectedDate) && (
        <View style={[styles.filterStrip, { backgroundColor: colors.greenSoft }]}>
          <Text style={{ color: colors.greenText, fontSize: 12.5, fontWeight: '500' }}>
            筛选：{selectedTag ? `#${selectedTag}` : ''} {selectedDate || ''}
          </Text>
          <Pressable
            onPress={() => {
              hapticLight();
              animateLayout();
              setSelectedTag(null);
              setSelectedDate(null);
            }}
            hitSlop={8}
          >
            <Text style={{ color: colors.greenText, fontSize: 12.5, fontWeight: '700' }}>清除</Text>
          </Pressable>
        </View>
      )}

      {/* Body Views */}
      <View style={styles.flex}>
        {view === 'all' && (
          <FlatList
            data={memosQuery.data?.items ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={memosQuery.isRefetching}
                onRefresh={refreshAll}
                tintColor={colors.green}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={{ color: colors.textMuted, fontSize: 13.5 }}>
                  {memosQuery.isLoading ? '同步云端笔记中...' : '还没有笔记，点击下方输入框开始记录'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <MobileMemoCard
                memo={item}
                colors={colors}
                onPress={(m) => openDetail(m, false)}
                onOpenActions={(m) => setActionMemo(m)}
                onTagPress={(tag) => {
                  animateLayout();
                  setSelectedTag(selectedTag === tag ? null : tag);
                }}
                onOpenLightbox={(images, index) => setLightboxState({ images, index })}
                onOpenLinkedMemo={openLinkedMemoById}
                onToggleTodo={(id, nextContent) => {
                  void mobileApi.updateMemo(id, { content: nextContent }).then(() => {
                    refreshAll();
                  });
                }}
              />
            )}
          />
        )}

        {view === 'daily' && (
          <MobileDailyReview
            colors={colors}
            data={dailyData}
            loading={dailyQuery.isLoading}
            onSaveProgress={(date, idx, completed) => {
              qc.setQueryData(['m-daily'], (old: typeof dailyData) =>
                old ? { ...old, currentIndex: idx, completed } : old,
              );
              void mobileApi.saveDailyProgress(date, idx, completed);
            }}
            onCreateComment={async (targetMemoId, content) => {
              await mobileApi.createMemo({
                content,
                links: [{ targetMemoId, linkType: 'comment' }],
              });
              refreshAll();
              showToast('批注已保存');
            }}
            onGoRandomWalk={() => setView('random')}
          />
        )}

        {view === 'random' && (
          <MobileRandomWalk
            colors={colors}
            onCreateComment={async (targetMemoId, content) => {
              await mobileApi.createMemo({
                content,
                links: [{ targetMemoId, linkType: 'comment' }],
              });
              refreshAll();
              showToast('批注已保存');
            }}
            onGoAllMemos={() => setView('all')}
          />
        )}

        {view === 'trash' && (
          <FlatList
            data={trashQuery.data?.items ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={{ color: colors.textMuted, fontSize: 13.5 }}>回收站是空的</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.trashCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.trashHeader}>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {formatTimestamp(item.createdAt)}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    <Pressable
                      onPress={() => {
                        hapticLight();
                        animateLayout();
                        void mobileApi.restoreMemo(item.id).then(() => {
                          refreshAll();
                          showToast('已恢复笔记');
                        });
                      }}
                    >
                      <Text style={{ color: colors.greenText, fontSize: 12.5, fontWeight: '600' }}>
                        恢复
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        Alert.alert('彻底删除', '删除后无法恢复，确认？', [
                          { text: '取消', style: 'cancel' },
                          {
                            text: '删除',
                            style: 'destructive',
                            onPress: () => {
                              animateLayout();
                              void mobileApi.deleteMemo(item.id, true).then(() => {
                                refreshAll();
                                showToast('已彻底删除');
                              });
                            },
                          },
                        ])
                      }
                    >
                      <Text style={{ color: colors.danger, fontSize: 12.5 }}>彻底删除</Text>
                    </Pressable>
                  </View>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 22 }}>
                  {item.content}
                </Text>
              </View>
            )}
          />
        )}
      </View>

      {/* flomo Mobile Signature Bottom Quick-Input Bar */}
      {view === 'all' && (
        <View
          style={[
            styles.bottomBar,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <Pressable
            onPress={() => {
              hapticLight();
              setCommentTarget(null);
              setComposerOpen(true);
            }}
            style={[styles.quickInputPill, { backgroundColor: colors.subtle }]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 14.5 }}>现在的想法是...</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              hapticLight();
              setCommentTarget(null);
              setComposerOpen(true);
            }}
            style={({ pressed }) => [
              styles.fabBtn,
              { backgroundColor: colors.green, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="add" size={25} color="#fff" />
          </Pressable>
        </View>
      )}

      {/* Animated Left Slide-Out Drawer */}
      <DrawerMenu
        visible={drawerOpen}
        colors={colors}
        themeMode={themeMode}
        displayName={user.displayName}
        userEmail={user.username}
        overview={overviewQuery.data}
        heatmapDays={heatmapQuery.data?.days ?? []}
        tags={tagsQuery.data?.tags ?? []}
        tagTree={tagsQuery.data?.tree ?? []}
        trashCount={trashQuery.data?.total ?? 0}
        dailyBadge={dailyBadge}
        activeView={view}
        selectedTag={selectedTag}
        selectedDate={selectedDate}
        onClose={() => setDrawerOpen(false)}
        onToggleTheme={toggleTheme}
        onSelectView={(v) => {
          animateLayout();
          setView(v);
          if (v === 'all') {
            setSelectedTag(null);
            setSelectedDate(null);
          }
        }}
        onSelectTag={(t) => {
          animateLayout();
          setView('all');
          setSelectedTag(t);
        }}
        onSelectDate={(d) => {
          animateLayout();
          setView('all');
          setSelectedDate(d);
        }}
        onLogout={() => void handleLogout()}
      />

      {/* Memo Detail & Seamless In-Place Edit Screen */}
      <MemoDetailModal
        memo={activeDetailMemo}
        initialEditMode={detailInitialEdit}
        canGoBackInStack={detailStack.length > 1}
        colors={colors}
        tags={tagsQuery.data?.tags ?? []}
        onClose={() => {
          setDetailStack([]);
          setDetailInitialEdit(false);
        }}
        onGoBackStack={() => {
          setDetailInitialEdit(false);
          setDetailStack((prev) => prev.slice(0, -1));
        }}
        onOpenLinkedMemo={openLinkedMemoById}
        onTagPress={(tag) => {
          animateLayout();
          setView('all');
          setSelectedTag(tag);
        }}
        onComment={(m) => {
          setCommentTarget(m);
          setComposerOpen(true);
        }}
        onOpenActions={(m) => setActionMemo(m)}
        onOpenLightbox={(images, index) => setLightboxState({ images, index })}
        onSaveEdit={async (id, input) => {
          await mobileApi.updateMemo(id, input);
          refreshAll();
          showToast('修改已保存');
        }}
        onQuickToggleTodo={async (id, nextContent) => {
          await mobileApi.updateMemo(id, { content: nextContent });
          refreshAll();
        }}
      />

      {/* Custom Animated Action Sheet */}
      <MemoActionSheet
        memo={actionMemo}
        colors={colors}
        onClose={() => setActionMemo(null)}
        onEdit={(m) => openDetail(m, true)}
        onComment={(m) => {
          setCommentTarget(m);
          setComposerOpen(true);
        }}
        onTogglePin={(m) => {
          animateLayout();
          void mobileApi.updateMemo(m.id, { isPinned: !m.isPinned }).then(() => {
            refreshAll();
            showToast(m.isPinned ? '已取消置顶' : '已置顶');
          });
        }}
        onDelete={(id) => {
          animateLayout();
          if (detailStack.includes(id)) {
            setDetailStack([]);
          }
          void mobileApi.deleteMemo(id, false).then(() => {
            refreshAll();
            showToast('已移入回收站');
          });
        }}
        onToast={showToast}
      />

      {/* Quick Composer / Comment Bottom Sheet */}
      <MobileComposerModal
        visible={composerOpen}
        colors={colors}
        tags={tagsQuery.data?.tags ?? []}
        recentMemos={memosQuery.data?.items ?? []}
        commentTarget={commentTarget}
        onClose={() => {
          setComposerOpen(false);
          setCommentTarget(null);
        }}
        onSubmitNew={async (input) => {
          animateLayout();
          await mobileApi.createMemo(input);
          refreshAll();
        }}
        onToast={showToast}
      />

      {/* Fullscreen Image Lightbox */}
      <ImageLightboxModal
        visible={Boolean(lightboxState)}
        images={lightboxState?.images ?? []}
        initialIndex={lightboxState?.index ?? 0}
        onClose={() => setLightboxState(null)}
      />

      {/* Floating Capsule Toast */}
      <ToastBar message={toastMsg} colors={colors} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <LemonMobileApp />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centerScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: {
    height: 50,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topIconBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  topTitle: { fontSize: 16.5, fontWeight: '700', flex: 1, textAlign: 'center' },
  searchWrap: { paddingHorizontal: 14, paddingBottom: 10, position: 'relative' },
  searchInput: {
    height: 40,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingRight: 36,
    fontSize: 14,
  },
  searchClear: { position: 'absolute', right: 24, top: 11 },
  filterStrip: {
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listContent: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 24 },
  emptyBox: { paddingVertical: 64, alignItems: 'center' },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  quickInputPill: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  fabBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#30cf79',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 5,
  },
  trashCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 15,
    marginBottom: 10,
  },
  trashHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
});
