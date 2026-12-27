import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Modal,
  PanResponder,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useDialog } from '../components/CustomDialog';
import MediaService from '../services/MediaService';
import EncryptionService from '../services/EncryptionService';
import Icon from '../components/Icon';
import { formatDate, formatFileSize, getResolutionLabel } from '../utils/helpers';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

function distanceBetween(t1, t2) {
  const dx = t1.pageX - t2.pageX;
  const dy = t1.pageY - t2.pageY;
  return Math.sqrt(dx * dx + dy * dy);
}

export default function ImageViewerScreen({
  route,
  navigation,
  favorites = [],
  onToggleFavorite,
  onImageViewed,
  onDeleteLocal,
}) {
  const {
    item: initialItem,
    gallery = [],
    initialIndex = 0,
    isVaultItem = false,
    tempDecryptedPath = null,
  } = route.params || {};

  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const items = gallery.length > 0 ? gallery : initialItem ? [initialItem] : [];
  const [currentIndex, setCurrentIndex] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)),
  );
  const currentItem = items[currentIndex] || initialItem;

  const [controlsVisible, setControlsVisible] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [showInfo, setShowInfo] = useState(false);

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scaleRef = useRef(1);
  const lastPinchRef = useRef(null);
  const lastTapRef = useRef(0);
  const indexRef = useRef(currentIndex);
  const countRef = useRef(items.length);

  useEffect(() => {
    indexRef.current = currentIndex;
    countRef.current = items.length;
  }, [currentIndex, items.length]);

  useEffect(() => {
    if (isVaultItem) {
      MediaService.setSecureScreen(true).catch(() => {});
    }
    return () => {
      if (isVaultItem) {
        MediaService.setSecureScreen(false).catch(() => {});
        if (tempDecryptedPath) {
          EncryptionService.deleteDecryptedFile(tempDecryptedPath).catch(() => {});
        }
      }
    };
  }, [isVaultItem, tempDecryptedPath]);

  useEffect(() => {
    setRotation(0);
    scaleRef.current = 1;
    scaleAnim.setValue(1);
    translateX.setValue(0);
    translateY.setValue(0);
    if (currentItem && !isVaultItem && onImageViewed) {
      onImageViewed(currentItem);
    }
  }, [currentItem?.id, isVaultItem, onImageViewed, scaleAnim, translateX, translateY, currentItem]);

  const animateZoom = (targetScale) => {
    scaleRef.current = targetScale;
    Animated.parallel([
      Animated.spring(scaleAnim, { toValue: targetScale, useNativeDriver: true }),
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true }),
    ]).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          lastPinchRef.current = distanceBetween(touches[0], touches[1]);
        }
      },
      onPanResponderMove: (evt, gs) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const dist = distanceBetween(touches[0], touches[1]);
          if (lastPinchRef.current) {
            const ratio = dist / lastPinchRef.current;
            const nextScale = Math.max(1, Math.min(4, scaleRef.current * ratio));
            scaleRef.current = nextScale;
            scaleAnim.setValue(nextScale);
          }
          lastPinchRef.current = dist;
        } else if (touches.length === 1 && scaleRef.current > 1.05) {
          translateX.setValue(gs.dx);
          translateY.setValue(gs.dy);
        } else if (touches.length === 1 && countRef.current > 1) {
          translateX.setValue(gs.dx * 0.55);
        }
      },
      onPanResponderRelease: (evt, gs) => {
        lastPinchRef.current = null;
        // Tap vs Double-tap
        if (Math.abs(gs.dx) < 8 && Math.abs(gs.dy) < 8) {
          const now = Date.now();
          if (now - lastTapRef.current < 280) {
            animateZoom(scaleRef.current > 1.2 ? 1 : 2.5);
            lastTapRef.current = 0;
          } else {
            lastTapRef.current = now;
            setControlsVisible((v) => !v);
          }
          return;
        }

        if (scaleRef.current <= 1.05) {
          if (gs.dx < -70 && indexRef.current < countRef.current - 1) {
            setCurrentIndex((i) => i + 1);
          } else if (gs.dx > 70 && indexRef.current > 0) {
            setCurrentIndex((i) => i - 1);
          }
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    }),
  ).current;

  if (!currentItem) {
    return null;
  }

  const imageUri = isVaultItem && tempDecryptedPath ? tempDecryptedPath : currentItem.uri;
  const isFav = !isVaultItem && favorites.includes(currentItem.id);

  const handleShare = () => {
    MediaService.shareFile(imageUri, currentItem.mimeType || 'image/*').catch((err) => {
      showDialog('Share Failed', err.message || 'Unable to share image.');
    });
  };

  const handleDelete = () => {
    if (isVaultItem) {
      showDialog('Delete Encrypted Image', 'Delete this file from inside the Secure Vault screen.');
      return;
    }
    showDialog('Delete Image', `Permanently delete "${currentItem.fileName}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const ok = await MediaService.deleteMediaItem(currentItem.uri);
            if (ok) {
              onDeleteLocal?.(currentItem.id);
              navigation.goBack();
            }
          } catch (err) {
            showDialog('Delete Failed', err.message || 'Unable to delete image.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <StatusBar hidden={!controlsVisible} backgroundColor="#000000" barStyle="light-content" />

      <View style={styles.canvas} {...panResponder.panHandlers}>
        <Animated.View
          style={{
            transform: [
              { translateX },
              { translateY },
              { scale: scaleAnim },
              { rotate: `${rotation}deg` },
            ],
          }}
        >
          <Image
            source={{ uri: imageUri }}
            style={styles.fullImage}
            resizeMode="contain"
          />
        </Animated.View>
      </View>

      {controlsVisible ? (
        <>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
              <Icon name="back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={styles.titleBlock}>
              <Text numberOfLines={1} style={[typography.subtitle, { color: '#FFFFFF' }]}>
                {currentItem.fileName}
              </Text>
              <Text style={[typography.caption, { color: '#CBD5E1' }]}>
                {items.length > 1 ? `${currentIndex + 1} / ${items.length} · ` : ''}
                {getResolutionLabel(currentItem.width, currentItem.height)}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setShowInfo(true)} style={styles.iconBtn}>
              <Icon name="info" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.bottomBar}>
            <TouchableOpacity
              onPress={() => setRotation((r) => (r + 90) % 360)}
              style={styles.actionBtn}
            >
              <Icon name="rotate" size={20} color="#FFFFFF" />
              <Text style={styles.actionText}>Rotate</Text>
            </TouchableOpacity>

            {!isVaultItem ? (
              <TouchableOpacity
                onPress={() => onToggleFavorite?.(currentItem.id)}
                style={styles.actionBtn}
              >
                <Icon
                  name="heart"
                  size={20}
                  color={isFav ? '#F43F5E' : '#FFFFFF'}
                  filled={isFav}
                />
                <Text style={styles.actionText}>{isFav ? 'Saved' : 'Favorite'}</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity onPress={handleShare} style={styles.actionBtn}>
              <Icon name="share" size={20} color="#FFFFFF" />
              <Text style={styles.actionText}>Share</Text>
            </TouchableOpacity>

            {!isVaultItem ? (
              <TouchableOpacity onPress={handleDelete} style={styles.actionBtn}>
                <Icon name="trash" size={20} color={colors.danger} />
                <Text style={[styles.actionText, { color: colors.danger }]}>Delete</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </>
      ) : null}

      <Modal visible={showInfo} transparent animationType="fade" onRequestClose={() => setShowInfo(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setShowInfo(false)} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl }]}>
            <Text style={[typography.heading, { color: colors.text, marginBottom: 12 }]}>
              Image Details
            </Text>
            <DetailRow label="File" value={currentItem.fileName} colors={colors} typography={typography} />
            <DetailRow label="Resolution" value={`${currentItem.width || '?'} × ${currentItem.height || '?'}`} colors={colors} typography={typography} />
            <DetailRow label="Size" value={formatFileSize(currentItem.originalSize || currentItem.size)} colors={colors} typography={typography} />
            <DetailRow label="Format" value={currentItem.mimeType || 'image/*'} colors={colors} typography={typography} />
            <DetailRow label="Added" value={formatDate(currentItem.dateAdded || currentItem.addedAt)} colors={colors} typography={typography} />
            {isVaultItem ? (
              <DetailRow label="Encryption" value="AES-256-GCM Secure Vault" colors={colors} typography={typography} />
            ) : null}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function DetailRow({ label, value, colors, typography }) {
  return (
    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text numberOfLines={2} style={[typography.bodyMedium, { color: colors.text, flex: 1, textAlign: 'right' }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  canvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullImage: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 42,
    paddingBottom: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,0,0,0.52)',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,8,10,0.72)',
  },
  titleBlock: {
    flex: 1,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingBottom: 28,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  actionBtn: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    borderWidth: 1,
    borderTopWidth: 3,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
