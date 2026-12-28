# KlipTease

> [!IMPORTANT]
> **Copyright © 2026 Kavinesh Duraisamy (Single Developer). All Rights Reserved.**
> LinkedIn: [kavineshduraisamy](https://www.linkedin.com/in/kavineshduraisamy/)
>
> **Mandatory Attribution Notice:** Anyone who clones, forks, or uses this source code **must keep the original author name (`Kavinesh Duraisamy`), copyright notices, `LICENSE`, `NOTICE`, and LinkedIn profile link intact and unmodified.** Removing or replacing attribution, or redistributing/publishing this app without permission, is prohibited. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).

Offline-first 4K Image & Video Player with a private on-device Hidden Album, built with **React Native CLI (0.89.1)** and **JavaScript only** (no TypeScript, no Expo).

## Privacy Policy

- **No Cloud or Online Data Storage**: KlipTease works 100% offline. Photos, videos, thumbnails, playback history, favorites, passcodes, and hidden album media stay exclusively on your device.
- **Zero Tracking**: No accounts, no ads, no analytics, no cloud backup, and no telemetry.
- **Local Hidden Album**: Hidden Photos & Videos are stored in app-private `.nomedia` directories behind a 4-digit passcode and optional biometric lock.

## Features

- **Home Dashboard**: Dark cinema UI (`#101114` background, `#1B1D23` cards, `#7C5CFF` primary accent, `#00D4FF` secondary accent), recently played videos, recently viewed images, recently added media, filename search, grid/list toggle, and floating browse button.
- **4K Video Player** (`react-native-video`): Playback speed (`0.25x`–`2.0x`), forward/backward seek (`±10s` + slider), landscape/portrait fullscreen toggle, vertical swipe brightness & volume gestures, subtitle & audio track selection, Picture-in-Picture, resume playback from last position, next/previous video navigation, and honest hardware 4K codec capability reporting (`MediaCodecList`).
- **High-Resolution Image Viewer**: Pinch-to-zoom, double-tap zoom, swipe navigation, 90° rotation, fullscreen chrome toggle, file details modal, share, delete, and favorites.
- **Secure Vault & File Encryption** (`VaultCryptoModule.java`):
  - Real **chunked streaming AES-256-GCM** encryption (1 MB chunks for large 4K videos).
  - Random 256-bit File Encryption Key (FEK), random 32-byte salt, and unique 96-bit per-chunk nonces with AAD binding the full 125-byte header, chunk index, and final-chunk flag.
  - Layered key protection: 4-digit passcode → `PBKDF2WithHmacSHA256` (210,000 iterations) + non-exportable `AndroidKeyStore` AES-256-GCM master wrapping key.
  - Passcodes, keys, salts, and vault metadata are **never** stored in `AsyncStorage` or logged.
  - Vault metadata index itself is encrypted (`vault_index.kti`).
  - Persistent brute-force rate limiting with exponential backoff delays.
  - Optional hardware-bound biometric unlock (`androidx.biometric`).
  - Auto-lock on background + optional timeout, `FLAG_SECURE` screenshot blocking, and automatic secure deletion of temporary decrypted files.
  - Zero-knowledge forgot-passcode policy (explicit vault reset destroys keys & encrypted contents).
- **Settings**: Dark/Light theme, accent color presets, player defaults, Privacy & File Encryption controls, storage analytics & cache cleanup, language/permissions/codec diagnostics, and optional encrypted cloud backup (disabled by default, requires explicit user consent & HTTPS endpoint, uploads `.ktv` ciphertext blobs only).

## Project Structure

```
App.js
index.js
__tests__/App.test.js
src/
  components/
    BottomNavigation.js
    CustomHeader.js
    EmptyState.js
    Icon.js
    ImageCard.js
    LoadingIndicator.js
    MediaGrid.js
    PasscodePad.js
    VideoCard.js
  hooks/
    useMedia.js
    usePasscode.js
    useSettings.js
  navigation/
    AppNavigator.js
  screens/
    HomeScreen.js
    ImagesScreen.js
    ImageViewerScreen.js
    PasscodeSetupScreen.js
    PasscodeUnlockScreen.js
    SecureVaultScreen.js
    SettingsScreen.js
    VideoPlayerScreen.js
    VideosScreen.js
  services/
    CloudBackupService.js
    EncryptionService.js
    MediaService.js
    PermissionService.js
    SecureStorageService.js
    SettingsService.js
  theme/
    colors.js
    ThemeContext.js
    typography.js
  utils/
    constants.js
    helpers.js
android/app/src/main/java/com/klipteasegallery/
  KlipTeasePackage.java
  MainActivity.kt
  MainApplication.kt
  MediaGalleryModule.java
  VaultCryptoModule.java
```

## Installed Dependencies

- `@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`
- `react-native-screens`, `react-native-safe-area-context`, `react-native-gesture-handler`
- `react-native-svg`
- `@react-native-async-storage/async-storage` (non-sensitive preferences only)
- `react-native-video`
- `@react-native-community/slider`
- Android native: `androidx.biometric:biometric:1.1.0`

## Running & Building (Android)

Ensure `JAVA_HOME` points to JDK 17 or 21 (e.g. Android Studio's JBR at `C:\Program Files\Android\Android Studio\jbr`) and `ANDROID_HOME` points to your Android SDK (`%LOCALAPPDATA%\Android\Sdk`).

```powershell
# Start Metro bundler
npm start

# Build & run on connected Android device or emulator
npm run android

# Run unit tests & lint
npm test
npm run lint
```

## Note on 4K Hardware Playback & Scoped Storage

- 4K decoding depends on device chipset hardware codecs (check **Settings → App Settings → 4K Hardware Codec Report** in-app).
- On Android 11+, scoped storage may prevent silently deleting original files imported via the system document picker; the app notifies you when manual deletion of the original unencrypted copy is required.

## License, Notice & Copyright

> [!CAUTION]
> **Do not remove or alter author attribution.** This software is protected by copyright and a mandatory attribution license.
> - **Copyright:** © 2026 Kavinesh Duraisamy. All Rights Reserved.
> - **Developer:** Kavinesh Duraisamy (Single Developer)
> - **LinkedIn:** https://www.linkedin.com/in/kavineshduraisamy/
> - **License:** [LICENSE](./LICENSE)
> - **Notice:** [NOTICE](./NOTICE)
