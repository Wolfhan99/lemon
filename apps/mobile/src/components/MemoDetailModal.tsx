import { Ionicons } from '@expo/vector-icons';
import {
  handleSmartNewline,
  toggleTodoAtLine,
  type AttachmentDto,
  type MemoDto,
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
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildImageSource, mobileApi } from '../lib/api';
import { animateLayout, hapticLight, hapticMedium } from '../lib/feedback';
import { formatTimestamp } from '../lib/format';
import type { ThemeColors } from '../lib/theme';
import { MarkdownToolbar } from './MarkdownToolbar';
import { MobileRichContent } from './MobileRichContent';

interface MemoDetailModalProps {
  memo: MemoDto | null;
  initialEditMode?: boolean;
  canGoBackInStack?: boolean;
  colors: ThemeColors;
  tags: TagDto[];
  onClose: () => void;
  onGoBackStack?: () => void;
  onOpenLinkedMemo: (memoId: string) => void;
  onTagPress: (tag: string) => void;
  onComment: (memo: MemoDto) => void;
  onOpenActions: (memo: MemoDto) => void;
  onOpenLightbox: (images: AttachmentDto[], index: number) => void;
  onSaveEdit: (
    id: string,
    input: { content: string; attachmentIds: string[] },
  ) => Promise<void>;
  onQuickToggleTodo: (id: string, nextContent: string) => Promise<void>;
}

const { width: SCREEN_W } = Dimensions.get('window');

