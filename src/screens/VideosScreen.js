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
import EncryptionService from '../services/EncryptionService';
import { formatFileSize, groupMediaByFolder } from '../utils/helpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const H_PADDING = 16;
const GAP = 12;

const FILTERS = [
  { id: 'folders', label: 'Folders' },
  { id: 'all', label: 'All Videos' },
  { id: '4k', label: '4K UHD' },
  { id: 'recent', label: 'Recent' },
];

export default function VideosScreen({ navigation, media, playbackPositions = {} }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const vault = usePasscode();
  const [filter, setFilter] = useState('folders');
  const [selectedFolderKey, setSelectedFolderKey] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [encrypting, setEncrypting] = useState(false);
  const [encryptProgress, setEncryptProgress] = useState(0);

  const folders = useMemo(() => groupMediaByFolder(media.videos, 'Videos'), [media.videos]);
  const selectedFolder = useMemo(
    () => (selectedFolderKey ? folders.find((f) => f.id === selectedFolderKey) || null : null),
    [folders, selectedFolderKey],
  );

  // Hardware back exits selected folder before leaving Videos tab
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
        f.items.some((v) => (v.fileName || '').toLowerCase().includes(q)),
    );
  }, [folders, searchQuery]);

  const filteredVideos = useMemo(() => {
    let base = selectedFolder
      ? selectedFolder.items
      : filter === 'recent'
      ? media.recentVideos
      : media.videos;
    if (!selectedFolder && filter === '4k') {
      base = base.filter((v) => v.is4K);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      base = base.filter((v) => (v.fileName || '').toLowerCase().includes(q));
    }
    return base;
  }, [selectedFolder, filter, media.videos, media.recentVideos, searchQuery]);

  const handleOpenVideo = (item) => {
    const idx = Math.max(0, filteredVideos.findIndex((v) => v.id === item.id));
    navigation.navigate('VideoPlayer', {
      item,
      playlist: filteredVideos.length ? filteredVideos : [item],
      initialIndex: idx,
    });
  };

  const handleLongPress = (item) => {
    showDialog(item.fileName, 'Choose an action', [
      {
        text: 'Move to Secure Vault',
        onPress: async () => {
          if (!vault.status.isSetup || !vault.status.isUnlocked) {
            navigation.navigate('SecureVault');
            return;
          }
          const sub = EncryptionService.subscribeProgress((ev) => {
            if (ev.operation === 'encrypt') setEncryptProgress(ev.progress || 0);
          });
          setEncrypting(true);
          let entry = null;
          try {
            entry = await EncryptionService.encryptAndAddToVault(item, { removeOriginal: true });
            await vault.refreshVaultItems();
            if (entry.originalDeleted) {
              media.removeMediaLocally(item.id);
              showDialog('Locked & Hidden', 'Video encrypted with AES-256-GCM and original removed from your phone.');
            }
          } catch (err) {
            showDialog('Encryption Failed', err.message || 'Unable to encrypt video.');
          } finally {
            sub();
            setEncrypting(false);
            setEncryptProgress(0);
          }

          if (entry && !entry.originalDeleted) {
            try {
              const deleted = await vault.runWithExternalDialog(() =>
                MediaService.deleteMediaItem(item.uri),
              );
              if (deleted) {
                media.removeMediaLocally(item.id);
                showDialog('Locked & Hidden', 'Video encrypted in Secure Vault and original removed from your phone.');
              } else {
                showDialog(
                  'Original Still on Phone',
                  'Video is encrypted inside Secure Vault. Delete the original file manually if you want it completely hidden.',
                );
              }
            } catch {
              showDialog(
                'Encrypted Copy Saved',
                'Video is encrypted inside Secure Vault. Android prevented removing the original automatically—delete it from your Gallery or File Manager.',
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
            showDialog('Delete Failed', err.message || 'Unable to delete video.');
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleBrowse = async () => {
    try {
      const picked = await MediaService.pickMediaFile('video/*');
      if (picked) {
        navigation.navigate('VideoPlayer', {
          item: { ...picked, id: `picked_${Date.now()}` },
          playlist: [picked],
          initialIndex: 0,
        });
      }
    } catch (err) {
      showDialog('Browse Video', err.message || 'Unable to open video.');
    }
  };

  const isFolderList = filter === 'folders' && !selectedFolder;
  const headerTitle = selectedFolder ? selectedFolder.name : 'Videos';
  const headerSubtitle = selectedFolder
    ? `${selectedFolder.items.length} video${selectedFolder.items.length === 1 ? '' : 's'} · ${formatFileSize(selectedFolder.totalSize)}`
    : isFolderList
    ? `${filteredFolders.length} folder${filteredFolders.length === 1 ? '' : 's'} · ${media.videos.length} videos`
    : `${filteredVideos.length} file${filteredVideos.length === 1 ? '' : 's'}`;

  const cardWidth = (SCREEN_WIDTH - H_PADDING * 2 - GAP) / 2;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        onBack={selectedFolder ? () => setSelectedFolderKey(null) : undefined}
        showSearch={showSearch}
        searchValue={searchQuery}
        onChangeSearch={setSearchQuery}
        searchPlaceholder={isFolderList ? 'Search folders or videos...' : 'Search videos...'}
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
        <LoadingIndicator message="Encrypting video with AES-256-GCM..." progress={encryptProgress} />
      ) : media.loading ? (
        <LoadingIndicator message="Scanning video folders..." />
      ) : isFolderList ? (
        <FlatList
          key={`vid_folders_${settings.viewMode}`}
          data={filteredFolders}
          keyExtractor={(item) => item.id}
          numColumns={settings.viewMode === 'grid' ? 2 : 1}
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
              mediaType="video"
              mode={settings.viewMode}
              cardWidth={settings.viewMode === 'grid' ? cardWidth : undefined}
              onPress={(folder) => setSelectedFolderKey(folder.id)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="folder"
              title="No video folders found"
              description={
                media.permissionState.granted
                  ? 'Device video folders like Camera, Downloads, and Movies will appear here automatically.'
                  : 'Grant media permissions from Home to index local video folders.'
              }
              actionLabel="Browse Video"
              onAction={handleBrowse}
            />
          }
        />
      ) : (
        <MediaGrid
          data={filteredVideos}
          mode={settings.viewMode}
          playbackPositions={playbackPositions}
          onPressItem={handleOpenVideo}
          onLongPressItem={handleLongPress}
          refreshing={media.refreshing}
          onRefresh={media.refresh}
          emptyTitle={filter === '4k' ? 'No 4K videos found' : 'No videos yet'}
          emptyDescription={
            media.permissionState.granted
              ? 'Videos in this view will appear here. Long-press any video to move it into your Secure Vault.'
              : 'Grant media permissions from Home to index local videos.'
          }
          emptyActionLabel="Browse Video"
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
    justifyContent: 'space-between',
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
