import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildMemoSnippet,
  handleSmartNewline,
  type AttachmentDto,
  type MemoDto,
  type MemoLinkType,
  type TagDto,
  type TextEditResult,
  type TextSelection,
} from '@lemon/shared';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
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
import { animateLayout, hapticLight, hapticMedium } from '../lib/feedback';
import type { ThemeColors } from '../lib/theme';
import { MarkdownToolbar } from './MarkdownToolbar';

const NEW_MEMO_DRAFT_KEY = 'lemon_new_memo_draft_v1';
const { height: SCREEN_H } = Dimensions.get('window');

interface MobileComposerModalProps {
  visible: boolean;
  colors: ThemeColors;
  tags: TagDto[];
  recentMemos: MemoDto[];
  commentTarget: MemoDto | null;
  onClose: () => void;
  onSubmitNew: (input: {
    content: string;
    attachmentIds: string[];
    links: Array<{ targetMemoId: string; linkType: MemoLinkType }>;
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

export const MobileComposerModal: React.FC<MobileComposerModalProps> = ({
  visible,
  colors,
  tags,
  recentMemos,
  commentTarget,
  onClose,
  onSubmitNew,
  onToast,
}) => {
  const [content, setContent] = useState('');
  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [refMemoIds, setRefMemoIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(360)).current;
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!visible) return;
    setAttachments([]);
    setRefMemoIds([]);
    setPickerOpen(false);
    setExpanded(false);
    setUndoStack([]);
    setRedoStack([]);

    if (commentTarget) {
      setContent('');
      setSelection({ start: 0, end: 0 });
    } else {
      void AsyncStorage.getItem(NEW_MEMO_DRAFT_KEY)
        .then((saved) => {
          const initial = saved || '';
          setContent(initial);
          setSelection({ start: initial.length, end: initial.length });
        })
        .catch(() => {
          setContent('');
        });
    }

    backdropOpacity.setValue(0);
    sheetY.setValue(360);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(sheetY, {
        toValue: 0,
        damping: 24,
        stiffness: 260,
        useNativeDriver: true,
      }),
    ]).start();
    const timer = setTimeout(() => inputRef.current?.focus(), 110);
    return () => clearTimeout(timer);
  }, [visible, commentTarget, backdropOpacity, sheetY]);

  // Persist new memo draft automatically
  useEffect(() => {
    if (!visible || commentTarget) return;
    const timer = setTimeout(() => {
      if (content.trim()) {
        void AsyncStorage.setItem(NEW_MEMO_DRAFT_KEY, content).catch(() => {});
      } else {
        void AsyncStorage.removeItem(NEW_MEMO_DRAFT_KEY).catch(() => {});
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [content, visible, commentTarget]);

  function dismiss() {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(sheetY, {
        toValue: 360,
        duration: 170,
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  }

  function pushUndo(prev: string) {
    setUndoStack((s) => [...s.slice(-39), prev]);
    setRedoStack([]);
  }

  function handleChangeText(nextVal: string) {
    const smart = handleSmartNewline(content, nextVal);
    pushUndo(content);
    if (smart) {
      setContent(smart.text);
      setSelection(smart.selection);
    } else {
      setContent(nextVal);
    }
  }

  function handleApplyToolbarEdit(res: TextEditResult) {
    pushUndo(content);
    setContent(res.text);
    setSelection(res.selection);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, content]);
    setContent(prev);
    setSelection({ start: prev.length, end: prev.length });
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, content]);
    setContent(next);
    setSelection({ start: next.length, end: next.length });
  }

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
      if (!commentTarget) {
        await AsyncStorage.removeItem(NEW_MEMO_DRAFT_KEY).catch(() => {});
      }
      hapticMedium();
      setContent('');
      onToast(commentTarget ? '批注已发送' : '已记录一条闪念');
      dismiss();
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : '请检查网络');
    } finally {
      setSubmitting(false);
    }
  }

  const ready =
    (content.trim().length > 0 || attachments.length > 0) && !uploading && !submitting;

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={dismiss}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.root}
      >
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={styles.flex} onPress={dismiss} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              maxHeight: expanded ? SCREEN_H * 0.88 : SCREEN_H * 0.64,
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          {/* Drag handle */}
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          </View>

          {/* Header */}
          <View style={styles.sheetHeader}>
            <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
              {commentTarget ? '写一条批注' : '记一条闪念'}
            </Text>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  animateLayout();
                  setExpanded((v) => !v);
                }}
                hitSlop={8}
                style={styles.headerIconBtn}
              >
                <Ionicons
                  name={expanded ? 'contract-outline' : 'expand-outline'}
                  size={17}
                  color={colors.textSecondary}
                />
              </Pressable>
              <Pressable onPress={dismiss} hitSlop={8}>
                <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>收起</Text>
              </Pressable>
            </View>
          </View>

          {commentTarget && (
            <View style={[styles.commentBanner, { backgroundColor: colors.greenSoft }]}>
              <Text numberOfLines={2} style={{ color: colors.greenText, fontSize: 12 }}>
                批注：{buildMemoSnippet(commentTarget.content, 60)}
              </Text>
            </View>
          )}

          <TextInput
            ref={inputRef}
            value={content}
            onChangeText={handleChangeText}
            selection={selection}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            multiline
            placeholder="现在的想法是...（支持 Markdown 与 #多级标签）"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                color: colors.text,
                minHeight: expanded ? 260 : 120,
                maxHeight: expanded ? 420 : 210,
              },
            ]}
            textAlignVertical="top"
          />

          {/* Attachments Preview */}
          {(attachments.length > 0 || uploading) && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.thumbRow}
              contentContainerStyle={styles.thumbRowContent}
            >
              {attachments.map((att) => (
                <View key={att.id} style={styles.thumbWrap}>
                  <Image source={buildImageSource(att.url)} style={styles.thumbImg} />
                  <Pressable
                    onPress={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                    style={styles.thumbDel}
                  >
                    <Ionicons name="close" size={11} color="#fff" />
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
          {pickerOpen && (
            <View
              style={[
                styles.refPicker,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 11.5, marginBottom: 6 }}>
                点击引用最近卡片：
              </Text>
              <ScrollView style={{ maxHeight: 116 }} keyboardShouldPersistTaps="always">
                {recentMemos.slice(0, 8).map((m) => {
                  const picked = refMemoIds.includes(m.id);
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => {
                        hapticLight();
                        setRefMemoIds((prev) =>
                          prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                        );
                      }}
                      style={[
                        styles.refRow,
                        { backgroundColor: picked ? colors.greenSoft : 'transparent' },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          color: picked ? colors.greenText : colors.textSecondary,
                          fontSize: 12.5,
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

          {/* Reusable Keyboard-Hugging Markdown + Media Toolbar */}
          <MarkdownToolbar
            text={content}
            selection={selection}
            colors={colors}
            tags={tags}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onApplyEdit={handleApplyToolbarEdit}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onPickGallery={() => void pickImage(false)}
            onPickCamera={() => void pickImage(true)}
            onToggleReference={() => {
              animateLayout();
              setPickerOpen((v) => !v);
            }}
            referenceActive={pickerOpen || refMemoIds.length > 0}
            rightSlot={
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
                  <Ionicons name="paper-plane" size={16} color="#fff" />
                )}
              </Pressable>
            }
          />
        </Animated.View>
      </KeyboardAvoidingView>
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
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 18,
  },
  handleWrap: { alignItems: 'center', paddingVertical: 4 },
  handle: { width: 38, height: 4, borderRadius: 2 },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIconBtn: { padding: 3 },
  commentBanner: {
    marginHorizontal: 16,
    padding: 9,
    borderRadius: 9,
    marginBottom: 8,
  },
  input: {
    paddingHorizontal: 16,
    fontSize: 15.5,
    lineHeight: 24,
  },
  thumbRow: { marginVertical: 8 },
  thumbRowContent: { paddingHorizontal: 16, gap: 8 },
  thumbWrap: { position: 'relative' },
  thumbImg: { width: 64, height: 64, borderRadius: 9 },
  uploadingBox: { justifyContent: 'center', alignItems: 'center' },
  thumbDel: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 19,
    height: 19,
    borderRadius: 9.5,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  refPicker: {
    marginHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 9,
    marginBottom: 8,
  },
  refRow: { paddingVertical: 6, paddingHorizontal: 7, borderRadius: 6 },
  sendBtn: {
    width: 40,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
