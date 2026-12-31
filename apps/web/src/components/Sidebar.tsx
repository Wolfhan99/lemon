import type { HeatmapDayDto, StatsOverviewDto, TagDto, TagTreeNode } from '@lemon/shared';
import {
  CalendarClock,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Settings,
  Shuffle,
  Sun,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatLocalDateOnly } from '../lib/format';

export type MainPage = 'all' | 'daily' | 'random' | 'trash';

interface SidebarProps {
  displayName: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenStats: () => void;
  overview: StatsOverviewDto | undefined;
  heatmapDays: HeatmapDayDto[];
  tags: TagDto[];
  tagTree: TagTreeNode[];
  trashCount: number;
  dailyProgressLabel: string;
  activePage: MainPage;
  selectedTag: string | null;
  selectedDate: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectPage: (page: MainPage) => void;
  onSelectTag: (tag: string | null) => void;
  onSelectDate: (date: string | null) => void;
  onTogglePinTag: (tag: TagDto) => void;
  onRenameTag: (tag: TagDto) => void;
  onDeleteTag: (tag: TagDto, mode: 'remove_tag_only' | 'trash_memos') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  displayName,
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenStats,
  overview,
  heatmapDays,
  tags,
  tagTree,
  trashCount,
  dailyProgressLabel,
  activePage,
  selectedTag,
  selectedDate,
  mobileOpen,
  onCloseMobile,
  onSelectPage,
  onSelectTag,
  onSelectDate,
  onTogglePinTag,
  onRenameTag,
  onDeleteTag,
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [hoverHeat, setHoverHeat] = useState<{ date: string; count: number; x: number; y: number } | null>(
    null,
  );
  const [tagMenuId, setTagMenuId] = useState<string | null>(null);

  const todayStr = formatLocalDateOnly(Date.now());
  const tagByName = useMemo(() => new Map(tags.map((t) => [t.name, t])), [tags]);
  const pinnedTags = useMemo(() => tags.filter((t) => t.isPinned), [tags]);

  const monthLabels = useMemo(() => {
    if (heatmapDays.length === 0) return ['', '', ''];
    const picks = [0, Math.floor(heatmapDays.length / 2), heatmapDays.length - 1];
    return picks.map((i) => {
      const d = heatmapDays[i]?.date;
      if (!d) return '';
      return `${Number(d.slice(5, 7))}月`;
    });
  }, [heatmapDays]);

