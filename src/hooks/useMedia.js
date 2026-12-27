import { useCallback, useEffect, useMemo, useState } from 'react';
import MediaService from '../services/MediaService';
import SettingsService from '../services/SettingsService';
import { checkMediaPermissions, requestMediaPermissions } from '../services/PermissionService';

export function useMedia() {
  const [videos, setVideos] = useState([]);
  const [images, setImages] = useState([]);
  const [recentVideos, setRecentVideos] = useState([]);
  const [recentImages, setRecentImages] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [codecCaps, setCodecCaps] = useState(null);
  const [permissionState, setPermissionState] = useState({ granted: false, partial: false, checked: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadLocalState = useCallback(async () => {
    const [rv, ri, favs] = await Promise.all([
      SettingsService.loadRecentVideos(),
      SettingsService.loadRecentImages(),
      SettingsService.loadFavorites(),
    ]);
    setRecentVideos(rv);
    setRecentImages(ri);
    setFavorites(favs);
  }, []);

  const scanMedia = useCallback(async ({ isRefresh = false, requestIfMissing = false } = {}) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      let perm = await checkMediaPermissions();
      if (!perm.granted && requestIfMissing) {
        perm = await requestMediaPermissions();
      }
      setPermissionState({ granted: perm.granted, partial: perm.partial, checked: true });

      if (perm.granted) {
        const result = await MediaService.scanDeviceMedia();
        setVideos(Array.isArray(result?.videos) ? result.videos : []);
        setImages(Array.isArray(result?.images) ? result.images : []);
      } else {
        setVideos([]);
        setImages([]);
      }
      await loadLocalState();
    } catch (err) {
      setError(err.message || 'Unable to scan device media.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadLocalState]);

  useEffect(() => {
    scanMedia({ requestIfMissing: false });
    MediaService.getVideoCodecCapabilities()
      .then(setCodecCaps)
      .catch(() => {});
  }, [scanMedia]);

  const requestPermissionAndScan = useCallback(async () => {
    const perm = await requestMediaPermissions();
    setPermissionState({ granted: perm.granted, partial: perm.partial, checked: true });
    if (perm.granted) {
      await scanMedia({ isRefresh: false, requestIfMissing: false });
    }
    return perm;
  }, [scanMedia]);

  const markVideoPlayed = useCallback(async (item) => {
    const next = await SettingsService.recordRecentVideo(item);
    if (Array.isArray(next)) {
      setRecentVideos(next);
    }
  }, []);

  const markImageViewed = useCallback(async (item) => {
    const next = await SettingsService.recordRecentImage(item);
    if (Array.isArray(next)) {
      setRecentImages(next);
    }
  }, []);

  const toggleFavorite = useCallback(async (imageId) => {
    const next = await SettingsService.toggleFavorite(imageId);
    setFavorites(next);
    return next;
  }, []);

  const removeMediaLocally = useCallback((mediaId) => {
    setVideos((prev) => prev.filter((item) => item.id !== mediaId));
    setImages((prev) => prev.filter((item) => item.id !== mediaId));
    setRecentVideos((prev) => prev.filter((item) => item.id !== mediaId));
    setRecentImages((prev) => prev.filter((item) => item.id !== mediaId));
    setFavorites((prev) => prev.filter((id) => id !== mediaId));
  }, []);

  const recentlyAdded = useMemo(() => {
    return [...videos, ...images]
      .sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0))
      .slice(0, 20);
  }, [videos, images]);

  return {
    videos,
    images,
    recentVideos,
    recentImages,
    recentlyAdded,
    favorites,
    codecCaps,
    permissionState,
    loading,
    refreshing,
    error,
    refresh: () => scanMedia({ isRefresh: true }),
    requestPermissionAndScan,
    markVideoPlayed,
    markImageViewed,
    toggleFavorite,
    removeMediaLocally,
  };
}

export default useMedia;
