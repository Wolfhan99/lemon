import { Ionicons } from '@expo/vector-icons';
import type { HeatmapDayDto, StatsOverviewDto, TagDto, TagTreeNode } from '@lemon/shared';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getActiveSession } from '../lib/api';
import type { ThemeColors, ThemeMode } from '../lib/theme';

export type MobileView = 'all' | 'daily' | 'random' | 'trash';

interface DrawerMenuProps {
  visible: boolean;
  colors: ThemeColors;
  themeMode: ThemeMode;
  displayName: string;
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
  const pinnedTags = tags.filter((t) => t.isPinned);

  // Organize 84 days into 12 columns of 7 rows (Mon->Sun column-major like flomo)
  const weeks: HeatmapDayDto[][] = [];
  for (let i = 0; i < heatmapDays.length; i += 7) {
    weeks.push(heatmapDays.slice(i, i + 7));
  }

  function toggleCollapse(path: string) {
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
              onSelectTag(active ? null : node.fullPath);
              onClose();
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.drawer, { backgroundColor: colors.bg }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.brandRow}>
                <Text style={[styles.brand, { color: colors.text }]}>{displayName || 'Lemon'}</Text>
                <View style={styles.vpsBadge}>
                  <Text style={styles.vpsText}>VPS</Text>
                </View>
              </View>
              <Pressable onPress={onToggleTheme} hitSlop={8} style={styles.iconBtn}>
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
                <Text style={[styles.statNum, { color: colors.textSecondary }]}>
                  {overview?.totalMemos ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>笔记</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: colors.textSecondary }]}>
                  {overview?.totalTags ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>标签</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: colors.textSecondary }]}>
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
                          onSelectDate(isSelected ? null : day.date);
                          onClose();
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
                      onSelectView(view);
                      onClose();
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
                        onSelectTag(active ? null : t.name);
                        onClose();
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
              {renderTagNodes(tagTree)}
            </View>

            {/* Trash & Server Info */}
            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              <Pressable
                onPress={() => {
                  onSelectView('trash');
                  onClose();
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
                      fontSize: 13,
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
                style={{ color: colors.textMuted, fontSize: 11, marginTop: 10, paddingHorizontal: 10 }}
              >
                {getActiveSession()?.serverUrl || ''}
              </Text>
              <Pressable onPress={onLogout} style={styles.logoutBtn}>
                <Text style={{ color: colors.danger, fontSize: 13 }}>退出登录 / 切换服务器</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
        <Pressable style={styles.dimArea} onPress={onClose} />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.4)' },
  drawer: { width: 288, height: '100%', paddingTop: 48, paddingHorizontal: 14 },
  dimArea: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brand: { fontSize: 18, fontWeight: '700' },
  vpsBadge: { backgroundColor: '#323232', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  vpsText: { color: '#facc15', fontSize: 10, fontWeight: '700' },
  iconBtn: { padding: 6 },
  statsRow: { flexDirection: 'row', marginBottom: 16, paddingHorizontal: 6 },
  statBox: { flex: 1 },
  statNum: { fontSize: 21, fontWeight: '700' },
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
    height: 40,
    borderRadius: 7,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 12, marginBottom: 6, paddingHorizontal: 10 },
  tagRow: {
    height: 36,
    borderRadius: 6,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tagLeft: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  chevronBtn: { width: 18, alignItems: 'center' },
  footer: { borderTopWidth: 1, paddingTop: 10, marginTop: 8 },
  logoutBtn: { paddingHorizontal: 10, paddingVertical: 10 },
});