  function toggleCollapse(path: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function renderTreeNodes(nodes: TagTreeNode[], depth = 0): React.ReactNode {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsed.has(node.fullPath);
      const isActive = activePage === 'all' && selectedTag === node.fullPath;
      const directTag = tagByName.get(node.fullPath);

      return (
        <div key={node.fullPath} className="relative">
          <div
            onClick={() => {
              onSelectTag(selectedTag === node.fullPath ? null : node.fullPath);
              onCloseMobile();
            }}
            className={`group fl-tag-row pr-2 ${isActive ? 'fl-tag-row-active' : ''}`}
            style={{
              paddingLeft: `${6 + depth * 14}px`,
              color: isActive ? '#fff' : 'var(--fl-text-secondary)',
            }}
          >
            <div className="flex items-center gap-1 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapse(node.fullPath);
                  }}
                  className="w-4 h-4 flex items-center justify-center opacity-60 hover:opacity-100"
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="w-4 inline-block text-center opacity-55">#</span>
              )}
              <span className="truncate">{node.name}</span>
            </div>

            <div className="flex items-center gap-1 shrink-0 text-xs">
              {directTag && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTagMenuId(tagMenuId === directTag.id ? null : directTag.id);
                  }}
                  className="hidden group-hover:flex w-5 h-5 items-center justify-center rounded hover:bg-black/10"
                  title="标签操作"
                >
                  <MoreHorizontal size={13} />
                </button>
              )}
              <span className="tabular-nums opacity-55 group-hover:hidden">{node.totalCount}</span>
            </div>
          </div>

          {directTag && tagMenuId === directTag.id && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-1 top-8 z-40 w-36 rounded-lg py-1 text-xs"
              style={{
                backgroundColor: 'var(--fl-popover)',
                border: '1px solid var(--fl-border)',
                boxShadow: 'var(--fl-popover-shadow)',
                color: 'var(--fl-text)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setTagMenuId(null);
                  onTogglePinTag(directTag);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-black/5"
              >
                {directTag.isPinned ? '取消置顶' : '置顶标签'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTagMenuId(null);
                  onRenameTag(directTag);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-black/5"
              >
                重命名
              </button>
              <button
                type="button"
                onClick={() => {
                  setTagMenuId(null);
                  onDeleteTag(directTag, 'remove_tag_only');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-black/5 text-red-500"
              >
                仅移除标签
              </button>
            </div>
          )}

          {hasChildren && !isCollapsed && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });
  }

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-black/35 md:hidden"
        />
      )}

      <aside
        onClick={() => setTagMenuId(null)}
        className={`w-[244px] shrink-0 ${
          mobileOpen ? 'flex' : 'hidden'
        } md:flex flex-col fixed md:sticky top-0 left-0 h-screen overflow-y-auto pt-4 pb-8 pr-4 pl-3 md:pl-1 z-30 select-none`}
        style={{ backgroundColor: 'var(--fl-bg)' }}
      >
        {/* Top User Row */}
        <div className="flex items-center justify-between mb-5 px-1">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 text-left cursor-pointer"
          >
            <span className="font-bold text-[16px] tracking-tight" style={{ color: 'var(--fl-text)' }}>
              {displayName || 'Lemon'}
            </span>
            <span
              className="text-[11px] font-semibold px-1.5 py-[1px] rounded"
              style={{ backgroundColor: '#323232', color: '#facc15' }}
            >
              CLOUD
            </span>
            <ChevronDown size={13} style={{ color: 'var(--fl-text-muted)' }} />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-1.5 rounded-md transition-colors hover:bg-black/5 cursor-pointer"
              style={{ color: 'var(--fl-text-muted)' }}
              title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 rounded-md transition-colors hover:bg-black/5 cursor-pointer"
              style={{ color: 'var(--fl-text-muted)' }}
              title="设置"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>

        {/* 3 Big Stats Numbers */}
        <div className="grid grid-cols-3 gap-2 px-1 mb-4">
          <button
            type="button"
            onClick={onOpenStats}
            className="text-left cursor-pointer group"
            title="点击查看月度记录统计"
          >
            <div
              className="text-[22px] font-bold tabular-nums leading-none group-hover:opacity-80"
              style={{ color: 'var(--fl-text-secondary)' }}
            >
              {overview?.totalMemos ?? 0}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--fl-text-muted)' }}>
              笔记
            </div>
          </button>
          <button
            type="button"
            onClick={onOpenStats}
            className="text-left cursor-pointer group"
            title="点击查看月度记录统计"
          >
            <div
              className="text-[22px] font-bold tabular-nums leading-none group-hover:opacity-80"
              style={{ color: 'var(--fl-text-secondary)' }}
            >
              {overview?.totalTags ?? 0}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--fl-text-muted)' }}>
              标签
            </div>
          </button>
          <button
            type="button"
            onClick={onOpenStats}
            className="text-left cursor-pointer group"
            title="点击查看月度记录统计"
          >
            <div
              className="text-[22px] font-bold tabular-nums leading-none group-hover:opacity-80"
              style={{ color: 'var(--fl-text-secondary)' }}
            >
              {overview?.activeDays ?? 0}
            </div>
            <div className="text-xs mt-1.5" style={{ color: 'var(--fl-text-muted)' }}>
              天
            </div>
          </button>
        </div>

        {/* 12x7 Column-Major Heatmap */}
        <div className="px-1 mb-5 relative">
          <div className="fl-heatmap-grid">
            {heatmapDays.map((day) => {
              const lv =
                day.count === 0 ? 0 : day.count === 1 ? 1 : day.count === 2 ? 2 : day.count === 3 ? 3 : 4;
              const isSelected = selectedDate === day.date;
              const isToday = day.date === todayStr;
              const boxShadow = isSelected
                ? '0 0 0 1.5px var(--fl-text)'
                : isToday
                  ? '0 0 0 1.2px var(--fl-green-text)'
                  : undefined;

              return (
                <div
                  key={day.date}
                  className={`fl-heat-cell ${day.count > 0 ? 'clickable' : ''}`}
                  style={{ backgroundColor: `var(--fl-heat-${lv})`, boxShadow }}
                  onClick={() => {
                    if (day.count > 0) {
                      onSelectDate(isSelected ? null : day.date);
                      onCloseMobile();
                    }
                  }}
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoverHeat({
                      date: day.date,
                      count: day.count,
                      x: rect.left + rect.width / 2,
                      y: rect.top - 8,
                    });
                  }}
                  onMouseLeave={() => setHoverHeat(null)}
                />
              );
            })}
          </div>
          <div
            className="flex items-center justify-between mt-1.5 text-xs"
            style={{ color: 'var(--fl-text-muted)', width: '212px' }}
          >
            <span>{monthLabels[0]}</span>
            <span>{monthLabels[1]}</span>
            <span>{monthLabels[2]}</span>
          </div>

          {hoverHeat && (
            <div
              className="fixed z-50 px-2.5 py-1 rounded text-xs text-white pointer-events-none -translate-x-1/2 -translate-y-full"
              style={{
                left: hoverHeat.x,
                top: hoverHeat.y,
                backgroundColor: '#262626',
                boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
              }}
            >
              {hoverHeat.date} · {hoverHeat.count} 条笔记
            </div>
          )}
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1 mb-5">
          <div
            onClick={() => {
              onSelectPage('all');
              onCloseMobile();
            }}
            className={`fl-nav-item ${activePage === 'all' && !selectedTag ? 'fl-nav-active' : ''}`}
            style={{
              color: activePage === 'all' && !selectedTag ? '#fff' : 'var(--fl-text-secondary)',
            }}
          >
            <span className="flex items-center gap-2.5">
              <LayoutGrid size={15} />
              全部笔记
            </span>
          </div>

          <div
            onClick={() => {
              onSelectPage('daily');
              onCloseMobile();
            }}
            className={`fl-nav-item ${activePage === 'daily' ? 'fl-nav-active' : ''}`}
            style={{ color: activePage === 'daily' ? '#fff' : 'var(--fl-text-secondary)' }}
          >
            <span className="flex items-center gap-2.5">
              <CalendarClock size={15} />
              每日回顾
            </span>
            {dailyProgressLabel && (
              <span className="text-xs tabular-nums opacity-80">{dailyProgressLabel}</span>
            )}
          </div>

          <div
            onClick={() => {
              onSelectPage('random');
              onCloseMobile();
            }}
            className={`fl-nav-item ${activePage === 'random' ? 'fl-nav-active' : ''}`}
            style={{ color: activePage === 'random' ? '#fff' : 'var(--fl-text-secondary)' }}
          >
            <span className="flex items-center gap-2.5">
              <Shuffle size={15} />
              随机漫步
            </span>
          </div>
        </nav>

        {/* Pinned Tags */}
        {pinnedTags.length > 0 && (
          <div className="mb-4">
            <div className="text-xs px-2 mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
              置顶标签
            </div>
            <div className="space-y-0.5">
              {pinnedTags.map((tag) => {
                const isActive = activePage === 'all' && selectedTag === tag.name;
                return (
                  <div
                    key={tag.id}
                    onClick={() => {
                      onSelectTag(selectedTag === tag.name ? null : tag.name);
                      onCloseMobile();
                    }}
                    className={`group fl-tag-row px-2.5 ${isActive ? 'fl-tag-row-active' : ''}`}
                    style={{ color: isActive ? '#fff' : 'var(--fl-text-secondary)' }}
                  >
                    <span className="truncate flex items-center gap-1.5">
                      <span className="opacity-70">#</span>
                      {tag.name}
                    </span>
                    <span className="flex items-center gap-1 shrink-0 text-xs">
                      <span className="tabular-nums opacity-65 group-hover:hidden">
                        {tag.memoCount}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePinTag(tag);
                        }}
                        className="hidden group-hover:inline-block px-1"
                        title="取消置顶"
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Hierarchical Tag Tree */}
        <div className="flex-1 mb-4">
          <div className="text-xs px-2 mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
            全部标签
          </div>
          {tagTree.length > 0 ? (
            <div className="space-y-0.5">{renderTreeNodes(tagTree)}</div>
          ) : (
            <div className="text-xs px-2 py-2" style={{ color: 'var(--fl-text-muted)' }}>
              在笔记中输入 #标签 自动生成
            </div>
          )}
        </div>

        {/* Trash Entry */}
        <div className="pt-2" style={{ borderTop: '1px solid var(--fl-border)' }}>
          <div
            onClick={() => {
              onSelectPage('trash');
              onCloseMobile();
            }}
            className={`fl-nav-item text-xs ${activePage === 'trash' ? 'fl-nav-active' : ''}`}
            style={{ color: activePage === 'trash' ? '#fff' : 'var(--fl-text-muted)' }}
          >
            <span className="flex items-center gap-2">
              <Trash2 size={14} />
              回收站
            </span>
            {trashCount > 0 && <span className="tabular-nums">{trashCount}</span>}
          </div>
        </div>
      </aside>
    </>
  );
};
