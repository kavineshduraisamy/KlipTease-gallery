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

  async removeRecentMedia(target) {
    if (!target) return null;
    const targetId = typeof target === 'string' ? target : target.id || null;
    const targetUri = typeof target === 'object' ? target.uri || null : null;
    const targetName = typeof target === 'object' ? target.fileName || null : null;
    const targetSize = typeof target === 'object' ? Number(target.size) || 0 : 0;

    const matches = (entry) => {
      if (!entry) return false;
      if (targetId && entry.id === targetId) return true;
      if (targetUri && entry.uri === targetUri) return true;
      if (
        targetName &&
        targetSize > 0 &&
        entry.fileName === targetName &&
        (Number(entry.size) || 0) === targetSize
      ) {
        return true;
      }
      return false;
    };

    try {
      const [rv, ri, favs, positions] = await Promise.all([
        SettingsService.loadRecentVideos(),
        SettingsService.loadRecentImages(),
        SettingsService.loadFavorites(),
        SettingsService.loadPlaybackPositions(),
      ]);

      const removedVideoIds = new Set();
      const nextRv = rv.filter((entry) => {
        const hit = matches(entry);
        if (hit && entry.id) removedVideoIds.add(entry.id);
        return !hit;
      });
      if (targetId) removedVideoIds.add(targetId);

      const removedImageIds = new Set();
      const nextRi = ri.filter((entry) => {
        const hit = matches(entry);
        if (hit && entry.id) removedImageIds.add(entry.id);
        return !hit;
      });
      if (targetId) removedImageIds.add(targetId);

      const nextFavs = favs.filter((id) => !removedImageIds.has(id));

      const nextPositions = { ...positions };
      let positionsChanged = false;
      removedVideoIds.forEach((id) => {
        if (Object.prototype.hasOwnProperty.call(nextPositions, id)) {
          delete nextPositions[id];
          positionsChanged = true;
        }
      });

      const writes = [];
      if (nextRv.length !== rv.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(nextRv)));
      }
      if (nextRi.length !== ri.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.RECENT_IMAGES, JSON.stringify(nextRi)));
      }
      if (nextFavs.length !== favs.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.FAVORITE_IMAGES, JSON.stringify(nextFavs)));
      }
      if (positionsChanged) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.PLAYBACK_POSITIONS, JSON.stringify(nextPositions)));
      }
      await Promise.all(writes);
      return { recentVideos: nextRv, recentImages: nextRi, favorites: nextFavs };
    } catch {
      return null;
    }
  },

  async pruneRecentsAgainstMedia(scannedVideos = [], scannedImages = []) {
    try {
      const [rv, ri, favs, positions] = await Promise.all([
        SettingsService.loadRecentVideos(),
        SettingsService.loadRecentImages(),
        SettingsService.loadFavorites(),
        SettingsService.loadPlaybackPositions(),
      ]);

      const buildMatchers = (items) => {
        const ids = new Set();
        const uris = new Set();
        const nameSizes = new Set();
        items.forEach((item) => {
          if (item?.id) ids.add(item.id);
          if (item?.uri) uris.add(item.uri);
          const sz = Number(item?.size) || 0;
          if (item?.fileName && sz > 0) nameSizes.add(`${item.fileName}::${sz}`);
        });
        return { ids, uris, nameSizes };
      };

      const vMatch = buildMatchers(scannedVideos);
      const iMatch = buildMatchers(scannedImages);

      const existsIn = (entry, m) => {
        if (!entry) return false;
        if (entry.id && m.ids.has(entry.id)) return true;
        if (entry.uri && m.uris.has(entry.uri)) return true;
        const sz = Number(entry.size) || 0;
        if (entry.fileName && sz > 0 && m.nameSizes.has(`${entry.fileName}::${sz}`)) return true;
        return false;
      };

      const nextRv = rv.filter((entry) => existsIn(entry, vMatch));
      const nextRi = ri.filter((entry) => existsIn(entry, iMatch));
      const nextFavs = favs.filter((id) => iMatch.ids.has(id));

      const nextPositions = { ...positions };
      let positionsChanged = false;
      Object.keys(nextPositions).forEach((id) => {
        if (!vMatch.ids.has(id)) {
          delete nextPositions[id];
          positionsChanged = true;
        }
      });

      const writes = [];
      if (nextRv.length !== rv.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(nextRv)));
      }
      if (nextRi.length !== ri.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.RECENT_IMAGES, JSON.stringify(nextRi)));
      }
      if (nextFavs.length !== favs.length) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.FAVORITE_IMAGES, JSON.stringify(nextFavs)));
      }
      if (positionsChanged) {
        writes.push(AsyncStorage.setItem(STORAGE_KEYS.PLAYBACK_POSITIONS, JSON.stringify(nextPositions)));
      }
      await Promise.all(writes);
      return { recentVideos: nextRv, recentImages: nextRi, favorites: nextFavs };
    } catch {
      return null;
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
