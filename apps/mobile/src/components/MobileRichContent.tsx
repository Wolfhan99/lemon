import { Ionicons } from '@expo/vector-icons';
import {
  parseInlineTokens,
  parseMemoBlocks,
  type InlineToken,
  type MemoBlock,
} from '@lemon/shared';
import React, { useMemo } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { hapticLight } from '../lib/feedback';
import type { ThemeColors } from '../lib/theme';

interface MobileRichContentProps {
  content: string;
  colors: ThemeColors;
  collapsed?: boolean;
  maxCollapsedBlocks?: number;
  fontSize?: number;
  onTagPress?: (tag: string) => void;
  onToggleTodo?: (lineIndex: number) => void;
}

export const MobileRichContent: React.FC<MobileRichContentProps> = ({
  content,
  colors,
  collapsed = false,
  maxCollapsedBlocks = 8,
  fontSize = 15,
  onTagPress,
  onToggleTodo,
}) => {
  const blocks = useMemo(() => parseMemoBlocks(content), [content]);
  const lineHeight = Math.round(fontSize * 1.62);

  const isTruncated =
    collapsed && (blocks.length > maxCollapsedBlocks || content.length > 360);
  const visibleBlocks = isTruncated ? blocks.slice(0, maxCollapsedBlocks) : blocks;

  function renderTokens(tokens: InlineToken[], keyPrefix: string, strikeAll = false) {
    return tokens.map((tok, idx) => {
      const k = `${keyPrefix}-${idx}`;
      switch (tok.type) {
        case 'text':
          return (
            <Text
              key={k}
              style={strikeAll ? { textDecorationLine: 'line-through', color: colors.textMuted } : undefined}
            >
              {tok.value}
            </Text>
          );
        case 'bold':
          return (
            <Text key={k} style={{ fontWeight: '700' }}>
              {tok.value}
            </Text>
          );
        case 'italic':
          return (
            <Text key={k} style={{ fontStyle: 'italic' }}>
              {tok.value}
            </Text>
          );
        case 'underline':
          return (
            <Text key={k} style={{ textDecorationLine: 'underline' }}>
              {tok.value}
            </Text>
          );
        case 'strike':
          return (
            <Text
              key={k}
              style={{ textDecorationLine: 'line-through', color: colors.textMuted }}
            >
              {tok.value}
            </Text>
          );
        case 'highlight':
          return (
            <Text
              key={k}
              style={{
                backgroundColor: colors.hlBg,
                color: colors.hlText,
              }}
            >
              {` ${tok.value} `}
            </Text>
          );
        case 'code':
          return (
            <Text
              key={k}
              style={{
                backgroundColor: colors.codeBg,
                color: colors.codeText,
                fontFamily: 'monospace',
                fontSize: fontSize - 1.5,
              }}
            >
              {` ${tok.value} `}
            </Text>
          );
        case 'link':
          return (
            <Text
              key={k}
              onPress={() => {
                hapticLight();
                void Linking.openURL(tok.url).catch(() => {});
              }}
              style={{
                color: colors.link,
                textDecorationLine: 'underline',
              }}
            >
              {tok.label}
            </Text>
          );
        case 'tag':
          return (
            <Text key={k}>
              {tok.leadingSpace}
              <Text
                onPress={
                  onTagPress
                    ? () => {
                        hapticLight();
                        onTagPress(tok.tag);
                      }
                    : undefined
                }
                style={{
                  backgroundColor: colors.tagBg,
                  color: colors.tagText,
                  fontSize: fontSize - 1.5,
                  fontWeight: '500',
                }}
              >
                {` #${tok.tag} `}
              </Text>
              {tok.trailing}
            </Text>
          );
      }
    });
  }

  function renderBlock(block: MemoBlock) {
    const key = `blk-${block.lineIndex}-${block.type}`;
    switch (block.type) {
      case 'empty':
        return <View key={key} style={styles.emptySpacer} />;

      case 'divider':
        return (
          <View
            key={key}
            style={[styles.divider, { backgroundColor: colors.borderStrong }]}
          />
        );

      case 'heading': {
        const size =
          block.level === 1 ? fontSize + 4 : block.level === 2 ? fontSize + 2 : fontSize + 1;
        return (
          <Text
            key={key}
            style={{
              color: colors.text,
              fontSize: size,
              lineHeight: Math.round(size * 1.45),
              fontWeight: '700',
              marginTop: 4,
              marginBottom: 2,
            }}
          >
            {renderTokens(parseInlineTokens(block.text), key)}
          </Text>
        );
      }

      case 'todo':
        return (
          <View key={key} style={styles.listRow}>
            <Pressable
              hitSlop={8}
              disabled={!onToggleTodo}
              onPress={() => {
                hapticLight();
                onToggleTodo?.(block.lineIndex);
              }}
              style={[
                styles.checkbox,
                {
                  borderColor: block.checked ? colors.green : colors.borderStrong,
                  backgroundColor: block.checked ? colors.green : 'transparent',
                },
              ]}
            >
              {block.checked && <Ionicons name="checkmark" size={12} color="#fff" />}
            </Pressable>
            <Text
              style={[
                styles.flexText,
                {
                  color: block.checked ? colors.textMuted : colors.text,
                  fontSize,
                  lineHeight,
                },
              ]}
            >
              {renderTokens(parseInlineTokens(block.text), key, block.checked)}
            </Text>
          </View>
        );

      case 'bullet':
        return (
          <View key={key} style={[styles.listRow, { paddingLeft: block.indent * 14 }]}>
            <Text style={[styles.bulletDot, { color: colors.green, lineHeight }]}>•</Text>
            <Text style={[styles.flexText, { color: colors.text, fontSize, lineHeight }]}>
              {renderTokens(parseInlineTokens(block.text), key)}
            </Text>
          </View>
        );

      case 'ordered':
        return (
          <View key={key} style={[styles.listRow, { paddingLeft: block.indent * 14 }]}>
            <Text
              style={[
                styles.orderedNum,
                { color: colors.textMuted, fontSize: fontSize - 1, lineHeight },
              ]}
            >
              {block.marker}
            </Text>
            <Text style={[styles.flexText, { color: colors.text, fontSize, lineHeight }]}>
              {renderTokens(parseInlineTokens(block.text), key)}
            </Text>
          </View>
        );

      case 'quote':
        return (
          <View
            key={key}
            style={[
              styles.quoteBox,
              { backgroundColor: colors.quoteBg, borderLeftColor: colors.quoteBar },
            ]}
          >
            <Text
              style={{
                color: colors.textSecondary,
                fontSize: fontSize - 0.5,
                lineHeight: lineHeight - 1,
              }}
            >
              {renderTokens(parseInlineTokens(block.text), key)}
            </Text>
          </View>
        );

      case 'codeblock':
        return (
          <View
            key={key}
            style={[
              styles.codeBlock,
              { backgroundColor: colors.codeBg, borderColor: colors.border },
            ]}
          >
            {block.language ? (
              <Text style={[styles.codeLang, { color: colors.textMuted }]}>{block.language}</Text>
            ) : null}
            <Text
              style={{
                color: colors.text,
                fontFamily: 'monospace',
                fontSize: fontSize - 2,
                lineHeight: 20,
              }}
            >
              {block.code}
            </Text>
          </View>
        );

      case 'paragraph':
        return (
          <Text
            key={key}
            numberOfLines={isTruncated ? 5 : undefined}
            style={{ color: colors.text, fontSize, lineHeight }}
          >
            {renderTokens(parseInlineTokens(block.text), key)}
          </Text>
        );
    }
  }

  return (
    <View style={styles.wrap}>
      {visibleBlocks.map(renderBlock)}
      {isTruncated && (
        <View style={styles.moreRow}>
          <Text style={[styles.moreText, { color: colors.greenText }]}>展开全文</Text>
          <Ionicons name="chevron-down" size={13} color={colors.greenText} />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 3 },
  emptySpacer: { height: 7 },
  divider: { height: 1, marginVertical: 8, borderRadius: 1 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  checkbox: {
    width: 17,
    height: 17,
    borderRadius: 5,
    borderWidth: 1.5,
    marginTop: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bulletDot: { fontSize: 16, fontWeight: '700', width: 12, textAlign: 'center' },
  orderedNum: { minWidth: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  flexText: { flex: 1 },
  quoteBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginVertical: 2,
  },
  codeBlock: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginVertical: 3,
  },
  codeLang: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 6,
  },
  moreText: { fontSize: 12.5, fontWeight: '600' },
});
