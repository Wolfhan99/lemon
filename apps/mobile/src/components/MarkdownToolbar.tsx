import { Ionicons } from '@expo/vector-icons';
import {
  applyLineFormat,
  applyWrapFormat,
  getActiveTagQuery,
  insertAtCursor,
  type LineFormatMode,
  type TagDto,
  type TextEditResult,
  type TextSelection,
} from '@lemon/shared';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { hapticLight } from '../lib/feedback';
import type { ThemeColors } from '../lib/theme';

interface MarkdownToolbarProps {
  text: string;
  selection: TextSelection;
  colors: ThemeColors;
  tags: TagDto[];
  canUndo: boolean;
  canRedo: boolean;
  onApplyEdit: (result: TextEditResult) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPickGallery?: () => void;
  onPickCamera?: () => void;
  onToggleReference?: () => void;
  referenceActive?: boolean;
  showMediaActions?: boolean;
  rightSlot?: React.ReactNode;
}

export const MarkdownToolbar: React.FC<MarkdownToolbarProps> = ({
  text,
  selection,
  colors,
  tags,
  canUndo,
  canRedo,
  onApplyEdit,
  onUndo,
  onRedo,
  onPickGallery,
  onPickCamera,
  onToggleReference,
  referenceActive = false,
  showMediaActions = true,
  rightSlot,
}) => {
  const activeTag = useMemo(
    () => getActiveTagQuery(text, selection.start),
    [text, selection.start],
  );

  const tagSuggestions = useMemo(() => {
    if (!activeTag) return [];
    const q = activeTag.query.toLowerCase();
    return tags
      .filter((t) => (!q ? true : t.name.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [activeTag, tags]);

  function applyTagSuggestion(tagName: string) {
    if (!activeTag) return;
    hapticLight();
    const replacement = `#${tagName} `;
    const nextText = text.slice(0, activeTag.start) + replacement + text.slice(activeTag.end);
    const cursor = activeTag.start + replacement.length;
    onApplyEdit({ text: nextText, selection: { start: cursor, end: cursor } });
  }

  function handleInsertHash() {
    hapticLight();
    const needsSpace =
      selection.start > 0 && !/\s/.test(text[selection.start - 1] || '');
    onApplyEdit(insertAtCursor(text, selection, needsSpace ? ' #' : '#'));
  }

  function handleWrap(prefix: string, suffix: string = prefix) {
    hapticLight();
    onApplyEdit(applyWrapFormat(text, selection, prefix, suffix));
  }

  function handleLine(mode: LineFormatMode) {
    hapticLight();
    onApplyEdit(applyLineFormat(text, selection, mode));
  }

  return (
    <View>
      {/* Live #tag autocomplete strip above toolbar */}
      {tagSuggestions.length > 0 && (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.tagSuggestRow,
            { borderTopColor: colors.border, backgroundColor: colors.bg },
          ]}
        >
          {tagSuggestions.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => applyTagSuggestion(t.name)}
              style={[styles.suggestChip, { backgroundColor: colors.tagBg }]}
            >
              <Text style={{ color: colors.tagText, fontSize: 12.5, fontWeight: '500' }}>
                #{t.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Horizontal scrollable Markdown + action toolbar */}
      <View style={[styles.bar, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollTools}
          style={styles.scrollFlex}
        >
          <Pressable onPress={handleInsertHash} style={[styles.btn, { backgroundColor: colors.subtle }]}>
            <Text style={[styles.btnGlyph, { color: colors.tagText }]}>#</Text>
          </Pressable>

          <Pressable onPress={() => handleWrap('**')} style={styles.btn}>
            <Text style={[styles.btnGlyph, { color: colors.text, fontWeight: '800' }]}>B</Text>
          </Pressable>

          <Pressable onPress={() => handleWrap('==')} style={styles.btn}>
            <View style={[styles.hlBadge, { backgroundColor: colors.hlBg }]}>
              <Text style={{ color: colors.hlText, fontSize: 12, fontWeight: '700' }}>H</Text>
            </View>
          </Pressable>

          <Pressable onPress={() => handleWrap('__')} style={styles.btn}>
            <Text
              style={[
                styles.btnGlyph,
                { color: colors.textSecondary, textDecorationLine: 'underline' },
              ]}
            >
              U
            </Text>
          </Pressable>

          <Pressable onPress={() => handleLine('bullet')} style={styles.btn}>
            <Ionicons name="list-outline" size={19} color={colors.textSecondary} />
          </Pressable>

          <Pressable onPress={() => handleLine('ordered')} style={styles.btn}>
            <Text style={[styles.btnSmall, { color: colors.textSecondary }]}>1.</Text>
          </Pressable>

          <Pressable onPress={() => handleLine('todo')} style={styles.btn}>
            <Ionicons name="checkbox-outline" size={18} color={colors.textSecondary} />
          </Pressable>

          <Pressable onPress={() => handleLine('quote')} style={styles.btn}>
            <Text style={[styles.btnGlyph, { color: colors.textSecondary }]}>”</Text>
          </Pressable>

          <Pressable onPress={() => handleWrap('`')} style={styles.btn}>
            <Ionicons name="code-slash-outline" size={17} color={colors.textSecondary} />
          </Pressable>

          <Pressable onPress={() => handleWrap('~~')} style={styles.btn}>
            <Text
              style={[
                styles.btnGlyph,
                { color: colors.textSecondary, textDecorationLine: 'line-through' },
              ]}
            >
              S
            </Text>
          </Pressable>

          <Pressable onPress={() => handleLine('heading')} style={styles.btn}>
            <Text style={[styles.btnSmall, { color: colors.textSecondary }]}>H3</Text>
          </Pressable>

          <View style={[styles.vSep, { backgroundColor: colors.border }]} />

          <Pressable
            onPress={() => {
              if (!canUndo) return;
              hapticLight();
              onUndo();
            }}
            disabled={!canUndo}
            style={[styles.btn, !canUndo && styles.disabledBtn]}
          >
            <Ionicons name="arrow-undo-outline" size={17} color={colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              if (!canRedo) return;
              hapticLight();
              onRedo();
            }}
            disabled={!canRedo}
            style={[styles.btn, !canRedo && styles.disabledBtn]}
          >
            <Ionicons name="arrow-redo-outline" size={17} color={colors.textSecondary} />
          </Pressable>

          {showMediaActions && (
            <>
              <View style={[styles.vSep, { backgroundColor: colors.border }]} />
              {onPickGallery && (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onPickGallery();
                  }}
                  style={styles.btn}
                >
                  <Ionicons name="image-outline" size={19} color={colors.textSecondary} />
                </Pressable>
              )}
              {onPickCamera && (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onPickCamera();
                  }}
                  style={styles.btn}
                >
                  <Ionicons name="camera-outline" size={19} color={colors.textSecondary} />
                </Pressable>
              )}
              {onToggleReference && (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onToggleReference();
                  }}
                  style={[
                    styles.btn,
                    referenceActive && { backgroundColor: colors.greenSoft },
                  ]}
                >
                  <Text
                    style={[
                      styles.btnGlyph,
                      { color: referenceActive ? colors.greenText : colors.textSecondary },
                    ]}
                  >
                    @
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>

        {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  tagSuggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  suggestChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  scrollFlex: { flex: 1 },
  scrollTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: 8,
  },
  btn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledBtn: { opacity: 0.35 },
  btnGlyph: { fontSize: 15, fontWeight: '600' },
  btnSmall: { fontSize: 12.5, fontWeight: '700' },
  hlBadge: {
    width: 22,
    height: 20,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  vSep: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
  },
  rightSlot: {
    paddingLeft: 8,
  },
});
