import { Filter, Menu, Search, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { MemoFilterParams } from '../api/client';

interface TopSearchBarProps {
  heading: string;
  filters: MemoFilterParams;
  totalCount: number;
  recentSearches: string[];
  onOpenMobileSidebar: () => void;
  onChangeFilters: (updater: (prev: MemoFilterParams) => MemoFilterParams) => void;
  onSaveRecentSearch: (kw: string) => void;
  onOpenCommandSearch: () => void;
  onResetFilters: () => void;
}

export const TopSearchBar: React.FC<TopSearchBarProps> = ({
  heading,
  filters,
  totalCount,
  recentSearches,
  onOpenMobileSidebar,
  onChangeFilters,
  onSaveRecentSearch,
  onOpenCommandSearch,
  onResetFilters,
}) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
        setSearchDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const hasBoolFilters = Boolean(
    filters.hasImages ||
      filters.hasLinks ||
      filters.pinnedOnly ||
      filters.untaggedOnly ||
      filters.onThisDay,
  );
  const hasAnyActive = Boolean(filters.q || filters.tag || filters.date || hasBoolFilters);

  return (
    <div ref={barRef}>
      <div
        className="sticky top-0 z-20 pt-2 pb-3 flex items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--fl-bg)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-1.5 rounded-md"
            style={{ color: 'var(--fl-text-secondary)' }}
          >
            <Menu size={18} />
          </button>
          <h1 className="text-[17px] font-bold truncate tracking-tight">{heading}</h1>

          {/* Filter Funnel Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterOpen((v) => !v);
                setSearchDropdownOpen(false);
              }}
              className="p-1.5 rounded-md flex items-center gap-1 text-xs cursor-pointer hover:bg-black/5"
              style={{ color: 'var(--fl-text-muted)' }}
              title="筛选与排序"
            >
              <Filter size={14} />
              {hasBoolFilters && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--fl-green)' }}
                />
              )}
            </button>

            {filterOpen && (
              <div
                className="absolute left-0 top-9 w-60 rounded-xl p-3 space-y-3 z-40"
                style={{
                  backgroundColor: 'var(--fl-popover)',
                  border: '1px solid var(--fl-border)',
                  boxShadow: 'var(--fl-popover-shadow)',
                }}
              >
                <div>
                  <div className="text-xs mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                    筛选条件
                  </div>
                  <div className="space-y-1 text-xs">
                    {(
                      [
                        ['hasImages', '仅含图片'],
                        ['hasLinks', '仅含关联 / 批注'],
                        ['pinnedOnly', '仅看置顶卡片'],
                        ['untaggedOnly', '仅无标签笔记'],
                        ['onThisDay', '去年今日'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer"
                        style={{ backgroundColor: 'var(--fl-subtle)' }}
                      >
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(filters[key])}
                          onChange={(e) =>
                            onChangeFilters((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="accent-[#30cf79]"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="pt-2" style={{ borderTop: '1px solid var(--fl-border)' }}>
                  <div className="text-xs mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                    排序方式
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {(
                      [
                        ['desc', '最新优先 ↓'],
                        ['asc', '最早优先 ↑'],
                      ] as const
                    ).map(([ord, label]) => {
                      const active = (filters.sort ?? 'desc') === ord;
                      return (
                        <button
                          key={ord}
                          type="button"
                          onClick={() => onChangeFilters((prev) => ({ ...prev, sort: ord }))}
                          className="py-1.5 rounded-md font-medium cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--fl-green)' : 'var(--fl-subtle)',
                            color: active ? '#fff' : 'var(--fl-text-secondary)',
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Top-Right Search Input + ⌘K */}
        <div className="relative w-[210px] sm:w-[270px]">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--fl-text-muted)' }}
          />
          <input
            type="text"
            value={filters.q || ''}
            onChange={(e) => onChangeFilters((prev) => ({ ...prev, q: e.target.value }))}
            onFocus={() => {
              setSearchDropdownOpen(true);
              setFilterOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filters.q?.trim()) {
                onSaveRecentSearch(filters.q.trim());
                setSearchDropdownOpen(false);
              } else if (e.key === 'Escape') {
                setSearchDropdownOpen(false);
                e.currentTarget.blur();
              }
            }}
            placeholder="搜索笔记、标签..."
            className="w-full h-[34px] pl-8 pr-14 rounded-lg text-[13px] outline-none"
            style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {filters.q && (
              <button
                type="button"
                onClick={() => onChangeFilters((prev) => ({ ...prev, q: '' }))}
                className="p-0.5 rounded hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                <X size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchDropdownOpen(false);
                onOpenCommandSearch();
              }}
              className="text-[11px] px-1.5 py-0.5 rounded font-mono cursor-pointer"
              style={{
                backgroundColor: 'var(--fl-surface)',
                border: '1px solid var(--fl-border)',
                color: 'var(--fl-text-muted)',
              }}
              title="高级搜索 (⌘K / Ctrl+K)"
            >
              ⌘K
            </button>
          </div>

          {searchDropdownOpen && (
            <div
              className="absolute right-0 top-10 w-[300px] sm:w-[320px] rounded-xl p-3 z-40 space-y-2.5"
              style={{
                backgroundColor: 'var(--fl-popover)',
                border: '1px solid var(--fl-border)',
                boxShadow: 'var(--fl-popover-shadow)',
              }}
            >
              <div
                className="flex items-center justify-between text-xs"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                <span>最近检索</span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchDropdownOpen(false);
                    onOpenCommandSearch();
                  }}
                  className="cursor-pointer"
                  style={{ color: 'var(--fl-green-text)' }}
                >
                  高级搜索 →
                </button>
              </div>
              {recentSearches.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => {
                        onChangeFilters((prev) => ({ ...prev, q: kw }));
                        setSearchDropdownOpen(false);
                      }}
                      className="text-xs px-2 py-1 rounded-md cursor-pointer"
                      style={{
                        backgroundColor: 'var(--fl-subtle)',
                        color: 'var(--fl-text-secondary)',
                      }}
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
                  输入关键词并回车保存搜索历史
                </div>
              )}

              <div
                className="pt-2 flex flex-wrap gap-1.5"
                style={{ borderTop: '1px solid var(--fl-border)' }}
              >
                {(
                  [
                    ['hasImages', '有图片'],
                    ['hasLinks', '有引用/批注'],
                    ['untaggedOnly', '无标签'],
                    ['onThisDay', '去年今日'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onChangeFilters((prev) => ({ ...prev, [key]: !prev[key] }));
                      setSearchDropdownOpen(false);
                    }}
                    className="text-xs px-2 py-1 rounded-md cursor-pointer"
                    style={{
                      backgroundColor: filters[key] ? 'var(--fl-green-soft)' : 'var(--fl-subtle)',
                      color: filters[key] ? 'var(--fl-green-text)' : 'var(--fl-text-secondary)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Filter Capsules Bar */}
      {hasAnyActive && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 mb-3 px-3 py-2 rounded-lg text-xs"
          style={{ backgroundColor: 'var(--fl-subtle)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {filters.q && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-hl-bg)', color: 'var(--fl-hl-text)' }}
              >
                搜索: “{filters.q}”
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, q: '' }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.tag && (
              <span className="fl-tag inline-flex items-center gap-1">
                #{filters.tag}
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, tag: null }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.date && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
              >
                {filters.date}
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, date: null }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.hasImages && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-surface)', border: '1px solid var(--fl-border)' }}
              >
                有图片
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, hasImages: false }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.hasLinks && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-surface)', border: '1px solid var(--fl-border)' }}
              >
                有引用/批注
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, hasLinks: false }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.pinnedOnly && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-surface)', border: '1px solid var(--fl-border)' }}
              >
                已置顶
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, pinnedOnly: false }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.untaggedOnly && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-surface)', border: '1px solid var(--fl-border)' }}
              >
                无标签
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, untaggedOnly: false }))}
                >
                  ✕
                </button>
              </span>
            )}
            {filters.onThisDay && (
              <span
                className="px-2 py-0.5 rounded inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
              >
                去年今日
                <button
                  type="button"
                  onClick={() => onChangeFilters((prev) => ({ ...prev, onThisDay: false }))}
                >
                  ✕
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="tabular-nums" style={{ color: 'var(--fl-text-muted)' }}>
              找到 {totalCount} 条
            </span>
            <button
              type="button"
              onClick={onResetFilters}
              className="font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--fl-green-text)' }}
            >
              清除全部
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
