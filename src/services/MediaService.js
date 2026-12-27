import { NativeModules } from 'react-native';

const { MediaGalleryModule } = NativeModules;

export const MediaService = {
  isAvailable() {
    return Boolean(MediaGalleryModule);
  },

  async scanDeviceMedia() {
    if (!MediaGalleryModule) {
      return { videos: [], images: [] };
    }
    return MediaGalleryModule.scanMedia();
  },

  async getThumbnail(uri, id, isVideo) {
    if (!MediaGalleryModule) return null;
    try {
      return await MediaGalleryModule.getThumbnail(uri, id, Boolean(isVideo));
    } catch {
      return null;
    }
  },

  async pickMediaFile(mimeFilter = '*/*') {
    if (!MediaGalleryModule) {
      throw new Error('Native document picker is unavailable.');
    }
    return MediaGalleryModule.pickMediaFile(mimeFilter);
  },

  async shareFile(uri, mimeType = '*/*') {
    if (!MediaGalleryModule) {
      throw new Error('Native share sheet is unavailable.');
    }
    return MediaGalleryModule.shareFile(uri, mimeType);
  },

  async deleteMediaItem(uri) {
    if (!MediaGalleryModule) {
      throw new Error('Native delete action is unavailable.');
    }
    return MediaGalleryModule.deleteMediaItem(uri);
  },

  async getStorageStats() {
    if (!MediaGalleryModule) {
      return {
        totalDeviceBytes: 0,
        freeDeviceBytes: 0,
        usedDeviceBytes: 0,
        appStorageBytes: 0,
        cacheBytes: 0,
        vaultBytes: 0,
        tempDecryptedBytes: 0,
      };
    }
    return MediaGalleryModule.getStorageStats();
  },

  async clearCache() {
    if (!MediaGalleryModule) return true;
    return MediaGalleryModule.clearCache();
  },

  async getBrightness() {
    if (!MediaGalleryModule) return 0.7;
    return MediaGalleryModule.getBrightness();
  },

  async setBrightness(value) {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.setBrightness(value);
  },

  async getVolume() {
    if (!MediaGalleryModule) return 0.5;
    return MediaGalleryModule.getVolume();
  },

  async setVolume(value) {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.setVolume(value);
  },

  async setOrientation(mode) {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.setOrientation(mode);
  },

  async enterPictureInPicture(width = 16, height = 9) {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.enterPictureInPicture(width, height);
  },

  async setSecureScreen(enabled) {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.setSecureScreen(Boolean(enabled));
  },

  async getVideoCodecCapabilities() {
    if (!MediaGalleryModule) {
      return {
        h264_4k: false,
        hevc_4k: false,
        vp9_4k: false,
        av1_4k: false,
        any4kHardware: false,
        androidSdkInt: 0,
      };
    }
    return MediaGalleryModule.getVideoCodecCapabilities();
  },

  async isOnline() {
    if (!MediaGalleryModule) return false;
    return MediaGalleryModule.isOnline();
  },
};

export default MediaService;
