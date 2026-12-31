import React from 'react';

interface RichMemoContentProps {
  content: string;
  searchQuery?: string;
  onTagClick?: (tag: string) => void;
  className?: string;
}

const TRAILING_PUNCT = /[.,;:!?，。；：！？、)\]}>"'”’]+$/;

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
  line: string,
  searchQuery: string | undefined,
  onTagClick: ((tag: string) => void) | undefined,
  lineIdx: number,
): React.ReactNode[] {
  // Matches: `code` | ==highlight== | **bold** | __underline__ | #multi/tag
  const tokenRegex =
    /(`[^`\n]+`|==[^=\n]+==|\*\*[^*\n]+\*\*|__[^_\n]+__|(?:^|\s)#[^\s#]+)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    const start = match.index;
    const raw = match[0];
    if (start > lastIndex) {
      nodes.push(
        <React.Fragment key={`${lineIdx}-p-${tokenIdx++}`}>
          {highlightSearch(line.slice(lastIndex, start), searchQuery, `${lineIdx}-${tokenIdx}`)}
        </React.Fragment>,
      );
    }

    if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(
        <code
          key={`${lineIdx}-c-${tokenIdx++}`}
          className="px-1.5 py-0.5 rounded text-xs font-mono"
          style={{ backgroundColor: 'var(--fl-subtle)' }}
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith('==') && raw.endsWith('==')) {
      nodes.push(
        <span key={`${lineIdx}-h-${tokenIdx++}`} className="fl-mark">
          {highlightSearch(raw.slice(2, -2), searchQuery, `${lineIdx}-h-${tokenIdx}`)}
        </span>,
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(
        <strong key={`${lineIdx}-b-${tokenIdx++}`} className="font-semibold">
          {highlightSearch(raw.slice(2, -2), searchQuery, `${lineIdx}-b-${tokenIdx}`)}
        </strong>,
      );
    } else if (raw.startsWith('__') && raw.endsWith('__')) {
      nodes.push(
        <span key={`${lineIdx}-u-${tokenIdx++}`} className="underline underline-offset-2">
          {highlightSearch(raw.slice(2, -2), searchQuery, `${lineIdx}-u-${tokenIdx}`)}
        </span>,
      );
    } else {
      const leadingSpace = raw.startsWith(' ') || raw.startsWith('\t') ? raw[0] : '';
      const hashToken = leadingSpace ? raw.slice(1) : raw;
      const body = hashToken.slice(1);
      const trailingMatch = body.match(TRAILING_PUNCT);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanTag = trailing ? body.slice(0, -trailing.length) : body;

      if (cleanTag && !cleanTag.startsWith('/') && !cleanTag.endsWith('/') && !cleanTag.includes('//')) {
        nodes.push(
          <React.Fragment key={`${lineIdx}-tag-${tokenIdx++}`}>
            {leadingSpace}
            <span
              className="fl-tag"
              onClick={(e) => {
                e.stopPropagation();
                onTagClick?.(cleanTag);
              }}
            >
              #{highlightSearch(cleanTag, searchQuery, `${lineIdx}-tg-${tokenIdx}`)}
            </span>
            {trailing}
          </React.Fragment>,
        );
      } else {
        nodes.push(
          <React.Fragment key={`${lineIdx}-raw-${tokenIdx++}`}>
            {highlightSearch(raw, searchQuery, `${lineIdx}-rw-${tokenIdx}`)}
          </React.Fragment>,
        );
      }
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < line.length) {
    nodes.push(
      <React.Fragment key={`${lineIdx}-tail`}>
        {highlightSearch(line.slice(lastIndex), searchQuery, `${lineIdx}-tail`)}
      </React.Fragment>,
    );
  }

  return nodes;
}

export const RichMemoContent: React.FC<RichMemoContentProps> = ({
  content,
  searchQuery,
  onTagClick,
  className = 'text-[15px] leading-[1.75] break-words',
}) => {
  const lines = content.split('\n');

  return (
    <div className={className}>
      {lines.map((line, idx) => {
        if (!line.trim()) {
          return <div key={idx} className="h-2.5" />;
        }

        const bulletMatch = line.match(/^\s*-\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span className="select-none mt-[1px]" style={{ color: 'var(--fl-text-muted)' }}>
                •
              </span>
              <span className="flex-1 min-w-0">
                {renderInlineTokens(bulletMatch[1], searchQuery, onTagClick, idx)}
              </span>
            </div>
          );
        }

        const orderedMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
        if (orderedMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5">
              <span
                className="select-none tabular-nums text-[13.5px] mt-[1px]"
                style={{ color: 'var(--fl-text-muted)' }}
              >
                {orderedMatch[1]}
              </span>
              <span className="flex-1 min-w-0">
                {renderInlineTokens(orderedMatch[2], searchQuery, onTagClick, idx)}
              </span>
            </div>
          );
        }

        return <div key={idx}>{renderInlineTokens(line, searchQuery, onTagClick, idx)}</div>;
      })}
    </div>
  );
};
