import type { TagDto, TagTreeNode } from '../types/index.js';

const TRAILING_PUNCTUATION = /[.,;:!?，。；：！？、)\]}>"'”’]+$/;
const INVALID_TAG_CHARS = /[\s#&|]/;
const MAX_TAG_BYTES = 200;

/**
 * Normalize and validate a flomo-style multi-level tag path (e.g. "读书/小说/三体").
 * Returns null if the tag path is invalid.
 */
export function normalizeTagName(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#+/, '').replace(TRAILING_PUNCTUATION, '');
  if (!cleaned) return null;
  if (INVALID_TAG_CHARS.test(cleaned)) return null;
  if (cleaned.startsWith('/') || cleaned.endsWith('/') || cleaned.includes('//')) return null;
  if (new TextEncoder().encode(cleaned).length > MAX_TAG_BYTES) return null;
  return cleaned;
}

/**
 * Extract unique normalized #multi/level tags from memo content.
 * Ignores inline code spans (`...`) and URL fragments (http://...#hash).
 */
export function extractTags(content: string): string[] {
  // Strip fenced code blocks and inline code so `#heading` or `#define` inside code isn't treated as a tag
  const withoutCode = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ');

  const found = new Set<string>();
  const regex = /(?:^|[\s\n])#([^\s#]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(withoutCode)) !== null) {
    const normalized = normalizeTagName(match[1]);
    if (normalized) {
      found.add(normalized);
    }
  }
  return [...found];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rename a tag (and its nested sub-tags) inside memo content.
 * e.g., renaming "读书" -> "阅读" updates "#读书" -> "#阅读" and "#读书/产品" -> "#阅读/产品".
 */
export function renameTagInContent(content: string, oldTag: string, newTag: string): string {
  const escaped = escapeRegExp(oldTag);
  const regex = new RegExp(`(^|[\\s\\n])#(${escaped})(\\/[^\\s#]+)?(?=[\\s\\n.,;:!?，。；：！？、)\\]}>"'”’]|$)`, 'g');
  return content.replace(regex, (_full, prefix: string, _base: string, subPath: string | undefined) => {
    return `${prefix}#${newTag}${subPath ?? ''}`;
  });
}

/**
 * Remove a tag (optionally including its sub-tags) from memo content.
 */
export function removeTagFromContent(
  content: string,
  targetTag: string,
  includeChildren = false,
): string {
  const escaped = escapeRegExp(targetTag);
  const suffixPattern = includeChildren ? '(?:\\/[^\\s#]+)?' : '';
  const regex = new RegExp(
    `(^|[\\s\\n])#${escaped}${suffixPattern}(?=[\\s\\n.,;:!?，。；：！？、)\\]}>"'”’]|$)`,
    'g',
  );
  return content
    .replace(regex, (_full, prefix: string) => (prefix === '\n' ? '\n' : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Build a hierarchical tag tree from flat TagDto entries.
 */
export function buildTagTree(tags: TagDto[]): TagTreeNode[] {
  interface InternalNode {
    name: string;
    fullPath: string;
    id: string | null;
    isPinned: boolean;
    directCount: number;
    totalCount: number;
    children: Map<string, InternalNode>;
  }

  const root = new Map<string, InternalNode>();

  for (const tag of tags) {
    const parts = tag.name.split('/');
    let map = root;
    let currPath = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currPath = i === 0 ? part : `${currPath}/${part}`;
      let node = map.get(part);
      if (!node) {
        node = {
          name: part,
          fullPath: currPath,
          id: null,
          isPinned: false,
          directCount: 0,
          totalCount: 0,
          children: new Map(),
        };
        map.set(part, node);
      }
      if (i === parts.length - 1) {
        node.id = tag.id;
        node.isPinned = tag.isPinned;
        node.directCount = tag.memoCount;
      }
      map = node.children;
    }
  }

  function finalize(map: Map<string, InternalNode>): TagTreeNode[] {
    const result: TagTreeNode[] = [];
    for (const node of map.values()) {
      const children = finalize(node.children);
      const childSum = children.reduce((acc, c) => acc + c.totalCount, 0);
      result.push({
        name: node.name,
        fullPath: node.fullPath,
        id: node.id,
        isPinned: node.isPinned,
        directCount: node.directCount,
        totalCount: Math.max(node.directCount, node.directCount + childSum),
        children,
      });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  return finalize(root);
}

/**
 * Strip tags & lightweight formatting to produce a clean card snippet.
 */
export function buildMemoSnippet(content: string, maxLen = 80): string {
  const clean = content
    .replace(/(?:^|\s)#[^\s#]+/g, ' ')
    .replace(/[*`_=~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen)}…`;
}
