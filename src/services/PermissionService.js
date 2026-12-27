import { PermissionsAndroid, Platform, Linking } from 'react-native';

export async function checkMediaPermissions() {
  if (Platform.OS !== 'android') {
    return { granted: true, partial: false, statuses: {} };
  }

  const sdk = Platform.Version;
  if (sdk >= 34) {
    const [images, videos, visual] = await Promise.all([
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO),
      PermissionsAndroid.check('android.permission.READ_MEDIA_VISUAL_USER_SELECTED'),
    ]);
    const full = images && videos;
    const partial = !full && (images || videos || visual);
    return {
      granted: full || partial,
      partial,
      statuses: { images, videos, visual },
    };
  }

  if (sdk >= 33) {
    const [images, videos] = await Promise.all([
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO),
    ]);
    const full = images && videos;
    return {
      granted: images || videos,
      partial: !full && (images || videos),
      statuses: { images, videos },
    };
  }

  const read = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE);
  return {
    granted: read,
    partial: false,
    statuses: { read },
  };
}

export async function requestMediaPermissions() {
  if (Platform.OS !== 'android') {
    return { granted: true, partial: false, deniedPermanently: false };
  }

  const sdk = Platform.Version;
  try {
    if (sdk >= 34) {
      const result = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
        PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      ]);
      const img = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES];
      const vid = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO];
      const vis = result['android.permission.READ_MEDIA_VISUAL_USER_SELECTED'];
      const full =
        img === PermissionsAndroid.RESULTS.GRANTED &&
        vid === PermissionsAndroid.RESULTS.GRANTED;
      const partial =
        !full &&
        (img === PermissionsAndroid.RESULTS.GRANTED ||
          vid === PermissionsAndroid.RESULTS.GRANTED ||
          vis === PermissionsAndroid.RESULTS.GRANTED);
      const deniedPermanently =
        img === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
        vid === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      return { granted: full || partial, partial, deniedPermanently };
    }

    if (sdk >= 33) {
      const result = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
        PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
      ]);
      const img = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES];
      const vid = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO];
      const full =
        img === PermissionsAndroid.RESULTS.GRANTED &&
        vid === PermissionsAndroid.RESULTS.GRANTED;
      const partial =
        !full &&
        (img === PermissionsAndroid.RESULTS.GRANTED ||
          vid === PermissionsAndroid.RESULTS.GRANTED);
      const deniedPermanently =
        img === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
        vid === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      return { granted: full || partial, partial, deniedPermanently };
    }

    const status = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
      {
        title: 'Media Access Permission',
        message: 'KlipTease needs access to your photos and videos for offline playback and indexing.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    return {
      granted: status === PermissionsAndroid.RESULTS.GRANTED,
      partial: false,
      deniedPermanently: status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    };
  } catch {
    return { granted: false, partial: false, deniedPermanently: false };
  }
}

export function openAppSettings() {
  return Linking.openSettings();
}
