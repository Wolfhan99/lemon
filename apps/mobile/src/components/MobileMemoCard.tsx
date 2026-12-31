import { Ionicons } from '@expo/vector-icons';
import { toggleTodoAtLine, type AttachmentDto, type MemoDto } from '@lemon/shared';
import React, { useRef } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { buildImageSource } from '../lib/api';
import { hapticLight } from '../lib/feedback';
import { formatTimestamp } from '../lib/format';
import type { ThemeColors } from '../lib/theme';
import { MobileRichContent } from './MobileRichContent';

interface MobileMemoCardProps {
  memo: MemoDto;
  colors: ThemeColors;
  onPress: (memo: MemoDto) => void;
  onOpenActions: (memo: MemoDto) => void;
  onTagPress: (tag: string) => void;
  onOpenLightbox: (images: AttachmentDto[], index: number) => void;
  onOpenLinkedMemo: (memoId: string) => void;
  onToggleTodo: (id: string, nextContent: string) => void;
}

export const MobileMemoCard: React.FC<MobileMemoCardProps> = ({
  memo,
  colors,
  onPress,
  onOpenActions,
  onTagPress,
  onOpenLightbox,
  onOpenLinkedMemo,
  onToggleTodo,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  function onPressIn() {
    Animated.spring(scale, {
      toValue: 0.986,
      damping: 20,
      stiffness: 350,
      useNativeDriver: true,
    }).start();
  }

  function onPressOut() {
    Animated.spring(scale, {
      toValue: 1,
      damping: 18,
      stiffness: 300,
      useNativeDriver: true,
    }).start();
  }

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={() => {
          hapticLight();
          onPress(memo);
        }}
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: colors.shadow,
          },
        ]}
      >
        {/* Top Metadata Row */}
        <View style={styles.header}>
          <View style={styles.metaRow}>
            <Text style={[styles.time, { color: colors.textMuted }]}>
              {formatTimestamp(memo.createdAt)}
            </Text>
            {memo.isPinned && (
              <View style={[styles.pinBadge, { backgroundColor: colors.greenSoft }]}>
                <Ionicons name="pin" size={10} color={colors.greenText} />
                <Text style={{ color: colors.greenText, fontSize: 10.5, fontWeight: '600' }}>
                  置顶
                </Text>
              </View>
            )}
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              hapticLight();
              onOpenActions(memo);
            }}
            hitSlop={12}
            style={styles.moreBtn}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* Unified Rich Content (auto-collapses long cards cleanly) */}
        <MobileRichContent
          content={memo.content}
          colors={colors}
          collapsed
          maxCollapsedBlocks={7}
          fontSize={15}
          onTagPress={onTagPress}
          onToggleTodo={(lineIdx) => {
            const next = toggleTodoAtLine(memo.content, lineIdx);
            if (next !== memo.content) onToggleTodo(memo.id, next);
          }}
        />

        {/* Neat Image Preview Grid */}
        {memo.attachments.length > 0 && (
          <View
            style={[
              styles.imagesWrap,
              memo.attachments.length > 1 && styles.imagesGrid,
            ]}
          >
            {memo.attachments.slice(0, 4).map((att, idx) => (
              <Pressable
                key={att.id}
                onPress={(e) => {
                  e.stopPropagation?.();
                  hapticLight();
                  onOpenLightbox(memo.attachments, idx);
                }}
                style={
                  memo.attachments.length === 1 ? styles.imgSingleWrap : styles.imgGridWrap
                }
              >
                <Image
                  source={buildImageSource(att.url)}
                  style={[
                    memo.attachments.length === 1 ? styles.imageSingle : styles.imageGrid,
                    { borderColor: colors.border },
                  ]}
                  resizeMode="cover"
                />
                {idx === 3 && memo.attachments.length > 4 && (
                  <View style={styles.moreImgOverlay}>
                    <Text style={styles.moreImgText}>+{memo.attachments.length - 4}</Text>
                  </View>
                )}
              </Pressable>
            ))}
          </View>
        )}

        {/* Outgoing Reference Preview */}
        {memo.outgoingLinks.length > 0 && (
          <View style={styles.linksWrap}>
            {memo.outgoingLinks.slice(0, 2).map((l) => (
              <Pressable
                key={l.id}
                onPress={(e) => {
                  e.stopPropagation?.();
                  hapticLight();
                  onOpenLinkedMemo(l.id);
                }}
                style={[
                  styles.outLink,
                  { backgroundColor: colors.subtle, borderLeftColor: colors.green },
                ]}
              >
                <Text style={{ color: colors.greenText, fontSize: 11.5, fontWeight: '600' }}>
                  {l.linkType === 'comment' ? '批注' : '引用'}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}
                >
                  {l.snippet}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Incoming Backlinks Pill (tapping opens Detail View) */}
        {memo.incomingLinks.length > 0 && (
          <View style={[styles.backlinkPill, { backgroundColor: colors.subtle }]}>
            <Ionicons name="return-down-forward-outline" size={13} color={colors.textMuted} />
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {memo.incomingLinks.length} 条批注 / 反向关联
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
    marginBottom: 11,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.045,
    shadowRadius: 8,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  moreBtn: {
    width: 28,
    height: 24,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  imagesWrap: { marginTop: 10 },
  imagesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  imgSingleWrap: { width: '100%' },
  imgGridWrap: { width: '48.4%', position: 'relative' },
  imageSingle: {
    width: '100%',
    height: 185,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  imageGrid: {
    width: '100%',
    height: 116,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  moreImgOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreImgText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  linksWrap: { marginTop: 10, gap: 6 },
  outLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  backlinkPill: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
});
