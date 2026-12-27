import { NativeModules, NativeEventEmitter } from 'react-native';
import SecureStorageService from './SecureStorageService';
import { getFileExtension } from '../utils/helpers';

const { VaultCryptoModule } = NativeModules;
const emitter = VaultCryptoModule ? new NativeEventEmitter(VaultCryptoModule) : null;

export const EncryptionService = {
  subscribeProgress(callback) {
    if (!emitter || typeof callback !== 'function') {
      return () => {};
    }
    const sub = emitter.addListener('VaultCryptoProgress', callback);
    return () => sub.remove();
  },

  async encryptAndAddToVault(mediaItem, { removeOriginal = false } = {}) {
    if (!VaultCryptoModule) {
      throw new Error('Hardware encryption module is unavailable.');
    }
    const ext = getFileExtension(mediaItem.fileName, mediaItem.mimeType);
    const result = await VaultCryptoModule.encryptFileToVault(
      mediaItem.uri,
      ext,
      Boolean(removeOriginal),
    );

    const existing = await SecureStorageService.loadEncryptedMetadata();
    const vaultEntry = {
      id: result.fileId,
      fileName: mediaItem.fileName || `vault_${result.fileId.slice(0, 6)}.${ext}`,
      mediaType: mediaItem.mediaType || (mediaItem.mimeType?.startsWith('video/') ? 'video' : 'image'),
      mimeType: mediaItem.mimeType || 'application/octet-stream',
      extension: ext,
      originalSize: result.originalSize || mediaItem.size || 0,
      encryptedSize: result.encryptedSize || 0,
      duration: mediaItem.duration || 0,
      width: mediaItem.width || 0,
      height: mediaItem.height || 0,
      is4K: Boolean(mediaItem.is4K),
      addedAt: Date.now(),
      backedUp: false,
      algorithm: 'AES-256-GCM',
      originalDeleted: Boolean(result.originalDeleted),
    };

    const next = [vaultEntry, ...existing.filter((item) => item.id !== vaultEntry.id)];
    await SecureStorageService.saveEncryptedMetadata(next);
    return vaultEntry;
  },

  async decryptForViewing(vaultItem) {
    if (!VaultCryptoModule) {
      throw new Error('Hardware decryption module is unavailable.');
    }
    return VaultCryptoModule.decryptFileFromVault(vaultItem.id, vaultItem.extension || 'bin');
  },

  async cleanupDecryptedFiles() {
    if (!VaultCryptoModule) return true;
    return VaultCryptoModule.cleanupDecryptedFiles();
  },

  async deleteDecryptedFile(filePath) {
    if (!VaultCryptoModule || !filePath) return true;
    return VaultCryptoModule.deleteDecryptedFile(filePath);
  },

  async exportFromVault(vaultItem) {
    if (!VaultCryptoModule) {
      throw new Error('Hardware decryption module is unavailable.');
    }
    return VaultCryptoModule.exportDecryptedFile(vaultItem.id, vaultItem.fileName);
  },

  async removeFromVault(fileId) {
    if (!VaultCryptoModule) {
      throw new Error('Hardware encryption module is unavailable.');
    }
    await VaultCryptoModule.deleteVaultFile(fileId);
    const existing = await SecureStorageService.loadEncryptedMetadata();
    const next = existing.filter((item) => item.id !== fileId);
    await SecureStorageService.saveEncryptedMetadata(next);
    return next;
  },

  async getEncryptedBlobBase64(fileId) {
    if (!VaultCryptoModule) {
      throw new Error('Hardware encryption module is unavailable.');
    }
    return VaultCryptoModule.getEncryptedFileBase64(fileId);
  },

  async listVaultItems() {
    return SecureStorageService.loadEncryptedMetadata();
  },

  async markItemBackedUp(fileId, backedUp = true) {
    const existing = await SecureStorageService.loadEncryptedMetadata();
    const next = existing.map((item) =>
      item.id === fileId
        ? { ...item, backedUp, backedUpAt: backedUp ? Date.now() : null }
        : item,
    );
    await SecureStorageService.saveEncryptedMetadata(next);
    return next;
  },
};

export default EncryptionService;
