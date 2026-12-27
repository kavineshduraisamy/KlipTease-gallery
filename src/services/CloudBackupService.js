import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../utils/constants';
import { safeJsonParse } from '../utils/helpers';
import EncryptionService from './EncryptionService';
import MediaService from './MediaService';

/**
 * Optional Encrypted Cloud Backup Architecture.
 * - Disabled by default; requires explicit user consent & HTTPS endpoint.
 * - Zero mandatory dependency: all core player/vault features run 100% offline.
 * - Only uploads AES-256-GCM encrypted .ktv ciphertext blobs & minimal opaque metadata.
 * - Never uploads unencrypted media or passcodes/keys.
 */
export const CloudBackupService = {
  async loadQueue() {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CLOUD_QUEUE);
    return safeJsonParse(raw, []);
  },

  async saveQueue(queue) {
    await AsyncStorage.setItem(STORAGE_KEYS.CLOUD_QUEUE, JSON.stringify(queue));
  },

  async loadStatus() {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CLOUD_HISTORY);
    return safeJsonParse(raw, {
      lastSyncAt: null,
      uploadedCount: 0,
      failedCount: 0,
      lastError: null,
    });
  },

  async saveStatus(status) {
    await AsyncStorage.setItem(STORAGE_KEYS.CLOUD_HISTORY, JSON.stringify(status));
  },

  async checkConnectivity() {
    return MediaService.isOnline();
  },

  async queueFailedItem(item, errorMessage) {
    const queue = await CloudBackupService.loadQueue();
    const filtered = queue.filter((q) => q.id !== item.id);
    filtered.push({
      id: item.id,
      fileName: item.fileName,
      encryptedSize: item.encryptedSize || 0,
      attempts: ((queue.find((q) => q.id === item.id)?.attempts) || 0) + 1,
      lastError: errorMessage,
      queuedAt: Date.now(),
    });
    await CloudBackupService.saveQueue(filtered);
    return filtered;
  },

  async backupEncryptedVault({ endpoint, consentAccepted, onProgress }) {
    if (!consentAccepted) {
      throw new Error('Explicit user consent is required before enabling cloud backup.');
    }
    const cleanEndpoint = (endpoint || '').trim().replace(/\/+$/, '');
    if (!cleanEndpoint || !cleanEndpoint.startsWith('https://')) {
      throw new Error('Configure a valid HTTPS backup endpoint to upload encrypted blobs.');
    }

    const online = await CloudBackupService.checkConnectivity();
    if (!online) {
      throw new Error('Device is offline. Encrypted backup will retry when connected.');
    }

    const items = await EncryptionService.listVaultItems();
    const pending = items.filter((item) => !item.backedUp);
    let uploaded = 0;
    let failed = 0;

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      if (typeof onProgress === 'function') {
        onProgress({
          current: i + 1,
          total: pending.length,
          status: `Uploading encrypted blob ${i + 1} of ${pending.length}`,
        });
      }

      try {
        // Strictly ciphertext (.ktv) — NEVER plaintext!
        const ciphertextBase64 = await EncryptionService.getEncryptedBlobBase64(item.id);
        const payload = {
          fileId: item.id,
          algorithm: 'AES-256-GCM',
          encryptedSize: item.encryptedSize || 0,
          mediaType: item.mediaType,
          uploadedAt: Date.now(),
          ciphertextBase64,
        };

        const response = await fetch(`${cleanEndpoint}/vault/blobs/${item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error(`Upload rejected (HTTP ${response.status})`);
        }
        await EncryptionService.markItemBackedUp(item.id, true);
        uploaded += 1;
      } catch (err) {
        failed += 1;
        await CloudBackupService.queueFailedItem(item, err.message || 'Upload failed');
      }
    }

    const status = {
      lastSyncAt: Date.now(),
      uploadedCount: uploaded,
      failedCount: failed,
      lastError: failed > 0 ? `${failed} encrypted item(s) queued for retry.` : null,
    };
    await CloudBackupService.saveStatus(status);
    return status;
  },

  async retryFailedUploads({ endpoint, consentAccepted, onProgress }) {
    const queue = await CloudBackupService.loadQueue();
    if (!queue.length) {
      return { uploadedCount: 0, failedCount: 0, lastError: null };
    }
    const status = await CloudBackupService.backupEncryptedVault({
      endpoint,
      consentAccepted,
      onProgress,
    });
    if (status.failedCount === 0) {
      await CloudBackupService.saveQueue([]);
    }
    return status;
  },

  async restoreEncryptedMetadata({ endpoint, consentAccepted }) {
    if (!consentAccepted) {
      throw new Error('Explicit user consent is required to restore from cloud.');
    }
    const cleanEndpoint = (endpoint || '').trim().replace(/\/+$/, '');
    if (!cleanEndpoint || !cleanEndpoint.startsWith('https://')) {
      throw new Error('Configure a valid HTTPS backup endpoint.');
    }
    const online = await CloudBackupService.checkConnectivity();
    if (!online) {
      throw new Error('Device is offline. Connect to restore encrypted backups.');
    }

    const response = await fetch(`${cleanEndpoint}/vault/manifest`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Restore manifest unavailable (HTTP ${response.status}).`);
    }
    return response.json();
  },
};

export default CloudBackupService;
