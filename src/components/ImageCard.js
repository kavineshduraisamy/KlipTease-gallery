import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import MediaService from '../services/MediaService';
import { formatFileSize, getResolutionLabel } from '../utils/helpers';
import Icon from './Icon';

export default function ImageCard({ item, mode = 'grid', isFavorite = false, onPress, onLongPress, cardWidth }) {
  const { colors, typography } = useTheme();
  const [thumbUri, setThumbUri] = useState(item.thumbnail || null);

  useEffect(() => {
    let active = true;
    if (!item.thumbnail && item.uri && !item.isVaultItem) {
      MediaService.getThumbnail(item.uri, item.id, false).then((uri) => {
        if (active && uri) setThumbUri(uri);
      });
    }
    return () => {
      active = false;
    };
  }, [item.id, item.uri, item.thumbnail, item.isVaultItem]);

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
            <Icon name="image" size={22} color={colors.textMuted} />
          )}
        </View>
        <View style={styles.listMeta}>
          <Text numberOfLines={2} style={[typography.subtitle, { color: colors.text }]}>
            {item.fileName}
          </Text>
          <Text style={[typography.caption, styles.listSub, { color: colors.textMuted }]}>
            {getResolutionLabel(item.width, item.height)} · {formatFileSize(item.size)}
          </Text>
        </View>
        {isFavorite ? (
          <Icon name="heart" size={18} color={colors.primary} filled />
        ) : (
          <Icon name="chevronRight" size={18} color={colors.textMuted} />
        )}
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
          <Icon name="image" size={20} color={colors.textMuted} />
        )}
        {item.is4K ? (
          <View style={[styles.badge4k, { backgroundColor: colors.primary }]}>
            <Text style={styles.badge4kText}>4K</Text>
          </View>
        ) : null}
        {isFavorite ? (
          <View style={[styles.favBadge, { borderColor: colors.primary }]}>
            <Icon name="heart" size={10} color={colors.primary} filled />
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
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fillImg: {
    width: '100%',
    height: '100%',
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
  favBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: 20,
    borderBottomWidth: 1,
    borderLeftWidth: 1,
    borderBottomLeftRadius: 3,
    backgroundColor: 'rgba(8,8,10,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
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
    width: 48,
    height: 48,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listMeta: {
    flex: 1,
  },
  listSub: {
    marginTop: 2,
  },
});
