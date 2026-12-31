import { Ionicons } from '@expo/vector-icons';
import type { MemoDto } from '@lemon/shared';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { buildImageSource } from '../lib/api';
import { formatTimestamp } from '../lib/format';
import type { ThemeColors } from '../lib/theme';

interface MobileMemoCardProps {
  memo: MemoDto;
  colors: ThemeColors;
  onTagPress: (tag: string) => void;
  onComment: (memo: MemoDto) => void;
  onTogglePin: (memo: MemoDto) => void;
  onEdit: (memo: MemoDto) => void;
  onDelete: (id: string) => void;
}

export const MobileMemoCard: React.FC<MobileMemoCardProps> = ({
  memo,
  colors,
  onTagPress,
  onComment,
  onTogglePin,
  onEdit,
  onDelete,
}) => {
  const [backlinksOpen, setBacklinksOpen] = useState(false);

  function showActionSheet() {
    Alert.alert('笔记操作', `字数：${memo.content.length}`, [
      { text: '批注', onPress: () => onComment(memo) },
      { text: memo.isPinned ? '取消置顶' : '置顶笔记', onPress: () => onTogglePin(memo) },
      { text: '编辑', onPress: () => onEdit(memo) },
      { text: '移入回收站', style: 'destructive', onPress: () => onDelete(memo.id) },
      { text: '取消', style: 'cancel' },
    ]);
  }

  function renderTextLine(line: string, lineIdx: number) {
    const tokens = line.split(/((?:^|\s)#[^\s#]+|==[^=\n]+==|\*\*[^*\n]+\*\*)/g);
    return (
      <Text key={lineIdx} style={[styles.bodyText, { color: colors.text }]}>
        {tokens.map((tok, i) => {
          if (!tok) return null;
          if (/^(?:^|\s)#[^\s#]+$/.test(tok)) {
            const lead = tok.startsWith(' ') ? ' ' : '';
            const clean = tok.trim().slice(1).replace(/[.,;:!?，。！？]+$/, '');
            return (
              <Text key={i}>
                {lead}
                <Text
                  onPress={() => onTagPress(clean)}
                  style={{
                    backgroundColor: colors.tagBg,
                    color: colors.tagText,
                    fontSize: 13.5,
                  }}
                >
                  {` #${clean} `}
                </Text>
              </Text>
            );
          }
          if (tok.startsWith('==') && tok.endsWith('==')) {
            return (
              <Text
                key={i}
                style={{ backgroundColor: colors.hlBg, color: colors.hlText }}
              >
                {tok.slice(2, -2)}
              </Text>
            );
          }
          if (tok.startsWith('**') && tok.endsWith('**')) {
            return (
              <Text key={i} style={{ fontWeight: '700' }}>
                {tok.slice(2, -2)}
              </Text>
            );
          }
          return <Text key={i}>{tok}</Text>;
        })}
      </Text>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.metaRow}>
          <Text style={[styles.time, { color: colors.textMuted }]}>
            {formatTimestamp(memo.createdAt)}
          </Text>
          {memo.isPinned && (
            <View style={[styles.pinBadge, { backgroundColor: colors.greenSoft }]}>
              <Text style={{ color: colors.greenText, fontSize: 11 }}>置顶</Text>
            </View>
          )}
        </View>
        <Pressable onPress={showActionSheet} hitSlop={10}>
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.body}>
        {memo.content.split('\n').map((line, idx) =>
          line.trim() ? renderTextLine(line, idx) : <View key={idx} style={{ height: 8 }} />,
        )}
      </View>

      {memo.attachments.length > 0 && (
        <View style={styles.imagesWrap}>
          {memo.attachments.map((att) => (
            <Image
              key={att.id}
              source={buildImageSource(att.url)}
              style={[styles.image, { borderColor: colors.border }]}
              resizeMode="cover"
            />
          ))}
        </View>
      )}

      {memo.outgoingLinks.length > 0 && (
        <View style={styles.linksWrap}>
          {memo.outgoingLinks.map((l) => (
            <View
              key={l.id}
              style={[
                styles.outLink,
                { backgroundColor: colors.subtle, borderLeftColor: colors.green },
              ]}
            >
              <Text style={{ color: colors.greenText, fontSize: 12, fontWeight: '600' }}>
                {l.linkType === 'comment' ? '批注' : '引用'}
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}
              >
                {l.snippet}
              </Text>
            </View>
          ))}
        </View>
      )}

      {memo.incomingLinks.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Pressable
            onPress={() => setBacklinksOpen((v) => !v)}
            style={[styles.backlinkToggle, { backgroundColor: colors.subtle }]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              ↳ {memo.incomingLinks.length} 条批注 / 反向关联 {backlinksOpen ? '▴' : '▾'}
            </Text>
          </Pressable>
          {backlinksOpen && (
            <View style={styles.backlinksList}>
              {memo.incomingLinks.map((b) => (
                <View
                  key={b.id}
                  style={[styles.backlinkItem, { backgroundColor: colors.subtle }]}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {b.linkType === 'comment' ? '批注' : '被引用'} · {formatTimestamp(b.createdAt)}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 12.5, marginTop: 2 }}>
                    {b.snippet}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 9,
    padding: 15,
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { fontSize: 12 },
  pinBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
  body: { gap: 2 },
  bodyText: { fontSize: 15, lineHeight: 24 },
  imagesWrap: { marginTop: 10, gap: 8 },
  image: { width: '100%', height: 185, borderRadius: 8, borderWidth: 1 },
  linksWrap: { marginTop: 10, gap: 6 },
  outLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    borderLeftWidth: 3,
  },
  backlinkToggle: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
  },
  backlinksList: { marginTop: 6, gap: 6, paddingLeft: 8 },
  backlinkItem: { padding: 8, borderRadius: 6 },
});
