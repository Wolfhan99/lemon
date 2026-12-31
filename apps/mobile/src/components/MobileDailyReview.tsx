import type { DailyReviewResponseDto } from '@lemon/shared';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { buildImageSource } from '../lib/api';
import { formatTimestamp, relativeAgeLabel } from '../lib/format';
import type { ThemeColors } from '../lib/theme';

interface MobileDailyReviewProps {
  colors: ThemeColors;
  data: DailyReviewResponseDto | undefined;
  loading: boolean;
  onSaveProgress: (date: string, index: number, completed: boolean) => void;
  onCreateComment: (targetMemoId: string, content: string) => Promise<void>;
  onGoRandomWalk: () => void;
}

export const MobileDailyReview: React.FC<MobileDailyReviewProps> = ({
  colors,
  data,
  loading,
  onSaveProgress,
  onCreateComment,
  onGoRandomWalk,
}) => {
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [saving, setSaving] = useState(false);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.green} />
      </View>
    );
  }

  const items = data?.items ?? [];
  const total = items.length;
  const idx = data?.currentIndex ?? 0;
  const completed = Boolean(data?.completed);

  if (!data || total === 0) {
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>暂无可回顾的笔记</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
          多记录几条闪念，明天再来重温吧
        </Text>
      </View>
    );
  }

  if (completed) {
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.doneBadge, { backgroundColor: colors.green }]}>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>✓</Text>
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>今日 {total} 条回顾已完成</Text>
        <View style={styles.doneActions}>
          <Pressable
            onPress={() => onSaveProgress(data.date, 0, false)}
            style={[styles.secondaryBtn, { backgroundColor: colors.subtle }]}
          >
            <Text style={{ color: colors.text, fontSize: 13 }}>重新翻看</Text>
          </Pressable>
          <Pressable
            onPress={onGoRandomWalk}
            style={[styles.primaryBtn, { backgroundColor: colors.green }]}
          >
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>去随机漫步 →</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const memo = items[Math.min(idx, total - 1)];
  const pct = Math.round(((idx + 1) / total) * 100);

  function step(delta: number) {
    setCommentOpen(false);
    if (!data) return;
    if (delta > 0 && idx >= total - 1) {
      onSaveProgress(data.date, total - 1, true);
    } else {
      onSaveProgress(data.date, Math.max(0, Math.min(total - 1, idx + delta)), false);
    }
  }

  async function submitComment() {
    if (!commentText.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateComment(memo.id, commentText.trim());
      setCommentText('');
      setCommentOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.progressHeader}>
        <Text style={{ color: colors.greenText, fontSize: 12, fontWeight: '600' }}>
          第 {idx + 1} / {total} 条
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
          {relativeAgeLabel(memo.createdAt)}
        </Text>
      </View>

      <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
        <View
          style={[styles.progressFill, { backgroundColor: colors.green, width: `${pct}%` }]}
        />
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 12 }}>
          {formatTimestamp(memo.createdAt)}
        </Text>
        <Text style={{ color: colors.text, fontSize: 15.5, lineHeight: 26 }}>{memo.content}</Text>

        {memo.attachments.map((att) => (
          <Image
            key={att.id}
            source={buildImageSource(att.url)}
            style={[styles.img, { borderColor: colors.border }]}
            resizeMode="cover"
          />
        ))}

        {commentOpen && (
          <View style={[styles.commentBox, { borderTopColor: colors.borderStrong }]}>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              multiline
              autoFocus
              placeholder="写下此刻重读的新想法..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.commentInput,
                { backgroundColor: colors.bg, borderColor: colors.green, color: colors.text },
              ]}
            />
            <View style={styles.commentBtns}>
              <Pressable onPress={() => setCommentOpen(false)}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={() => void submitComment()}
                disabled={saving || !commentText.trim()}
                style={[styles.sendSmall, { backgroundColor: colors.green }]}
              >
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>发送批注</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <View style={styles.pagerRow}>
        <Pressable
          disabled={idx === 0}
          onPress={() => step(-1)}
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: idx === 0 ? 0.4 : 1 },
          ]}
        >
          <Text style={{ color: colors.text, fontSize: 13 }}>← 上一条</Text>
        </Pressable>

        <Pressable
          onPress={() => setCommentOpen((v) => !v)}
          style={[styles.secondaryBtn, { backgroundColor: colors.greenSoft }]}
        >
          <Text style={{ color: colors.greenText, fontSize: 13, fontWeight: '600' }}>写批注</Text>
        </Pressable>

        <Pressable
          onPress={() => step(1)}
          style={[styles.primaryBtn, { backgroundColor: colors.green }]}
        >
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>
            {idx === total - 1 ? '完成 ✓' : '下一条 →'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  wrap: { padding: 14, paddingBottom: 32 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressTrack: { height: 4, borderRadius: 4, overflow: 'hidden', marginBottom: 14 },
  progressFill: { height: '100%' },
  card: { borderWidth: 1, borderRadius: 12, padding: 18, minHeight: 260 },
  img: { width: '100%', height: 180, borderRadius: 8, borderWidth: 1, marginTop: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  doneBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginTop: 12,
  },
  doneActions: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 22 },
  pagerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  secondaryBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 9 },
  primaryBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 9 },
  commentBox: { borderTopWidth: 1, marginTop: 16, paddingTop: 12 },
  commentInput: { borderWidth: 1.5, borderRadius: 8, padding: 10, minHeight: 72, fontSize: 14 },
  commentBtns: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14, marginTop: 8 },
  sendSmall: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 7 },
});
