import { describe, expect, it } from 'vitest';
import {
  buildTagTree,
  extractTags,
  normalizeTagName,
  removeTagFromContent,
  renameTagInContent,
} from './tags.js';

describe('tag utilities', () => {
  it('extracts multi-level Chinese and English tags while ignoring code blocks and URLs', () => {
    const content = [
      '#读书/技术/数据库 今天研究了 SQLite，链接 https://example.com/#section',
      '代码里的 `#not_a_tag` 不应提取。',
      '```ts',
      '// #also_not_a_tag',
      '```',
      '末尾再来一个 #项目/lemon。 #读书/技术/数据库',
    ].join('\n');

    expect(extractTags(content)).toEqual(['读书/技术/数据库', '项目/lemon']);
  });

  it('rejects invalid tag paths with empty segments or disallowed symbols', () => {
    expect(normalizeTagName('/leading')).toBeNull();
    expect(normalizeTagName('trailing/')).toBeNull();
    expect(normalizeTagName('double//slash')).toBeNull();
    expect(normalizeTagName('bad&tag')).toBeNull();
    expect(normalizeTagName('读书/产品，')).toBe('读书/产品');
  });

  it('renames parent and child tags cleanly', () => {
    const src = '记录 #读书 和 #读书/产品 还有 #读书笔记';
    expect(renameTagInContent(src, '读书', '阅读')).toBe('记录 #阅读 和 #阅读/产品 还有 #读书笔记');
  });

  it('removes exact tag or tag with children', () => {
    const src = '#读书 #读书/产品 保留正文';
    expect(removeTagFromContent(src, '读书', false)).toBe('#读书/产品 保留正文');
    expect(removeTagFromContent(src, '读书', true)).toBe('保留正文');
  });

  it('builds nested tag tree', () => {
    const tree = buildTagTree([
      { id: '1', name: '读书/产品', isPinned: true, memoCount: 2, createdAt: 1 },
      { id: '2', name: '读书/技术/数据库', isPinned: false, memoCount: 3, createdAt: 2 },
    ]);
    expect(tree).toHaveLength(1);
    expect(tree[0].fullPath).toBe('读书');
    expect(tree[0].totalCount).toBe(5);
    expect(tree[0].children).toHaveLength(2);
  });
});
