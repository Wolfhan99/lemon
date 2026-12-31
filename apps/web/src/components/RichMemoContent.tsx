import {
  parseInlineTokens,
  parseMemoBlocks,
  type InlineToken,
  type MemoBlock,
} from '@lemon/shared';
import React, { useMemo } from 'react';

interface RichMemoContentProps {
  content: string;
  searchQuery?: string;
  onTagClick?: (tag: string) => void;
  onToggleTodo?: (lineIndex: number) => void;
  className?: string;
}

function highlightSearch(text: string, query?: string, keyPrefix = ''): React.ReactNode {
  if (!query || !query.trim()) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === query.trim().toLowerCase() ? (
      <mark key={`${keyPrefix}-m-${idx}`} className="fl-mark font-medium">
        {part}
      </mark>
    ) : (
      <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>
    ),
  );
}

function renderInlineTokens(
  tokens: InlineToken[],
  searchQuery: string | undefined,
  onTagClick: ((tag: string) => void) | undefined,
  lineKey: string,
): React.ReactNode[] {
  return tokens.map((tok, idx) => {
    const k = `${lineKey}-${idx}`;
    switch (tok.type) {
      case 'text':
        return (
          <React.Fragment key={k}>
            {highlightSearch(tok.value, searchQuery, k)}
          </React.Fragment>
        );
      case 'code':
        return (
          <code
            key={k}
            className="px-1.5 py-0.5 rounded text-xs font-mono"
            style={{ backgroundColor: 'var(--fl-subtle)' }}
          >
            {tok.value}
          </code>
        );
      case 'highlight':
        return (
          <span key={k} className="fl-mark">
            {highlightSearch(tok.value, searchQuery, k)}
          </span>
        );
      case 'bold':
        return (
          <strong key={k} className="font-semibold">
            {highlightSearch(tok.value, searchQuery, k)}
          </strong>
        );
      case 'italic':
        return (
          <em key={k} className="italic">
            {highlightSearch(tok.value, searchQuery, k)}
          </em>
        );
      case 'underline':
        return (
          <span key={k} className="underline underline-offset-2">
            {highlightSearch(tok.value, searchQuery, k)}
          </span>
        );
      case 'strike':
        return (
          <span key={k} className="line-through opacity-65">
            {highlightSearch(tok.value, searchQuery, k)}
          </span>
        );
      case 'link':
        return (
          <a
            key={k}
            href={tok.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="underline underline-offset-2 hover:opacity-80"
            style={{ color: 'var(--fl-tag-text)' }}
          >
            {highlightSearch(tok.label, searchQuery, k)}
          </a>
        );
      case 'tag':
        return (
          <React.Fragment key={k}>
            {tok.leadingSpace}
            <span
              className="fl-tag"
              onClick={(e) => {
                e.stopPropagation();
                onTagClick?.(tok.tag);
              }}
            >
              #{highlightSearch(tok.tag, searchQuery, k)}
            </span>
            {tok.trailing}
          </React.Fragment>
        );
    }
  });
}

export const RichMemoContent: React.FC<RichMemoContentProps> = ({
  content,
  searchQuery,
  onTagClick,
  onToggleTodo,
  className = 'text-[15px] leading-[1.75] break-words',
}) => {
  const blocks = useMemo(() => parseMemoBlocks(content), [content]);

  function renderBlock(block: MemoBlock) {
    const key = `b-${block.lineIndex}-${block.type}`;
    switch (block.type) {
      case 'empty':
        return <div key={key} className="h-2.5" />;

      case 'divider':
        return (
          <hr
            key={key}
            className="my-2.5 border-0 h-px"
            style={{ backgroundColor: 'var(--fl-border)' }}
          />
        );

      case 'heading': {
        const headingClass =
          block.level === 1
            ? 'text-lg font-bold mt-1 mb-0.5'
            : block.level === 2
              ? 'text-base font-bold mt-1 mb-0.5'
              : 'text-[15.5px] font-semibold mt-0.5';
        return (
          <div key={key} className={headingClass}>
            {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
          </div>
        );
      }

      case 'todo':
        return (
          <div key={key} className="flex items-start gap-2 my-0.5">
            <button
              type="button"
              disabled={!onToggleTodo}
              onClick={(e) => {
                e.stopPropagation();
                onToggleTodo?.(block.lineIndex);
              }}
              className="w-4 h-4 mt-[5px] rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-default"
              style={{
                borderColor: block.checked ? 'var(--fl-green)' : 'var(--fl-border-strong, #ccc)',
                backgroundColor: block.checked ? 'var(--fl-green)' : 'transparent',
                color: '#fff',
              }}
              aria-label={block.checked ? '取消完成' : '标记完成'}
            >
              {block.checked ? <span className="text-[10px] leading-none font-bold">✓</span> : null}
            </button>
            <span
              className={`flex-1 min-w-0 ${block.checked ? 'line-through opacity-55' : ''}`}
            >
              {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
            </span>
          </div>
        );

      case 'bullet':
        return (
          <div
            key={key}
            className="flex items-start gap-2"
            style={{ paddingLeft: `${block.indent * 16}px` }}
          >
            <span className="select-none mt-[1px]" style={{ color: 'var(--fl-green)' }}>
              •
            </span>
            <span className="flex-1 min-w-0">
              {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
            </span>
          </div>
        );

      case 'ordered':
        return (
          <div
            key={key}
            className="flex items-start gap-1.5"
            style={{ paddingLeft: `${block.indent * 16}px` }}
          >
            <span
              className="select-none tabular-nums text-[13.5px] mt-[1px]"
              style={{ color: 'var(--fl-text-muted)' }}
            >
              {block.marker}
            </span>
            <span className="flex-1 min-w-0">
              {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
            </span>
          </div>
        );

      case 'quote':
        return (
          <blockquote
            key={key}
            className="my-1 pl-3 py-1 rounded-r text-[14.5px]"
            style={{
              borderLeft: '3px solid var(--fl-green)',
              backgroundColor: 'var(--fl-subtle)',
              color: 'var(--fl-text-secondary)',
            }}
          >
            {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
          </blockquote>
        );

      case 'codeblock':
        return (
          <pre
            key={key}
            className="my-1.5 p-3 rounded-lg text-xs font-mono overflow-x-auto"
            style={{
              backgroundColor: 'var(--fl-subtle)',
              border: '1px solid var(--fl-border)',
            }}
          >
            {block.language ? (
              <div
                className="text-[10px] uppercase mb-1 select-none"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                {block.language}
              </div>
            ) : null}
            <code>{block.code}</code>
          </pre>
        );

      case 'paragraph':
        return (
          <div key={key}>
            {renderInlineTokens(parseInlineTokens(block.text), searchQuery, onTagClick, key)}
          </div>
        );
    }
  }

  return <div className={className}>{blocks.map(renderBlock)}</div>;
};
