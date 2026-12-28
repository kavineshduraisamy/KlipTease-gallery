import React, { useCallback, useEffect, useState } from 'react';
import {
  Dimensions,
  Image,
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
import HiddenMediaViewer from '../components/HiddenMediaViewer';
import Icon from '../components/Icon';
import HiddenAlbumService from '../services/HiddenAlbumService';
import MediaService from '../services/MediaService';
import { RECOVERY_POLICY_TEXT } from '../utils/constants';
import { formatDuration, formatFileSize, formatLockoutTime } from '../utils/helpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const H_PAD = 14;
const PHOTO_GAP = 6;
const VIDEO_GAP = 10;
const PHOTO_SIZE = (SCREEN_WIDTH - H_PAD * 2 - PHOTO_GAP * 2) / 3;
const VIDEO_WIDTH = (SCREEN_WIDTH - H_PAD * 2 - VIDEO_GAP) / 2;

const CATEGORY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'photos', label: 'Photos' },
  { id: 'videos', label: 'Videos' },
];

export default function SecureVaultScreen({ navigation, onMediaChanged, onMediaHidden }) {
  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const {
    status,
    setupPasscode,
    unlockWithPasscode,
    unlockWithBiometric,
    lockVault,
    resetVault,
    refreshStatus,
    runWithExternalDialog,
  } = usePasscode();

  const [category, setCategory] = useState('all'); // 'all' | 'photos' | 'videos'
  const [hiddenPhotos, setHiddenPhotos] = useState([]);
  const [hiddenVideos, setHiddenVideos] = useState([]);
  const [viewerState, setViewerState] = useState({ visible: false, type: 'image', index: 0 });
  const [busyMessage, setBusyMessage] = useState(null);

  // Embedded Create / Unlock passcode state
  const [setupStep, setSetupStep] = useState('new'); // 'new' | 'confirm'
  const [setupPin, setSetupPin] = useState('');
  const [pendingNewPin, setPendingNewPin] = useState('');
  const [unlockPin, setUnlockPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [authBusy, setAuthBusy] = useState(false);
  const [lockoutMs, setLockoutMs] = useState(status.lockoutRemainingMs || 0);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  const loadHidden = useCallback(async () => {
    try {
      const res = await HiddenAlbumService.listHiddenMedia();
      setHiddenPhotos(Array.isArray(res?.images) ? res.images : []);
      setHiddenVideos(Array.isArray(res?.videos) ? res.videos : []);
    } catch {
      setHiddenPhotos([]);
      setHiddenVideos([]);
    }
  }, []);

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
    if (status.isUnlocked) {
      loadHidden();
      MediaService.setSecureScreen(true).catch(() => {});
    }
    const unsubFocus = navigation.addListener('focus', () => {
      refreshStatus();
      if (status.isUnlocked) {
        MediaService.setSecureScreen(true).catch(() => {});
        loadHidden();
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
  }, [navigation, status.isUnlocked, refreshStatus, loadHidden]);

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
      await loadHidden();
    } catch (err) {
      setAuthError(err.message || 'Unable to create passcode.');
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
        await loadHidden();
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
        await loadHidden();
      }
    } catch (err) {
      setAuthError(err.message || 'Biometric unlock cancelled.');
    } finally {
      setAuthBusy(false);
    }
  };

  const confirmVaultReset = () => {
    showDialog(
      'Reset Hidden Album Passcode?',
      'This will reset your passcode and remove locked items. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            const all = [...hiddenPhotos, ...hiddenVideos];
            for (const item of all) {
              await HiddenAlbumService.deleteHiddenMedia(item.id).catch(() => {});
            }
            await resetVault();
            setHiddenPhotos([]);
            setHiddenVideos([]);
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

  const tryDeleteOriginal = async (mediaItem) => {
    const { uri, fileName } = mediaItem;
    try {
      const deleted = await runWithExternalDialog(() => MediaService.deleteMediaItem(uri));
      if (deleted) {
        await onMediaHidden?.(mediaItem);
        onMediaChanged?.();
        showDialog(
          'Moved to Hidden Album',
          `"${fileName}" is now hidden inside KlipTease and removed from your phone & File Manager.`,
        );
      } else {
        showDialog(
          'Original Still on Phone',
          `"${fileName}" is saved in Hidden Album, but the original copy was not removed.`,
          [
            { text: 'Keep Original', style: 'cancel' },
            {
              text: 'Remove Original',
              style: 'destructive',
              onPress: () => tryDeleteOriginal(mediaItem),
            },
          ],
        );
      }
    } catch (err) {
      showDialog(
        'Hidden Copy Saved',
        `"${fileName}" is inside Hidden Album, but the original could not be removed automatically (${err?.message || 'system restriction'}). Please delete the original manually from your Gallery or File Manager.`,
      );
    }
  };

  const handlePickToHide = async (mimeFilter = '*/*') => {
    try {
      const picked = await runWithExternalDialog(() => MediaService.pickMediaFile(mimeFilter));
      if (!picked) return;

      showDialog(
        'Hide in Private Album',
        `Hide "${picked.fileName}" inside Hidden Album and remove the original from your phone & File Manager?`,
        [
          {
            text: 'Hide & Remove Original',
            onPress: () => runHide(picked, true),
          },
          {
            text: 'Keep Original Copy',
            onPress: () => runHide(picked, false),
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
    } catch (err) {
      showDialog('Picker Error', err.message || 'Unable to open file picker.');
    }
  };

  const runHide = async (picked, removeOriginal) => {
    setBusyMessage(`Hiding "${picked.fileName}"...`);
    let result = null;
    try {
      result = await HiddenAlbumService.hideMediaFile(picked, { removeOriginal });
      await loadHidden();
      if (result.originalDeleted) {
        await onMediaHidden?.(picked);
        onMediaChanged?.();
        showDialog(
          'Moved to Hidden Album',
          `"${picked.fileName}" is now hidden and removed from your phone & File Manager.`,
        );
      }
    } catch (err) {
      showDialog('Unable to Hide File', err.message || 'Failed to move file to Hidden Album.');
    } finally {
      setBusyMessage(null);
    }

    if (result && removeOriginal && !result.originalDeleted) {
      await tryDeleteOriginal(picked);
    }
  };

  useEffect(() => {
    if (!status.isUnlocked && viewerState.visible) {
      setViewerState((prev) => ({ ...prev, visible: false }));
    }
  }, [status.isUnlocked, viewerState.visible]);

  const openPhoto = (item) => {
    const idx = Math.max(0, hiddenPhotos.findIndex((p) => p.id === item.id));
    setViewerState({ visible: true, type: 'image', index: idx });
  };

  const openVideo = (item) => {
    const idx = Math.max(0, hiddenVideos.findIndex((v) => v.id === item.id));
    setViewerState({ visible: true, type: 'video', index: idx });
  };

  const closeViewer = useCallback(() => {
    setViewerState((prev) => ({ ...prev, visible: false }));
  }, []);

  const restoreHiddenItem = async (item, { silent = false } = {}) => {
    if (!silent) setBusyMessage('Restoring to Gallery...');
    try {
      await HiddenAlbumService.unhideMediaFile(item.id);
      await loadHidden();
      onMediaChanged?.();
      if (!silent) {
        showDialog(
          'Restored to Gallery',
          `"${item.fileName}" has been restored back to your phone Gallery.`,
        );
      }
      return true;
    } catch (err) {
      if (!silent) {
        showDialog('Restore Failed', err.message || 'Unable to restore file.');
      }
      return false;
    } finally {
      if (!silent) setBusyMessage(null);
    }
  };

  const shareHiddenItem = (item) => {
    runWithExternalDialog(() =>
      MediaService.shareFile(item.uri, item.mimeType).catch(() => {}),
    );
  };

  const deleteHiddenItemNow = async (item) => {
    await HiddenAlbumService.deleteHiddenMedia(item.id);
    await loadHidden();
  };

  const handleItemOptions = (item) => {
    showDialog(item.fileName, `${item.mediaType === 'video' ? 'Hidden Video' : 'Hidden Photo'} · ${formatFileSize(item.size)}`, [
      {
        text: item.mediaType === 'video' ? 'Play Video' : 'View Photo',
        onPress: () => (item.mediaType === 'video' ? openVideo(item) : openPhoto(item)),
      },
      {
        text: 'Unhide (Restore to Gallery)',
        onPress: () => restoreHiddenItem(item),
      },
      {
        text: 'Share',
        onPress: () => shareHiddenItem(item),
      },
      {
        text: 'Delete Permanently',
        style: 'destructive',
        onPress: () => {
          showDialog('Delete Permanently', `Delete "${item.fileName}" from Hidden Album?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => deleteHiddenItemNow(item),
            },
          ]);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // 1. First entry: Create 4-digit passcode directly inside Hidden Album
  if (!status.isSetup) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Hidden Album"
          subtitle="Create 4-Digit Passcode"
          onBack={() => navigation.goBack()}
        />
        <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false}>
          <View style={[styles.authBadge, { backgroundColor: colors.primarySoft, borderTopColor: colors.primary }]}>
            <Icon name="lock" size={28} color={colors.primary} />
          </View>
          <Text style={[typography.title, styles.authTitle, { color: colors.text }]}>
            {setupStep === 'new' ? 'Create Privacy Passcode' : 'Confirm Privacy Passcode'}
          </Text>
          <Text style={[typography.body, styles.authSub, { color: colors.textSecondary }]}>
            {setupStep === 'new'
              ? 'Set a 4-digit passcode to hide private photos and videos away from your Gallery & File Manager.'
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
            <LoadingIndicator compact message="Setting up private passcode..." />
          ) : (
            <PasscodePad
              value={setupPin}
              onChange={setSetupPin}
              onComplete={handleSetupComplete}
              errorShakeKey={shakeKey}
              disabled={authBusy}
            />
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // 2. Locked: Unlock 4-digit passcode directly inside Hidden Album
  if (!status.isUnlocked) {
    const isLockedOut = lockoutMs > 0;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
        <CustomHeader
          title="Hidden Album"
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
            <Icon name="lock" size={28} color={isLockedOut ? colors.danger : colors.primary} />
          </View>
          <Text style={[typography.title, styles.authTitle, { color: colors.text }]}>
            Enter Privacy Passcode
          </Text>
          <Text style={[typography.body, styles.authSub, { color: colors.textSecondary }]}>
            Unlock to view your hidden Photos &amp; Videos.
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
              Forgot Passcode?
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
                    Reset Passcode &amp; Clear Hidden Album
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

  // 3. Unlocked OriginOS-style Hidden Album (All / Photos / Videos)
  const totalBytes = [...hiddenPhotos, ...hiddenVideos].reduce((s, i) => s + (i.size || 0), 0);
  const totalCount = hiddenPhotos.length + hiddenVideos.length;
  const pickMime = category === 'photos' ? 'image/*' : category === 'videos' ? 'video/*' : '*/*';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="Hidden Album"
        subtitle={`${hiddenPhotos.length} photos · ${hiddenVideos.length} videos · ${formatFileSize(totalBytes)}`}
        onBack={() => navigation.goBack()}
        rightActions={[
          { key: 'add', icon: 'plus', onPress: () => handlePickToHide(pickMime) },
          { key: 'lock', icon: 'lock', active: true, onPress: lockVault },
        ]}
      />

      {/* OriginOS-style Category Switcher: All | Photos | Videos */}
      <View style={styles.tabRow}>
        {CATEGORY_TABS.map((tab) => {
          const active = category === tab.id;
          const count =
            tab.id === 'photos'
              ? hiddenPhotos.length
              : tab.id === 'videos'
              ? hiddenVideos.length
              : totalCount;
          return (
            <TouchableOpacity
              key={tab.id}
              activeOpacity={0.8}
              onPress={() => setCategory(tab.id)}
              style={[
                styles.catTab,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.borderSubtle,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.catLabel,
                  { color: active ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {tab.label.toUpperCase()} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {busyMessage ? (
        <LoadingIndicator message={busyMessage} />
      ) : totalCount === 0 ? (
        <EmptyState
          icon="lock"
          title="Hidden Album is Empty"
          description="Tap + below to hide private photos or videos. They disappear from your Gallery & File Manager and stay here behind your 4-digit passcode."
          actionLabel="Hide Photos or Videos"
          onAction={() => handlePickToHide('*/*')}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* Separate Photos Category Section */}
          {(category === 'all' || category === 'photos') ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionTitleRow}>
                  <Icon name="image" size={15} color={colors.primary} strokeWidth={2} />
                  <Text style={[typography.heading, styles.sectionTitle, { color: colors.text }]}>
                    PHOTOS ({hiddenPhotos.length})
                  </Text>
                </View>
                {category === 'all' && hiddenPhotos.length > 6 ? (
                  <TouchableOpacity onPress={() => setCategory('photos')}>
                    <Text style={[typography.micro, { color: colors.primary }]}>VIEW ALL</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => handlePickToHide('image/*')}>
                    <Text style={[typography.micro, { color: colors.primary }]}>+ ADD</Text>
                  </TouchableOpacity>
                )}
              </View>

              {hiddenPhotos.length === 0 ? (
                <Text style={[typography.caption, styles.emptyInline, { color: colors.textMuted }]}>
                  No hidden photos yet.
                </Text>
              ) : (
                <View style={styles.photoGrid}>
                  {(category === 'all' ? hiddenPhotos.slice(0, 9) : hiddenPhotos).map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.82}
                      onPress={() => openPhoto(item)}
                      onLongPress={() => handleItemOptions(item)}
                      style={[
                        styles.photoTile,
                        { backgroundColor: colors.card, borderColor: colors.borderSubtle },
                      ]}
                    >
                      {item.thumbnail || item.uri ? (
                        <Image
                          source={{ uri: item.thumbnail || item.uri }}
                          style={styles.fillImg}
                          resizeMode="cover"
                        />
                      ) : (
                        <Icon name="image" size={22} color={colors.textMuted} />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {/* Separate Videos Category Section */}
          {(category === 'all' || category === 'videos') ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionTitleRow}>
                  <Icon name="video" size={15} color={colors.primary} strokeWidth={2} />
                  <Text style={[typography.heading, styles.sectionTitle, { color: colors.text }]}>
                    VIDEOS ({hiddenVideos.length})
                  </Text>
                </View>
                {category === 'all' && hiddenVideos.length > 4 ? (
                  <TouchableOpacity onPress={() => setCategory('videos')}>
                    <Text style={[typography.micro, { color: colors.primary }]}>VIEW ALL</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => handlePickToHide('video/*')}>
                    <Text style={[typography.micro, { color: colors.primary }]}>+ ADD</Text>
                  </TouchableOpacity>
                )}
              </View>

              {hiddenVideos.length === 0 ? (
                <Text style={[typography.caption, styles.emptyInline, { color: colors.textMuted }]}>
                  No hidden videos yet.
                </Text>
              ) : (
                <View style={styles.videoGrid}>
                  {(category === 'all' ? hiddenVideos.slice(0, 6) : hiddenVideos).map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.85}
                      onPress={() => openVideo(item)}
                      onLongPress={() => handleItemOptions(item)}
                      style={[
                        styles.videoCard,
                        { backgroundColor: colors.card, borderColor: colors.borderSubtle },
                      ]}
                    >
                      <View style={[styles.videoThumb, { backgroundColor: colors.cardElevated }]}>
                        {item.thumbnail ? (
                          <Image
                            source={{ uri: item.thumbnail }}
                            style={styles.fillImg}
                            resizeMode="cover"
                          />
                        ) : (
                          <Icon name="video" size={26} color={colors.textMuted} />
                        )}
                        <View style={styles.playOverlay}>
                          <View style={[styles.playBox, { borderColor: colors.primary }]}>
                            <Icon name="play" size={14} color="#FFFFFF" filled />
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
                      </View>
                      <View style={styles.videoInfo}>
                        <Text numberOfLines={1} style={[typography.caption, { color: colors.text }]}>
                          {item.fileName}
                        </Text>
                        <Text style={[typography.micro, styles.videoSize, { color: colors.textMuted }]}>
                          {formatFileSize(item.size)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ) : null}
        </ScrollView>
      )}

      <TouchableOpacity
        onPress={() => handlePickToHide(pickMime)}
        activeOpacity={0.86}
        style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
      >
        <Icon name="plus" size={26} color="#FFFFFF" strokeWidth={2.4} />
      </TouchableOpacity>

      <HiddenMediaViewer
        visible={viewerState.visible}
        mediaType={viewerState.type}
        items={viewerState.type === 'video' ? hiddenVideos : hiddenPhotos}
        initialIndex={viewerState.index}
        onClose={closeViewer}
        onRestore={restoreHiddenItem}
        onShare={shareHiddenItem}
        onDelete={deleteHiddenItemNow}
      />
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
    width: 62,
    height: 62,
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
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: H_PAD,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 8,
  },
  catTab: {
    flex: 1,
    paddingVertical: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  scrollContent: {
    paddingHorizontal: H_PAD,
    paddingBottom: 110,
  },
  section: {
    marginTop: 18,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12,
    letterSpacing: 1.3,
  },
  emptyInline: {
    paddingVertical: 14,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: PHOTO_GAP,
  },
  photoTile: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderWidth: 1,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  videoCard: {
    width: VIDEO_WIDTH,
    borderWidth: 1,
    borderRadius: 5,
    overflow: 'hidden',
    marginBottom: 10,
  },
  videoThumb: {
    width: '100%',
    aspectRatio: 16 / 10,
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
    width: 30,
    height: 30,
    borderRadius: 4,
    borderWidth: 1.2,
    backgroundColor: 'rgba(8,8,10,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  badge4k: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderBottomRightRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badge4kText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  durationStamp: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 4,
    backgroundColor: 'rgba(8,8,10,0.85)',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  videoInfo: {
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  videoSize: {
    marginTop: 2,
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
