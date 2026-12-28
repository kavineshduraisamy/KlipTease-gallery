import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import SecureStorageService from '../services/SecureStorageService';
import EncryptionService from '../services/EncryptionService';
import { useSettings } from './useSettings';

const VaultContext = createContext({
  status: {
    isSetup: false,
    isUnlocked: false,
    failedAttempts: 0,
    lockoutRemainingMs: 0,
    biometricSupported: false,
    biometricEnabled: false,
    encryptionAlgorithm: 'AES-256-GCM',
    kdfAlgorithm: 'PBKDF2-HMAC-SHA256',
    kdfIterations: 210000,
    hardwareKeystore: true,
  },
  vaultItems: [],
  refreshStatus: async () => {},
  setupPasscode: async () => {},
  unlockWithPasscode: async () => {},
  unlockWithBiometric: async () => {},
  changePasscode: async () => {},
  setBiometricEnabled: async () => {},
  lockVault: async () => {},
  resetVault: async () => {},
  refreshVaultItems: async () => {},
  runWithExternalDialog: async (fn) => fn(),
});

export function VaultProvider({ children }) {
  const { settings, updateSetting } = useSettings();
  const [status, setStatus] = useState({
    isSetup: false,
    isUnlocked: false,
    failedAttempts: 0,
    lockoutRemainingMs: 0,
    biometricSupported: false,
    biometricEnabled: false,
    encryptionAlgorithm: 'AES-256-GCM',
    kdfAlgorithm: 'PBKDF2-HMAC-SHA256',
    kdfIterations: 210000,
    hardwareKeystore: true,
  });
  const [vaultItems, setVaultItems] = useState([]);
  const backgroundAtRef = useRef(null);
  const externalDialogCountRef = useRef(0);
  const externalCooldownUntilRef = useRef(0);

  const runWithExternalDialog = useCallback(async (fn) => {
    externalDialogCountRef.current += 1;
    try {
      return await fn();
    } finally {
      externalDialogCountRef.current = Math.max(0, externalDialogCountRef.current - 1);
      // Small grace period so returning from Android picker/delete dialog does not trigger auto-lock
      externalCooldownUntilRef.current = Date.now() + 1200;
      backgroundAtRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await SecureStorageService.getVaultStatus();
      setStatus(next);
      return next;
    } catch {
      return null;
    }
  }, []);

  const refreshVaultItems = useCallback(async () => {
    try {
      const items = await EncryptionService.listVaultItems();
      setVaultItems(items);
      return items;
    } catch {
      setVaultItems([]);
      return [];
    }
  }, []);

  const lockVault = useCallback(async () => {
    await SecureStorageService.lockVault();
    setVaultItems([]);
    await refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Automatic background locking & temporary decrypted file cleanup
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const inExternalDialog =
        externalDialogCountRef.current > 0 || Date.now() < externalCooldownUntilRef.current;

      if (nextState === 'background' || nextState === 'inactive') {
        if (inExternalDialog) {
          // Do NOT lock the vault while the user is picking a file or confirming deletion
          return;
        }
        backgroundAtRef.current = Date.now();
        // Always wipe decrypted temporary files when app genuinely leaves foreground
        EncryptionService.cleanupDecryptedFiles().catch(() => {});
        if (nextState === 'background' && settings.autoLockTimeoutSeconds === 0 && status.isUnlocked) {
          lockVault();
        }
      } else if (nextState === 'active') {
        if (
          !inExternalDialog &&
          status.isUnlocked &&
          backgroundAtRef.current &&
          settings.autoLockTimeoutSeconds > 0
        ) {
          const elapsedSec = (Date.now() - backgroundAtRef.current) / 1000;
          if (elapsedSec >= settings.autoLockTimeoutSeconds) {
            lockVault();
          }
        }
        backgroundAtRef.current = null;
        refreshStatus();
      }
    });
    return () => subscription.remove();
  }, [settings.autoLockTimeoutSeconds, status.isUnlocked, lockVault, refreshStatus]);

  const setupPasscode = useCallback(
    async (passcode) => {
      const res = await SecureStorageService.setupPasscode(passcode);
      await updateSetting('encryptionEnabled', true);
      await refreshStatus();
      await refreshVaultItems();
      return res;
    },
    [updateSetting, refreshStatus, refreshVaultItems],
  );

  const unlockWithPasscode = useCallback(
    async (passcode) => {
      const res = await SecureStorageService.unlockWithPasscode(passcode);
      await refreshStatus();
      if (res?.unlocked) {
        await refreshVaultItems();
      }
      return res;
    },
    [refreshStatus, refreshVaultItems],
  );

  const unlockWithBiometric = useCallback(async () => {
    const ok = await SecureStorageService.unlockWithBiometric();
    await refreshStatus();
    if (ok) {
      await refreshVaultItems();
    }
    return ok;
  }, [refreshStatus, refreshVaultItems]);

  const changePasscode = useCallback(
    async (currentPasscode, newPasscode) => {
      const res = await SecureStorageService.changePasscode(currentPasscode, newPasscode);
      await refreshStatus();
      return res;
    },
    [refreshStatus],
  );

  const setBiometricEnabled = useCallback(
    async (enabled) => {
      const ok = await SecureStorageService.setBiometricEnabled(enabled);
      await refreshStatus();
      return ok;
    },
    [refreshStatus],
  );

  const resetVault = useCallback(async () => {
    await SecureStorageService.resetVault();
    setVaultItems([]);
    await updateSetting('encryptionEnabled', false);
    await refreshStatus();
  }, [updateSetting, refreshStatus]);

  return (
    <VaultContext.Provider
      value={{
        status,
        vaultItems,
        refreshStatus,
        setupPasscode,
        unlockWithPasscode,
        unlockWithBiometric,
        changePasscode,
        setBiometricEnabled,
        lockVault,
        resetVault,
        refreshVaultItems,
        runWithExternalDialog,
      }}
    >
      {children}
    </VaultContext.Provider>
  );
}

export function usePasscode() {
  return useContext(VaultContext);
}

export default usePasscode;
