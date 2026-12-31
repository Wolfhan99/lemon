import { Ionicons } from '@expo/vector-icons';
import type { HeatmapDayDto, StatsOverviewDto, TagDto, TagTreeNode } from '@lemon/shared';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { animateLayout, hapticLight } from '../lib/feedback';
import type { ThemeColors, ThemeMode } from '../lib/theme';

export type MobileView = 'all' | 'daily' | 'random' | 'trash';

const DRAWER_WIDTH = 292;

interface DrawerMenuProps {
  visible: boolean;
  colors: ThemeColors;
  themeMode: ThemeMode;
  displayName: string;
  userEmail: string;
  overview: StatsOverviewDto | undefined;
  heatmapDays: HeatmapDayDto[];
  tags: TagDto[];
  tagTree: TagTreeNode[];
  trashCount: number;
  dailyBadge: string;
  activeView: MobileView;
  selectedTag: string | null;
  selectedDate: string | null;
  onClose: () => void;
  onToggleTheme: () => void;
  onSelectView: (view: MobileView) => void;
  onSelectTag: (tag: string | null) => void;
  onSelectDate: (date: string | null) => void;
  onLogout: () => void;
}

export const DrawerMenu: React.FC<DrawerMenuProps> = ({
  visible,
  colors,
  themeMode,
  displayName,
  userEmail,
  overview,
  heatmapDays,
  tags,
  tagTree,
  trashCount,
  dailyBadge,
  activeView,
  selectedTag,
  selectedDate,
  onClose,
  onToggleTheme,
  onSelectView,
  onSelectTag,
  onSelectDate,
  onLogout,
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const translateX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const pinnedTags = tags.filter((t) => t.isPinned);

  useEffect(() => {
    if (visible) {
      translateX.setValue(-DRAWER_WIDTH);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }),
        Animated.spring(translateX, {
          toValue: 0,
          damping: 26,
          stiffness: 270,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, translateX, backdropOpacity]);

  function closeAnimated(after?: () => void) {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: -DRAWER_WIDTH,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
      after?.();
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_, g) => {
        if (g.dx < 0) {
          const clamped = Math.max(-DRAWER_WIDTH, g.dx);
          translateX.setValue(clamped);
          backdropOpacity.setValue(Math.max(0, 1 + clamped / DRAWER_WIDTH));
        }
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx < -85 || g.vx < -0.75) {
          closeAnimated();
        } else {
          Animated.parallel([
            Animated.spring(translateX, {
              toValue: 0,
              damping: 24,
              stiffness: 260,
              useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
              toValue: 1,
              duration: 150,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
    }),
  ).current;

  // Organize 84 days into 12 columns of 7 rows (Mon->Sun column-major like flomo)
  const weeks: HeatmapDayDto[][] = [];
  for (let i = 0; i < heatmapDays.length; i += 7) {
    weeks.push(heatmapDays.slice(i, i + 7));
  }

  function toggleCollapse(path: string) {
    hapticLight();
    animateLayout();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function renderTagNodes(nodes: TagTreeNode[], depth = 0): React.ReactNode {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsed.has(node.fullPath);
      const active = activeView === 'all' && selectedTag === node.fullPath;

      return (
        <View key={node.fullPath}>
          <Pressable
            onPress={() => {
              hapticLight();
              closeAnimated(() => onSelectTag(active ? null : node.fullPath));
            }}
            style={[
              styles.tagRow,
              {
                paddingLeft: 10 + depth * 14,
                backgroundColor: active ? colors.green : 'transparent',
              },
            ]}
          >
            <View style={styles.tagLeft}>
              {hasChildren ? (
                <Pressable
                  onPress={() => toggleCollapse(node.fullPath)}
                  hitSlop={8}
                  style={styles.chevronBtn}
                >
                  <Ionicons
                    name={isCollapsed ? 'chevron-forward' : 'chevron-down'}
                    size={13}
                    color={active ? '#fff' : colors.textMuted}
                  />
                </Pressable>
              ) : (
                <Text style={{ color: active ? '#fff' : colors.textMuted, width: 16 }}>#</Text>
              )}
              <Text
                numberOfLines={1}
                style={{ color: active ? '#fff' : colors.textSecondary, fontSize: 14, flex: 1 }}
              >
                {node.name}
              </Text>
            </View>
            <Text style={{ color: active ? '#fff' : colors.textMuted, fontSize: 12 }}>
              {node.totalCount}
            </Text>
          </Pressable>
          {hasChildren && !isCollapsed && renderTagNodes(node.children, depth + 1)}
        </View>
      );
    });
  }

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => closeAnimated()}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={styles.flex} onPress={() => closeAnimated()} />
        </Animated.View>

        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.drawer,
            {
              backgroundColor: colors.bg,
              transform: [{ translateX }],
            },
          ]}
        >
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.brandRow}>
                <Text numberOfLines={1} style={[styles.brand, { color: colors.text }]}>
                  {displayName || 'Lemon'}
                </Text>
                <View style={styles.cloudBadge}>
                  <Text style={styles.cloudText}>CLOUD</Text>
                </View>
              </View>
              <Pressable
                onPress={() => {
                  hapticLight();
                  onToggleTheme();
                }}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons
                  name={themeMode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={19}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            {/* 3 Stats */}
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: colors.text }]}>
                  {overview?.totalMemos ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>笔记</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: colors.text }]}>
                  {overview?.totalTags ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>标签</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: colors.text }]}>
                  {overview?.activeDays ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>天</Text>
              </View>
            </View>

            {/* 12x7 Heatmap */}
            <View style={styles.heatmapRow}>
              {weeks.map((week, wIdx) => (
                <View key={wIdx} style={styles.heatmapCol}>
                  {week.map((day) => {
                    const lv =
                      day.count === 0 ? 0 : day.count === 1 ? 1 : day.count === 2 ? 2 : day.count === 3 ? 3 : 4;
                    const isSelected = selectedDate === day.date;
                    return (
                      <Pressable
                        key={day.date}
                        disabled={day.count === 0}
                        onPress={() => {
                          hapticLight();
                          closeAnimated(() => onSelectDate(isSelected ? null : day.date));
                        }}
                        style={[
                          styles.heatCell,
                          {
                            backgroundColor: colors.heat[lv],
                            borderWidth: isSelected ? 1.5 : 0,
                            borderColor: colors.text,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Primary Nav */}
            <View style={styles.navGroup}>
              {(
                [
                  ['all', 'grid-outline', '全部笔记', ''],
                  ['daily', 'calendar-outline', '每日回顾', dailyBadge],
                  ['random', 'shuffle-outline', '随机漫步', ''],
                ] as const
              ).map(([view, icon, label, badge]) => {
                const active = activeView === view && !(view === 'all' && selectedTag);
                return (
                  <Pressable
                    key={view}
                    onPress={() => {
                      hapticLight();
                      closeAnimated(() => onSelectView(view));
                    }}
                    style={[
                      styles.navRow,
                      { backgroundColor: active ? colors.green : 'transparent' },
                    ]}
                  >
                    <View style={styles.navLeft}>
                      <Ionicons
                        name={icon}
                        size={17}
                        color={active ? '#fff' : colors.textSecondary}
                      />
                      <Text
                        style={{
                          color: active ? '#fff' : colors.textSecondary,
                          fontSize: 15,
                          fontWeight: active ? '600' : '400',
                        }}
                      >
                        {label}
                      </Text>
                    </View>
                    {badge ? (
                      <Text style={{ color: active ? '#fff' : colors.textMuted, fontSize: 12 }}>
                        {badge}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {/* Pinned Tags */}
            {pinnedTags.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>置顶标签</Text>
                {pinnedTags.map((t) => {
                  const active = activeView === 'all' && selectedTag === t.name;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => {
                        hapticLight();
                        closeAnimated(() => onSelectTag(active ? null : t.name));
                      }}
                      style={[
                        styles.tagRow,
                        { paddingLeft: 10, backgroundColor: active ? colors.green : 'transparent' },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{ color: active ? '#fff' : colors.textSecondary, fontSize: 14, flex: 1 }}
                      >
                        # {t.name}
                      </Text>
                      <Text style={{ color: active ? '#fff' : colors.textMuted, fontSize: 12 }}>
                        {t.memoCount}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* All Nested Tags */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>全部标签</Text>
              {tagTree.length > 0 ? (
                renderTagNodes(tagTree)
              ) : (
                <Text style={{ color: colors.textMuted, fontSize: 12, paddingHorizontal: 10 }}>
                  在笔记中输入 #标签 自动归类
                </Text>
              )}
            </View>

            {/* Trash & Account Info */}
            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeAnimated(() => onSelectView('trash'));
                }}
                style={[
                  styles.navRow,
                  { backgroundColor: activeView === 'trash' ? colors.green : 'transparent' },
                ]}
              >
                <View style={styles.navLeft}>
                  <Ionicons
                    name="trash-outline"
                    size={16}
                    color={activeView === 'trash' ? '#fff' : colors.textMuted}
                  />
                  <Text
                    style={{
                      color: activeView === 'trash' ? '#fff' : colors.textMuted,
                      fontSize: 13.5,
                    }}
                  >
                    回收站
                  </Text>
                </View>
                {trashCount > 0 && (
                  <Text
                    style={{
                      color: activeView === 'trash' ? '#fff' : colors.textMuted,
                      fontSize: 12,
                    }}
                  >
                    {trashCount}
                  </Text>
                )}
              </Pressable>

              <Text
                numberOfLines={1}
                style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 12, paddingHorizontal: 10 }}
              >
                {userEmail || 'Firestore 云同步已开启'}
              </Text>
              <Pressable
                onPress={() => closeAnimated(onLogout)}
                style={styles.logoutBtn}
              >
                <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '500' }}>退出登录</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  drawer: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    paddingTop: 50,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 18,
  },
  scrollContent: { paddingBottom: 34 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 },
  brand: { fontSize: 18, fontWeight: '700', flexShrink: 1 },
  cloudBadge: { backgroundColor: '#26282e', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  cloudText: { color: '#facc15', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  iconBtn: { padding: 6 },
  statsRow: { flexDirection: 'row', marginBottom: 16, paddingHorizontal: 6 },
  statBox: { flex: 1 },
  statNum: { fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, marginTop: 2 },
  heatmapRow: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 6,
    marginBottom: 20,
  },
  heatmapCol: { gap: 4 },
  heatCell: { width: 15, height: 15, borderRadius: 3 },
  navGroup: { gap: 4, marginBottom: 18 },
  navRow: {
    height: 41,
    borderRadius: 9,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 12, marginBottom: 6, paddingHorizontal: 10, fontWeight: '600' },
  tagRow: {
    height: 36,
    borderRadius: 8,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tagLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  chevronBtn: { width: 18, alignItems: 'center' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, marginTop: 8 },
  logoutBtn: { paddingHorizontal: 10, paddingVertical: 10 },
});
