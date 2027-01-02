import React, { useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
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
import { usePasscode } from '../hooks/usePasscode';
import { useDialog } from '../components/CustomDialog';
import CustomHeader from '../components/CustomHeader';
import MediaGrid from '../components/MediaGrid';
import FolderCard from '../components/FolderCard';
import EmptyState from '../components/EmptyState';
import LoadingIndicator from '../components/LoadingIndicator';
import Icon from '../components/Icon';
import MediaService from '../services/MediaService';
import HiddenAlbumService from '../services/HiddenAlbumService';
import { formatFileSize, groupMediaByFolder } from '../utils/helpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const H_PADDING = 10;
const GAP = 8;

const FILTERS = [
  { id: 'folders', label: 'Folders' },
  { id: 'all', label: 'All Images' },
  { id: 'favorites', label: 'Favorites' },
  { id: '4k', label: 'High-Res / 4K' },
];

export default function ImagesScreen({ navigation, media }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const vault = usePasscode();
  const [filter, setFilter] = useState('folders');
  const [selectedFolderKey, setSelectedFolderKey] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [encrypting, setEncrypting] = useState(false);

  const folders = useMemo(() => groupMediaByFolder(media.images, 'Photos'), [media.images]);
  const selectedFolder = useMemo(
    () => (selectedFolderKey ? folders.find((f) => f.id === selectedFolderKey) || null : null),
    [folders, selectedFolderKey],
  );

  // Hardware back exits selected folder before leaving Images tab
  useEffect(() => {
    if (!selectedFolderKey) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedFolderKey(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedFolderKey]);

  const filteredFolders = useMemo(() => {
    if (!searchQuery.trim()) return folders;
    const q = searchQuery.trim().toLowerCase();
    return folders.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.items.some((img) => (img.fileName || '').toLowerCase().includes(q)),
    );
  }, [folders, searchQuery]);

  const filteredImages = useMemo(() => {
    let base = selectedFolder ? selectedFolder.items : media.images;
    if (!selectedFolder) {
      if (filter === 'favorites') {
        base = base.filter((img) => media.favorites.includes(img.id));
      } else if (filter === '4k') {
        base = base.filter((img) => img.is4K);
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      base = base.filter((img) => (img.fileName || '').toLowerCase().includes(q));
    }
    return base;
  }, [selectedFolder, filter, media.images, media.favorites, searchQuery]);

  const handleOpenImage = (item) => {
    const idx = Math.max(0, filteredImages.findIndex((i) => i.id === item.id));
    navigation.navigate('ImageViewer', {
      item,
      gallery: filteredImages.length ? filteredImages : [item],
      initialIndex: idx,
    });
  };

  const handleLongPress = (item) => {
    const isFav = media.favorites.includes(item.id);
    showDialog(item.fileName, 'Choose an action', [
      {
        text: isFav ? 'Remove from Favorites' : 'Add to Favorites',
        onPress: () => media.toggleFavorite(item.id),
      },
      {
        text: 'Hide in Hidden Album',
        onPress: async () => {
          if (!vault.status.isSetup) {
            showDialog(
              'Set Up Hidden Album',
              'Create a 4-digit passcode first to hide images in your Hidden Album.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Set Passcode', onPress: () => navigation.navigate('SecureVault') },
              ],
            );
            return;
          }
          setEncrypting(true);
          let result = null;
          try {
            result = await HiddenAlbumService.hideMediaFile(item, { removeOriginal: true });
            if (result.originalDeleted) {
              media.removeMediaLocally(item);
              showDialog('Hidden', 'Image moved to Hidden Album and removed from your phone.');
            }
          } catch (err) {
            showDialog('Hide Failed', err.message || 'Unable to hide image.');
          } finally {
            setEncrypting(false);
          }

          if (result && !result.originalDeleted) {
            try {
              const deleted = await vault.runWithExternalDialog(() =>
                MediaService.deleteMediaItem(item.uri),
              );
              if (deleted) {
                media.removeMediaLocally(item);
                showDialog('Hidden', 'Image moved to Hidden Album and removed from your phone.');
              } else {
                showDialog(
                  'Original Still on Phone',
                  'Image is saved in Hidden Album. Delete the original manually if you want it hidden from Gallery.',
                );
              }
            } catch {
              showDialog(
                'Hidden Copy Saved',
                'Image is saved in Hidden Album. Please delete the original manually from your Gallery or File Manager.',
              );
            }
          }
        },
      },
      {
        text: 'Share',
        onPress: () => MediaService.shareFile(item.uri, item.mimeType).catch(() => {}),
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const ok = await MediaService.deleteMediaItem(item.uri);
            if (ok) media.removeMediaLocally(item.id);
          } catch (err) {
            showDialog('Delete Failed', err.message || 'Unable to delete image.');
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleBrowse = async () => {
    try {
      const picked = await MediaService.pickMediaFile('image/*');
      if (picked) {
        navigation.navigate('ImageViewer', {
          item: { ...picked, id: `picked_${Date.now()}` },
          gallery: [picked],
          initialIndex: 0,
        });
      }
    } catch (err) {
      showDialog('Browse Image', err.message || 'Unable to open image.');
    }
  };

  const isFolderList = filter === 'folders' && !selectedFolder;
  const headerTitle = selectedFolder ? selectedFolder.name : 'Images';
  const headerSubtitle = selectedFolder
    ? `${selectedFolder.items.length} image${selectedFolder.items.length === 1 ? '' : 's'} · ${formatFileSize(selectedFolder.totalSize)}`
    : isFolderList
    ? `${filteredFolders.length} folder${filteredFolders.length === 1 ? '' : 's'} · ${media.images.length} images`
    : `${filteredImages.length} photo${filteredImages.length === 1 ? '' : 's'}`;

  const cardWidth = Math.floor((SCREEN_WIDTH - H_PADDING * 2 - GAP * 2) / 3);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        icon="image"
        onBack={selectedFolder ? () => setSelectedFolderKey(null) : undefined}
        showSearch={showSearch}
        searchValue={searchQuery}
        onChangeSearch={setSearchQuery}
        searchPlaceholder={isFolderList ? 'Search folders or images...' : 'Search images...'}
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
            onPress: () => updateSetting('viewMode', settings.viewMode === 'grid' ? 'list' : 'grid'),
          },
        ]}
      />

      {!selectedFolder ? (
        <View style={styles.filterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  activeOpacity={0.8}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.borderSubtle,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: active ? '#FFFFFF' : colors.textSecondary, fontWeight: '700' }]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {encrypting ? (
        <LoadingIndicator message="Moving image to Hidden Album..." />
      ) : media.loading ? (
        <LoadingIndicator message="Scanning image folders..." />
      ) : isFolderList ? (
        <FlatList
          key={`img_folders_${settings.viewMode}`}
          data={filteredFolders}
          keyExtractor={(item) => item.id}
          numColumns={settings.viewMode === 'grid' ? 3 : 1}
          columnWrapperStyle={settings.viewMode === 'grid' ? styles.row : undefined}
          contentContainerStyle={styles.folderContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={media.refreshing}
              onRefresh={media.refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderItem={({ item }) => (
            <FolderCard
              folder={item}
              mediaType="image"
              mode={settings.viewMode}
              cardWidth={settings.viewMode === 'grid' ? cardWidth : undefined}
              onPress={(folder) => setSelectedFolderKey(folder.id)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="folder"
              title="No image folders found"
              description={
                media.permissionState.granted
                  ? 'Photo folders like Camera, Screenshots, and Downloads will appear here automatically.'
                  : 'Grant media permissions from Home to index local image folders.'
              }
              actionLabel="Browse Image"
              onAction={handleBrowse}
            />
          }
        />
      ) : (
        <MediaGrid
          data={filteredImages}
          mode={settings.viewMode}
          favorites={media.favorites}
          onPressItem={handleOpenImage}
          onLongPressItem={handleLongPress}
          refreshing={media.refreshing}
          onRefresh={media.refresh}
          emptyTitle={filter === 'favorites' ? 'No favorite images' : 'No images found'}
          emptyDescription="Tap any image to view in high resolution, zoom, rotate, or save to favorites."
          emptyActionLabel="Browse Image"
          onEmptyAction={handleBrowse}
        />
      )}

      <TouchableOpacity
        onPress={handleBrowse}
        activeOpacity={0.86}
        style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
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
  filterBar: {
    marginTop: 10,
    marginBottom: 6,
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  folderContent: {
    paddingHorizontal: H_PADDING,
    paddingTop: 8,
    paddingBottom: 100,
  },
  row: {
    justifyContent: 'flex-start',
    gap: GAP,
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
