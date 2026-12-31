import { Ionicons } from '@expo/vector-icons';
import {
  buildMemoSnippet,
  type AttachmentDto,
  type MemoDto,
  type MemoLinkType,
  type TagDto,
} from '@lemon/shared';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { buildImageSource, mobileApi } from '../lib/api';
import type { ThemeColors } from '../lib/theme';

interface MobileComposerModalProps {
  visible: boolean;
  colors: ThemeColors;
  tags: TagDto[];
  recentMemos: MemoDto[];
  commentTarget: MemoDto | null;
  editingMemo: MemoDto | null;
  onClose: () => void;
  onSubmitNew: (input: {
    content: string;
    attachmentIds: string[];
    links: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) => Promise<void>;
  onSubmitEdit: (id: string, content: string) => Promise<void>;
}

export const MobileComposerModal: React.FC<MobileComposerModalProps> = ({
  visible,
  colors,
  tags,
  recentMemos,
  commentTarget,
  editingMemo,
  onClose,
  onSubmitNew,
  onSubmitEdit,
}) => {
  const [content, setContent] = useState('');
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [refMemoIds, setRefMemoIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setContent(editingMemo ? editingMemo.content : '');
      setAttachments([]);
      setRefMemoIds([]);
      setPickerOpen(false);
    }
  }, [visible, editingMemo]);

  async function pickImage(useCamera: boolean) {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('权限不足', '请在系统设置中允许 Lemon 访问相册或相机');
        return;
      }
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.45, base64: true })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.45,
            base64: true,
          });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (!asset.base64) {
        Alert.alert('上传失败', '无法读取所选图片数据');
        return;
      }
      setUploading(true);
      const mime = asset.mimeType || 'image/jpeg';
      const filename = asset.fileName || `photo-${Date.now()}.jpg`;
      const { attachment } = await mobileApi.uploadImage(asset.base64, mime, filename);
      setAttachments((prev) => [...prev, attachment]);
    } catch (err) {
      Alert.alert('上传失败', err instanceof Error ? err.message : '请稍后重试');
    } finally {
      setUploading(false);
    }
  }

  async function handleSend() {
    const trimmed = content.trim();
    if ((!trimmed && attachments.length === 0) || submitting || uploading) return;
    setSubmitting(true);
    try {
      if (editingMemo) {
        await onSubmitEdit(editingMemo.id, trimmed);
      } else {
        const links: Array<{ targetMemoId: string; linkType: MemoLinkType }> = refMemoIds.map(
          (id) => ({ targetMemoId: id, linkType: 'reference' }),
        );
        if (commentTarget) {
          links.unshift({ targetMemoId: commentTarget.id, linkType: 'comment' });
        }
        await onSubmitNew({
          content: trimmed || '#图片',
          attachmentIds: attachments.map((a) => a.id),
          links,
        });
      }
      onClose();
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : '请检查网络');
    } finally {
      setSubmitting(false);
    }
  }

  const ready = (content.trim().length > 0 || attachments.length > 0) && !uploading && !submitting;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <Pressable style={styles.dismissArea} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {editingMemo ? '编辑笔记' : commentTarget ? '写一条批注' : '记一条闪念'}
            </Text>
            <Pressable onPress={onClose}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>取消</Text>
            </Pressable>
          </View>

          {commentTarget && !editingMemo && (
            <View style={[styles.commentBanner, { backgroundColor: colors.greenSoft }]}>
              <Text numberOfLines={2} style={{ color: colors.greenText, fontSize: 12 }}>
                批注：{buildMemoSnippet(commentTarget.content, 60)}
              </Text>
            </View>
          )}

          <TextInput
            value={content}
            onChangeText={setContent}
            multiline
            autoFocus
            placeholder="现在的想法是...（输入 #标签 自动归类）"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text }]}
            textAlignVertical="top"
          />

          {/* Attachments Preview */}
          {(attachments.length > 0 || uploading) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbRow}>
              {attachments.map((att) => (
                <View key={att.id} style={styles.thumbWrap}>
                  <Image source={buildImageSource(att.url)} style={styles.thumbImg} />
                  <Pressable
                    onPress={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                    style={styles.thumbDel}
                  >
                    <Text style={{ color: '#fff', fontSize: 10 }}>✕</Text>
                  </Pressable>
                </View>
              ))}
              {uploading && (
                <View style={[styles.thumbImg, styles.uploadingBox, { backgroundColor: colors.subtle }]}>
                  <ActivityIndicator size="small" color={colors.green} />
                </View>
              )}
            </ScrollView>
          )}

          {/* Reference Picker Drawer */}
          {pickerOpen && !editingMemo && (
            <View
              style={[
                styles.refPicker,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 6 }}>
                点击引用最近卡片：
              </Text>
              <ScrollView style={{ maxHeight: 110 }}>
                {recentMemos.slice(0, 8).map((m) => {
                  const picked = refMemoIds.includes(m.id);
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() =>
                        setRefMemoIds((prev) =>
                          prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                        )
                      }
                      style={[
                        styles.refRow,
                        { backgroundColor: picked ? colors.greenSoft : 'transparent' },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          color: picked ? colors.greenText : colors.textSecondary,
                          fontSize: 12,
                        }}
                      >
                        {picked ? '✓ ' : '+ '}
                        {buildMemoSnippet(m.content, 50)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Quick #Tag Chips */}
          {tags.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tagChips}
            >
              {tags.slice(0, 8).map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() =>
                    setContent((prev) => `${prev}${prev && !/\s$/.test(prev) ? ' ' : ''}#${t.name} `)
                  }
                  style={[styles.tagChip, { backgroundColor: colors.tagBg }]}
                >
                  <Text style={{ color: colors.tagText, fontSize: 12 }}>#{t.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {/* Toolbar */}
          <View style={[styles.toolbar, { borderTopColor: colors.border }]}>
            <View style={styles.toolLeft}>
              <Pressable
                onPress={() =>
                  setContent((prev) => `${prev}${prev && !/\s$/.test(prev) ? ' ' : ''}#`)
                }
                style={styles.toolBtn}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: '600' }}>#</Text>
              </Pressable>
              {!editingMemo && (
                <>
                  <Pressable onPress={() => void pickImage(false)} style={styles.toolBtn}>
                    <Ionicons name="image-outline" size={20} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => void pickImage(true)} style={styles.toolBtn}>
                    <Ionicons name="camera-outline" size={20} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable onPress={() => setPickerOpen((v) => !v)} style={styles.toolBtn}>
                    <Text
                      style={{
                        color: pickerOpen || refMemoIds.length > 0 ? colors.greenText : colors.textSecondary,
                        fontSize: 16,
                        fontWeight: '600',
                      }}
                    >
                      @
                    </Text>
                  </Pressable>
                </>
              )}
            </View>

            <Pressable
              onPress={() => void handleSend()}
              disabled={!ready}
              style={[
                styles.sendBtn,
                { backgroundColor: ready ? colors.green : colors.greenDisabled },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.sendText}>{editingMemo ? '保存' : '发送'}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  dismissArea: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  commentBanner: { padding: 8, borderRadius: 8, marginBottom: 8 },
  input: { minHeight: 110, maxHeight: 220, fontSize: 15, lineHeight: 23 },
  thumbRow: { marginVertical: 8 },
  thumbWrap: { marginRight: 8, position: 'relative' },
  thumbImg: { width: 64, height: 64, borderRadius: 8 },
  uploadingBox: { justifyContent: 'center', alignItems: 'center' },
  thumbDel: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  refPicker: { borderWidth: 1, borderRadius: 8, padding: 8, marginBottom: 8 },
  refRow: { paddingVertical: 5, paddingHorizontal: 6, borderRadius: 5 },
  tagChips: { gap: 6, paddingVertical: 8 },
  tagChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5 },
  toolbar: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toolLeft: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  toolBtn: { padding: 4 },
  sendBtn: { paddingHorizontal: 18, height: 36, borderRadius: 8, justifyContent: 'center' },
  sendText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});
