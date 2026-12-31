import type { DailyReviewResponseDto, DailyReviewRulesDto, TagDto } from '@lemon/shared';
import { Menu, Settings2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { formatTimestamp, relativeAgeLabel } from '../lib/format';
import { RichMemoContent } from './RichMemoContent';

interface DailyReviewViewProps {
  data: DailyReviewResponseDto | undefined;
  loading: boolean;
  tags: TagDto[];
  onOpenMobileSidebar: () => void;
  onSaveRules: (rules: DailyReviewRulesDto) => Promise<void>;
  onSaveProgress: (date: string, currentIndex: number, completed: boolean) => void;
  onCreateComment: (targetMemoId: string, content: string) => Promise<void>;
  onTagClick: (tag: string) => void;
  onJumpToMemo: (memoId: string) => void;
  onOpenLightbox: (url: string, caption: string) => void;
  onGoRandomWalk: () => void;
}

const DAILY_COUNTS = [4, 8, 12, 16, 20, 24];

export const DailyReviewView: React.FC<DailyReviewViewProps> = ({
  data,
  loading,
  tags,
  onOpenMobileSidebar,
  onSaveRules,
  onSaveProgress,
  onCreateComment,
  onTagClick,
  onJumpToMemo,
  onOpenLightbox,
  onGoRandomWalk,
}) => {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [draftRules, setDraftRules] = useState<DailyReviewRulesDto>({
    scope: 'all',
    tag: null,
    rangeDays: null,
    count: 8,
  });
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const items = data?.items ?? [];
  const total = items.length;
  const currentIndex = data?.currentIndex ?? 0;
  const completed = Boolean(data?.completed);

  useEffect(() => {
    if (data?.rules) {
      setDraftRules(data.rules);
    }
  }, [data?.rules]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (rulesOpen || commentOpen || !data || total === 0 || completed) return;
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'ArrowRight') {
        handleStep(1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        handleStep(-1);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  function handleStep(delta: number) {
    if (!data || total === 0) return;
    setCommentOpen(false);
    if (delta > 0 && currentIndex >= total - 1) {
      onSaveProgress(data.date, total - 1, true);
    } else {
      const nextIdx = Math.max(0, Math.min(total - 1, currentIndex + delta));
      onSaveProgress(data.date, nextIdx, false);
    }
  }

  async function submitComment(memoId: string) {
    const trimmed = commentText.trim();
    if (!trimmed || submittingComment) return;
    setSubmittingComment(true);
    try {
      await onCreateComment(memoId, trimmed);
      setCommentText('');
      setCommentOpen(false);
    } finally {
      setSubmittingComment(false);
    }
  }

  const scopeLabels: Record<DailyReviewRulesDto['scope'], string> = {
    all: '全部内容',
    include_tag: `包含 #${data?.rules.tag || ''}`,
    exclude_tag: `排除 #${data?.rules.tag || ''}`,
    untagged: '仅无标签',
  };

  const rangeLabel = (days: number | null) => {
    if (days === null) return '全部时间';
    if (days === 365) return '1 年内';
    if (days === 180) return '6 个月内';
    if (days === 90) return '3 个月内';
    if (days === 30) return '1 个月内';
    return `${days} 天内`;
  };

  const currentMemo = !completed && total > 0 ? items[Math.min(currentIndex, total - 1)] : null;
  const progressPct =
    total === 0 ? 0 : completed ? 100 : Math.round(((currentIndex + 1) / total) * 100);

  return (
    <div className="pt-2 pb-12">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-1.5 rounded-md"
            style={{ color: 'var(--fl-text-secondary)' }}
          >
            <Menu size={18} />
          </button>
          <h1 className="text-[17px] font-bold tracking-tight">每日回顾</h1>
          {total > 0 && (
            <span
              className="text-xs px-2 py-0.5 rounded-full tabular-nums"
              style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
            >
              {completed ? `已完成 ${total}/${total}` : `第 ${currentIndex + 1} / ${total} 条`}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--fl-surface)',
            border: '1px solid var(--fl-border)',
            color: 'var(--fl-text-secondary)',
          }}
        >
          <Settings2 size={13} />
          回顾规则
        </button>
      </div>

      {data && (
        <div
          className="text-xs mb-3 flex flex-wrap items-center justify-between gap-2"
          style={{ color: 'var(--fl-text-muted)' }}
        >
          <span>
            规则：{scopeLabels[data.rules.scope]} · {rangeLabel(data.rules.rangeDays)} · 每日{' '}
            {data.rules.count} 条
          </span>
          <span className="hidden sm:inline">进度自动同步 · 支持键盘 ← / → 翻页</span>
        </div>
      )}

      {/* Progress Bar */}
      <div
        className="w-full h-1 rounded-full overflow-hidden mb-5"
        style={{ backgroundColor: 'var(--fl-border)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ backgroundColor: 'var(--fl-green)', width: `${progressPct}%` }}
        />
      </div>

      {loading ? (
        <div className="fl-card p-12 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
          加载今日回顾队列...
        </div>
      ) : total === 0 ? (
        <div className="fl-card p-12 text-center space-y-2.5">
          <div className="text-sm font-medium">当前规则下暂无可回顾的笔记</div>
          <p className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
            写下几条闪念，或放宽回顾规则后再来看看
          </p>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="px-3.5 py-1.5 rounded-lg text-xs text-white cursor-pointer"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            修改回顾规则
          </button>
        </div>
      ) : completed ? (
        <div className="fl-card fl-card-enter p-10 text-center space-y-4">
          <div
            className="w-12 h-12 rounded-full mx-auto flex items-center justify-center text-white text-xl"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            ✓
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold">今日 {total} 条回顾已完成</h2>
            <p className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
              温故知新，过往的想法正在慢慢长出新连接。
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => data && onSaveProgress(data.date, 0, false)}
              className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
            >
              重新翻看今日
            </button>
            <button
              type="button"
              onClick={onGoRandomWalk}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--fl-green)' }}
            >
              去随机漫步走走 →
            </button>
          </div>
        </div>
      ) : currentMemo ? (
        <>
          <div
            key={currentMemo.id}
            className="fl-card fl-card-enter px-6 py-6 min-h-[290px] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className="px-2 py-0.5 rounded font-medium"
                    style={{
                      backgroundColor: 'var(--fl-green-soft)',
                      color: 'var(--fl-green-text)',
                    }}
                  >
                    {relativeAgeLabel(currentMemo.createdAt)}
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--fl-text-muted)' }}>
                    {formatTimestamp(currentMemo.createdAt)}
                  </span>
                </div>
              </div>

              <RichMemoContent
                content={currentMemo.content}
                onTagClick={onTagClick}
                className="text-[15.5px] leading-[1.85] break-words"
              />

              {currentMemo.attachments.length > 0 && (
                <div
                  className={`mt-3 grid ${
                    currentMemo.attachments.length === 1 ? 'grid-cols-1 max-w-[340px]' : 'grid-cols-2'
                  } gap-2`}
                >
                  {currentMemo.attachments.map((att) => (
                    <img
                      key={att.id}
                      src={att.url}
                      alt={att.filename}
                      onClick={() => onOpenLightbox(att.url, att.filename)}
                      className="w-full rounded-md cursor-zoom-in object-cover"
                      style={{ border: '1px solid var(--fl-border)', maxHeight: '220px' }}
                    />
                  ))}
                </div>
              )}

              {currentMemo.incomingLinks.length > 0 && (
                <div className="mt-4 pt-3 text-xs space-y-1.5" style={{ borderTop: '1px dashed var(--fl-border)' }}>
                  <div style={{ color: 'var(--fl-text-muted)' }}>
                    已有 {currentMemo.incomingLinks.length} 条批注 / 反向关联：
                  </div>
                  {currentMemo.incomingLinks.map((b) => (
                    <div
                      key={b.id}
                      onClick={() => onJumpToMemo(b.memoId)}
                      className="p-2 rounded-md cursor-pointer"
                      style={{ backgroundColor: 'var(--fl-subtle)' }}
                    >
                      {b.snippet}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {commentOpen && (
              <div
                className="mt-5 pt-4 space-y-2.5"
                style={{ borderTop: '1px dashed var(--fl-border-strong)' }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--fl-green-text)' }}>
                  给这条回顾写一条新批注（自动建立双向关联）：
                </div>
                <textarea
                  rows={2}
                  autoFocus
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="此刻重读的新想法是..."
                  className="w-full p-2.5 rounded-lg text-sm outline-none resize-none"
                  style={{
                    backgroundColor: 'var(--fl-bg)',
                    border: '1.5px solid var(--fl-green)',
                    color: 'var(--fl-text)',
                  }}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCommentOpen(false)}
                    className="px-3 py-1 rounded text-xs cursor-pointer"
                    style={{ color: 'var(--fl-text-muted)' }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={submittingComment || !commentText.trim()}
                    onClick={() => void submitComment(currentMemo.id)}
                    className="px-3.5 py-1 rounded text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--fl-green)' }}
                  >
                    {submittingComment ? '发送中...' : '发送批注'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 mt-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => handleStep(-1)}
              className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--fl-surface)',
                border: '1px solid var(--fl-border)',
                color: 'var(--fl-text)',
              }}
            >
              ← 上一条
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCommentOpen((v) => !v)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--fl-green-soft)',
                  color: 'var(--fl-green-text)',
                }}
              >
                写批注
              </button>
              <button
                type="button"
                onClick={() => onJumpToMemo(currentMemo.id)}
                className="px-3 py-2 rounded-lg text-xs cursor-pointer"
                style={{
                  backgroundColor: 'var(--fl-surface)',
                  border: '1px solid var(--fl-border)',
                  color: 'var(--fl-text-secondary)',
                }}
              >
                定位原卡片
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleStep(1)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--fl-green)' }}
            >
              {currentIndex === total - 1 ? '完成今日回顾 ✓' : '下一条 →'}
            </button>
          </div>
        </>
      ) : null}

      {/* Rules Modal */}
      {rulesOpen && (
        <div
          onClick={() => setRulesOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--fl-popover)',
              border: '1px solid var(--fl-border)',
              boxShadow: 'var(--fl-popover-shadow)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">每日回顾规则设置</h2>
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="text-xs cursor-pointer"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                  回顾条件
                </label>
                <select
                  value={draftRules.scope}
                  onChange={(e) =>
                    setDraftRules((prev) => ({
                      ...prev,
                      scope: e.target.value as DailyReviewRulesDto['scope'],
                      tag:
                        (e.target.value === 'include_tag' || e.target.value === 'exclude_tag') &&
                        !prev.tag
                          ? tags[0]?.name ?? null
                          : prev.tag,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg outline-none"
                  style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
                >
                  <option value="all">全部内容</option>
                  <option value="include_tag">包含指定标签</option>
                  <option value="exclude_tag">排除指定标签</option>
                  <option value="untagged">仅无标签笔记</option>
                </select>
              </div>

              {(draftRules.scope === 'include_tag' || draftRules.scope === 'exclude_tag') && (
                <div>
                  <label className="block mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                    指定标签
                  </label>
                  <select
                    value={draftRules.tag || ''}
                    onChange={(e) =>
                      setDraftRules((prev) => ({ ...prev, tag: e.target.value || null }))
                    }
                    className="w-full px-3 py-2 rounded-lg outline-none"
                    style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
                  >
                    {tags.map((t) => (
                      <option key={t.id} value={t.name}>
                        #{t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                  时间范围
                </label>
                <select
                  value={draftRules.rangeDays === null ? 'all' : String(draftRules.rangeDays)}
                  onChange={(e) =>
                    setDraftRules((prev) => ({
                      ...prev,
                      rangeDays: e.target.value === 'all' ? null : Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg outline-none"
                  style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
                >
                  <option value="all">全部时间</option>
                  <option value="365">1 年内</option>
                  <option value="180">6 个月内</option>
                  <option value="90">3 个月内</option>
                  <option value="30">1 个月内</option>
                </select>
              </div>

              <div>
                <label className="block mb-1.5" style={{ color: 'var(--fl-text-muted)' }}>
                  每日回顾条数
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {DAILY_COUNTS.map((n) => {
                    const active = draftRules.count === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setDraftRules((prev) => ({ ...prev, count: n }))}
                        className="py-1.5 rounded-lg font-medium tabular-nums cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--fl-green)' : 'var(--fl-subtle)',
                          color: active ? '#fff' : 'var(--fl-text-secondary)',
                        }}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              className="flex justify-end gap-2 pt-2"
              style={{ borderTop: '1px solid var(--fl-border)' }}
            >
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                style={{ color: 'var(--fl-text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSaveRules(draftRules);
                  setRulesOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--fl-green)' }}
              >
                保存规则
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
