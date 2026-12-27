export const APP_INFO = {
  name: 'KlipTease',
  developer: 'Kavinesh',
  version: '1.0.0',
  buildNumber: '1',
  encryptionSpec: 'AES-256-GCM (Chunked 1 MB Streaming)',
  kdfSpec: 'PBKDF2-HMAC-SHA256 (210,000 iterations)',
  keystoreSpec: 'Android Keystore / iOS Keychain (Layered Wrapping)',
};

export const PRIVACY_POLICY_TEXT =
  'KlipTease — Privacy Policy\n' +
  'Developed by Kavinesh\n\n' +
  '1. Zero Cloud Storage & Offline-First\n' +
  'KlipTease operates completely offline. Your photos, videos, thumbnails, favorites, playback positions, passcodes, and encryption keys are NEVER uploaded to any cloud server or online database by this app.\n\n' +
  '2. No Data Collection or Tracking\n' +
  'We do not collect, store, sell, or transmit any personal information. There are no mandatory user accounts, no advertisements, no analytics SDKs, and no background telemetry.\n\n' +
  '3. On-Device Hardware-Backed Encryption\n' +
  'Files placed inside the Secure Vault are encrypted locally using chunked AES-256-GCM authenticated encryption. Your 4-digit passcode is never stored in plain text or AsyncStorage—it is stretched using PBKDF2-HMAC-SHA256 (210,000 iterations) and layered with Android Keystore / iOS Keychain hardware-protected keys. Decrypted temporary viewing files are automatically wiped when closed or when the app moves to the background.\n\n' +
  '4. Device Permissions\n' +
  'Media storage permissions are used solely to scan, display, and play your local images and videos on your device. Biometric permission is used only if you enable biometric unlock for the Secure Vault.\n\n' +
  '5. Optional User-Controlled Backup\n' +
  'Optional encrypted backup is disabled by default. Nothing ever leaves your device unless you explicitly accept consent and enter your own HTTPS server endpoint—and even then, only AES-256-GCM encrypted ciphertext blobs are transmitted.\n\n' +
  '6. Your Control\n' +
  'All app preferences and vault contents remain strictly on your device and can be cleared or permanently reset at any time from Settings.\n\n' +
  '© KlipTease · Developed by Kavinesh';

// Only non-sensitive preferences & gallery UI state live in AsyncStorage.
// Passcodes, encryption keys, salts, and vault file metadata are NEVER stored here.
export const STORAGE_KEYS = {
  SETTINGS: '@kliptease/settings_v1',
  PLAYBACK_POSITIONS: '@kliptease/playback_positions_v1',
  RECENT_VIDEOS: '@kliptease/recent_videos_v1',
  RECENT_IMAGES: '@kliptease/recent_images_v1',
  FAVORITE_IMAGES: '@kliptease/favorite_images_v1',
  CLOUD_QUEUE: '@kliptease/cloud_backup_queue_v1',
  CLOUD_HISTORY: '@kliptease/cloud_backup_history_v1',
};

export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export const AUTO_LOCK_OPTIONS = [
  { label: 'Immediately on background', value: 0 },
  { label: 'After 30 seconds', value: 30 },
  { label: 'After 1 minute', value: 60 },
  { label: 'After 5 minutes', value: 300 },
  { label: 'After 15 minutes', value: 900 },
];

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ja', label: '日本語' },
];

export const SUBTITLE_SIZES = [
  { label: 'Small', value: 14 },
  { label: 'Medium', value: 18 },
  { label: 'Large', value: 22 },
];

export const DEFAULT_SETTINGS = {
  themeMode: 'dark',
  accentColor: 'crimson',
  viewMode: 'grid',
  defaultPlaybackSpeed: 1.0,
  autoRotate: true,
  rememberPlaybackPosition: true,
  subtitlesEnabled: false,
  subtitleSize: 18,
  subtitleColor: '#FFFFFF',
  encryptionEnabled: false,
  autoLockTimeoutSeconds: 0,
  language: 'en',
  cloudBackupEnabled: false,
  cloudEndpoint: '',
  cloudConsentAccepted: false,
  cloudWifiOnly: true,
};

export const SUPPORTED_VIDEO_EXTENSIONS = [
  'mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', '3gp', 'flv', 'wmv', 'ts',
];

export const SUPPORTED_IMAGE_EXTENSIONS = [
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif',
];

export const RECOVERY_POLICY_TEXT =
  'KlipTease uses a zero-knowledge hardware-backed encryption model. ' +
  'Your 4-digit passcode is NEVER stored anywhere on this device or on any server—it is ' +
  'used strictly with PBKDF2-HMAC-SHA256 and Android Keystore to unwrap your random 256-bit vault key.\n\n' +
  'Because there is no backdoor, master password, or cloud escrow, a forgotten passcode cannot ' +
  'be recovered. If you lose your passcode, your only recovery option is to permanently reset ' +
  'the Secure Vault, which destroys the encryption keys and deletes all encrypted vault files.';
