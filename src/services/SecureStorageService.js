import { NativeModules, Platform } from 'react-native';

const { VaultCryptoModule } = NativeModules;

function assertNativeModule() {
  if (!VaultCryptoModule) {
    throw new Error(
      Platform.OS === 'android'
        ? 'Native VaultCryptoModule is not linked. Rebuild the Android app.'
        : 'Hardware Keychain vault module is not linked on this platform.',
    );
  }
}

export const SecureStorageService = {
  isAvailable() {
    return Boolean(VaultCryptoModule);
  },

  async getVaultStatus() {
    if (!VaultCryptoModule) {
      return {
        isSetup: false,
        isUnlocked: false,
        failedAttempts: 0,
        lockoutRemainingMs: 0,
        biometricSupported: false,
        biometricEnabled: false,
        encryptionAlgorithm: 'AES-256-GCM',
        kdfAlgorithm: 'PBKDF2-HMAC-SHA256',
        kdfIterations: 210000,
        hardwareKeystore: false,
      };
    }
    return VaultCryptoModule.getVaultStatus();
  },

  async setupPasscode(passcode) {
    assertNativeModule();
    return VaultCryptoModule.setupPasscode(passcode);
  },

  async unlockWithPasscode(passcode) {
    assertNativeModule();
    return VaultCryptoModule.unlockWithPasscode(passcode);
  },

  async changePasscode(currentPasscode, newPasscode) {
    assertNativeModule();
    return VaultCryptoModule.changePasscode(currentPasscode, newPasscode);
  },

  async setBiometricEnabled(enabled) {
    assertNativeModule();
    return VaultCryptoModule.enableBiometric(enabled);
  },

  async unlockWithBiometric() {
    assertNativeModule();
    return VaultCryptoModule.unlockWithBiometric();
  },

  async lockVault() {
    if (!VaultCryptoModule) return true;
    return VaultCryptoModule.lockVault();
  },

  async resetVault() {
    assertNativeModule();
    return VaultCryptoModule.resetVault();
  },

  async saveEncryptedMetadata(items) {
    assertNativeModule();
    return VaultCryptoModule.saveEncryptedMetadata(JSON.stringify(items || []));
  },

  async loadEncryptedMetadata() {
    assertNativeModule();
    const raw = await VaultCryptoModule.loadEncryptedMetadata();
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },
};

export default SecureStorageService;
