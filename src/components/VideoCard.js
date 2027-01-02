import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import MediaService from '../services/MediaService';
import { formatDuration, formatFileSize, getResolutionLabel } from '../utils/helpers';
import Icon from './Icon';

export default function VideoCard({ item, mode = 'grid', onPress, onLongPress, resumeRatio = 0, cardWidth }) {
  const { colors, typography } = useTheme();
  const [thumbUri, setThumbUri] = useState(item.thumbnail || null);

  useEffect(() => {
    let active = true;
    if (!item.thumbnail && item.uri && !item.isVaultItem) {
      MediaService.getThumbnail(item.uri, item.id, true).then((uri) => {
        if (active && uri) setThumbUri(uri);
      });
    }
    return () => {
      active = false;
    };
  }, [item.id, item.uri, item.thumbnail, item.isVaultItem]);

  const resLabel = item.is4K
    ? '4K UHD'
    : item.width && item.height
    ? getResolutionLabel(item.width, item.height).split(' ')[0]
    : null;

  if (mode === 'list') {
    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => onPress?.(item)}
        onLongPress={() => onLongPress?.(item)}
        style={[
          styles.listCard,
          { backgroundColor: colors.card, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={[styles.listThumbWrap, { backgroundColor: colors.cardElevated }]}>
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={styles.fillImg} resizeMode="cover" />
          ) : (
            <Icon name="video" size={22} color={colors.textMuted} />
          )}
          <View style={styles.durationStamp}>
            <Text style={styles.durationText}>{formatDuration(item.duration)}</Text>
          </View>
          {resumeRatio > 0.02 ? (
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${Math.min(100, resumeRatio * 100)}%` }]} />
            </View>
          ) : null}
        </View>
        <View style={styles.listMeta}>
          <Text numberOfLines={2} style={[typography.subtitle, { color: colors.text }]}>
            {item.fileName}
          </Text>
          <View style={styles.badgeRow}>
            {resLabel ? (
              <View style={[styles.resBadge, { backgroundColor: item.is4K ? colors.primary : colors.cardElevated }]}>
                <Text style={[typography.micro, item.is4K ? styles.whiteMicro : { color: colors.textSecondary }]}>
                  {resLabel}
                </Text>
              </View>
            ) : null}
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {formatFileSize(item.size)}
            </Text>
          </View>
        </View>
        <View style={[styles.playSquare, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}>
          <Icon name="play" size={12} color={colors.primary} filled />
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress?.(item)}
      onLongPress={() => onLongPress?.(item)}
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
          <Icon name="video" size={20} color={colors.textMuted} />
        )}
        <View style={styles.playOverlay}>
          <View style={[styles.playBox, { borderColor: colors.primary }]}>
            <Icon name="play" size={11} color="#FFFFFF" filled />
          </View>
        </View>
        {item.is4K ? (
          <View style={[styles.badge4k, { backgroundColor: colors.primary }]}>
            <Text style={styles.badge4kText}>4K</Text>
          </View>
        ) : null}
        <View style={styles.durationStamp}>
          <Text style={styles.durationText}>{formatDuration(item.duration)}</Text>
        </View>
        {resumeRatio > 0.02 ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${Math.min(100, resumeRatio * 100)}%` }]} />
          </View>
        ) : null}
      </View>
      <View style={styles.gridInfo}>
        <Text numberOfLines={1} style={[typography.caption, styles.gridTitle, { color: colors.text }]}>
          {item.fileName}
        </Text>
        <Text style={[typography.micro, styles.sizeMeta, { color: colors.textMuted }]}>
          {formatFileSize(item.size)}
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
  playOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBox: {
    width: 26,
    height: 26,
    borderWidth: 1.5,
    borderRadius: 4,
    backgroundColor: 'rgba(8,8,10,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 1,
  },
  badge4k: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderBottomRightRadius: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  badge4kText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  durationStamp: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 3,
    backgroundColor: 'rgba(8,8,10,0.86)',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  progressFill: {
    height: '100%',
  },
  gridInfo: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  gridTitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  sizeMeta: {
    marginTop: 1,
    fontSize: 9,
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
    width: 84,
    height: 52,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  listMeta: {
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  resBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  whiteMicro: {
    color: '#FFFFFF',
  },
  playSquare: {
    width: 28,
    height: 28,
    borderWidth: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
