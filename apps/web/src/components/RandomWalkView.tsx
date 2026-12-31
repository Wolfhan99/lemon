import type { RandomWalkPostcardDto, RandomWalkStepDto } from '@lemon/shared';
import { Menu } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { reviewApi } from '../api/client';
import { formatTimestamp } from '../lib/format';
import { RichMemoContent } from './RichMemoContent';

interface RandomWalkViewProps {
  onOpenMobileSidebar: () => void;
  onCreateComment: (targetMemoId: string, content: string) => Promise<void>;
  onTagClick: (tag: string) => void;
  onOpenLightbox: (url: string, caption: string) => void;
  onGoAllMemos: () => void;
}

export const RandomWalkView: React.FC<RandomWalkViewProps> = ({
  onOpenMobileSidebar,
  onCreateComment,
  onTagClick,
  onOpenLightbox,
  onGoAllMemos,
}) => {
  const [trail, setTrail] = useState<RandomWalkStepDto[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);
  const [postcard, setPostcard] = useState<RandomWalkPostcardDto | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  async function startFreshWalk() {
    setLoading(true);
    setPostcard(null);
    setCommentOpen(false);
    try {
      const { step } = await reviewApi.nextWalk({ visitedMemoIds: [], stepCount: 0 });
      if (step) {
        setTrail([step]);
        setCursor(0);
      } else {
        setTrail([]);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (trail.length === 0 && !postcard) {
      void startFreshWalk();
    }
  }, []);

  async function handleNextStep() {
    if (loading || trail.length === 0) return;
    setLoading(true);
    setCommentOpen(false);
    try {
      const last = trail[trail.length - 1];
      const { step } = await reviewApi.nextWalk({
        currentMemoId: last.memo.id,
        visitedMemoIds: trail.map((s) => s.memo.id),
        stepCount: trail.length,
      });
      if (step) {
        const nextTrail = [...trail, step];
        setTrail(nextTrail);
        setCursor(nextTrail.length - 1);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleFinishWalk() {
    if (trail.length === 0 || loading) return;
    setLoading(true);
    setCommentOpen(false);
    try {
      const leapIdx = trail.findIndex((s) => s.isLeap);
      const leapStep = leapIdx >= 0 ? trail[leapIdx] : null;
      const { postcard: card } = await reviewApi.walkPostcard({
        memoIds: trail.map((s) => s.memo.id),
        leapStepIndex: leapIdx >= 0 ? leapIdx : null,
        leapFromTag: leapStep?.bridgeFromTag ?? null,
        leapToTag: leapStep?.bridgeToTag ?? null,
      });
      setPostcard(card);
    } finally {
      setLoading(false);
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

  const currentStep = trail[cursor];

  return (
    <div className="pt-2 pb-12">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-1.5 rounded-md"
            style={{ color: 'var(--fl-text-secondary)' }}
          >
            <Menu size={18} />
          </button>
          <div>
            <h1 className="text-[17px] font-bold tracking-tight">随机漫步</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fl-text-muted)' }}>
              从一条笔记出发，沿着隐约的关联自由游走
            </p>
          </div>
        </div>

        {!postcard && trail.length > 0 && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleFinishWalk()}
            className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--fl-surface)',
              border: '1px solid var(--fl-border)',
              color: 'var(--fl-text)',
            }}
          >
            结束并生成明信片
          </button>
        )}
      </div>

      {/* Postcard View */}
      {postcard ? (
        <div className="fl-postcard fl-card-enter p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div
                className="text-xs tracking-widest uppercase font-semibold mb-1"
                style={{ color: 'var(--fl-green-text)' }}
              >
                LEMON · RANDOM WALK POSTCARD
              </div>
              <h2 className="text-xl font-bold tracking-tight">漫步结束明信片</h2>
              <p className="text-xs mt-1" style={{ color: 'var(--fl-text-muted)' }}>
                {postcard.date} · 记录让生命的碎片抵抗时间
              </p>
            </div>
            <div className="fl-postcard-stamp px-3 py-2 rounded-lg text-center shrink-0">
              <div className="text-[11px] font-bold tracking-wider">LEMON POST</div>
              <div className="text-[11px] tabular-nums mt-0.5">{postcard.date}</div>
            </div>
          </div>

          <div
            className="grid grid-cols-3 gap-3 py-4"
            style={{
              borderTop: '1px dashed var(--fl-postcard-border)',
              borderBottom: '1px dashed var(--fl-postcard-border)',
            }}
          >
            <div>
              <div
                className="text-2xl font-bold tabular-nums"
                style={{ color: 'var(--fl-green-text)' }}
              >
                {postcard.memoCount}
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--fl-text-muted)' }}>
                经过笔记（条）
              </div>
            </div>
            <div>
              <div className="text-2xl font-bold tabular-nums">{postcard.spanDays}</div>
              <div className="text-xs mt-1" style={{ color: 'var(--fl-text-muted)' }}>
                跨越时间（天）
              </div>
            </div>
            <div>
              <div className="text-2xl font-bold tabular-nums">{postcard.totalChars}</div>
              <div className="text-xs mt-1" style={{ color: 'var(--fl-text-muted)' }}>
                穿越文字（字）
              </div>
            </div>
          </div>

          <div className="space-y-3 text-sm leading-relaxed">
            {postcard.leapStepIndex !== null ? (
              <div
                className="p-3.5 rounded-xl text-xs leading-relaxed"
                style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
              >
                ✨ 在第 <strong>{postcard.leapStepIndex + 1}</strong>{' '}
                站，你完成了一次弱相关性的灵感大跨越：从{' '}
                <strong>#{postcard.leapFromTag || '无标签'}</strong> 跳向了{' '}
                <strong>#{postcard.leapToTag || '无标签'}</strong>。
              </div>
            ) : (
              <div
                className="p-3.5 rounded-xl text-xs leading-relaxed"
                style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text-secondary)' }}
              >
                这次你沿着熟悉的思想小径缓步前行，继续多走几站，往往会遇见意想不到的跨领域连接。
              </div>
            )}

            {postcard.tagPath.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1">
                <span style={{ color: 'var(--fl-text-muted)' }}>本次小径：</span>
                {postcard.tagPath.map((t, idx) => (
                  <React.Fragment key={`${t}-${idx}`}>
                    <span className="fl-tag" onClick={() => onTagClick(t)}>
                      #{t}
                    </span>
                    {idx < postcard.tagPath.length - 1 && (
                      <span style={{ color: 'var(--fl-text-muted)' }}>→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-3"
            style={{ borderTop: '1px solid var(--fl-postcard-border)' }}
          >
            <button
              type="button"
              onClick={() => setPostcard(null)}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--fl-text-muted)' }}
            >
              ← 返回刚才的小径继续走
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onGoAllMemos}
                className="px-3.5 py-2 rounded-lg text-xs cursor-pointer"
                style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
              >
                回到全部笔记
              </button>
              <button
                type="button"
                onClick={() => void startFreshWalk()}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--fl-green)' }}
              >
                开启新一段漫步
              </button>
            </div>
          </div>
        </div>
      ) : !currentStep ? (
        <div className="fl-card p-12 text-center text-xs" style={{ color: 'var(--fl-text-muted)' }}>
          {loading ? '正在挑选漫步起点...' : '还没有笔记，先在「全部笔记」写几条想法吧'}
        </div>
      ) : (
        <>
          {/* Walk Trail Breadcrumbs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4">
            {trail.map((step, i) => {
              const active = i === cursor;
              return (
                <React.Fragment key={`${step.memo.id}-${i}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setCursor(i);
                      setCommentOpen(false);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-full text-xs cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--fl-green)' : 'var(--fl-surface)',
                      color: active ? '#fff' : 'var(--fl-text-secondary)',
                      border: `1px solid ${active ? 'var(--fl-green)' : 'var(--fl-border)'}`,
                    }}
                  >
                    {step.isLeap ? '✨ ' : ''}第 {i + 1} 站
                  </button>
                  {i < trail.length - 1 && (
                    <span className="text-xs shrink-0" style={{ color: 'var(--fl-text-muted)' }}>
                      →
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Current Walk Card */}
          <div
            key={`${currentStep.memo.id}-${cursor}`}
            className="fl-card fl-card-enter px-6 py-6 min-h-[290px] flex flex-col justify-between"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span
                  className="text-xs px-2.5 py-1 rounded-full font-medium"
                  style={{
                    backgroundColor: currentStep.isLeap ? 'var(--fl-hl-bg)' : 'var(--fl-green-soft)',
                    color: currentStep.isLeap ? 'var(--fl-hl-text)' : 'var(--fl-green-text)',
                  }}
                >
                  {currentStep.isLeap ? '✨ ' : '🌿 '}
                  {currentStep.reason}
                </span>
                <span className="text-xs tabular-nums" style={{ color: 'var(--fl-text-muted)' }}>
                  {formatTimestamp(currentStep.memo.createdAt)}
                </span>
              </div>

              <RichMemoContent
                content={currentStep.memo.content}
                onTagClick={onTagClick}
                className="text-[15.5px] leading-[1.85] break-words"
              />

              {currentStep.memo.attachments.length > 0 && (
                <div className="mt-3 grid grid-cols-1 max-w-[340px] gap-2">
                  {currentStep.memo.attachments.map((att) => (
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
            </div>

            {commentOpen && (
              <div
                className="mt-5 pt-4 space-y-2.5"
                style={{ borderTop: '1px dashed var(--fl-border-strong)' }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--fl-green-text)' }}>
                  停下来，给这一站留一条批注：
                </div>
                <textarea
                  rows={2}
                  autoFocus
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="在漫步中迸发的新想法..."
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
                    onClick={() => void submitComment(currentStep.memo.id)}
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
              onClick={() => setCommentOpen((v) => !v)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--fl-green-soft)',
                color: 'var(--fl-green-text)',
              }}
            >
              驻足写批注
            </button>

            <div className="flex items-center gap-2">
              {trail.length >= 2 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleFinishWalk()}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--fl-surface)',
                    border: '1px solid var(--fl-border)',
                    color: 'var(--fl-text)',
                  }}
                >
                  结束 · 看明信片
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleNextStep()}
                className="px-5 py-2 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--fl-green)' }}
              >
                {loading ? '游走中...' : '继续漫步 →'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
