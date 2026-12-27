import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../utils/constants';
import { safeJsonParse } from '../utils/helpers';

export const SettingsService = {
  async loadSettings() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.SETTINGS);
      const parsed = safeJsonParse(raw, {});
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  },

  async saveSettings(settings) {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      return true;
    } catch {
      return false;
    }
  },

  async loadPlaybackPositions() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.PLAYBACK_POSITIONS);
      return safeJsonParse(raw, {});
    } catch {
      return {};
    }
  },

  async savePlaybackPosition(mediaId, positionSec, durationSec) {
    if (!mediaId) return;
    try {
      const all = await SettingsService.loadPlaybackPositions();
      if (durationSec > 0 && positionSec >= durationSec - 3) {
        delete all[mediaId];
      } else if (positionSec > 1) {
        all[mediaId] = { position: positionSec, duration: durationSec || 0, updatedAt: Date.now() };
      }
      await AsyncStorage.setItem(STORAGE_KEYS.PLAYBACK_POSITIONS, JSON.stringify(all));
    } catch {
      // Non-critical preference write failure
    }
  },

  async loadRecentVideos() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.RECENT_VIDEOS);
      return safeJsonParse(raw, []);
    } catch {
      return [];
    }
  },

  async recordRecentVideo(item) {
    if (!item || !item.id || item.isVaultItem) return;
    try {
      const current = await SettingsService.loadRecentVideos();
      const entry = {
        id: item.id,
        uri: item.uri,
        fileName: item.fileName,
        size: item.size || 0,
        duration: item.duration || 0,
        width: item.width || 0,
        height: item.height || 0,
        is4K: Boolean(item.is4K),
        mimeType: item.mimeType || 'video/mp4',
        mediaType: 'video',
        playedAt: Date.now(),
      };
      const next = [entry, ...current.filter((x) => x.id !== item.id)].slice(0, 20);
      await AsyncStorage.setItem(STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(next));
      return next;
    } catch {
      return [];
    }
  },

  async loadRecentImages() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.RECENT_IMAGES);
      return safeJsonParse(raw, []);
    } catch {
      return [];
    }
  },

  async recordRecentImage(item) {
    if (!item || !item.id || item.isVaultItem) return;
    try {
      const current = await SettingsService.loadRecentImages();
      const entry = {
        id: item.id,
        uri: item.uri,
        fileName: item.fileName,
        size: item.size || 0,
        width: item.width || 0,
        height: item.height || 0,
        is4K: Boolean(item.is4K),
        mimeType: item.mimeType || 'image/jpeg',
        mediaType: 'image',
        viewedAt: Date.now(),
      };
      const next = [entry, ...current.filter((x) => x.id !== item.id)].slice(0, 24);
      await AsyncStorage.setItem(STORAGE_KEYS.RECENT_IMAGES, JSON.stringify(next));
      return next;
    } catch {
      return [];
    }
  },

  async loadFavorites() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.FAVORITE_IMAGES);
      return safeJsonParse(raw, []);
    } catch {
      return [];
    }
  },

  async toggleFavorite(imageId) {
    try {
      const current = await SettingsService.loadFavorites();
      const exists = current.includes(imageId);
      const next = exists ? current.filter((id) => id !== imageId) : [imageId, ...current];
      await AsyncStorage.setItem(STORAGE_KEYS.FAVORITE_IMAGES, JSON.stringify(next));
      return next;
    } catch {
      return [];
    }
  },
};

export default SettingsService;
