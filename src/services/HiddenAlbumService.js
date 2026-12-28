import { NativeModules } from 'react-native';

const { MediaGalleryModule } = NativeModules;

export const HiddenAlbumService = {
  isAvailable() {
    return Boolean(MediaGalleryModule?.hideMediaFile);
  },

  async hideMediaFile(mediaItem, { removeOriginal = true } = {}) {
    if (!MediaGalleryModule?.hideMediaFile) {
      throw new Error('Hidden Album native module is unavailable.');
    }
    return MediaGalleryModule.hideMediaFile(
      mediaItem.uri,
      mediaItem.fileName || '',
      mediaItem.mediaType || (mediaItem.mimeType?.startsWith('video/') ? 'video' : 'image'),
      mediaItem.mimeType || '',
      mediaItem.duration || 0,
      mediaItem.width || 0,
      mediaItem.height || 0,
      Boolean(removeOriginal),
    );
  },

  async listHiddenMedia() {
    if (!MediaGalleryModule?.listHiddenMedia) {
      return { items: [], images: [], videos: [] };
    }
    return MediaGalleryModule.listHiddenMedia();
  },

  async unhideMediaFile(id) {
    if (!MediaGalleryModule?.unhideMediaFile) {
      throw new Error('Hidden Album native module is unavailable.');
    }
    return MediaGalleryModule.unhideMediaFile(id);
  },

  async deleteHiddenMedia(id) {
    if (!MediaGalleryModule?.deleteHiddenMedia) {
      throw new Error('Hidden Album native module is unavailable.');
    }
    return MediaGalleryModule.deleteHiddenMedia(id);
  },
};

export default HiddenAlbumService;
