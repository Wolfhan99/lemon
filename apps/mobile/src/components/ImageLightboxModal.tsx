import { Ionicons } from '@expo/vector-icons';
import type { AttachmentDto } from '@lemon/shared';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { buildImageSource } from '../lib/api';

interface ImageLightboxModalProps {
  images: AttachmentDto[];
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
}

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  images,
  initialIndex,
  visible,
  onClose,
}) => {
  const [currentIdx, setCurrentIdx] = useState(initialIndex);
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setCurrentIdx(initialIndex);
      fade.setValue(0);
      Animated.timing(fade, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, initialIndex, fade]);

  if (!visible || images.length === 0) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[styles.backdrop, { opacity: fade }]}>
        <View style={styles.topBar}>
          <Text style={styles.counter}>
            {currentIdx + 1} / {images.length}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </View>

        <FlatList
          data={images}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(initialIndex, images.length - 1)}
          getItemLayout={(_, index) => ({
            length: SCREEN_W,
            offset: SCREEN_W * index,
            index,
          })}
          onMomentumScrollEnd={(e) => {
            const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
            setCurrentIdx(Math.max(0, Math.min(idx, images.length - 1)));
          }}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <Pressable onPress={onClose} style={styles.slide}>
              <Image
                source={buildImageSource(item.url)}
                style={styles.fullImg}
                resizeMode="contain"
              />
            </Pressable>
          )}
        />

        <View style={styles.captionWrap}>
          <Text numberOfLines={1} style={styles.caption}>
            {images[currentIdx]?.filename || ''}
          </Text>
        </View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,12,16,0.95)',
    justifyContent: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 46,
    left: 18,
    right: 18,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  slide: {
    width: SCREEN_W,
    height: SCREEN_H,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  fullImg: {
    width: SCREEN_W - 24,
    height: SCREEN_H * 0.72,
  },
  captionWrap: {
    position: 'absolute',
    bottom: 42,
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  caption: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
  },
});
