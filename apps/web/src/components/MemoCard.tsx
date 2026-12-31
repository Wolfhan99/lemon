import { toggleTodoAtLine, type MemoDto } from '@lemon/shared';
import { MoreHorizontal } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatTimestamp } from '../lib/format';
import { RichMemoContent } from './RichMemoContent';

interface MemoCardProps {
  memo: MemoDto;
  searchQuery?: string;
  highlighted?: boolean;
  onTagClick: (tag: string) => void;
  onComment: (memo: MemoDto) => void;
  onTogglePin: (memo: MemoDto) => void;
  onSaveEdit: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => void;
  onJumpToMemo: (memoId: string) => void;
  onOpenLightbox: (url: string, caption: string) => void;
  onNotify: (msg: string) => void;
}

export const MemoCard: React.FC<MemoCardProps> = ({
  memo,
  searchQuery,
  highlighted,
  onTagClick,
  onComment,
  onTogglePin,
  onSaveEdit,
  onDelete,
  onJumpToMemo,
  onOpenLightbox,
  onNotify,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(memo.content);
  const [saving, setSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setEditText(memo.content);
  }, [memo.content]);

  useEffect(() => {
    if (!menuOpen) return;
    function close(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  async function handleSave() {
    const trimmed = editText.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSaveEdit(memo.id, trimmed);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article
      id={`memo-${memo.id}`}
      onDoubleClick={() => {
        if (!editing) {
          setEditText(memo.content);
          setEditing(true);
        }
      }}
      className={`fl-card px-5 py-4 group relative ${highlighted ? 'fl-flash' : ''}`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div
          className="flex items-center gap-2 text-xs tabular-nums"
          style={{ color: 'var(--fl-text-muted)' }}
        >
          <span>{formatTimestamp(memo.createdAt)}</span>
          {memo.isPinned && (
            <span
              className="px-1.5 py-[1px] rounded text-[11px]"
              style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
            >
              置顶
            </span>
          )}
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            className="w-7 h-6 rounded flex items-center justify-center opacity-55 group-hover:opacity-100 hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="更多操作"
          >
            <MoreHorizontal size={16} />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-7 z-40 w-40 rounded-lg py-1 text-xs"
              style={{
                backgroundColor: 'var(--fl-popover)',
                border: '1px solid var(--fl-border)',
                boxShadow: 'var(--fl-popover-shadow)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onComment(memo);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-black/5 cursor-pointer"
              >
                批注
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTogglePin(memo);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-black/5 cursor-pointer"
              >
                {memo.isPinned ? '取消置顶' : '置顶笔记'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setEditText(memo.content);
                  setEditing(true);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-black/5 cursor-pointer"
              >
                编辑
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigator.clipboard?.writeText(memo.content).catch(() => {});
                  onNotify('已复制笔记内容');
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-black/5 cursor-pointer"
              >
                复制内容
              </button>
              <div className="my-1" style={{ borderTop: '1px solid var(--fl-border)' }} />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(memo.id);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-black/5 text-red-500 cursor-pointer"
              >
                移入回收站
              </button>
              <div
                className="px-3.5 py-1.5 text-[11px]"
                style={{
                  color: 'var(--fl-text-muted)',
                  borderTop: '1px solid var(--fl-border)',
                }}
              >
                字数：{memo.content.length}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Body or Inline Editor */}
      {editing ? (
        <div className="space-y-2.5" onDoubleClick={(e) => e.stopPropagation()}>
          <textarea
            rows={4}
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              } else if (e.key === 'Escape') {
                setEditing(false);
              }
            }}
            className="w-full p-2.5 rounded-lg text-[15px] leading-[1.7] outline-none resize-none"
            style={{
              backgroundColor: 'var(--fl-bg)',
              border: '1.5px solid var(--fl-green)',
              color: 'var(--fl-text)',
            }}
          />
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--fl-text-muted)' }}>⌘/Ctrl + Enter 保存 · Esc 取消</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1 rounded-md cursor-pointer"
                style={{ color: 'var(--fl-text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="px-3.5 py-1 rounded-md font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--fl-green)' }}
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <RichMemoContent
            content={memo.content}
            searchQuery={searchQuery}
            onTagClick={onTagClick}
            onToggleTodo={(lineIdx) => {
              const next = toggleTodoAtLine(memo.content, lineIdx);
              if (next !== memo.content) {
                void onSaveEdit(memo.id, next);
              }
            }}
          />

          {/* Attachments Grid */}
          {memo.attachments.length > 0 && (
            <div
              className={`mt-2.5 grid ${
                memo.attachments.length === 1 ? 'grid-cols-1 max-w-[340px]' : 'grid-cols-2'
              } gap-2`}
            >
              {memo.attachments.map((att) => (
                <img
                  key={att.id}
                  src={att.url}
                  alt={att.filename}
                  loading="lazy"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLightbox(att.url, att.filename);
                  }}
                  className="w-full rounded-md cursor-zoom-in object-cover"
                  style={{ border: '1px solid var(--fl-border)', maxHeight: '220px' }}
                />
              ))}
            </div>
          )}

          {/* Outgoing Links (Comments & References) */}
          {memo.outgoingLinks.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {memo.outgoingLinks.map((link) => (
                <div
                  key={link.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToMemo(link.memoId);
                  }}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs cursor-pointer"
                  style={{
                    backgroundColor: 'var(--fl-subtle)',
                    borderLeft: '2.5px solid var(--fl-green)',
                  }}
                >
                  <span className="shrink-0 font-medium" style={{ color: 'var(--fl-green-text)' }}>
                    {link.linkType === 'comment' ? '批注' : '引用'}
                  </span>
                  <span className="truncate" style={{ color: 'var(--fl-text-secondary)' }}>
                    {link.snippet}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Incoming Backlinks */}
          {memo.incomingLinks.length > 0 && (
            <details className="mt-2.5 text-xs" onClick={(e) => e.stopPropagation()}>
              <summary
                className="cursor-pointer select-none inline-flex items-center gap-1 py-0.5 px-2 rounded"
                style={{
                  backgroundColor: 'var(--fl-subtle)',
                  color: 'var(--fl-text-secondary)',
                }}
              >
                ↳ {memo.incomingLinks.length} 条批注 / 反向关联
              </summary>
              <div
                className="mt-2 space-y-1.5 pl-2.5"
                style={{ borderLeft: '2px solid var(--fl-border-strong)' }}
              >
                {memo.incomingLinks.map((b) => (
                  <div
                    key={b.id}
                    onClick={() => onJumpToMemo(b.memoId)}
                    className="p-2 rounded-md cursor-pointer"
                    style={{ backgroundColor: 'var(--fl-subtle)' }}
                  >
                    <div
                      className="flex items-center justify-between text-[11px] mb-0.5"
                      style={{ color: 'var(--fl-text-muted)' }}
                    >
                      <span>{b.linkType === 'comment' ? '批注' : '被引用'}</span>
                      <span className="tabular-nums">{formatTimestamp(b.createdAt)}</span>
                    </div>
                    <div style={{ color: 'var(--fl-text)' }}>{b.snippet}</div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </article>
  );
};
