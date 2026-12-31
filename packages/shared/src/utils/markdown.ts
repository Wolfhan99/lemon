const TRAILING_TAG_PUNCT = /[.,;:!?，。；：！？、)\]}>"'”’]+$/;

export interface TextSelection {
  start: number;
  end: number;
}

export interface TextEditResult {
  text: string;
  selection: TextSelection;
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'highlight'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'underline'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'link'; label: string; url: string }
  | { type: 'tag'; tag: string; leadingSpace: string; trailing: string };

export type MemoBlock =
  | { type: 'empty'; lineIndex: number }
  | { type: 'heading'; level: 1 | 2 | 3; text: string; lineIndex: number }
  | { type: 'todo'; checked: boolean; text: string; lineIndex: number }
  | { type: 'bullet'; text: string; indent: number; lineIndex: number }
  | { type: 'ordered'; marker: string; text: string; indent: number; lineIndex: number }
  | { type: 'quote'; text: string; lineIndex: number }
  | { type: 'codeblock'; language: string; code: string; lineIndex: number }
  | { type: 'divider'; lineIndex: number }
  | { type: 'paragraph'; text: string; lineIndex: number };

export function parseMemoBlocks(content: string): MemoBlock[] {
  const lines = content.split('\n');
  const blocks: MemoBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code block ```lang ... ```
    const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const startIdx = i;
      const language = fenceMatch[1] || '';
      const codeLines: string[] = [];
      let closed = false;
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s*```\s*$/.test(lines[j])) {
          i = j;
          closed = true;
          break;
        }
        codeLines.push(lines[j]);
      }
      if (!closed) {
        i = lines.length - 1;
      }
      blocks.push({
        type: 'codeblock',
        language,
        code: codeLines.join('\n'),
        lineIndex: startIdx,
      });
      continue;
    }

    if (!line.trim()) {
      blocks.push({ type: 'empty', lineIndex: i });
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push({ type: 'divider', lineIndex: i });
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2],
        lineIndex: i,
      });
      continue;
    }

    const todoMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (todoMatch) {
      blocks.push({
        type: 'todo',
        checked: todoMatch[1].toLowerCase() === 'x',
        text: todoMatch[2],
        lineIndex: i,
      });
      continue;
    }

    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        indent: Math.min(3, Math.floor(bulletMatch[1].length / 2)),
        text: bulletMatch[2],
        lineIndex: i,
      });
      continue;
    }

    const orderedMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
    if (orderedMatch) {
      blocks.push({
        type: 'ordered',
        indent: Math.min(3, Math.floor(orderedMatch[1].length / 2)),
        marker: orderedMatch[2],
        text: orderedMatch[3],
        lineIndex: i,
      });
      continue;
    }

    const quoteMatch = line.match(/^\s*>\s?(.*)$/);
    if (quoteMatch) {
      blocks.push({
        type: 'quote',
        text: quoteMatch[1],
        lineIndex: i,
      });
      continue;
    }

    blocks.push({ type: 'paragraph', text: line, lineIndex: i });
  }

  return blocks;
}

const INLINE_TOKEN_REGEX =
  /(`[^`\n]+`|==[^=\n]+==|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+|(?<!\*)\*[^*\n]+\*(?!\*)|(?:^|\s)#[^\s#]+)/g;

export function parseInlineTokens(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  INLINE_TOKEN_REGEX.lastIndex = 0;

  while ((match = INLINE_TOKEN_REGEX.exec(line)) !== null) {
    const start = match.index;
    const raw = match[0];

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, start) });
    }

    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('==') && raw.endsWith('==')) {
      tokens.push({ type: 'highlight', value: raw.slice(2, -2) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('__') && raw.endsWith('__')) {
      tokens.push({ type: 'underline', value: raw.slice(2, -2) });
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      tokens.push({ type: 'strike', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[') && raw.includes('](') && raw.endsWith(')')) {
      const splitIdx = raw.indexOf('](');
      tokens.push({
        type: 'link',
        label: raw.slice(1, splitIdx),
        url: raw.slice(splitIdx + 2, -1),
      });
    } else if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const cleaned = raw.replace(/[.,;:!?，。；：！？)]+$/, '');
      const trail = raw.slice(cleaned.length);
      tokens.push({ type: 'link', label: cleaned, url: cleaned });
      if (trail) {
        tokens.push({ type: 'text', value: trail });
      }
    } else {
      // #tag token
      const leadingSpace = raw.startsWith(' ') || raw.startsWith('\t') ? raw[0] : '';
      const hashToken = leadingSpace ? raw.slice(1) : raw;
      const body = hashToken.slice(1);
      const trailingMatch = body.match(TRAILING_TAG_PUNCT);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanTag = trailing ? body.slice(0, -trailing.length) : body;

      if (
        cleanTag &&
        !cleanTag.startsWith('/') &&
        !cleanTag.endsWith('/') &&
        !cleanTag.includes('//')
      ) {
        tokens.push({ type: 'tag', tag: cleanTag, leadingSpace, trailing });
      } else {
        tokens.push({ type: 'text', value: raw });
      }
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return tokens;
}

export function toggleTodoAtLine(content: string, lineIndex: number): string {
  const lines = content.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return content;
  const line = lines[lineIndex];
  if (/^\s*[-*]\s+\[ \]\s+/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*]\s+)\[ \](\s+)/, '$1[x]$2');
  } else if (/^\s*[-*]\s+\[[xX]\]\s+/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*]\s+)\[[xX]\](\s+)/, '$1[ ]$2');
  }
  return lines.join('\n');
}

