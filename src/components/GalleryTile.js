import React, { memo, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import MediaService from '../services/MediaService';
import { formatDuration } from '../utils/helpers';
import Icon from './Icon';

function GalleryTile({ item, size, isFavorite = false, resumeRatio = 0, onPress, onLongPress }) {
  const { colors } = useTheme();
  const [thumbUri, setThumbUri] = useState(item.thumbnail || null);
  const isVideo = item.mediaType === 'video';

  useEffect(() => {
    let active = true;
    if (item.thumbnail) {
      setThumbUri(item.thumbnail);
    } else if (item.uri && !item.isVaultItem) {
      MediaService.getThumbnail(item.uri, item.id, isVideo).then((uri) => {
        if (active && uri) setThumbUri(uri);
      });
    }
    return () => {
      active = false;
    };
  }, [item.id, item.uri, item.thumbnail, item.isVaultItem, isVideo]);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress?.(item)}
      onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: colors.cardElevated,
        },
      ]}
    >
      {thumbUri ? (
        <Image source={{ uri: thumbUri }} style={styles.fillImg} resizeMode="cover" />
      ) : (
        <Icon name={isVideo ? 'video' : 'image'} size={20} color={colors.textMuted} />
      )}

      {isVideo ? (
        <View style={styles.videoBadge}>
          <Icon name="play" size={8} color="#FFFFFF" filled />
          <Text style={styles.videoDuration}>{formatDuration(item.duration)}</Text>
        </View>
      ) : null}

      {isFavorite ? (
        <View style={styles.favDot}>
          <Icon name="heart" size={11} color="#FFFFFF" filled />
        </View>
      ) : null}

      {isVideo && resumeRatio > 0.02 ? (
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: colors.primary,
                width: `${Math.min(100, resumeRatio * 100)}%`,
              },
            ]}
          />
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

export default memo(GalleryTile);

const styles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  videoDuration: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  favDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    padding: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.52)',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  progressFill: {
    height: '100%',
  },
});
