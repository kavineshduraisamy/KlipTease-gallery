import React from 'react';
import { Dimensions, FlatList, RefreshControl, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import VideoCard from './VideoCard';
import ImageCard from './ImageCard';
import EmptyState from './EmptyState';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const H_PADDING = 10;
const GAP = 8;
const GRID_COLUMNS = 3;

export default function MediaGrid({
  data = [],
  mode = 'grid',
  favorites = [],
  playbackPositions = {},
  onPressItem,
  onLongPressItem,
  refreshing = false,
  onRefresh,
  ListHeaderComponent,
  emptyTitle = 'No media found',
  emptyDescription = 'Add videos or images to your device to see them here.',
  emptyActionLabel,
  onEmptyAction,
  contentBottomPadding = 100,
}) {
  const { colors } = useTheme();
  const cardWidth = Math.floor((SCREEN_WIDTH - H_PADDING * 2 - GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  const renderItem = ({ item }) => {
    const isVideo = item.mediaType === 'video';
    if (isVideo) {
      const saved = playbackPositions[item.id];
      const resumeRatio =
        saved && saved.duration > 0 ? Math.min(1, saved.position / saved.duration) : 0;
      return (
        <VideoCard
          item={item}
          mode={mode}
          cardWidth={mode === 'grid' ? cardWidth : undefined}
          resumeRatio={resumeRatio}
          onPress={onPressItem}
          onLongPress={onLongPressItem}
        />
      );
    }
    return (
      <ImageCard
        item={item}
        mode={mode}
        cardWidth={mode === 'grid' ? cardWidth : undefined}
        isFavorite={favorites.includes(item.id)}
        onPress={onPressItem}
        onLongPress={onLongPressItem}
      />
    );
  };

  return (
    <FlatList
      key={mode}
      data={data}
      keyExtractor={(item) => item.id}
      numColumns={mode === 'grid' ? GRID_COLUMNS : 1}
      columnWrapperStyle={mode === 'grid' ? styles.row : undefined}
      renderItem={renderItem}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={
        <EmptyState
          icon="video"
          title={emptyTitle}
          description={emptyDescription}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
        />
      }
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: contentBottomPadding },
      ]}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: H_PADDING,
    paddingTop: 8,
  },
  row: {
    justifyContent: 'flex-start',
    gap: GAP,
  },
});
