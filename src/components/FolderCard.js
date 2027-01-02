import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import MediaService from '../services/MediaService';
import { formatDuration, formatFileSize } from '../utils/helpers';
import Icon from './Icon';

export default function FolderCard({ folder, mediaType = 'video', mode = 'grid', onPress, cardWidth }) {
  const { colors, typography } = useTheme();
  const cover = folder.coverItem;
  const [thumbUri, setThumbUri] = useState(cover?.thumbnail || null);

  useEffect(() => {
    let active = true;
    if (cover && !cover.thumbnail && cover.uri && !cover.isVaultItem) {
      MediaService.getThumbnail(cover.uri, cover.id, cover.mediaType === 'video').then((uri) => {
        if (active && uri) setThumbUri(uri);
      });
    }
    return () => {
      active = false;
    };
  }, [cover]);

  const count = folder.items.length;
  const unitLabel = mediaType === 'video' ? (count === 1 ? 'VIDEO' : 'VIDEOS') : (count === 1 ? 'IMAGE' : 'IMAGES');
  const countShort = `${count} ${unitLabel}`;

  if (mode === 'list') {
    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => onPress?.(folder)}
        style={[
          styles.listCard,
          { backgroundColor: colors.card, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={[styles.listThumbWrap, { backgroundColor: colors.cardElevated }]}>
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={styles.fillImg} resizeMode="cover" />
          ) : (
            <Icon name="folder" size={24} color={colors.primary} />
          )}
          <View style={[styles.listBadge, { backgroundColor: colors.primary }]}>
            <Text style={styles.countText}>{count}</Text>
          </View>
        </View>
        <View style={styles.listMeta}>
          <Text numberOfLines={1} style={[typography.subtitle, { color: colors.text }]}>
            {folder.name}
          </Text>
          <View style={styles.metaRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {countShort} · {formatFileSize(folder.totalSize)}
            </Text>
            {mediaType === 'video' && folder.totalDuration > 0 ? (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                · {formatDuration(folder.totalDuration)}
              </Text>
            ) : null}
          </View>
        </View>
        {folder.has4K ? (
          <View style={[styles.tag4k, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
            <Text style={[typography.micro, { color: colors.primary }]}>4K</Text>
          </View>
        ) : null}
        <Icon name="chevronRight" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress?.(folder)}
      style={[
        styles.gridCard,
        cardWidth ? { width: cardWidth } : null,
        { backgroundColor: colors.card, borderColor: colors.borderSubtle },
      ]}
    >
      <View style={[styles.gridThumbWrap, { backgroundColor: colors.cardElevated }]}>
        {thumbUri ? (
          <Image source={{ uri: thumbUri }} style={styles.fillImg} resizeMode="cover" />
        ) : (
          <Icon name="folder" size={24} color={colors.primary} />
        )}
        <View style={[styles.folderOverlayTag, { backgroundColor: 'rgba(8,8,10,0.82)', borderColor: colors.border }]}>
          <Icon name="folder" size={10} color={colors.primary} />
          <Text style={styles.overlayCountText}>{count}</Text>
        </View>
        {folder.has4K ? (
          <View style={[styles.badge4k, { backgroundColor: colors.primary }]}>
            <Text style={styles.badge4kText}>4K</Text>
          </View>
        ) : null}
        <View style={styles.sizeStamp}>
          <Text style={styles.sizeStampText}>{formatFileSize(folder.totalSize)}</Text>
        </View>
      </View>
      <View style={styles.gridInfo}>
        <Text numberOfLines={1} style={[typography.caption, styles.gridTitle, { color: colors.text }]}>
          {folder.name}
        </Text>
        <Text style={[typography.micro, styles.gridSub, { color: colors.textMuted }]}>
          {countShort}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  gridCard: {
    borderWidth: 1,
    borderRadius: 5,
    overflow: 'hidden',
    marginBottom: 8,
  },
  gridThumbWrap: {
    width: '100%',
    aspectRatio: 16 / 11,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  folderOverlayTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderTopRightRadius: 3,
    borderTopWidth: 1,
    borderRightWidth: 1,
  },
  overlayCountText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  badge4k: {
    position: 'absolute',
    top: 0,
    right: 0,
    borderBottomLeftRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  badge4kText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  sizeStamp: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    borderTopLeftRadius: 3,
    backgroundColor: 'rgba(8,8,10,0.84)',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  sizeStampText: {
    color: '#E4E4EC',
    fontSize: 8,
    fontWeight: '700',
  },
  gridInfo: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  gridTitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  gridSub: {
    marginTop: 1,
    fontSize: 8,
    letterSpacing: 0.6,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderWidth: 1,
    borderRadius: 5,
    marginBottom: 7,
    gap: 10,
  },
  listThumbWrap: {
    width: 62,
    height: 46,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  listBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  countText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  listMeta: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  tag4k: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: 3,
  },
});
