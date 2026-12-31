import { buildMemoSnippet, type TagDto } from '@lemon/shared';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { memosApi, type MemoFilterParams } from '../api/client';
import { formatTimestamp } from '../lib/format';

interface CommandSearchModalProps {
  open: boolean;
  initialFilters: MemoFilterParams;
  tags: TagDto[];
  onClose: () => void;
  onApplyToMain: (filters: MemoFilterParams) => void;
  onJumpToMemo: (memoId: string) => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  open,
  initialFilters,
  tags,
  onClose,
  onApplyToMain,
  onJumpToMemo,
}) => {
  const [q, setQ] = useState(initialFilters.q || '');
  const [tag, setTag] = useState(initialFilters.tag || '');
  const [hasImages, setHasImages] = useState(Boolean(initialFilters.hasImages));
  const [hasLinks, setHasLinks] = useState(Boolean(initialFilters.hasLinks));
  const [pinnedOnly, setPinnedOnly] = useState(Boolean(initialFilters.pinnedOnly));
  const [onThisDay, setOnThisDay] = useState(Boolean(initialFilters.onThisDay));

  useEffect(() => {
    if (open) {
      setQ(initialFilters.q || '');
      setTag(initialFilters.tag || '');
      setHasImages(Boolean(initialFilters.hasImages));
      setHasLinks(Boolean(initialFilters.hasLinks));
      setPinnedOnly(Boolean(initialFilters.pinnedOnly));
      setOnThisDay(Boolean(initialFilters.onThisDay));
    }
  }, [open, initialFilters]);

  const queryParams: MemoFilterParams = {
    q: q.trim() || undefined,
    tag: tag || undefined,
    hasImages,
    hasLinks,
    pinnedOnly,
    onThisDay,
    limit: 20,
  };

  const { data, isFetching } = useQuery({
    queryKey: ['cmd-search', queryParams],
    queryFn: () => memosApi.list(queryParams),
    enabled: open,
  });

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/45"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--fl-popover)',
          border: '1px solid var(--fl-border)',
          boxShadow: 'var(--fl-popover-shadow)',
        }}
      >
        <div
          className="flex items-center gap-2.5 px-4 py-3"
          style={{ borderBottom: '1px solid var(--fl-border)' }}
        >
          <Search size={16} style={{ color: 'var(--fl-green)' }} />
          <input
            type="text"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onApplyToMain(queryParams);
                onClose();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="全文检索笔记内容、多级 #标签（SQLite FTS5）..."
            className="flex-1 bg-transparent outline-none text-sm"
            style={{ color: 'var(--fl-text)' }}
          />
          <span
            className="text-xs px-1.5 py-0.5 rounded"
            style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text-muted)' }}
          >
            Esc
          </span>
        </div>

        <div
          className="px-4 py-2.5 flex flex-wrap items-center gap-1.5 text-xs"
          style={{ borderBottom: '1px solid var(--fl-border)', backgroundColor: 'var(--fl-bg)' }}
        >
          {(
            [
              ['含图片', hasImages, () => setHasImages((v) => !v)],
              ['含关联', hasLinks, () => setHasLinks((v) => !v)],
              ['仅置顶', pinnedOnly, () => setPinnedOnly((v) => !v)],
              ['去年今日', onThisDay, () => setOnThisDay((v) => !v)],
            ] as const
          ).map(([label, active, toggle]) => (
            <button
              key={label}
              type="button"
              onClick={toggle}
              className="px-2 py-0.5 rounded-md cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--fl-green-soft)' : 'var(--fl-surface)',
                border: `1px solid ${active ? 'var(--fl-green)' : 'var(--fl-border)'}`,
                color: active ? 'var(--fl-green-text)' : 'var(--fl-text-secondary)',
              }}
            >
              {label}
            </button>
          ))}

          <select
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className="ml-auto px-2 py-0.5 rounded-md text-xs outline-none"
            style={{
              backgroundColor: 'var(--fl-surface)',
              border: '1px solid var(--fl-border)',
              color: 'var(--fl-text)',
            }}
          >
            <option value="">全部标签</option>
            {tags.map((t) => (
              <option key={t.id} value={t.name}>
                #{t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2.5 space-y-1.5">
          {isFetching && !data ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
              检索中...
            </div>
          ) : data && data.items.length > 0 ? (
            data.items.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onClose();
                  onJumpToMemo(m.id);
                }}
                className="w-full text-left p-3 rounded-lg hover:bg-black/5 space-y-1 cursor-pointer"
              >
                <div
                  className="flex items-center justify-between text-xs"
                  style={{ color: 'var(--fl-text-muted)' }}
                >
                  <span className="tabular-nums">{formatTimestamp(m.createdAt)}</span>
                  <span>
                    {m.tags
                      .slice(0, 2)
                      .map((t) => `#${t}`)
                      .join(' ')}
                  </span>
                </div>
                <div className="text-[13.5px] leading-relaxed" style={{ color: 'var(--fl-text)' }}>
                  {buildMemoSnippet(m.content, 110)}
                </div>
              </button>
            ))
          ) : (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
              未找到匹配的笔记
            </div>
          )}
        </div>

        <div
          className="px-4 py-2 flex items-center justify-between text-xs"
          style={{ borderTop: '1px solid var(--fl-border)', color: 'var(--fl-text-muted)' }}
        >
          <span>命中 {data?.total ?? 0} 条笔记</span>
          <button
            type="button"
            onClick={() => {
              onApplyToMain(queryParams);
              onClose();
            }}
            className="font-medium cursor-pointer"
            style={{ color: 'var(--fl-green-text)' }}
          >
            应用到主列表 ↵
          </button>
        </div>
      </div>
    </div>
  );
};
