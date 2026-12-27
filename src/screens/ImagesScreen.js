import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useSettings } from '../hooks/useSettings';
import { usePasscode } from '../hooks/usePasscode';
import { useDialog } from '../components/CustomDialog';
import CustomHeader from '../components/CustomHeader';
import MediaGrid from '../components/MediaGrid';
import LoadingIndicator from '../components/LoadingIndicator';
import Icon from '../components/Icon';
import MediaService from '../services/MediaService';
import EncryptionService from '../services/EncryptionService';

const FILTERS = [
  { id: 'all', label: 'All Images' },
  { id: 'favorites', label: 'Favorites' },
  { id: '4k', label: 'High-Res / 4K' },
];

export default function ImagesScreen({ navigation, media }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const vault = usePasscode();
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [encrypting, setEncrypting] = useState(false);
  const [encryptProgress, setEncryptProgress] = useState(0);

  const filtered = useMemo(() => {
    let base = media.images;
    if (filter === 'favorites') {
      base = base.filter((img) => media.favorites.includes(img.id));
    } else if (filter === '4k') {
      base = base.filter((img) => img.is4K);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      base = base.filter((img) => (img.fileName || '').toLowerCase().includes(q));
    }
    return base;
  }, [filter, media.images, media.favorites, searchQuery]);

  const handleOpenImage = (item) => {
    const idx = Math.max(0, filtered.findIndex((i) => i.id === item.id));
    navigation.navigate('ImageViewer', {
      item,
      gallery: filtered.length ? filtered : [item],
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
        text: 'Move to Secure Vault',
        onPress: async () => {
          if (!vault.status.isSetup) {
            showDialog('Setup Vault', 'Set up a 4-digit passcode first in Secure Vault.');
            navigation.navigate('SecureVault');
            return;
          }
          if (!vault.status.isUnlocked) {
            navigation.navigate('PasscodeUnlock', { returnTo: 'Images' });
            return;
          }
          const sub = EncryptionService.subscribeProgress((ev) => {
            if (ev.operation === 'encrypt') setEncryptProgress(ev.progress || 0);
          });
          setEncrypting(true);
          try {
            const entry = await EncryptionService.encryptAndAddToVault(item, { removeOriginal: true });
            await vault.refreshVaultItems();
            if (entry.originalDeleted) {
              media.removeMediaLocally(item.id);
              showDialog('Encrypted', 'Image encrypted with AES-256-GCM and moved to Secure Vault.');
            } else {
              showDialog(
                'Encrypted Copy Saved',
                'Encrypted copy saved to Secure Vault. Android scoped storage kept the original — delete it manually if desired.',
              );
            }
          } catch (err) {
            showDialog('Encryption Failed', err.message || 'Unable to encrypt image.');
          } finally {
            sub();
            setEncrypting(false);
            setEncryptProgress(0);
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="Images"
        subtitle={`${filtered.length} photo${filtered.length === 1 ? '' : 's'}`}
        showSearch={showSearch}
        searchValue={searchQuery}
        onChangeSearch={setSearchQuery}
        searchPlaceholder="Search images..."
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

      {encrypting ? (
        <LoadingIndicator message="Encrypting image with AES-256-GCM..." progress={encryptProgress} />
      ) : media.loading ? (
        <LoadingIndicator message="Scanning images..." />
      ) : (
        <MediaGrid
          data={filtered}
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
