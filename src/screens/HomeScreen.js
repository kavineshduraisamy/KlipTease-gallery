import React, { useMemo, useState } from 'react';
import {
  Dimensions,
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
import VideoCard from '../components/VideoCard';
import ImageCard from '../components/ImageCard';
import MediaGrid from '../components/MediaGrid';
import LoadingIndicator from '../components/LoadingIndicator';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import MediaService from '../services/MediaService';
import { formatFileSize } from '../utils/helpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function HomeScreen({ navigation, media, playbackPositions = {} }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const {
    videos,
    images,
    recentVideos,
    recentImages,
    recentlyAdded,
    favorites,
    codecCaps,
    permissionState,
    loading,
    refreshing,
    refresh,
    requestPermissionAndScan,
  } = media;

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...videos, ...images].filter((item) =>
      (item.fileName || '').toLowerCase().includes(q),
    );
  }, [isSearching, searchQuery, videos, images]);

  const totalSize = useMemo(() => {
    return [...videos, ...images].reduce((sum, item) => sum + (item.size || 0), 0);
  }, [videos, images]);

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

  const hw4kLabel = codecCaps?.any4kHardware
    ? '4K HW Decode Ready'
    : 'Software / Device-Limited';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="KlipTease"
        subtitle="4K Media & Encrypted Vault"
        showBrandMark
        showSearch={showSearch}
        searchValue={searchQuery}
        onChangeSearch={setSearchQuery}
        rightActions={[
          {
            key: 'search',
            icon: 'search',
            active: showSearch,
            onPress: () => {
              if (showSearch) setSearchQuery('');
              setShowSearch((prev) => !prev);
            },
          },
          {
            key: 'view',
            icon: settings.viewMode === 'grid' ? 'list' : 'grid',
            onPress: toggleViewMode,
          },
        ]}
      />

      {loading ? (
        <LoadingIndicator message="Indexing local media..." />
      ) : !permissionState.granted ? (
        <ScrollView contentContainerStyle={styles.centeredScroll}>
          <EmptyState
            icon="folder"
            title="Access Local Media"
            description="Grant storage permission to scan, index, and play your 4K videos and high-resolution images completely offline."
            actionLabel="Grant Permission"
            onAction={requestPermissionAndScan}
          />
          <TouchableOpacity
            onPress={handleBrowseFile}
            activeOpacity={0.8}
            style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.card, borderRadius: radii.pill }]}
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
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {/* Stats Hero Card */}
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
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>Indexed</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Recently Played Videos */}
          {recentVideos.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader
                title="Recently Played"
                icon="clock"
                actionLabel="All Videos"
                onAction={() => navigation.navigate('Videos')}
                colors={colors}
                typography={typography}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
                {recentVideos.slice(0, 10).map((item) => {
                  const saved = playbackPositions[item.id];
                  const ratio = saved && saved.duration > 0 ? saved.position / saved.duration : 0;
                  return (
                    <View key={item.id} style={styles.hVideoItem}>
                      <VideoCard
                        item={item}
                        mode="grid"
                        cardWidth={200}
                        resumeRatio={ratio}
                        onPress={openVideo}
                      />
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Recently Viewed Images */}
          {recentImages.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader
                title="Recently Viewed"
                icon="eye"
                actionLabel="All Images"
                onAction={() => navigation.navigate('Images')}
                colors={colors}
                typography={typography}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
                {recentImages.slice(0, 12).map((item) => (
                  <View key={item.id} style={styles.hImageItem}>
                    <ImageCard
                      item={item}
                      mode="grid"
                      cardWidth={132}
                      isFavorite={favorites.includes(item.id)}
                      onPress={openImage}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Recently Added Media */}
          <View style={styles.section}>
            <SectionHeader
              title="Recently Added"
              icon="filePlus"
              actionLabel={settings.viewMode === 'grid' ? 'List View' : 'Grid View'}
              onAction={toggleViewMode}
              colors={colors}
              typography={typography}
            />
            {recentlyAdded.length === 0 ? (
              <EmptyState
                icon="image"
                title="Your library is empty"
                description="Save videos or photos on your device, or tap the + button below to browse a file directly."
                actionLabel="Browse Media"
                onAction={handleBrowseFile}
              />
            ) : settings.viewMode === 'grid' ? (
              <View style={styles.twoColGrid}>
                {recentlyAdded.slice(0, 12).map((item) => {
                  const cw = (SCREEN_WIDTH - 44) / 2;
                  return item.mediaType === 'video' ? (
                    <VideoCard
                      key={item.id}
                      item={item}
                      mode="grid"
                      cardWidth={cw}
                      resumeRatio={
                        playbackPositions[item.id]?.duration > 0
                          ? playbackPositions[item.id].position / playbackPositions[item.id].duration
                          : 0
                      }
                      onPress={openVideo}
                    />
                  ) : (
                    <ImageCard
                      key={item.id}
                      item={item}
                      mode="grid"
                      cardWidth={cw}
                      isFavorite={favorites.includes(item.id)}
                      onPress={openImage}
                    />
                  );
                })}
              </View>
            ) : (
              <View style={styles.listSection}>
                {recentlyAdded.slice(0, 12).map((item) =>
                  item.mediaType === 'video' ? (
                    <VideoCard
                      key={item.id}
                      item={item}
                      mode="list"
                      resumeRatio={
                        playbackPositions[item.id]?.duration > 0
                          ? playbackPositions[item.id].position / playbackPositions[item.id].duration
                          : 0
                      }
                      onPress={openVideo}
                    />
                  ) : (
                    <ImageCard
                      key={item.id}
                      item={item}
                      mode="list"
                      isFavorite={favorites.includes(item.id)}
                      onPress={openImage}
                    />
                  ),
                )}
              </View>
            )}
          </View>
        </ScrollView>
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

function SectionHeader({ title, icon, actionLabel, onAction, colors, typography }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleWrap}>
        {icon ? <Icon name={icon} size={15} color={colors.primary} strokeWidth={2} /> : null}
        <Text style={[typography.heading, styles.sectionTitleText, { color: colors.text }]}>
          {title.toUpperCase()}
        </Text>
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} activeOpacity={0.7}>
          <Text style={[typography.micro, { color: colors.primary }]}>
            {actionLabel.toUpperCase()}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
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
  scrollContent: {
    paddingBottom: 110,
  },
  heroCard: {
    marginHorizontal: 16,
    marginTop: 12,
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
  section: {
    marginTop: 22,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitleText: {
    fontSize: 13,
    letterSpacing: 1.4,
  },
  hList: {
    paddingHorizontal: 16,
    gap: 12,
  },
  hVideoItem: {
    marginRight: 0,
  },
  hImageItem: {
    marginRight: 0,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  listSection: {
    paddingHorizontal: 16,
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
