import { Ionicons } from '@expo/vector-icons';
import type { MemoDto, UserDto } from '@lemon/shared';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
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
import { MobileComposerModal } from './components/MobileComposerModal';
import { MobileDailyReview } from './components/MobileDailyReview';
import { MobileMemoCard } from './components/MobileMemoCard';
import { MobileRandomWalk } from './components/MobileRandomWalk';
import {
  loadStoredSession,
  loadStoredTheme,
  mobileApi,
  saveStoredTheme,
} from './lib/api';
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
  const [editingMemo, setEditingMemo] = useState<MemoDto | null>(null);

  const colors = getThemeColors(themeMode);

  useEffect(() => {
    void (async () => {
      try {
        const savedTheme = await loadStoredTheme();
        setThemeMode(savedTheme);
        const session = await loadStoredSession();
        if (session) {
          const { user: me } = await mobileApi.me();
          setUser(me);
        }
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const authed = Boolean(user);

  const memosQuery = useQuery({
    queryKey: ['m-memos', searchQuery, selectedTag, selectedDate],
    queryFn: () =>
      mobileApi.listMemos({
        q: searchQuery || undefined,
        tag: selectedTag,
        date: selectedDate,
      }),
    enabled: authed && view === 'all',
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

  function refreshAll() {
    void qc.invalidateQueries({ queryKey: ['m-memos'] });
    void qc.invalidateQueries({ queryKey: ['m-trash'] });
    void qc.invalidateQueries({ queryKey: ['m-tags'] });
    void qc.invalidateQueries({ queryKey: ['m-overview'] });
    void qc.invalidateQueries({ queryKey: ['m-heatmap'] });
    void qc.invalidateQueries({ queryKey: ['m-daily'] });
  }

  function toggleTheme() {
    const next: ThemeMode = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(next);
    void saveStoredTheme(next);
  }

  async function handleLogout() {
    await mobileApi.logout();
    qc.clear();
    setUser(null);
    setDrawerOpen(false);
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
        <Pressable onPress={() => setDrawerOpen(true)} hitSlop={10} style={styles.topIconBtn}>
          <Ionicons name="menu-outline" size={24} color={colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.topTitle, { color: colors.text }]}>
          {headerTitle}
        </Text>
        <Pressable
          onPress={() => {
            setView('all');
            setSearchOpen((v) => !v);
          }}
          hitSlop={10}
          style={styles.topIconBtn}
        >
          <Ionicons name="search-outline" size={21} color={colors.text} />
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
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {/* Active Filter Strip */}
      {view === 'all' && (selectedTag || selectedDate) && (
        <View style={[styles.filterStrip, { backgroundColor: colors.greenSoft }]}>
          <Text style={{ color: colors.greenText, fontSize: 12 }}>
            筛选：{selectedTag ? `#${selectedTag}` : ''} {selectedDate || ''}
          </Text>
          <Pressable
            onPress={() => {
              setSelectedTag(null);
              setSelectedDate(null);
            }}
          >
            <Text style={{ color: colors.greenText, fontSize: 12, fontWeight: '600' }}>清除</Text>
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
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  {memosQuery.isLoading ? '加载中...' : '还没有笔记，点击下方输入框开始记录'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <MobileMemoCard
                memo={item}
                colors={colors}
                onTagPress={(tag) => setSelectedTag(selectedTag === tag ? null : tag)}
                onComment={(m) => {
                  setEditingMemo(null);
                  setCommentTarget(m);
                  setComposerOpen(true);
                }}
                onTogglePin={(m) => {
                  void mobileApi.updateMemo(m.id, { isPinned: !m.isPinned }).then(refreshAll);
                }}
                onEdit={(m) => {
                  setCommentTarget(null);
                  setEditingMemo(m);
                  setComposerOpen(true);
                }}
                onDelete={(id) => {
                  void mobileApi.deleteMemo(id, false).then(refreshAll);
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
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>回收站是空的</Text>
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
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Pressable
                      onPress={() => void mobileApi.restoreMemo(item.id).then(refreshAll)}
                    >
                      <Text style={{ color: colors.greenText, fontSize: 12, fontWeight: '600' }}>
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
                            onPress: () =>
                              void mobileApi.deleteMemo(item.id, true).then(refreshAll),
                          },
                        ])
                      }
                    >
                      <Text style={{ color: colors.danger, fontSize: 12 }}>彻底删除</Text>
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
              setEditingMemo(null);
              setCommentTarget(null);
              setComposerOpen(true);
            }}
            style={[styles.quickInputPill, { backgroundColor: colors.subtle }]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>现在的想法是...</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setEditingMemo(null);
              setCommentTarget(null);
              setComposerOpen(true);
            }}
            style={[styles.fabBtn, { backgroundColor: colors.green }]}
          >
            <Ionicons name="add" size={24} color="#fff" />
          </Pressable>
        </View>
      )}

      {/* Left Slide-Out Drawer */}
      <DrawerMenu
        visible={drawerOpen}
        colors={colors}
        themeMode={themeMode}
        displayName={user.displayName}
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
          setView(v);
          if (v === 'all') {
            setSelectedTag(null);
            setSelectedDate(null);
          }
        }}
        onSelectTag={(t) => {
          setView('all');
          setSelectedTag(t);
        }}
        onSelectDate={(d) => {
          setView('all');
          setSelectedDate(d);
        }}
        onLogout={() => void handleLogout()}
      />

      {/* Quick Composer / Edit / Comment Bottom Sheet */}
      <MobileComposerModal
        visible={composerOpen}
        colors={colors}
        tags={tagsQuery.data?.tags ?? []}
        recentMemos={memosQuery.data?.items ?? []}
        commentTarget={commentTarget}
        editingMemo={editingMemo}
        onClose={() => {
          setComposerOpen(false);
          setCommentTarget(null);
          setEditingMemo(null);
        }}
        onSubmitNew={async (input) => {
          await mobileApi.createMemo(input);
          refreshAll();
        }}
        onSubmitEdit={async (id, content) => {
          await mobileApi.updateMemo(id, { content });
          refreshAll();
        }}
      />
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
    height: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topIconBtn: { width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
  topTitle: { fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  searchWrap: { paddingHorizontal: 14, paddingBottom: 8, position: 'relative' },
  searchInput: { height: 38, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, paddingRight: 32, fontSize: 13.5 },
  searchClear: { position: 'absolute', right: 24, top: 9 },
  filterStrip: {
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  listContent: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 20 },
  emptyBox: { paddingVertical: 60, alignItems: 'center' },
  bottomBar: {
    borderTopWidth: 1,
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
  },
  trashCard: { borderWidth: 1, borderRadius: 9, padding: 14, marginBottom: 10, gap: 8 },
  trashHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