export function applyWrapFormat(
  text: string,
  selection: TextSelection,
  prefix: string,
  suffix: string = prefix,
): TextEditResult {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  const selected = text.slice(start, end);

  // If selection itself is already wrapped, unwrap it
  if (
    selected.length >= prefix.length + suffix.length &&
    selected.startsWith(prefix) &&
    selected.endsWith(suffix)
  ) {
    const inner = selected.slice(prefix.length, selected.length - suffix.length);
    const nextText = text.slice(0, start) + inner + text.slice(end);
    return {
      text: nextText,
      selection: { start, end: start + inner.length },
    };
  }

  // If characters immediately outside selection match prefix/suffix, unwrap them
  const before = text.slice(Math.max(0, start - prefix.length), start);
  const after = text.slice(end, end + suffix.length);
  if (before === prefix && after === suffix) {
    const nextText =
      text.slice(0, start - prefix.length) + selected + text.slice(end + suffix.length);
    return {
      text: nextText,
      selection: { start: start - prefix.length, end: end - prefix.length },
    };
  }

  const nextText = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
  if (selected.length > 0) {
    return {
      text: nextText,
      selection: { start: start + prefix.length, end: end + prefix.length },
    };
  }
  const cursor = start + prefix.length;
  return {
    text: nextText,
    selection: { start: cursor, end: cursor },
  };
}

export type LineFormatMode = 'bullet' | 'ordered' | 'todo' | 'quote' | 'heading';

const LINE_PREFIX_PATTERNS: Record<LineFormatMode, RegExp> = {
  todo: /^(\s*)[-*]\s+\[[ xX]\]\s+/,
  bullet: /^(\s*)[-*]\s+(?!\[[ xX]\]\s+)/,
  ordered: /^(\s*)\d+\.\s+/,
  quote: /^(\s*)>\s?/,
  heading: /^(\s*)#{1,3}\s+/,
};

const ANY_LINE_PREFIX = /^(\s*)(?:[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+|>\s?|#{1,3}\s+)/;

export function applyLineFormat(
  text: string,
  selection: TextSelection,
  mode: LineFormatMode,
): TextEditResult {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));

  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;

  const block = text.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const pattern = LINE_PREFIX_PATTERNS[mode];
  const allHaveTarget = lines.every((l) => pattern.test(l));

  const transformed = lines.map((line, idx) => {
    if (allHaveTarget) {
      return line.replace(pattern, '$1');
    }
    const stripped = line.replace(ANY_LINE_PREFIX, '$1');
    const indentMatch = stripped.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : '';
    const rest = stripped.slice(indent.length);
    switch (mode) {
      case 'bullet':
        return `${indent}- ${rest}`;
      case 'ordered':
        return `${indent}${idx + 1}. ${rest}`;
      case 'todo':
        return `${indent}- [ ] ${rest}`;
      case 'quote':
        return `${indent}> ${rest}`;
      case 'heading':
        return `${indent}### ${rest}`;
    }
  });

  const replacement = transformed.join('\n');
  const nextText = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
  const delta = replacement.length - block.length;
  const nextEnd = Math.max(lineStart, end + delta);
  const nextStart = start === end ? nextEnd : Math.max(lineStart, start + (transformed[0].length - lines[0].length));

  return {
    text: nextText,
    selection: { start: nextStart, end: nextEnd },
  };
}

