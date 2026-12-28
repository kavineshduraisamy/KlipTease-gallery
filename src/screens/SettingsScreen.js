import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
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
import Icon from '../components/Icon';
import MediaService from '../services/MediaService';
import EncryptionService from '../services/EncryptionService';
import { openAppSettings } from '../services/PermissionService';
import { ACCENT_PRESETS } from '../theme/colors';
import {
  APP_INFO,
  AUTO_LOCK_OPTIONS,
  LANGUAGES,
  LICENSE_NOTICE_TEXT,
  PLAYBACK_SPEEDS,
  PRIVACY_POLICY_TEXT,
  RECOVERY_POLICY_TEXT,
  SUBTITLE_SIZES,
} from '../utils/constants';
import { formatFileSize } from '../utils/helpers';

export default function SettingsScreen({ navigation }) {
  const { colors, typography, radii } = useTheme();
  const { settings, updateSetting } = useSettings();
  const { showDialog } = useDialog();
  const vault = usePasscode();

  const [storageStats, setStorageStats] = useState(null);
  const [codecCaps, setCodecCaps] = useState(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const loadDiagnostics = useCallback(async () => {
    const [stats, caps] = await Promise.all([
      MediaService.getStorageStats(),
      MediaService.getVideoCodecCapabilities(),
    ]);
    setStorageStats(stats);
    setCodecCaps(caps);
  }, []);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      loadDiagnostics();
      vault.refreshStatus();
    });
    return unsub;
  }, [navigation, loadDiagnostics, vault]);

  const handleToggleBiometric = async (enable) => {
    if (!vault.status.isUnlocked) {
      showDialog('Unlock Hidden Album', 'Unlock your Hidden Album first to change biometric settings.');
      navigation.navigate('SecureVault');
      return;
    }
    try {
      await vault.setBiometricEnabled(enable);
    } catch (err) {
      showDialog('Biometrics', err.message || 'Unable to update biometric unlock.');
    }
  };

  const handleClearCache = async () => {
    await MediaService.clearCache();
    await loadDiagnostics();
    showDialog('Cache Cleared', 'Thumbnails and temporary files have been securely removed.');
  };

  const handleClearTemp = async () => {
    await EncryptionService.cleanupDecryptedFiles();
    await loadDiagnostics();
    showDialog('Temp Files Cleared', 'All temporary cache files were wiped.');
  };

  const handleCycleOption = (label, options, currentVal, onSelect) => {
    showDialog(
      label,
      'Select an option',
      [
        ...options.map((opt) => ({
          text: `${opt.label}${opt.value === currentVal ? ' ✓' : ''}`,
          onPress: () => onSelect(opt.value),
        })),
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const speedLabel = `${settings.defaultPlaybackSpeed}x`;
  const handleOpenLinkedIn = () => {
    Linking.openURL(APP_INFO.linkedInUrl).catch(() => {
      showDialog(
        'LinkedIn',
        `Unable to open browser automatically.\n\n${APP_INFO.linkedInUrl}`,
      );
    });
  };

  const autoLockLabel =
    AUTO_LOCK_OPTIONS.find((o) => o.value === settings.autoLockTimeoutSeconds)?.label ||
    'Immediately';
  const langLabel =
    LANGUAGES.find((l) => l.code === settings.language)?.label || 'English';
  const subSizeLabel =
    SUBTITLE_SIZES.find((s) => s.value === settings.subtitleSize)?.label || 'Medium';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <CustomHeader
        title="Settings"
        subtitle="Preferences, Security & Storage"
        icon="settings"
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Appearance */}
        <SectionTitle title="Appearance" icon="palette" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <SwitchRow
            icon={settings.themeMode === 'dark' ? 'moon' : 'sun'}
            label="Dark Theme"
            subtitle={settings.themeMode === 'dark' ? 'Obsidian Black (#08080A)' : 'Sharp Gallery Light'}
            value={settings.themeMode === 'dark'}
            onValueChange={(v) => updateSetting('themeMode', v ? 'dark' : 'light')}
            colors={colors}
            typography={typography}
          />
          <View style={[styles.accentWrap, { borderTopColor: colors.borderSubtle }]}>
            <Text style={[typography.bodyMedium, { color: colors.text, marginBottom: 10 }]}>
              Accent Color
            </Text>
            <View style={styles.accentRow}>
              {ACCENT_PRESETS.map((preset) => {
                const selected = settings.accentColor === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    onPress={() => updateSetting('accentColor', preset.id)}
                    style={[
                      styles.accentSwatch,
                      {
                        backgroundColor: preset.primary,
                        borderColor: selected ? colors.text : 'transparent',
                      },
                    ]}
                  >
                    {selected ? <Icon name="check" size={16} color="#FFFFFF" strokeWidth={2.5} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </Card>

        {/* Player Settings */}
        <SectionTitle title="Player Settings" icon="sliders" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <NavRow
            icon="speed"
            label="Default Playback Speed"
            value={speedLabel}
            onPress={() =>
              handleCycleOption(
                'Default Playback Speed',
                PLAYBACK_SPEEDS.map((s) => ({ label: `${s}x`, value: s })),
                settings.defaultPlaybackSpeed,
                (v) => updateSetting('defaultPlaybackSpeed', v),
              )
            }
            colors={colors}
            typography={typography}
          />
          <SwitchRow
            icon="rotate"
            label="Auto-Rotate"
            subtitle="Adapt orientation during video playback"
            value={settings.autoRotate}
            onValueChange={(v) => updateSetting('autoRotate', v)}
            colors={colors}
            typography={typography}
            divider
          />
          <SwitchRow
            icon="playCircle"
            label="Remember Playback Position"
            subtitle="Resume videos where you left off"
            value={settings.rememberPlaybackPosition}
            onValueChange={(v) => updateSetting('rememberPlaybackPosition', v)}
            colors={colors}
            typography={typography}
            divider
          />
          <SwitchRow
            icon="subtitles"
            label="Subtitles Enabled by Default"
            value={settings.subtitlesEnabled}
            onValueChange={(v) => updateSetting('subtitlesEnabled', v)}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="type"
            label="Subtitle Size"
            value={subSizeLabel}
            onPress={() =>
              handleCycleOption(
                'Subtitle Size',
                SUBTITLE_SIZES,
                settings.subtitleSize,
                (v) => updateSetting('subtitleSize', v),
              )
            }
            colors={colors}
            typography={typography}
            divider
          />
        </Card>

        {/* Privacy & Hidden Album */}
        <SectionTitle title="Privacy & Hidden Album" icon="shield" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <NavRow
            icon="eyeOff"
            label="Hidden Album"
            value={
              vault.status.isSetup
                ? vault.status.isUnlocked
                  ? 'Unlocked'
                  : 'Locked'
                : 'Not set'
            }
            onPress={() => navigation.navigate('SecureVault')}
            colors={colors}
            typography={typography}
          />
          <NavRow
            icon="key"
            label={vault.status.isSetup ? 'Change 4-Digit Passcode' : 'Set 4-Digit Passcode'}
            value={vault.status.isSetup ? 'Configured' : 'Not set'}
            onPress={() =>
              navigation.navigate('PasscodeSetup', {
                mode: vault.status.isSetup ? 'change' : 'setup',
              })
            }
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="timer"
            label="Automatic Lock"
            value={autoLockLabel}
            onPress={() =>
              handleCycleOption(
                'Automatic Lock Timeout',
                AUTO_LOCK_OPTIONS,
                settings.autoLockTimeoutSeconds,
                (v) => updateSetting('autoLockTimeoutSeconds', v),
              )
            }
            colors={colors}
            typography={typography}
            divider
          />
          {vault.status.biometricSupported ? (
            <SwitchRow
              icon="fingerprint"
              label="Biometric Unlock"
              subtitle="Hardware-bound fingerprint / face unlock"
              value={vault.status.biometricEnabled}
              onValueChange={handleToggleBiometric}
              colors={colors}
              typography={typography}
              divider
            />
          ) : null}
          <NavRow
            icon="fileText"
            label="Privacy & Recovery Policy"
            value="Details"
            onPress={() => showDialog('Privacy & Recovery Policy', RECOVERY_POLICY_TEXT)}
            colors={colors}
            typography={typography}
            divider
          />
        </Card>

        {/* Storage */}
        <SectionTitle title="Storage" icon="storage" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <InfoRow label="Total Device Storage" value={formatFileSize(storageStats?.totalDeviceBytes)} colors={colors} typography={typography} />
          <InfoRow label="Used Device Storage" value={formatFileSize(storageStats?.usedDeviceBytes)} colors={colors} typography={typography} divider />
          <InfoRow label="App Storage" value={formatFileSize(storageStats?.appStorageBytes)} colors={colors} typography={typography} divider />
          <InfoRow label="Hidden Album Storage" value={formatFileSize(storageStats?.vaultBytes)} colors={colors} typography={typography} divider />
          <InfoRow label="Cache & Temp Files" value={formatFileSize(storageStats?.cacheBytes)} colors={colors} typography={typography} divider />
          <NavRow
            icon="trash"
            label="Clear Temporary Decrypted Files"
            value={formatFileSize(storageStats?.tempDecryptedBytes)}
            onPress={handleClearTemp}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="refresh"
            label="Clear Thumbnail Cache"
            value="Clean"
            onPress={handleClearCache}
            colors={colors}
            typography={typography}
            divider
          />
        </Card>

        {/* App Settings */}
        <SectionTitle title="App Settings" icon="layers" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <NavRow
            icon="globe"
            label="Language"
            value={langLabel}
            onPress={() =>
              handleCycleOption(
                'App Language',
                LANGUAGES.map((l) => ({ label: l.label, value: l.code })),
                settings.language,
                (v) => updateSetting('language', v),
              )
            }
            colors={colors}
            typography={typography}
          />
          <NavRow
            icon="toggle"
            label="System Permissions"
            value="Manage"
            onPress={openAppSettings}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="cpu"
            label="4K Hardware Codec Report"
            value={codecCaps?.any4kHardware ? 'Supported' : 'Check'}
            onPress={() =>
              showDialog(
                'Device 4K Hardware Decoders',
                `H.264 (AVC) 4K: ${codecCaps?.h264_4k ? 'Yes' : 'No'}\n` +
                  `HEVC (H.265) 4K: ${codecCaps?.hevc_4k ? 'Yes' : 'No'}\n` +
                  `VP9 4K: ${codecCaps?.vp9_4k ? 'Yes' : 'No'}\n` +
                  `AV1 4K: ${codecCaps?.av1_4k ? 'Yes' : 'No'}\n\n` +
                  'Smooth 4K playback depends on your chipset’s hardware decoders.',
              )
            }
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="lock"
            label="Privacy Policy"
            value="No Cloud Storage"
            onPress={() => setShowPrivacyModal(true)}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="info"
            label="About Application"
            value={`v${APP_INFO.version}`}
            onPress={() =>
              showDialog(
                `About ${APP_INFO.name}`,
                `${APP_INFO.name} v${APP_INFO.version} (${APP_INFO.buildNumber})\n` +
                  `Developed by ${APP_INFO.developerFullName} (${APP_INFO.developerRole})\n\n` +
                  '100% offline-first 4K media player with a private Hidden Album. No personal data is stored online or in the cloud.',
              )
            }
            colors={colors}
            typography={typography}
            divider
          />
          <InfoRow label="Version" value={`${APP_INFO.version} (${APP_INFO.buildNumber})`} colors={colors} typography={typography} divider />
        </Card>

        {/* Developed By */}
        <SectionTitle title="Developed By" icon="user" colors={colors} typography={typography} />
        <Card colors={colors} radii={radii}>
          <InfoRow
            label="Developer"
            value={APP_INFO.developerFullName}
            colors={colors}
            typography={typography}
          />
          <InfoRow
            label="Role"
            value={APP_INFO.developerRole}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="linkedin"
            label="LinkedIn"
            value="kavineshduraisamy"
            onPress={handleOpenLinkedIn}
            colors={colors}
            typography={typography}
            divider
          />
          <NavRow
            icon="copyright"
            label="License, Notice & Copyright"
            value="View"
            onPress={() => showDialog('License, Notice & Copyright', LICENSE_NOTICE_TEXT)}
            colors={colors}
            typography={typography}
            divider
          />
        </Card>
        <View style={styles.creditFooter}>
          <Text style={[typography.micro, { color: colors.textMuted }]}>
            {APP_INFO.copyright.toUpperCase()}
          </Text>
          <Text style={[typography.caption, styles.creditSub, { color: colors.textMuted }]}>
            {`${APP_INFO.developerFullName} · ${APP_INFO.developerRole} · 100% Offline`}
          </Text>
        </View>
      </ScrollView>

      <Modal
        visible={showPrivacyModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPrivacyModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[typography.heading, { color: colors.text }]}>
                PRIVACY POLICY
              </Text>
              <TouchableOpacity
                onPress={() => setShowPrivacyModal(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Icon name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalScroll}>
              <Text style={[typography.body, styles.modalBodyText, { color: colors.textSecondary }]}>
                {PRIVACY_POLICY_TEXT}
              </Text>
            </ScrollView>
            <TouchableOpacity
              onPress={() => setShowPrivacyModal(false)}
              style={[styles.modalCloseBtn, { backgroundColor: colors.primary, borderRadius: radii.md }]}
            >
              <Text style={[typography.micro, styles.modalCloseText]}>CLOSE</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SectionTitle({ title, icon, colors, typography }) {
  return (
    <View style={styles.sectionTitleRow}>
      {icon ? <Icon name={icon} size={14} color={colors.primary} strokeWidth={2} /> : null}
      <Text style={[typography.micro, styles.sectionTitle, { color: colors.textSecondary }]}>
        {title.toUpperCase()}
      </Text>
    </View>
  );
}

function Card({ children, colors, radii }) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.lg },
      ]}
    >
      {children}
    </View>
  );
}

function SwitchRow({ icon, label, subtitle, value, onValueChange, colors, typography, divider }) {
  return (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}>
      <View style={[styles.rowIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.rowText}>
        <Text style={[typography.bodyMedium, { color: colors.text }]}>{label}</Text>
        {subtitle ? (
          <Text style={[typography.caption, { color: colors.textMuted, marginTop: 1 }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Switch
        value={Boolean(value)}
        onValueChange={onValueChange}
        trackColor={{ false: colors.cardElevated, true: colors.primary }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

function NavRow({ icon, label, value, onPress, colors, typography, divider }) {
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.cardElevated }]}>
        <Icon name={icon} size={18} color={colors.textSecondary} />
      </View>
      <Text style={[typography.bodyMedium, { color: colors.text, flex: 1 }]}>{label}</Text>
      {value ? (
        <Text style={[typography.caption, { color: colors.textMuted, marginRight: 6 }]}>{value}</Text>
      ) : null}
      <Icon name="chevronRight" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

function InfoRow({ label, value, colors, typography, divider }) {
  return (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}>
      <Text style={[typography.bodyMedium, { color: colors.textSecondary, flex: 1 }]}>{label}</Text>
      <Text style={[typography.bodyMedium, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
    marginBottom: 8,
  },
  sectionTitle: {
    letterSpacing: 1.4,
    fontWeight: '800',
  },
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  accentWrap: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  accentRow: {
    flexDirection: 'row',
    gap: 10,
  },
  accentSwatch: {
    width: 36,
    height: 36,
    borderRadius: 5,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creditFooter: {
    alignItems: 'center',
    marginTop: 26,
    marginBottom: 10,
    gap: 4,
  },
  creditSub: {
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '82%',
    padding: 20,
    borderWidth: 1,
    borderTopWidth: 3,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalScroll: {
    maxHeight: 380,
  },
  modalBodyText: {
    lineHeight: 21,
  },
  modalCloseBtn: {
    marginTop: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalCloseText: {
    color: '#FFFFFF',
    letterSpacing: 1.4,
  },
});