export const MemoDetailModal: React.FC<MemoDetailModalProps> = ({
  memo,
  initialEditMode = false,
  canGoBackInStack = false,
  colors,
  tags,
  onClose,
  onGoBackStack,
  onOpenLinkedMemo,
  onTagPress,
  onComment,
  onOpenActions,
  onOpenLightbox,
  onSaveEdit,
  onQuickToggleTodo,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Undo / Redo stack
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const inputRef = useRef<TextInput>(null);

  // Slide-in animation
  const translateX = useRef(new Animated.Value(SCREEN_W)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const editingRef = useRef(editing);
  editingRef.current = editing;

  useEffect(() => {
    if (memo) {
      setDraft(memo.content);
      setSelection({ start: memo.content.length, end: memo.content.length });
      setAttachments(memo.attachments);
      setUndoStack([]);
      setRedoStack([]);
      setEditing(initialEditMode);
    }
  }, [memo?.id, memo?.updatedAt, initialEditMode]);

  useEffect(() => {
    if (memo) {
      translateX.setValue(SCREEN_W);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }),
        Animated.spring(translateX, {
          toValue: 0,
          damping: 26,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [Boolean(memo), translateX, backdropOpacity]);

  function dismissModal() {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: SCREEN_W,
        duration: 190,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setEditing(false);
      onClose();
    });
  }

  function handleBackPress() {
    if (editing) {
      handleCancelEdit();
      return;
    }
    if (canGoBackInStack && onGoBackStack) {
      hapticLight();
      onGoBackStack();
      return;
    }
    dismissModal();
  }

  // Left-edge swipe-back gesture in read mode
  const swipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (evt, g) =>
        !editingRef.current &&
        evt.nativeEvent.pageX < 44 &&
        g.dx > 12 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_, g) => {
        if (g.dx > 0) {
          translateX.setValue(g.dx);
          backdropOpacity.setValue(Math.max(0, 1 - g.dx / SCREEN_W));
        }
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx > 95 || g.vx > 0.75) {
          dismissModal();
        } else {
          Animated.parallel([
            Animated.spring(translateX, {
              toValue: 0,
              damping: 24,
              stiffness: 260,
              useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
              toValue: 1,
              duration: 150,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
    }),
  ).current;

  function enterEditMode() {
    if (!memo) return;
    hapticLight();
    animateLayout();
    setDraft(memo.content);
    setAttachments(memo.attachments);
    setUndoStack([]);
    setRedoStack([]);
    setEditing(true);
    setTimeout(() => inputRef.current?.focus(), 80);
  }

  function hasChanges(): boolean {
    if (!memo) return false;
    const origAttIds = memo.attachments.map((a) => a.id).join(',');
    const curAttIds = attachments.map((a) => a.id).join(',');
    return draft.trim() !== memo.content.trim() || origAttIds !== curAttIds;
  }

  function handleCancelEdit() {
    if (!hasChanges()) {
      animateLayout();
      setEditing(false);
      return;
    }
    Alert.alert('放弃未保存的修改？', '当前编辑内容尚未保存。', [
      { text: '继续编辑', style: 'cancel' },
      {
        text: '放弃修改',
        style: 'destructive',
        onPress: () => {
          animateLayout();
          if (memo) {
            setDraft(memo.content);
            setAttachments(memo.attachments);
          }
          setEditing(false);
        },
      },
    ]);
  }

  function pushUndo(prevValue: string) {
    setUndoStack((prev) => [...prev.slice(-39), prevValue]);
    setRedoStack([]);
  }

  function handleTextChange(nextValue: string) {
    const smart = handleSmartNewline(draft, nextValue);
    pushUndo(draft);
    if (smart) {
      setDraft(smart.text);
      setSelection(smart.selection);
    } else {
      setDraft(nextValue);
    }
  }

  function handleApplyToolbarEdit(res: TextEditResult) {
    pushUndo(draft);
    setDraft(res.text);
    setSelection(res.selection);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, draft]);
    setDraft(prev);
    setSelection({ start: prev.length, end: prev.length });
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, draft]);
    setDraft(next);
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

  async function handleSave() {
    if (!memo || saving || uploading) return;
    const trimmed = draft.trim();
    if (!trimmed && attachments.length === 0) {
      Alert.alert('内容为空', '请输入笔记内容或保留至少一张图片');
      return;
    }
    setSaving(true);
    try {
      await onSaveEdit(memo.id, {
        content: trimmed || '#图片',
        attachmentIds: attachments.map((a) => a.id),
      });
      hapticMedium();
      animateLayout();
      setEditing(false);
    } catch (err) {
      Alert.alert('保存失败', err instanceof Error ? err.message : '请检查网络后重试');
    } finally {
      setSaving(false);
    }
  }

  if (!memo) return null;

  const charCount = memo.content.replace(/\s+/g, '').length;

  return (
    <Modal visible={Boolean(memo)} transparent animationType="none" onRequestClose={handleBackPress}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />

        <Animated.View
          {...swipeResponder.panHandlers}
          style={[
            styles.screen,
            {
              backgroundColor: colors.bg,
              transform: [{ translateX }],
            },
          ]}
        >
          <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
            {/* Top Navigation Bar */}
            <View
              style={[
                styles.header,
                { backgroundColor: colors.surface, borderBottomColor: colors.border },
              ]}
            >
              {editing ? (
                <>
                  <Pressable onPress={handleCancelEdit} hitSlop={10} style={styles.headerTextBtn}>
                    <Text style={{ color: colors.textSecondary, fontSize: 15 }}>取消</Text>
                  </Pressable>
                  <Text style={[styles.headerTitle, { color: colors.text }]}>编辑笔记</Text>
                  <Pressable
                    onPress={() => void handleSave()}
                    disabled={saving || uploading}
                    style={[
                      styles.savePill,
                      {
                        backgroundColor:
                          saving || uploading ? colors.greenDisabled : colors.green,
                      },
                    ]}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.savePillText}>保存</Text>
                    )}
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={handleBackPress} hitSlop={10} style={styles.backBtn}>
                    <Ionicons name="chevron-back" size={23} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '500' }}>
                      {canGoBackInStack ? '上一条' : '返回'}
                    </Text>
                  </Pressable>

                  <View style={styles.headerRight}>
                    <Pressable
                      onPress={enterEditMode}
                      style={[styles.editPill, { backgroundColor: colors.greenSoft }]}
                    >
                      <Ionicons name="create-outline" size={14} color={colors.greenText} />
                      <Text style={[styles.editPillText, { color: colors.greenText }]}>编辑</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        hapticLight();
                        onOpenActions(memo);
                      }}
                      hitSlop={10}
                      style={styles.iconBtn}
                    >
                      <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                </>
              )}
            </View>

            {/* Body: Read Mode vs Full-Screen Focused Edit Mode */}
            {editing ? (
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={[styles.flex, { backgroundColor: colors.surface }]}
              >
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.editScroll}
                >
                  <TextInput
                    ref={inputRef}
                    value={draft}
                    onChangeText={handleTextChange}
                    selection={selection}
                    onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
                    multiline
                    scrollEnabled={false}
                    placeholder="写下你的想法..."
                    placeholderTextColor={colors.textMuted}
                    style={[styles.editInput, { color: colors.text }]}
                    textAlignVertical="top"
                  />

                  {/* Editable Attachments Strip */}
                  {(attachments.length > 0 || uploading) && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.editAttRow}
                    >
                      {attachments.map((att) => (
                        <View key={att.id} style={styles.attThumbWrap}>
                          <Image source={buildImageSource(att.url)} style={styles.attThumb} />
                          <Pressable
                            onPress={() => {
                              hapticLight();
                              setAttachments((p) => p.filter((x) => x.id !== att.id));
                            }}
                            style={styles.attDel}
                          >
                            <Ionicons name="close" size={12} color="#fff" />
                          </Pressable>
                        </View>
                      ))}
                      {uploading && (
                        <View style={[styles.attThumb, styles.attUploading, { backgroundColor: colors.subtle }]}>
                          <ActivityIndicator size="small" color={colors.green} />
                        </View>
                      )}
                    </ScrollView>
                  )}
                </ScrollView>

                <MarkdownToolbar
                  text={draft}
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
                />
              </KeyboardAvoidingView>
            ) : (
              <>
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.readScroll}
                >
                  {/* Main Reading Card */}
                  <View
                    style={[
                      styles.readCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        shadowColor: colors.shadow,
                      },
                    ]}
                  >
                    <View style={styles.readMetaTop}>
                      <Text style={[styles.timestamp, { color: colors.textMuted }]}>
                        {formatTimestamp(memo.createdAt)}
                      </Text>
                      {memo.isPinned && (
                        <View style={[styles.pinBadge, { backgroundColor: colors.greenSoft }]}>
                          <Ionicons name="pin" size={11} color={colors.greenText} />
                          <Text style={[styles.pinText, { color: colors.greenText }]}>置顶</Text>
                        </View>
                      )}
                    </View>

                    {/* Body text — tap empty space to enter Edit Mode */}
                    <Pressable onPress={enterEditMode} style={styles.bodyTapZone}>
                      <MobileRichContent
                        content={memo.content}
                        colors={colors}
                        fontSize={16}
                        onTagPress={(tag) => {
                          dismissModal();
                          onTagPress(tag);
                        }}
                        onToggleTodo={(lineIdx) => {
                          const updated = toggleTodoAtLine(memo.content, lineIdx);
                          if (updated !== memo.content) {
                            void onQuickToggleTodo(memo.id, updated);
                          }
                        }}
                      />
                    </Pressable>

                    {/* Image Gallery Grid */}
                    {memo.attachments.length > 0 && (
                      <View
                        style={[
                          styles.gallery,
                          memo.attachments.length === 1
                            ? styles.gallerySingle
                            : styles.galleryMulti,
                        ]}
                      >
                        {memo.attachments.map((att, idx) => (
                          <Pressable
                            key={att.id}
                            onPress={() => {
                              hapticLight();
                              onOpenLightbox(memo.attachments, idx);
                            }}
                            style={
                              memo.attachments.length === 1
                                ? styles.singleImgWrap
                                : styles.gridImgWrap
                            }
                          >
                            <Image
                              source={buildImageSource(att.url)}
                              style={[
                                memo.attachments.length === 1 ? styles.singleImg : styles.gridImg,
                                { borderColor: colors.border },
                              ]}
                              resizeMode="cover"
                            />
                          </Pressable>
                        ))}
                      </View>
                    )}

                    {/* Subtle Footer Stats */}
                    <View style={[styles.readCardFooter, { borderTopColor: colors.border }]}>
                      <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                        {charCount} 字
                        {memo.updatedAt !== memo.createdAt
                          ? ` · 编辑于 ${formatTimestamp(memo.updatedAt)}`
                          : ''}
                      </Text>
                      <Pressable onPress={enterEditMode} hitSlop={8}>
                        <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                          轻点正文可编辑
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Outgoing References */}
                  {memo.outgoingLinks.length > 0 && (
                    <View style={styles.section}>
                      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                        引用 / 批注的卡片（{memo.outgoingLinks.length}）
                      </Text>
                      {memo.outgoingLinks.map((link) => (
                        <Pressable
                          key={link.id}
                          onPress={() => {
                            hapticLight();
                            onOpenLinkedMemo(link.id);
                          }}
                          style={({ pressed }) => [
                            styles.linkCard,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              borderLeftColor: colors.green,
                              opacity: pressed ? 0.8 : 1,
                            },
                          ]}
                        >
                          <View style={styles.linkCardHead}>
                            <Text style={{ color: colors.greenText, fontSize: 11.5, fontWeight: '600' }}>
                              {link.linkType === 'comment' ? '批注原卡片' : '引用卡片'}
                            </Text>
                            <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                          </View>
                          <Text
                            numberOfLines={2}
                            style={{ color: colors.text, fontSize: 13.5, lineHeight: 20, marginTop: 3 }}
                          >
                            {link.snippet}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {/* Incoming Comments & Backlinks */}
                  {memo.incomingLinks.length > 0 && (
                    <View style={styles.section}>
                      <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                        关联批注与反向引用（{memo.incomingLinks.length}）
                      </Text>
                      {memo.incomingLinks.map((backlink) => (
                        <Pressable
                          key={backlink.id}
                          onPress={() => {
                            hapticLight();
                            onOpenLinkedMemo(backlink.id);
                          }}
                          style={({ pressed }) => [
                            styles.backlinkCard,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              opacity: pressed ? 0.8 : 1,
                            },
                          ]}
                        >
                          <View style={styles.linkCardHead}>
                            <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                              {backlink.linkType === 'comment' ? '批注' : '被引用'} ·{' '}
                              {formatTimestamp(backlink.createdAt)}
                            </Text>
                            <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                          </View>
                          <Text
                            numberOfLines={3}
                            style={{ color: colors.text, fontSize: 14, lineHeight: 21, marginTop: 4 }}
                          >
                            {backlink.snippet}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </ScrollView>

                {/* Bottom Sticky Quick-Comment Bar */}
                <View
                  style={[
                    styles.bottomBar,
                    { backgroundColor: colors.surface, borderTopColor: colors.border },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onComment(memo);
                    }}
                    style={[styles.commentPill, { backgroundColor: colors.subtle }]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={16}
                      color={colors.textMuted}
                    />
                    <Text style={{ color: colors.textMuted, fontSize: 14 }}>写一条批注...</Text>
                  </Pressable>
                </View>
              </>
            )}
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  screen: {
    flex: 1,
    shadowColor: '#000',
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 16,
  },
  header: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
  },
  headerTextBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  headerTitle: { fontSize: 15.5, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  editPillText: { fontSize: 13, fontWeight: '600' },
  savePill: {
    paddingHorizontal: 16,
    height: 32,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  savePillText: { color: '#fff', fontSize: 13.5, fontWeight: '600' },
  iconBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
  readScroll: {
    padding: 14,
    paddingBottom: 28,
    gap: 14,
  },
  readCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  readMetaTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  timestamp: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pinText: { fontSize: 11, fontWeight: '600' },
  bodyTapZone: { minHeight: 64 },
  gallery: { marginTop: 14 },
  gallerySingle: {},
  galleryMulti: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  singleImgWrap: { width: '100%' },
  singleImg: { width: '100%', height: 230, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  gridImgWrap: { width: '48.2%' },
  gridImg: { width: '100%', height: 140, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  readCardFooter: {
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  section: { gap: 8 },
  sectionLabel: { fontSize: 12, fontWeight: '600', paddingHorizontal: 4 },
  linkCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  backlinkCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  linkCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  commentPill: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editScroll: {
    padding: 16,
    paddingBottom: 32,
  },
  editInput: {
    fontSize: 16,
    lineHeight: 26,
    minHeight: 240,
  },
  editAttRow: {
    gap: 10,
    paddingTop: 16,
    paddingBottom: 6,
  },
  attThumbWrap: { position: 'relative' },
  attThumb: { width: 78, height: 78, borderRadius: 10 },
  attUploading: { justifyContent: 'center', alignItems: 'center' },
  attDel: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
