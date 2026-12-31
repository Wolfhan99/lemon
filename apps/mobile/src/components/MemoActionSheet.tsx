import { Ionicons } from '@expo/vector-icons';
import type { MemoDto } from '@lemon/shared';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { copyTextToClipboard, hapticLight, hapticMedium } from '../lib/feedback';
import { formatTimestamp } from '../lib/format';
import type { ThemeColors } from '../lib/theme';

interface MemoActionSheetProps {
  memo: MemoDto | null;
  colors: ThemeColors;
  onClose: () => void;
  onEdit: (memo: MemoDto) => void;
  onComment: (memo: MemoDto) => void;
  onTogglePin: (memo: MemoDto) => void;
  onDelete: (id: string) => void;
  onToast: (msg: string) => void;
}

export const MemoActionSheet: React.FC<MemoActionSheetProps> = ({
  memo,
  colors,
  onClose,
  onEdit,
  onComment,
  onTogglePin,
  onDelete,
  onToast,
}) => {
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(320)).current;

  useEffect(() => {
    if (memo) {
      backdropOpacity.setValue(0);
      sheetY.setValue(320);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(sheetY, {
          toValue: 0,
          damping: 22,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [memo, backdropOpacity, sheetY]);

  function dismiss(after?: () => void) {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(sheetY, {
        toValue: 320,
        duration: 170,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
      after?.();
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) sheetY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 75 || g.vy > 0.8) {
          dismiss();
        } else {
          Animated.spring(sheetY, {
            toValue: 0,
            damping: 20,
            stiffness: 260,
            useNativeDriver: true,
          }).start();
        }
      },
    }),
  ).current;

  if (!memo) return null;

  const actions: Array<{
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    danger?: boolean;
    active?: boolean;
    onPress: () => void;
  }> = [
    {
      key: 'edit',
      icon: 'create-outline',
      label: '编辑笔记',
      onPress: () => {
        hapticLight();
        dismiss(() => onEdit(memo));
      },
    },
    {
      key: 'comment',
      icon: 'chatbubble-ellipses-outline',
      label: '写批注',
      onPress: () => {
        hapticLight();
        dismiss(() => onComment(memo));
      },
    },
    {
      key: 'pin',
      icon: memo.isPinned ? 'pin' : 'pin-outline',
      label: memo.isPinned ? '取消置顶' : '置顶卡片',
      active: memo.isPinned,
      onPress: () => {
        hapticLight();
        dismiss(() => onTogglePin(memo));
      },
    },
    {
      key: 'copy',
      icon: 'copy-outline',
      label: '复制全文',
      onPress: () => {
        hapticLight();
        const text = memo.content;
        dismiss(() => {
          void copyTextToClipboard(text).then((ok) => {
            if (ok) onToast('已复制到剪贴板');
          });
        });
      },
    },
    {
      key: 'share',
      icon: 'share-social-outline',
      label: '分享文本',
      onPress: () => {
        hapticLight();
        const text = memo.content;
        dismiss(() => {
          void Share.share({ message: text }).catch(() => {});
        });
      },
    },
    {
      key: 'delete',
      icon: 'trash-outline',
      label: '移入回收站',
      danger: true,
      onPress: () => {
        hapticMedium();
        dismiss(() => onDelete(memo.id));
      },
    },
  ];

  const charCount = memo.content.replace(/\s+/g, '').length;

  return (
    <Modal visible={Boolean(memo)} transparent animationType="none" onRequestClose={() => dismiss()}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={styles.flex} onPress={() => dismiss()} />
        </Animated.View>

        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          </View>

          <View style={styles.grid}>
            {actions.map((act) => (
              <Pressable
                key={act.key}
                onPress={act.onPress}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    backgroundColor: act.danger
                      ? colors.dangerSoft
                      : act.active
                        ? colors.greenSoft
                        : colors.subtle,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons
                  name={act.icon}
                  size={21}
                  color={
                    act.danger
                      ? colors.danger
                      : act.active
                        ? colors.greenText
                        : colors.text
                  }
                />
                <Text
                  style={[
                    styles.tileLabel,
                    {
                      color: act.danger
                        ? colors.danger
                        : act.active
                          ? colors.greenText
                          : colors.textSecondary,
                    },
                  ]}
                >
                  {act.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.metaCard, { backgroundColor: colors.bg }]}>
            <View style={styles.metaRow}>
              <Text style={[styles.metaKey, { color: colors.textMuted }]}>字数统计</Text>
              <Text style={[styles.metaVal, { color: colors.textSecondary }]}>{charCount} 字</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaKey, { color: colors.textMuted }]}>创建时间</Text>
              <Text style={[styles.metaVal, { color: colors.textSecondary }]}>
                {formatTimestamp(memo.createdAt)}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaKey, { color: colors.textMuted }]}>最后编辑</Text>
              <Text style={[styles.metaVal, { color: colors.textSecondary }]}>
                {formatTimestamp(memo.updatedAt)}
              </Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  flex: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingBottom: 28,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 16,
  },
  handleWrap: { alignItems: 'center', paddingVertical: 6, marginBottom: 10 },
  handle: { width: 38, height: 4, borderRadius: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  tile: {
    width: '31%',
    flexGrow: 1,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  tileLabel: { fontSize: 12.5, fontWeight: '600' },
  metaCard: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaKey: { fontSize: 12 },
  metaVal: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
