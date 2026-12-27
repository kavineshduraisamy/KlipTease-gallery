import React, { useEffect, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { usePasscode } from '../hooks/usePasscode';
import { useDialog } from '../components/CustomDialog';
import CustomHeader from '../components/CustomHeader';
import EmptyState from '../components/EmptyState';
import LoadingIndicator from '../components/LoadingIndicator';
import Icon from '../components/Icon';
import EncryptionService from '../services/EncryptionService';
import MediaService from '../services/MediaService';
import { formatDate, formatFileSize } from '../utils/helpers';

export default function SecureVaultScreen({ navigation }) {
  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const {
    status,
    vaultItems,
    lockVault,
    refreshVaultItems,
    unlockWithBiometric,
  } = usePasscode();

  const [busyMessage, setBusyMessage] = useState(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const unsubFocus = navigation.addListener('focus', () => {
      if (status.isUnlocked) {
        MediaService.setSecureScreen(true).catch(() => {});
        refreshVaultItems();
      }
    });
    const unsubBlur = navigation.addListener('blur', () => {
      MediaService.setSecureScreen(false).catch(() => {});
    });
    return () => {
      unsubFocus();
      unsubBlur();
      MediaService.setSecureScreen(false).catch(() => {});
    };
  }, [navigation, status.isUnlocked, refreshVaultItems]);

  const handleImportFile = async () => {
    try {
      const picked = await MediaService.pickMediaFile('*/*');
      if (!picked) return;

      showDialog(
        'Encrypt & Import',
        `Encrypt "${picked.fileName}" with AES-256-GCM into Secure Vault?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Encrypt Copy',
            onPress: () => runEncrypt(picked, false),
          },
          {
            text: 'Move & Hide Original',
            onPress: () => runEncrypt(picked, true),
          },
        ],
      );
    } catch (err) {
      showDialog('Import Failed', err.message || 'Unable to open system picker.');
    }
  };

  const runEncrypt = async (picked, removeOriginal) => {
    const sub = EncryptionService.subscribeProgress((ev) => {
      if (ev.operation === 'encrypt') {
        setProgress(ev.progress || 0);
      }
    });
    setBusyMessage(`Encrypting "${picked.fileName}"...`);
    setProgress(0);
    try {
      const entry = await EncryptionService.encryptAndAddToVault(picked, { removeOriginal });
      await refreshVaultItems();
      if (removeOriginal && !entry.originalDeleted) {
        showDialog(
          'Encrypted Successfully',
          'File is safely encrypted in your vault. Android scoped storage prevented auto-deleting the original copy—please delete it from your gallery app if you want it hidden.',
        );
      }
    } catch (err) {
      showDialog('Encryption Error', err.message || 'Failed to encrypt file.');
    } finally {
      sub();
      setBusyMessage(null);
      setProgress(0);
    }
  };

  const handleOpenVaultItem = async (item) => {
    const sub = EncryptionService.subscribeProgress((ev) => {
      if (ev.operation === 'decrypt') {
        setProgress(ev.progress || 0);
      }
    });
    setBusyMessage(`Verifying tag & decrypting...`);
    setProgress(0);
    try {
      const tempUri = await EncryptionService.decryptForViewing(item);
      if (item.mediaType === 'video') {
        navigation.navigate('VideoPlayer', {
          item: { ...item, uri: tempUri, size: item.originalSize },
          playlist: [{ ...item, uri: tempUri, size: item.originalSize }],
          initialIndex: 0,
          isVaultItem: true,
          tempDecryptedPath: tempUri,
        });
      } else {
        navigation.navigate('ImageViewer', {
          item: { ...item, uri: tempUri, size: item.originalSize },
          gallery: [{ ...item, uri: tempUri, size: item.originalSize }],
          initialIndex: 0,
          isVaultItem: true,
          tempDecryptedPath: tempUri,
        });
      }
    } catch (err) {
      showDialog('Decryption Failed', err.message || 'Authentication tag check failed.');
    } finally {
      sub();
      setBusyMessage(null);
      setProgress(0);
    }
  };

  const handleItemOptions = (item) => {
    showDialog(item.fileName, `AES-256-GCM · ${formatFileSize(item.encryptedSize)}`, [
      { text: 'Open (Decrypt Temporarily)', onPress: () => handleOpenVaultItem(item) },
      {
        text: 'Export Decrypted Copy',
        onPress: async () => {
          setBusyMessage('Exporting decrypted file...');
          try {
            const exportedUri = await EncryptionService.exportFromVault(item);
            await MediaService.shareFile(exportedUri, item.mimeType);
          } catch (err) {
            showDialog('Export Failed', err.message || 'Unable to export file.');
          } finally {
            setBusyMessage(null);
          }
        },
      },
      {
        text: 'Delete Permanently',
        style: 'destructive',
        onPress: () => {
          showDialog('Delete Encrypted File', `Permanently destroy "${item.fileName}"?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await EncryptionService.removeFromVault(item.id);
                await refreshVaultItems();
              },
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // Locked / Not-setup Gate
  if (!status.isSetup) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Secure Vault"
          subtitle="AES-256-GCM Protection"
          onBack={() => navigation.goBack()}
        />
        <View style={styles.gateCenter}>
          <EmptyState
            icon="shield"
            title="Enable File Encryption"
            description="Protect private images and 4K videos with real chunked AES-256-GCM encryption, PBKDF2-HMAC-SHA256, and Android Keystore hardware-backed keys."
            actionLabel="Set 4-Digit Passcode"
            onAction={() => navigation.navigate('PasscodeSetup', { mode: 'setup' })}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!status.isUnlocked) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Secure Vault"
          subtitle="Locked"
          onBack={() => navigation.goBack()}
        />
        <View style={styles.gateCenter}>
          <EmptyState
            icon="lock"
            title="Vault is Locked"
            description="Authenticate with your 4-digit passcode or biometrics to decrypt filenames, metadata, and media."
            actionLabel="Unlock Vault"
            onAction={() => navigation.navigate('PasscodeUnlock')}
          />
          {status.biometricEnabled ? (
            <TouchableOpacity
              onPress={async () => {
                try {
                  await unlockWithBiometric();
                } catch {
                  // User can unlock with passcode instead
                }
              }}
              style={[styles.bioBtn, { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.pill }]}
            >
              <Icon name="fingerprint" size={20} color={colors.secondary} />
              <Text style={[typography.subtitle, { color: colors.text }]}>Use Biometrics</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  const totalVaultBytes = vaultItems.reduce((sum, i) => sum + (i.encryptedSize || 0), 0);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="Secure Vault"
        subtitle={`${vaultItems.length} encrypted · ${formatFileSize(totalVaultBytes)}`}
        onBack={() => navigation.goBack()}
        rightActions={[
          { key: 'import', icon: 'plus', onPress: handleImportFile },
          { key: 'lock', icon: 'lock', active: true, onPress: lockVault },
        ]}
      />

      {busyMessage ? (
        <LoadingIndicator message={busyMessage} progress={progress} />
      ) : (
        <FlatList
          data={vaultItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={[styles.securityBanner, { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.lg }]}>
              <Icon name="shield" size={18} color={colors.success} />
              <View style={styles.bannerText}>
                <Text style={[typography.bodyMedium, { color: colors.text }]}>
                  AES-256-GCM · Hardware Keystore Active
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Screenshots blocked. Temp decrypted files wipe automatically on close or background.
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="shield"
              title="No encrypted files yet"
              description="Tap + to import images or videos and encrypt them offline with AES-256-GCM."
              actionLabel="Import & Encrypt File"
              onAction={handleImportFile}
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => handleOpenVaultItem(item)}
              onLongPress={() => handleItemOptions(item)}
              activeOpacity={0.82}
              style={[
                styles.vaultCard,
                { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.lg },
              ]}
            >
              <View style={[styles.iconTile, { backgroundColor: item.mediaType === 'video' ? colors.primarySoft : colors.secondarySoft }]}>
                <Icon
                  name={item.mediaType === 'video' ? 'video' : 'image'}
                  size={22}
                  color={item.mediaType === 'video' ? colors.primary : colors.secondary}
                />
              </View>
              <View style={styles.itemMeta}>
                <Text numberOfLines={1} style={[typography.subtitle, { color: colors.text }]}>
                  {item.fileName}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 3 }]}>
                  {formatFileSize(item.encryptedSize)} · {formatDate(item.addedAt)}
                  {item.backedUp ? ' · Backed up' : ''}
                </Text>
              </View>
              <View style={styles.lockPill}>
                <Icon name="lock" size={14} color={colors.success} />
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <TouchableOpacity
        onPress={handleImportFile}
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
  gateCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 60,
  },
  bioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderWidth: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 110,
  },
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  bannerText: {
    flex: 1,
  },
  vaultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    marginBottom: 10,
    gap: 12,
  },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMeta: {
    flex: 1,
  },
  lockPill: {
    width: 30,
    height: 30,
    borderRadius: 4,
    backgroundColor: 'rgba(34,197,94,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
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
