import {
  applyLineFormat,
  applyWrapFormat,
  buildMemoSnippet,
  handleSmartNewline,
  type AttachmentDto,
  type LineFormatMode,
  type MemoDto,
  type MemoLinkType,
  type TagDto,
} from '@lemon/shared';
import {
  CheckSquare,
  Code,
  ImagePlus,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Quote,
  Send,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { attachmentsApi } from '../api/client';

const DRAFT_STORAGE_KEY = 'lemon_composer_draft';

export interface ComposerLinkItem {
  targetMemoId: string;
  linkType: MemoLinkType;
  snippet: string;
}

interface MemoComposerProps {
  tags: TagDto[];
  commentTarget: MemoDto | null;
  linkedMemos: ComposerLinkItem[];
  zenMode: boolean;
  submitting: boolean;
  onClearCommentTarget: () => void;
  onOpenLinkPicker: () => void;
  onRemoveLink: (targetMemoId: string) => void;
  onToggleZenMode: () => void;
  onPublish: (input: {
    content: string;
    attachmentIds: string[];
    links: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const MemoComposer: React.FC<MemoComposerProps> = ({
  tags,
  commentTarget,
  linkedMemos,
  zenMode,
  submitting,
  onClearCommentTarget,
  onOpenLinkPicker,
  onRemoveLink,
  onToggleZenMode,
  onPublish,
  onNotify,
}) => {
  const [content, setContent] = useState(() => localStorage.getItem(DRAFT_STORAGE_KEY) || '');
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(DRAFT_STORAGE_KEY, content);
  }, [content]);

  useEffect(() => {
    if (commentTarget) {
      textareaRef.current?.focus();
    }
  }, [commentTarget]);

  function updateTagAutocomplete(value: string, cursorPos: number) {
    const before = value.slice(0, cursorPos);
    const match = before.match(/(?:^|\s)#([^\s#]*)$/);
    if (match) {
      const kw = match[1].toLowerCase();
      const matched = tags
        .map((t) => t.name)
        .filter((name) => name.toLowerCase().includes(kw))
        .slice(0, 10);
      setTagSuggestions(matched);
    } else {
      setTagSuggestions([]);
    }
  }

  function applyTagSuggestion(tagName: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = content.slice(0, pos).replace(/#([^\s#]*)$/, `#${tagName} `);
    const next = before + content.slice(pos);
    setContent(next);
    setTagSuggestions([]);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(before.length, before.length);
    });
  }

  function insertFormat(prefix: string, suffix: string = prefix) {
    const ta = textareaRef.current;
    if (!ta) return;
    const res = applyWrapFormat(
      content,
      { start: ta.selectionStart, end: ta.selectionEnd },
      prefix,
      suffix,
    );
    setContent(res.text);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(res.selection.start, res.selection.end);
    });
  }

  function applyLine(mode: LineFormatMode) {
    const ta = textareaRef.current;
    if (!ta) return;
    const res = applyLineFormat(
      content,
      { start: ta.selectionStart, end: ta.selectionEnd },
      mode,
    );
    setContent(res.text);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(res.selection.start, res.selection.end);
    });
  }

  function insertHash() {
    const sep = content && !/\s$/.test(content) ? ' ' : '';
    const next = `${content}${sep}#`;
    setContent(next);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(next.length, next.length);
        updateTagAutocomplete(next, next.length);
      }
    });
  }

  async function handleFiles(files: FileList | File[]) {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;
    setUploading(true);
    try {
      for (const file of fileArr) {
        const { attachment } = await attachmentsApi.upload(file);
        setAttachments((prev) => [...prev, attachment]);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '图片上传失败');
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveAttachment(id: string) {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    attachmentsApi.remove(id).catch(() => {});
  }

  async function handleSubmit() {
    const trimmed = content.trim();
    if ((!trimmed && attachments.length === 0) || submitting || uploading) return;

    const links: Array<{ targetMemoId: string; linkType: MemoLinkType }> = linkedMemos.map((l) => ({
      targetMemoId: l.targetMemoId,
      linkType: l.linkType,
    }));
    if (commentTarget) {
      links.unshift({ targetMemoId: commentTarget.id, linkType: 'comment' });
    }

    await onPublish({
      content: trimmed || '#图片',
      attachmentIds: attachments.map((a) => a.id),
      links,
    });

    setContent('');
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setAttachments([]);
    setTagSuggestions([]);
  }

  const readyToSend = (content.trim().length > 0 || attachments.length > 0) && !submitting && !uploading;

  return (
    <section
      className="fl-editor mb-4 relative"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) {
          void handleFiles(e.dataTransfer.files);
        }
      }}
    >
      {zenMode && (
        <div
          className="px-4 pt-3 flex items-center justify-between text-xs"
          style={{ color: 'var(--fl-text-muted)' }}
        >
          <span>禅定模式 · 专注记录当下想法</span>
          <button
            type="button"
            onClick={onToggleZenMode}
            className="px-2 py-0.5 rounded cursor-pointer"
            style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text)' }}
          >
            退出禅定 (Esc)
          </button>
        </div>
      )}

      {commentTarget && (
        <div
          className="mx-3.5 mt-3 px-3 py-2 rounded-lg flex items-start justify-between gap-2 text-xs"
          style={{ backgroundColor: 'var(--fl-green-soft)', color: 'var(--fl-green-text)' }}
        >
          <div className="min-w-0">
            <span className="font-semibold">批注原卡片：</span>
            <span className="opacity-90">{buildMemoSnippet(commentTarget.content, 64)}</span>
          </div>
          <button
            type="button"
            onClick={onClearCommentTarget}
            className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="px-4 pt-3.5 pb-2">
        <textarea
          ref={textareaRef}
          rows={zenMode ? 7 : 3}
          value={content}
          onChange={(e) => {
            const nextVal = e.target.value;
            const smart = handleSmartNewline(content, nextVal);
            if (smart) {
              setContent(smart.text);
              updateTagAutocomplete(smart.text, smart.selection.start);
              requestAnimationFrame(() => {
                const ta = textareaRef.current;
                if (ta) ta.setSelectionRange(smart.selection.start, smart.selection.end);
              });
            } else {
              setContent(nextVal);
              updateTagAutocomplete(nextVal, e.target.selectionStart);
            }
          }}
          onPaste={(e) => {
            const items = e.clipboardData?.files;
            if (items && items.length > 0) {
              const imgs = Array.from(items).filter((f) => f.type.startsWith('image/'));
              if (imgs.length > 0) {
                e.preventDefault();
                void handleFiles(imgs);
              }
            }
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
              e.preventDefault();
              insertFormat('**', '**');
            } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
              e.preventDefault();
              insertFormat('__', '__');
            } else if (e.key === 'Escape') {
              setTagSuggestions([]);
            }
          }}
          placeholder="现在的想法是..."
          className="w-full resize-none outline-none bg-transparent text-[15px] leading-[1.7]"
          style={{ color: 'var(--fl-text)' }}
        />
      </div>

      {/* # Tag Autocomplete Popover */}
      {tagSuggestions.length > 0 && (
        <div
          className="absolute left-4 z-30 w-60 rounded-xl py-1.5 max-h-48 overflow-y-auto"
          style={{
            backgroundColor: 'var(--fl-popover)',
            border: '1px solid var(--fl-border)',
            boxShadow: 'var(--fl-popover-shadow)',
          }}
        >
          {tagSuggestions.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => applyTagSuggestion(t)}
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-black/5 cursor-pointer"
            >
              <span style={{ color: 'var(--fl-tag-text)' }}>#{t}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pending Attachments & Linked Memos */}
      {(attachments.length > 0 || linkedMemos.length > 0 || uploading) && (
        <div className="px-4 pb-2.5 flex flex-wrap items-center gap-2">
          {attachments.map((att) => (
            <div key={att.id} className="relative">
              <img
                src={att.url}
                alt={att.filename}
                className="h-14 w-20 object-cover rounded-md"
                style={{ border: '1px solid var(--fl-border)' }}
              />
              <button
                type="button"
                onClick={() => void handleRemoveAttachment(att.id)}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
          ))}
          {uploading && (
            <span className="text-xs px-2 py-1 rounded" style={{ backgroundColor: 'var(--fl-subtle)' }}>
              图片上传中...
            </span>
          )}
          {linkedMemos.map((link) => (
            <span
              key={link.targetMemoId}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded"
              style={{ backgroundColor: 'var(--fl-subtle)', color: 'var(--fl-text-secondary)' }}
            >
              @ {link.snippet}
              <button
                type="button"
                onClick={() => onRemoveLink(link.targetMemoId)}
                className="cursor-pointer"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Exact flomo Editor Bottom Toolbar */}
      <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 sm:gap-1 flex-wrap">
          <button
            type="button"
            onClick={insertHash}
            className="w-7 h-7 rounded-md flex items-center justify-center text-sm font-medium hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="插入 #标签"
          >
            #
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="上传图片（支持粘贴或拖拽）"
          >
            <ImagePlus size={16} />
          </button>
          <button
            type="button"
            onClick={() => insertFormat('**', '**')}
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="加粗 (Ctrl+B)"
          >
            B
          </button>
          <button
            type="button"
            onClick={() => insertFormat('__', '__')}
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs underline hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="下划线 (Ctrl+U)"
          >
            U
          </button>
          <button
            type="button"
            onClick={() => insertFormat('==', '==')}
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="荧光高亮"
          >
            <span
              className="px-1 rounded text-[11px] font-semibold"
              style={{ backgroundColor: 'var(--fl-hl-bg)', color: 'var(--fl-hl-text)' }}
            >
              H
            </span>
          </button>
          <button
            type="button"
            onClick={() => applyLine('bullet')}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="无序列表 (- )"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            onClick={() => applyLine('ordered')}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="有序列表 (1. )"
          >
            <ListOrdered size={15} />
          </button>
          <button
            type="button"
            onClick={() => applyLine('todo')}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="待办清单 (- [ ] )"
          >
            <CheckSquare size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyLine('quote')}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="引用块 (> )"
          >
            <Quote size={14} />
          </button>
          <button
            type="button"
            onClick={() => insertFormat('`', '`')}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="行内代码 (`code`)"
          >
            <Code size={14} />
          </button>
          <button
            type="button"
            onClick={() => insertFormat('~~', '~~')}
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs line-through hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="删除线 (~~文字~~)"
          >
            S
          </button>
          <button
            type="button"
            onClick={() => applyLine('heading')}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-bold hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="小标题 (### )"
          >
            H3
          </button>
          <button
            type="button"
            onClick={onOpenLinkPicker}
            className="w-7 h-7 rounded-md flex items-center justify-center text-sm font-medium hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title="@ 引用已有卡片"
          >
            @
          </button>
          <button
            type="button"
            onClick={onToggleZenMode}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-black/5 cursor-pointer"
            style={{ color: 'var(--fl-text-muted)' }}
            title={zenMode ? '退出禅定模式' : '禅定模式'}
          >
            {zenMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>

        <button
          type="button"
          disabled={!readyToSend}
          onClick={() => void handleSubmit()}
          className="h-8 px-4 rounded-md text-white flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
          style={{
            backgroundColor: readyToSend ? 'var(--fl-green)' : 'var(--fl-green-disabled)',
          }}
          title="发送 (⌘/Ctrl + Enter)"
        >
          <Send size={14} />
        </button>
      </div>
    </section>
  );
};
