import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  ScrollView,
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
import PasscodePad from '../components/PasscodePad';
import Icon from '../components/Icon';
import EncryptionService from '../services/EncryptionService';
import MediaService from '../services/MediaService';
import { RECOVERY_POLICY_TEXT } from '../utils/constants';
import { formatDate, formatFileSize, formatLockoutTime } from '../utils/helpers';

export default function SecureVaultScreen({ navigation, onMediaChanged }) {
  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const {
    status,
    vaultItems,
    setupPasscode,
    unlockWithPasscode,
    unlockWithBiometric,
    lockVault,
    resetVault,
    refreshStatus,
    refreshVaultItems,
    runWithExternalDialog,
  } = usePasscode();

  const [busyMessage, setBusyMessage] = useState(null);
  const [progress, setProgress] = useState(0);

  // Embedded Create / Unlock passcode state right inside Secure Vault
  const [setupStep, setSetupStep] = useState('new'); // 'new' | 'confirm'
  const [setupPin, setSetupPin] = useState('');
  const [pendingNewPin, setPendingNewPin] = useState('');
  const [unlockPin, setUnlockPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [authBusy, setAuthBusy] = useState(false);
  const [lockoutMs, setLockoutMs] = useState(status.lockoutRemainingMs || 0);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  useEffect(() => {
    setLockoutMs(status.lockoutRemainingMs || 0);
  }, [status.lockoutRemainingMs]);

  useEffect(() => {
    if (lockoutMs <= 0) return undefined;
    const timer = setInterval(() => {
      setLockoutMs((prev) => Math.max(0, prev - 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutMs]);

  useEffect(() => {
    const unsubFocus = navigation.addListener('focus', () => {
      refreshStatus();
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
  }, [navigation, status.isUnlocked, refreshStatus, refreshVaultItems]);

  const handleSetupComplete = async (entered) => {
    setAuthError('');
    if (setupStep === 'new') {
      setPendingNewPin(entered);
      setSetupPin('');
      setSetupStep('confirm');
      return;
    }

    if (entered !== pendingNewPin) {
      setAuthError('Passcodes do not match. Try again.');
      setSetupPin('');
      setPendingNewPin('');
      setSetupStep('new');
      setShakeKey((k) => k + 1);
      return;
    }

    setAuthBusy(true);
    try {
      await setupPasscode(entered);
      setSetupPin('');
      setPendingNewPin('');
      setSetupStep('new');
      MediaService.setSecureScreen(true).catch(() => {});
    } catch (err) {
      setAuthError(err.message || 'Unable to create vault passcode.');
      setSetupPin('');
      setPendingNewPin('');
      setSetupStep('new');
      setShakeKey((k) => k + 1);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUnlockComplete = async (entered) => {
    if (lockoutMs > 0 || authBusy) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await unlockWithPasscode(entered);
      if (res?.unlocked) {
        setUnlockPin('');
        MediaService.setSecureScreen(true).catch(() => {});
      } else {
        setUnlockPin('');
        setShakeKey((k) => k + 1);
        if (res?.lockedOut && res?.remainingMs > 0) {
          setLockoutMs(res.remainingMs);
          setAuthError(`Too many attempts. Wait ${formatLockoutTime(res.remainingMs)}.`);
        } else {
          setAuthError(`Incorrect passcode (attempt ${res?.failedAttempts || 1}).`);
        }
      }
    } catch (err) {
      setUnlockPin('');
      setShakeKey((k) => k + 1);
      setAuthError(err.message || 'Unable to verify passcode.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (authBusy || lockoutMs > 0) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const ok = await unlockWithBiometric();
      if (ok) {
        MediaService.setSecureScreen(true).catch(() => {});
      }
    } catch (err) {
      setAuthError(err.message || 'Biometric unlock cancelled.');
    } finally {
      setAuthBusy(false);
    }
  };

  const confirmVaultReset = () => {
    showDialog(
      'Permanently Reset Secure Vault?',
      'This will destroy your encryption keys and permanently delete ALL encrypted files inside the Secure Vault. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Destroy & Reset',
          style: 'destructive',
          onPress: async () => {
            await resetVault();
            setShowRecoveryModal(false);
            setSetupStep('new');
            setSetupPin('');
            setPendingNewPin('');
            setUnlockPin('');
            setAuthError('');
          },
        },
      ],
    );
  };

  const tryDeleteOriginal = async (uri, fileName) => {
    try {
      const deleted = await runWithExternalDialog(() => MediaService.deleteMediaItem(uri));
      if (deleted) {
        onMediaChanged?.();
        showDialog(
          'Locked & Hidden',
          `"${fileName}" is now encrypted inside your Secure Vault and the original file was removed from your phone.`,
        );
      } else {
        showDialog(
          'Original Still on Phone',
          `"${fileName}" is safely encrypted in your vault, but the original copy was not removed.`,
          [
            { text: 'Keep Original', style: 'cancel' },
            {
              text: 'Remove Original',
              style: 'destructive',
              onPress: () => tryDeleteOriginal(uri, fileName),
            },
          ],
        );
      }
    } catch {
      showDialog(
        'Encrypted Copy Saved',
        `"${fileName}" is encrypted in your vault. Android prevented removing this file automatically—please delete it from your File Manager or Gallery app.`,
      );
    }
  };

  const handleImportFile = async () => {
    try {
      const picked = await runWithExternalDialog(() => MediaService.pickMediaFile('*/*'));
      if (!picked) return;

      showDialog(
        'Lock in Secure Vault',
        `Encrypt "${picked.fileName}" with AES-256-GCM and remove the original from your phone & File Manager?`,
        [
          {
            text: 'Lock & Remove Original',
            onPress: () => runEncrypt(picked, true),
          },
          {
            text: 'Keep Original Copy',
            onPress: () => runEncrypt(picked, false),
          },
          { text: 'Cancel', style: 'cancel' },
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
    let entry = null;
    try {
      entry = await EncryptionService.encryptAndAddToVault(picked, { removeOriginal });
      await refreshVaultItems();
      if (entry.originalDeleted) {
        onMediaChanged?.();
        showDialog(
          'Locked & Hidden',
          `"${picked.fileName}" is encrypted inside your Secure Vault and the original file was removed.`,
        );
      }
    } catch (err) {
      showDialog('Encryption Error', err.message || 'Failed to encrypt file.');
    } finally {
      sub();
      setBusyMessage(null);
      setProgress(0);
    }

    // Trigger Android 11+ system delete confirmation after encryption finishes
    if (entry && removeOriginal && !entry.originalDeleted) {
      await tryDeleteOriginal(picked.uri, picked.fileName);
    }
  };

  const handleOpenVaultItem = async (item) => {
    const sub = EncryptionService.subscribeProgress((ev) => {
      if (ev.operation === 'decrypt') {
        setProgress(ev.progress || 0);
      }
    });
    setBusyMessage('Verifying tag & decrypting...');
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
            await runWithExternalDialog(() => MediaService.shareFile(exportedUri, item.mimeType));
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

  // 1. Inside Vault: Create 4-Digit Passcode directly on entry when not set up yet
  if (!status.isSetup) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Secure Vault"
          subtitle="Create 4-Digit Passcode"
          onBack={() => navigation.goBack()}
        />
        <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false}>
          <View style={[styles.authBadge, { backgroundColor: colors.primarySoft, borderTopColor: colors.primary }]}>
            <Icon name="shield" size={30} color={colors.primary} />
          </View>
          <Text style={[typography.title, styles.authTitle, { color: colors.text }]}>
            {setupStep === 'new' ? 'Create Vault Passcode' : 'Confirm Vault Passcode'}
          </Text>
          <Text style={[typography.body, styles.authSub, { color: colors.textSecondary }]}>
            {setupStep === 'new'
              ? 'Set a 4-digit code to lock and encrypt private photos & videos.'
              : 'Re-enter your 4-digit passcode to confirm.'}
          </Text>

          {authError ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
              <Text style={[typography.caption, styles.errorText, { color: colors.danger }]}>
                {authError}
              </Text>
            </View>
          ) : (
            <View style={styles.bannerSpacer} />
          )}

          {authBusy ? (
            <LoadingIndicator compact message="Deriving hardware-backed vault key..." />
          ) : (
            <PasscodePad
              value={setupPin}
              onChange={setSetupPin}
              onComplete={handleSetupComplete}
              errorShakeKey={shakeKey}
              disabled={authBusy}
            />
          )}

          <View style={[styles.securityNote, { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.lg }]}>
            <Icon name="lock" size={16} color={colors.secondary} />
            <Text style={[typography.caption, styles.noteText, { color: colors.textSecondary }]}>
              Protected with AES-256-GCM, PBKDF2-HMAC-SHA256 &amp; Android Keystore. Your code is never stored in plain text.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // 2. Inside Vault: Unlock 4-Digit Passcode directly on entry when locked
  if (!status.isUnlocked) {
    const isLockedOut = lockoutMs > 0;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Secure Vault"
          subtitle="Locked"
          onBack={() => navigation.goBack()}
        />
        <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false}>
          <View
            style={[
              styles.authBadge,
              {
                backgroundColor: isLockedOut ? colors.dangerSoft : colors.primarySoft,
                borderTopColor: isLockedOut ? colors.danger : colors.primary,
              },
            ]}
          >
            <Icon name="lock" size={30} color={isLockedOut ? colors.danger : colors.primary} />
          </View>
          <Text style={[typography.title, styles.authTitle, { color: colors.text }]}>
            Enter Vault Passcode
          </Text>
          <Text style={[typography.body, styles.authSub, { color: colors.textSecondary }]}>
            Unlock with your 4-digit passcode or biometrics to access encrypted media.
          </Text>

          {isLockedOut ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
              <Text style={[typography.caption, styles.errorText, { color: colors.danger }]}>
                Locked out for {formatLockoutTime(lockoutMs)} due to failed attempts
              </Text>
            </View>
          ) : authError ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
              <Text style={[typography.caption, styles.errorText, { color: colors.danger }]}>
                {authError}
              </Text>
            </View>
          ) : (
            <View style={styles.bannerSpacer} />
          )}

          <PasscodePad
            value={unlockPin}
            onChange={setUnlockPin}
            onComplete={handleUnlockComplete}
            errorShakeKey={shakeKey}
            disabled={authBusy || isLockedOut}
            showBiometric={status.biometricEnabled && !isLockedOut}
            onPressBiometric={handleBiometricUnlock}
          />

          <TouchableOpacity
            onPress={() => setShowRecoveryModal(true)}
            style={styles.forgotBtn}
            activeOpacity={0.7}
          >
            <Text style={[typography.caption, styles.forgotText, { color: colors.secondary }]}>
              Forgot Passcode? View Recovery Policy
            </Text>
          </TouchableOpacity>
        </ScrollView>

        <Modal
          visible={showRecoveryModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowRecoveryModal(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl }]}>
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={[typography.heading, { color: colors.text }]}>
                  Recovery Policy
                </Text>
                <Text style={[typography.body, styles.recoveryText, { color: colors.textSecondary }]}>
                  {RECOVERY_POLICY_TEXT}
                </Text>
                <TouchableOpacity
                  onPress={confirmVaultReset}
                  style={[styles.resetBtn, { backgroundColor: colors.dangerSoft, borderColor: colors.danger, borderRadius: radii.md }]}
                >
                  <Text style={[typography.subtitle, { color: colors.danger }]}>
                    Reset Vault &amp; Delete All Encrypted Files
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setShowRecoveryModal(false)}
                  style={[styles.cancelBtn, { backgroundColor: colors.cardElevated, borderRadius: radii.md }]}
                >
                  <Text style={[typography.subtitle, { color: colors.text }]}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // 3. Unlocked Vault View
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
                  Originals are removed from your phone &amp; File Manager once you confirm deletion. Screenshots are blocked.
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="shield"
              title="No encrypted files yet"
              description="Tap + to pick an image or video, encrypt it offline with AES-256-GCM, and remove the original from your phone."
              actionLabel="Lock Image or Video"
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
                <Text style={[typography.caption, styles.itemSub, { color: colors.textMuted }]}>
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
  authScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  authBadge: {
    width: 64,
    height: 64,
    borderRadius: 6,
    borderTopWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authTitle: {
    marginTop: 16,
    textAlign: 'center',
  },
  authSub: {
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 300,
  },
  errorBanner: {
    marginTop: 14,
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  errorText: {
    textAlign: 'center',
    fontWeight: '600',
  },
  bannerSpacer: {
    height: 44,
  },
  securityNote: {
    marginTop: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    maxWidth: 320,
  },
  noteText: {
    flex: 1,
  },
  forgotBtn: {
    marginTop: 22,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  forgotText: {
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '80%',
    padding: 22,
    borderWidth: 1,
    borderTopWidth: 3,
  },
  recoveryText: {
    marginTop: 12,
    lineHeight: 21,
  },
  resetBtn: {
    marginTop: 20,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
  },
  cancelBtn: {
    marginTop: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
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
  itemSub: {
    marginTop: 3,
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
