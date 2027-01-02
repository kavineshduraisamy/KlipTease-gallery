import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useSettings } from '../hooks/useSettings';
import { useDialog } from '../components/CustomDialog';
import CustomHeader from '../components/CustomHeader';
import GalleryTile from '../components/GalleryTile';
import MediaGrid from '../components/MediaGrid';
import LoadingIndicator from '../components/LoadingIndicator';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import MediaService from '../services/MediaService';
import { formatFileSize } from '../utils/helpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const NUM_COLUMNS = 4;
const GRID_GAP = 2;
const TILE_SIZE = Math.floor((SCREEN_WIDTH - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS);

export default function HomeScreen({ navigation, media, playbackPositions = {} }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const {
    videos,
    images,
    favorites,
    codecCaps,
    permissionState,
    loading,
    refreshing,
    refresh,
    requestPermissionAndScan,
  } = media;

  const allMedia = useMemo(() => {
    const seen = new Set();
    const list = [];
    [...videos, ...images].forEach((item) => {
      if (!item) return;
      const key = item.id || item.uri;
      if (key && seen.has(key)) return;
      if (key) seen.add(key);
      list.push(item);
    });
    return list.sort(
      (a, b) => (b.dateAdded || b.dateModified || 0) - (a.dateAdded || a.dateModified || 0),
    );
  }, [videos, images]);

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const q = searchQuery.trim().toLowerCase();
    return allMedia.filter((item) => (item.fileName || '').toLowerCase().includes(q));
  }, [isSearching, searchQuery, allMedia]);

  const totalSize = useMemo(
    () => allMedia.reduce((sum, item) => sum + (item.size || 0), 0),
    [allMedia],
  );

  const hw4kLabel = codecCaps?.any4kHardware
    ? '4K HW Decode Ready'
    : 'Software / Device-Limited';

  const openVideo = (item) => {
    const queue = videos.length ? videos : [item];
    const index = Math.max(0, queue.findIndex((v) => v.id === item.id));
    navigation.navigate('VideoPlayer', { item, playlist: queue, initialIndex: index });
  };

  const openImage = (item) => {
    const queue = images.length ? images : [item];
    const index = Math.max(0, queue.findIndex((img) => img.id === item.id));
    navigation.navigate('ImageViewer', { item, gallery: queue, initialIndex: index });
  };

  const handlePressMedia = (item) => {
    if (item.mediaType === 'video') {
      openVideo(item);
    } else {
      openImage(item);
    }
  };

  const handleBrowseFile = async () => {
    try {
      const picked = await MediaService.pickMediaFile('*/*');
      if (!picked) return;
      if (picked.mediaType === 'video') {
        navigation.navigate('VideoPlayer', {
          item: { ...picked, id: `picked_${Date.now()}` },
          playlist: [picked],
          initialIndex: 0,
        });
      } else {
        navigation.navigate('ImageViewer', {
          item: { ...picked, id: `picked_${Date.now()}` },
          gallery: [picked],
          initialIndex: 0,
        });
      }
    } catch (err) {
      showDialog('Browse Media', err.message || 'Unable to open file picker.');
    }
  };

  const toggleViewMode = () => {
    updateSetting('viewMode', settings.viewMode === 'grid' ? 'list' : 'grid');
  };

  const rightActions = [
    {
      key: 'search',
      icon: 'search',
      active: showSearch,
      onPress: () => {
        if (showSearch) setSearchQuery('');
        setShowSearch((prev) => !prev);
      },
    },
  ];
  if (isSearching) {
    rightActions.push({
      key: 'view',
      icon: settings.viewMode === 'grid' ? 'list' : 'grid',
      onPress: toggleViewMode,
    });
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="KlipTease"
        subtitle={`${allMedia.length} ${allMedia.length === 1 ? 'item' : 'items'} · Offline`}
        showBrandMark
        showSearch={showSearch}
        searchValue={searchQuery}
        onChangeSearch={setSearchQuery}
        searchPlaceholder="Search media by filename..."
        rightActions={rightActions}
      />

      {loading ? (
        <LoadingIndicator message="Indexing local media..." />
      ) : !permissionState.granted ? (
        <ScrollView contentContainerStyle={styles.centeredScroll}>
          <EmptyState
            icon="folder"
            title="Access Local Media"
            description="Grant storage permission to browse and play your 4K videos and high-resolution images completely offline."
            actionLabel="Grant Permission"
            onAction={requestPermissionAndScan}
          />
          <TouchableOpacity
            onPress={handleBrowseFile}
            activeOpacity={0.8}
            style={[
              styles.secondaryBtn,
              { borderColor: colors.border, backgroundColor: colors.card, borderRadius: radii.pill },
            ]}
          >
            <Icon name="folder" size={18} color={colors.secondary} />
            <Text style={[typography.subtitle, { color: colors.text }]}>Browse File Manually</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : isSearching ? (
        <MediaGrid
          data={searchResults}
          mode={settings.viewMode}
          favorites={favorites}
          playbackPositions={playbackPositions}
          onPressItem={handlePressMedia}
          emptyTitle="No matching media"
          emptyDescription={`No files match "${searchQuery}".`}
        />
      ) : allMedia.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.centeredScroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <EmptyState
            icon="image"
            title="Your library is empty"
            description="Save videos or photos on your device, or tap the + button below to browse a file directly."
            actionLabel="Browse Media"
            onAction={handleBrowseFile}
          />
        </ScrollView>
      ) : (
        <FlatList
          data={allMedia}
          key="home_media_4col"
          numColumns={NUM_COLUMNS}
          keyExtractor={(item) => item.id || item.uri}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.gridContent}
          columnWrapperStyle={styles.columnWrap}
          removeClippedSubviews
          initialNumToRender={28}
          maxToRenderPerBatch={24}
          windowSize={9}
          ListHeaderComponent={
            <View style={styles.heroWrap}>
              <View
                style={[
                  styles.heroCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderSubtle,
                    borderLeftColor: colors.primary,
                    borderRadius: radii.xl,
                  },
                ]}
              >
                <View style={styles.heroTop}>
                  <View style={[styles.pillBadge, { backgroundColor: colors.secondarySoft }]}>
                    <Icon name="video" size={12} color={colors.secondary} />
                    <Text style={[typography.micro, { color: colors.secondary }]}>{hw4kLabel}</Text>
                  </View>
                  <View style={[styles.pillBadge, { backgroundColor: colors.successSoft }]}>
                    <Icon name="shield" size={12} color={colors.success} />
                    <Text style={[typography.micro, { color: colors.success }]}>OFFLINE</Text>
                  </View>
                </View>
                <View style={styles.statsRow}>
                  <TouchableOpacity style={styles.statBox} onPress={() => navigation.navigate('Videos')}>
                    <Text style={[typography.display, { color: colors.text }]}>{videos.length}</Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>Videos</Text>
                  </TouchableOpacity>
                  <View style={[styles.statDivider, { backgroundColor: colors.borderSubtle }]} />
                  <TouchableOpacity style={styles.statBox} onPress={() => navigation.navigate('Images')}>
                    <Text style={[typography.display, { color: colors.text }]}>{images.length}</Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>Images</Text>
                  </TouchableOpacity>
                  <View style={[styles.statDivider, { backgroundColor: colors.borderSubtle }]} />
                  <TouchableOpacity style={styles.statBox} onPress={() => navigation.navigate('SecureVault')}>
                    <Text style={[typography.heading, { color: colors.primary }]}>{formatFileSize(totalSize)}</Text>
                    <Text style={[typography.caption, styles.indexedLabel, { color: colors.textSecondary }]}>
                      Indexed
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderItem={({ item }) => {
            const saved = item.mediaType === 'video' ? playbackPositions[item.id] : null;
            const resumeRatio =
              saved && saved.duration > 0 ? Math.min(1, saved.position / saved.duration) : 0;
            return (
              <GalleryTile
                item={item}
                size={TILE_SIZE}
                isFavorite={item.mediaType !== 'video' && favorites.includes(item.id)}
                resumeRatio={resumeRatio}
                onPress={handlePressMedia}
              />
            );
          }}
        />
      )}

      {/* Floating Action Button */}
      <TouchableOpacity
        onPress={handleBrowseFile}
        activeOpacity={0.86}
        accessibilityLabel="Browse media file"
        style={[
          styles.fab,
          { backgroundColor: colors.primary, shadowColor: colors.primary },
        ]}
      >
        <Icon name="plus" size={26} color="#FFFFFF" strokeWidth={2.4} />
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  centeredScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 90,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderWidth: 1,
  },
  gridContent: {
    paddingBottom: 110,
  },
  columnWrap: {
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  heroCard: {
    padding: 16,
    borderWidth: 1,
    borderLeftWidth: 3,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 4,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 36,
  },
  indexedLabel: {
    marginTop: 4,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    width: 54,
    height: 54,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
  },
});