export function insertAtCursor(
  text: string,
  selection: TextSelection,
  snippet: string,
  cursorOffsetFromSnippetStart?: number,
): TextEditResult {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  const nextText = text.slice(0, start) + snippet + text.slice(end);
  const nextCursor =
    start + (cursorOffsetFromSnippetStart !== undefined ? cursorOffsetFromSnippetStart : snippet.length);
  return {
    text: nextText,
    selection: { start: nextCursor, end: nextCursor },
  };
}

/**
 * Smart list/quote Enter continuation.
 * Call when `nextText` has just received a single `\n` compared to `prevText`.
 * Returns null if no smart continuation applies.
 */
export function handleSmartNewline(
  prevText: string,
  nextText: string,
): TextEditResult | null {
  if (nextText.length !== prevText.length + 1) return null;

  // Locate the single inserted character
  let diffIdx = 0;
  while (diffIdx < prevText.length && prevText[diffIdx] === nextText[diffIdx]) {
    diffIdx++;
  }
  if (nextText[diffIdx] !== '\n') return null;
  if (prevText.slice(diffIdx) !== nextText.slice(diffIdx + 1)) return null;

  const prevLineStart = prevText.lastIndexOf('\n', Math.max(0, diffIdx - 1)) + 1;
  const prevLine = prevText.slice(prevLineStart, diffIdx);

  // Empty list/quote item -> remove the empty prefix and do not add another newline
  const emptyListMatch = prevLine.match(/^(\s*)(?:[-*]\s+\[[ xX]\]|[-*]|\d+\.|>)\s*$/);
  if (emptyListMatch) {
    const cleaned = prevText.slice(0, prevLineStart) + prevText.slice(diffIdx);
    return {
      text: cleaned,
      selection: { start: prevLineStart, end: prevLineStart },
    };
  }

  let continuation: string | null = null;
  const todoMatch = prevLine.match(/^(\s*[-*]\s+)\[[ xX]\]\s+.+/);
  if (todoMatch) {
    continuation = `${todoMatch[1]}[ ] `;
  } else {
    const bulletMatch = prevLine.match(/^(\s*[-*]\s+).+/);
    if (bulletMatch) {
      continuation = bulletMatch[1];
    } else {
      const orderedMatch = prevLine.match(/^(\s*)(\d+)\.\s+.+/);
      if (orderedMatch) {
        continuation = `${orderedMatch[1]}${Number(orderedMatch[2]) + 1}. `;
      } else {
        const quoteMatch = prevLine.match(/^(\s*>\s?).+/);
        if (quoteMatch) {
          continuation = quoteMatch[1].endsWith(' ') ? quoteMatch[1] : `${quoteMatch[1]} `;
        }
      }
    }
  }

  if (!continuation) return null;

  const insertPos = diffIdx + 1;
  const resultText = nextText.slice(0, insertPos) + continuation + nextText.slice(insertPos);
  const cursor = insertPos + continuation.length;
  return {
    text: resultText,
    selection: { start: cursor, end: cursor },
  };
}

export interface ActiveTagQuery {
  start: number;
  end: number;
  query: string;
}

export function getActiveTagQuery(text: string, cursorPos: number): ActiveTagQuery | null {
  const safePos = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safePos);
  const match = before.match(/(?:^|\s)(#[^\s#]*)$/);
  if (!match) return null;
  const token = match[1];
  return {
    start: safePos - token.length,
    end: safePos,
    query: token.slice(1),
  };
}
