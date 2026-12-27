import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { usePasscode } from '../hooks/usePasscode';
import { useDialog } from '../components/CustomDialog';
import PasscodePad from '../components/PasscodePad';
import Icon from '../components/Icon';
import LoadingIndicator from '../components/LoadingIndicator';

export default function PasscodeSetupScreen({ route, navigation }) {
  const { mode = 'setup', returnTo } = route.params || {};
  const isChangeMode = mode === 'change';

  const { colors, typography, radii } = useTheme();
  const { showDialog } = useDialog();
  const { setupPasscode, changePasscode } = usePasscode();

  // Steps: 'current' (only change mode) -> 'new' -> 'confirm'
  const [step, setStep] = useState(isChangeMode ? 'current' : 'new');
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [busy, setBusy] = useState(false);

  const triggerError = (msg) => {
    setError(msg);
    setPin('');
    setShakeKey((k) => k + 1);
  };

  const handleComplete = async (entered) => {
    setError('');
    if (step === 'current') {
      setCurrentPin(entered);
      setPin('');
      setStep('new');
      return;
    }

    if (step === 'new') {
      setNewPin(entered);
      setPin('');
      setStep('confirm');
      return;
    }

    // Confirm step
    if (entered !== newPin) {
      triggerError('Passcodes do not match. Please try again.');
      setNewPin('');
      setStep('new');
      return;
    }

    setBusy(true);
    try {
      if (isChangeMode) {
        await changePasscode(currentPin, entered);
        showDialog(
          'Passcode Updated',
          'Your vault key has been re-wrapped with the new passcode and a fresh random salt.',
          [{ text: 'Done', onPress: () => navigation.goBack() }],
        );
      } else {
        await setupPasscode(entered);
        if (returnTo) {
          navigation.replace(returnTo);
        } else {
          navigation.goBack();
        }
      }
    } catch (err) {
      if (isChangeMode && err.code === 'WRONG_PASSCODE') {
        setCurrentPin('');
        setNewPin('');
        setStep('current');
        triggerError('Current passcode was incorrect. Try again.');
      } else {
        triggerError(err.message || 'Unable to save passcode.');
        setNewPin('');
        setStep(isChangeMode ? 'current' : 'new');
      }
    } finally {
      setBusy(false);
    }
  };

  const title =
    step === 'current'
      ? 'Enter Current Passcode'
      : step === 'new'
      ? isChangeMode
        ? 'Create New Passcode'
        : 'Create Vault Passcode'
      : 'Confirm Passcode';

  const subtitle =
    step === 'current'
      ? 'Verify your existing 4-digit passcode before changing it.'
      : step === 'new'
      ? 'Protected with PBKDF2-HMAC-SHA256 & Android Keystore.'
      : 'Re-enter your 4-digit passcode to confirm.';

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
        <View style={[styles.shieldBadge, { backgroundColor: colors.primarySoft, borderTopColor: colors.primary }]}>
          <Icon name="shield" size={34} color={colors.primary} />
        </View>

        <Text style={[typography.title, { color: colors.text, marginTop: 18, textAlign: 'center' }]}>
          {title}
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginTop: 8, textAlign: 'center', maxWidth: 300 }]}>
          {subtitle}
        </Text>

        {error ? (
          <View style={[styles.errorPill, { backgroundColor: colors.dangerSoft, borderRadius: radii.md }]}>
            <Text style={[typography.caption, { color: colors.danger, textAlign: 'center' }]}>
              {error}
            </Text>
          </View>
        ) : (
          <View style={styles.errorSpacer} />
        )}

        {busy ? (
          <LoadingIndicator compact message="Deriving hardware-backed vault key..." />
        ) : (
          <PasscodePad
            value={pin}
            onChange={setPin}
            onComplete={handleComplete}
            errorShakeKey={shakeKey}
            disabled={busy}
          />
        )}

        <View style={[styles.securityNote, { backgroundColor: colors.card, borderColor: colors.borderSubtle, borderRadius: radii.lg }]}>
          <Icon name="lock" size={16} color={colors.secondary} />
          <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
            Your 4-digit passcode is never stored in plain text or AsyncStorage. It protects a random 256-bit key inside hardware-backed storage.
          </Text>
        </View>
      </View>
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
  shieldBadge: {
    width: 66,
    height: 66,
    borderRadius: 6,
    borderTopWidth: 3,
    borderTopColor: '#E50914',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorPill: {
    marginTop: 14,
    marginBottom: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  errorSpacer: {
    height: 44,
  },
  securityNote: {
    marginTop: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    maxWidth: 320,
  },
});
