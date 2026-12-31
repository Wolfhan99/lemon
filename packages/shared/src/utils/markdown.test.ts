import { describe, expect, it } from 'vitest';
import {
  applyLineFormat,
  applyWrapFormat,
  getActiveTagQuery,
  handleSmartNewline,
  parseInlineTokens,
  parseMemoBlocks,
  toggleTodoAtLine,
} from './markdown.js';

describe('markdown parser & editor helpers', () => {
  it('parses blocks including headings, todos, lists, quotes, codeblocks, and tags', () => {
    const content = [
      '### 今日复盘',
      '- [ ] 完成工具栏 #工作/规划',
      '- [x] 已完成项',
      '- 普通列表',
      '1. 第一步',
      '> 一段引用',
      '```ts',
      'const x = 1;',
      '```',
      '#独立标签 不是标题',
    ].join('\n');

    const blocks = parseMemoBlocks(content);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'todo',
      'todo',
      'bullet',
      'ordered',
      'quote',
      'codeblock',
      'paragraph',
    ]);
    expect(blocks[1]).toMatchObject({ type: 'todo', checked: false, lineIndex: 1 });
    expect(blocks[2]).toMatchObject({ type: 'todo', checked: true, lineIndex: 2 });
    expect(blocks[6]).toMatchObject({ type: 'codeblock', language: 'ts', code: 'const x = 1;' });
  });

  it('parses inline tokens cleanly without confusing tags and formats', () => {
    const tokens = parseInlineTokens(
      '**粗体** ==高亮== __下划线__ ~~删除~~ `code` https://example.com #学习/笔记。',
    );
    expect(tokens.filter((t) => t.type !== 'text').map((t) => t.type)).toEqual([
      'bold',
      'highlight',
      'underline',
      'strike',
      'code',
      'link',
      'tag',
    ]);
    const tagTok = tokens.find((t) => t.type === 'tag');
    expect(tagTok).toEqual({
      type: 'tag',
      tag: '学习/笔记',
      leadingSpace: ' ',
      trailing: '。',
    });
  });

  it('toggles todo checkbox at exact line index', () => {
    const src = '标题\n- [ ] 待办一\n- [x] 待办二';
    const toggled = toggleTodoAtLine(src, 1);
    expect(toggled).toBe('标题\n- [x] 待办一\n- [x] 待办二');
    expect(toggleTodoAtLine(toggled, 1)).toBe(src);
  });

  it('wraps and unwraps selection accurately', () => {
    const r1 = applyWrapFormat('hello world', { start: 6, end: 11 }, '**');
    expect(r1.text).toBe('hello **world**');
    expect(r1.selection).toEqual({ start: 8, end: 13 });

    // Toggling again unwraps
    const r2 = applyWrapFormat(r1.text, r1.selection, '**');
    expect(r2.text).toBe('hello world');
    expect(r2.selection).toEqual({ start: 6, end: 11 });

    // Empty selection places cursor inside wrapper
    const r3 = applyWrapFormat('abc', { start: 3, end: 3 }, '==');
    expect(r3.text).toBe('abc====');
    expect(r3.selection).toEqual({ start: 5, end: 5 });
  });

  it('toggles and switches line formats', () => {
    const r1 = applyLineFormat('第一条', { start: 3, end: 3 }, 'todo');
    expect(r1.text).toBe('- [ ] 第一条');

    const r2 = applyLineFormat(r1.text, r1.selection, 'bullet');
    expect(r2.text).toBe('- 第一条');

    const r3 = applyLineFormat(r2.text, r2.selection, 'bullet');
    expect(r3.text).toBe('第一条');
  });

  it('continues lists on Enter and exits on empty item', () => {
    const next1 = handleSmartNewline('- 第一条', '- 第一条\n');
    expect(next1?.text).toBe('- 第一条\n- ');

    const next2 = handleSmartNewline('1. 第一步', '1. 第一步\n');
    expect(next2?.text).toBe('1. 第一步\n2. ');

    const next3 = handleSmartNewline('- [ ] 任务', '- [ ] 任务\n');
    expect(next3?.text).toBe('- [ ] 任务\n- [ ] ');

    const exit = handleSmartNewline('- 第一条\n- ', '- 第一条\n- \n');
    expect(exit?.text).toBe('- 第一条\n');
  });

  it('extracts active #tag autocomplete query before cursor', () => {
    expect(getActiveTagQuery('想法 #工作/复', 8)).toEqual({
      start: 3,
      end: 8,
      query: '工作/复',
    });
    expect(getActiveTagQuery('想法 #工作 ', 7)).toBeNull();
  });
});
