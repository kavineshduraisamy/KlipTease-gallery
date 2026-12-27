import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { usePasscode } from '../hooks/usePasscode';
import { useDialog } from '../components/CustomDialog';
import PasscodePad from '../components/PasscodePad';
import Icon from '../components/Icon';
import { RECOVERY_POLICY_TEXT } from '../utils/constants';
import { formatLockoutTime } from '../utils/helpers';

export default function PasscodeUnlockScreen({ route, navigation }) {
  const { onUnlockedRoute } = route.params || {};
  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const { status, unlockWithPasscode, unlockWithBiometric, resetVault, refreshStatus } = usePasscode();

  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lockoutMs, setLockoutMs] = useState(status.lockoutRemainingMs || 0);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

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

  const finishUnlock = () => {
    if (onUnlockedRoute) {
      navigation.replace(onUnlockedRoute);
    } else {
      navigation.goBack();
    }
  };

  const handleComplete = async (entered) => {
    if (lockoutMs > 0 || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await unlockWithPasscode(entered);
      if (res?.unlocked) {
        setPin('');
        finishUnlock();
      } else {
        setPin('');
        setShakeKey((k) => k + 1);
        if (res?.lockedOut && res?.remainingMs > 0) {
          setLockoutMs(res.remainingMs);
          setError(`Too many attempts. Try again in ${formatLockoutTime(res.remainingMs)}.`);
        } else {
          setError(`Incorrect passcode (attempt ${res?.failedAttempts || 1}).`);
        }
      }
    } catch (err) {
      setPin('');
      setShakeKey((k) => k + 1);
      setError(err.message || 'Unable to verify passcode.');
    } finally {
      setBusy(false);
    }
  };

  const handleBiometric = async () => {
    if (busy || lockoutMs > 0) return;
    setBusy(true);
    setError('');
    try {
      const ok = await unlockWithBiometric();
      if (ok) finishUnlock();
    } catch (err) {
      setError(err.message || 'Biometric unlock cancelled.');
    } finally {
      setBusy(false);
    }
  };

  const confirmVaultReset = () => {
    showDialog(
      'Permanently Reset Secure Vault?',
      'This will destroy your encryption keys and permanently delete ALL encrypted files in the Secure Vault. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Destroy & Reset',
          style: 'destructive',
          onPress: async () => {
            await resetVault();
            setShowRecoveryModal(false);
            navigation.goBack();
          },
        },
      ],
    );
  };

  const isLockedOut = lockoutMs > 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.topRow}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.borderSubtle }]}
        >
          <Icon name="back" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        <View style={[styles.lockBadge, { backgroundColor: isLockedOut ? colors.dangerSoft : colors.primarySoft }]}>
          <Icon name="lock" size={32} color={isLockedOut ? colors.danger : colors.primary} />
        </View>

        <Text style={[typography.title, { color: colors.text, marginTop: 18 }]}>
          Unlock Secure Vault
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6, textAlign: 'center' }]}>
          Enter your 4-digit passcode to decrypt your private media.
        </Text>

        {isLockedOut ? (
          <View style={[styles.banner, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
            <Text style={[typography.caption, { color: colors.danger, textAlign: 'center', fontWeight: '700' }]}>
              Locked out for {formatLockoutTime(lockoutMs)} due to failed attempts
            </Text>
          </View>
        ) : error ? (
          <View style={[styles.banner, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
            <Text style={[typography.caption, { color: colors.danger, textAlign: 'center' }]}>
              {error}
            </Text>
          </View>
        ) : (
          <View style={styles.bannerSpacer} />
        )}

        <PasscodePad
          value={pin}
          onChange={setPin}
          onComplete={handleComplete}
          errorShakeKey={shakeKey}
          disabled={busy || isLockedOut}
          showBiometric={status.biometricEnabled && !isLockedOut}
          onPressBiometric={handleBiometric}
        />

        <TouchableOpacity
          onPress={() => setShowRecoveryModal(true)}
          style={styles.forgotBtn}
          activeOpacity={0.7}
        >
          <Text style={[typography.caption, { color: colors.secondary, fontWeight: '700' }]}>
            Forgot Passcode? View Recovery Policy
          </Text>
        </TouchableOpacity>
      </View>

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
              <Text style={[typography.body, { color: colors.textSecondary, marginTop: 12, lineHeight: 21 }]}>
                {RECOVERY_POLICY_TEXT}
              </Text>
              <TouchableOpacity
                onPress={confirmVaultReset}
                style={[styles.resetBtn, { backgroundColor: colors.dangerSoft, borderColor: colors.danger, borderRadius: radii.md }]}
              >
                <Text style={[typography.subtitle, { color: colors.danger }]}>
                  Reset Vault & Delete All Encrypted Files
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

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  lockBadge: {
    width: 66,
    height: 66,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    marginTop: 14,
    marginBottom: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerSpacer: {
    height: 46,
  },
  forgotBtn: {
    marginTop: 26,
    paddingVertical: 8,
    paddingHorizontal: 16,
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
});
