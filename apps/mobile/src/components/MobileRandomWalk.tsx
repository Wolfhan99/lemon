import type { RandomWalkPostcardDto, RandomWalkStepDto } from '@lemon/shared';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { mobileApi } from '../lib/api';
import { formatTimestamp } from '../lib/format';
import type { ThemeColors } from '../lib/theme';

interface MobileRandomWalkProps {
  colors: ThemeColors;
  onCreateComment: (targetMemoId: string, content: string) => Promise<void>;
  onGoAllMemos: () => void;
}

export const MobileRandomWalk: React.FC<MobileRandomWalkProps> = ({
  colors,
  onCreateComment,
  onGoAllMemos,
}) => {
  const [trail, setTrail] = useState<RandomWalkStepDto[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);
  const [postcard, setPostcard] = useState<RandomWalkPostcardDto | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState('');

  async function startFresh() {
    setLoading(true);
    setPostcard(null);
    setCommentOpen(false);
    try {
      const { step } = await mobileApi.nextWalk({ visitedMemoIds: [], stepCount: 0 });
      setTrail(step ? [step] : []);
      setCursor(0);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void startFresh();
  }, []);

  async function handleNext() {
    if (loading || trail.length === 0) return;
    setLoading(true);
    setCommentOpen(false);
    try {
      const last = trail[trail.length - 1];
      const { step } = await mobileApi.nextWalk({
        currentMemoId: last.memo.id,
        visitedMemoIds: trail.map((s) => s.memo.id),
        stepCount: trail.length,
      });
      if (step) {
        const next = [...trail, step];
        setTrail(next);
        setCursor(next.length - 1);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleFinish() {
    if (loading || trail.length === 0) return;
    setLoading(true);
    try {
      const leapIdx = trail.findIndex((s) => s.isLeap);
      const leapStep = leapIdx >= 0 ? trail[leapIdx] : null;
      const { postcard: card } = await mobileApi.walkPostcard({
        memoIds: trail.map((s) => s.memo.id),
        leapStepIndex: leapIdx >= 0 ? leapIdx : null,
        leapFromTag: leapStep?.bridgeFromTag ?? null,
        leapToTag: leapStep?.bridgeToTag ?? null,
      });
      setPostcard(card);
    } finally {
      setLoading(false);
    }
  }

  async function submitComment(memoId: string) {
    if (!commentText.trim()) return;
    await onCreateComment(memoId, commentText.trim());
    setCommentText('');
    setCommentOpen(false);
  }

  if (postcard) {
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        <View
          style={[
            styles.postcard,
            { backgroundColor: colors.postcardBg, borderColor: colors.postcardBorder },
          ]}
        >
          <View style={styles.postHeader}>
            <View>
              <Text style={{ color: colors.greenText, fontSize: 11, fontWeight: '700' }}>
                LEMON · RANDOM WALK
              </Text>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 2 }}>
                漫步结束明信片
              </Text>
            </View>
            <View style={[styles.stamp, { borderColor: colors.green }]}>
              <Text style={{ color: colors.greenText, fontSize: 10, fontWeight: '700' }}>
                {postcard.date}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.statsGrid,
              {
                borderTopColor: colors.postcardBorder,
                borderBottomColor: colors.postcardBorder,
              },
            ]}
          >
            <View style={styles.statCell}>
              <Text style={{ color: colors.greenText, fontSize: 22, fontWeight: '700' }}>
                {postcard.memoCount}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>经过笔记</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>
                {postcard.spanDays}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>跨越天数</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>
                {postcard.totalChars}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>穿越字数</Text>
            </View>
          </View>

          {postcard.leapStepIndex !== null && (
            <View style={[styles.leapBox, { backgroundColor: colors.greenSoft }]}>
              <Text style={{ color: colors.greenText, fontSize: 12.5, lineHeight: 20 }}>
                ✨ 在第 {postcard.leapStepIndex + 1} 站，你完成了一次灵感大跨越：从 #
                {postcard.leapFromTag || '无标签'} 跳向了 #{postcard.leapToTag || '无标签'}。
              </Text>
            </View>
          )}

          {postcard.tagPath.length > 0 && (
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 12 }}>
              小径：{postcard.tagPath.map((t) => `#${t}`).join(' → ')}
            </Text>
          )}

          <View style={styles.postActions}>
            <Pressable
              onPress={onGoAllMemos}
              style={[styles.secondaryBtn, { backgroundColor: colors.subtle }]}
            >
              <Text style={{ color: colors.text, fontSize: 13 }}>回全部笔记</Text>
            </Pressable>
            <Pressable
              onPress={() => void startFresh()}
              style={[styles.primaryBtn, { backgroundColor: colors.green }]}
            >
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>开启新漫步</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  const step = trail[cursor];
  if (!step) {
    return (
      <View style={styles.center}>
        {loading ? (
          <ActivityIndicator color={colors.green} />
        ) : (
          <Text style={{ color: colors.textMuted }}>暂无可漫步的笔记</Text>
        )}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.topMeta}>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>第 {cursor + 1} 站</Text>
        <Pressable onPress={() => void handleFinish()}>
          <Text style={{ color: colors.greenText, fontSize: 12.5, fontWeight: '600' }}>
            结束并生成明信片
          </Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View
          style={[
            styles.reasonBadge,
            { backgroundColor: step.isLeap ? colors.hlBg : colors.greenSoft },
          ]}
        >
          <Text
            style={{
              color: step.isLeap ? colors.hlText : colors.greenText,
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {step.isLeap ? '✨ ' : '🌿 '}
            {step.reason}
          </Text>
        </View>

        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10 }}>
          {formatTimestamp(step.memo.createdAt)}
        </Text>
        <Text style={{ color: colors.text, fontSize: 15.5, lineHeight: 26 }}>
          {step.memo.content}
        </Text>

        {commentOpen && (
          <View style={[styles.commentBox, { borderTopColor: colors.borderStrong }]}>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              multiline
              autoFocus
              placeholder="驻足写一条批注..."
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
                onPress={() => void submitComment(step.memo.id)}
                style={[styles.sendSmall, { backgroundColor: colors.green }]}
              >
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>发送批注</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <View style={styles.bottomRow}>
        <Pressable
          onPress={() => setCommentOpen((v) => !v)}
          style={[styles.secondaryBtn, { backgroundColor: colors.greenSoft }]}
        >
          <Text style={{ color: colors.greenText, fontSize: 13, fontWeight: '600' }}>驻足批注</Text>
        </Pressable>
        <Pressable
          disabled={loading}
          onPress={() => void handleNext()}
          style={[styles.primaryBtn, { backgroundColor: colors.green, flex: 1, alignItems: 'center' }]}
        >
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>
            {loading ? '游走中...' : '继续漫步 →'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  wrap: { padding: 14, paddingBottom: 32 },
  topMeta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  card: { borderWidth: 1, borderRadius: 12, padding: 18, minHeight: 280 },
  reasonBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, marginBottom: 12 },
  bottomRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  secondaryBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 9 },
  primaryBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 9 },
  commentBox: { borderTopWidth: 1, marginTop: 16, paddingTop: 12 },
  commentInput: { borderWidth: 1.5, borderRadius: 8, padding: 10, minHeight: 72, fontSize: 14 },
  commentBtns: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14, marginTop: 8 },
  sendSmall: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 7 },
  postcard: { borderWidth: 1.5, borderRadius: 16, padding: 20 },
  postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  stamp: { borderWidth: 1.5, borderStyle: 'dashed', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  statsGrid: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 16, marginVertical: 16 },
  statCell: { flex: 1, alignItems: 'center' },
  leapBox: { padding: 12, borderRadius: 10 },
  postActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
});
