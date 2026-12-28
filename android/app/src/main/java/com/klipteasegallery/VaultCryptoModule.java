package com.klipteasegallery;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Hardware-backed AES-256-GCM encryption module for KlipTease Gallery Secure Vault.
 *
 * Security model:
 * - Master wrapping key lives inside AndroidKeyStore (non-exportable, AES-256-GCM).
 * - Vault Data Encryption Key (DEK) is a 256-bit SecureRandom key.
 * - 4-digit passcode is NEVER stored; it derives a 256-bit PDK via PBKDF2WithHmacSHA256
 *   (210,000 iterations, random 32-byte salt) to wrap the DEK, which is then wrapped a
 *   second time by the AndroidKeyStore master key.
 * - Each encrypted file uses a unique random 256-bit File Encryption Key (FEK), random
 *   salt, and unique per-chunk 96-bit GCM nonce with AAD binding the full header,
 *   chunk index, and final-chunk flag.
 * - Streaming 1 MB chunked encryption supports 4K videos without exhausting RAM.
 * - Persistent brute-force rate limiting enforces increasing delays across app restarts.
 * - Zero logging of passcodes, keys, or sensitive file details.
 */
public class VaultCryptoModule extends ReactContextBaseJavaModule {

    private static final String MODULE_NAME = "VaultCryptoModule";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String MASTER_KEY_ALIAS = "kliptease_vault_master_key_v1";
    private static final String BIO_KEY_ALIAS = "kliptease_vault_bio_key_v1";

    private static final String PREFS_NAME = "kliptease_vault_security";
    private static final String PREF_ENABLED = "vault_enabled";
    private static final String PREF_SALT = "pdk_salt";
    private static final String PREF_ITERATIONS = "pdk_iterations";
    private static final String PREF_PDK_IV = "pdk_iv";
    private static final String PREF_KS_IV = "ks_iv";
    private static final String PREF_WRAPPED_DEK = "wrapped_dek";
    private static final String PREF_FAILED_ATTEMPTS = "failed_attempts";
    private static final String PREF_LOCKOUT_UNTIL = "lockout_until_ms";
    private static final String PREF_BIO_ENABLED = "bio_enabled";
    private static final String PREF_BIO_IV = "bio_iv";
    private static final String PREF_BIO_WRAPPED_DEK = "bio_wrapped_dek";

    private static final String ENCRYPTED_DIR = "vault_encrypted";
    private static final String DECRYPTED_CACHE_DIR = "vault_decrypted";
    private static final String VAULT_INDEX_FILE = "vault_index.kti";

    private static final byte[] FILE_MAGIC = new byte[]{'K', 'T', 'V', '1'};
    private static final byte FORMAT_VERSION = 1;
    private static final int CHUNK_SIZE = 1024 * 1024; // 1 MB
    private static final int HEADER_SIZE = 4 + 1 + 4 + 16 + 32 + 8 + 12 + 48; // 125 bytes
    private static final int GCM_TAG_BITS = 128;
    private static final int GCM_TAG_BYTES = 16;
    private static final int GCM_IV_LEN = 12;
    private static final int KEY_LEN_BYTES = 32;
    private static final int SALT_LEN_BYTES = 32;
    private static final int FILE_ID_LEN = 16;
    private static final int BASE_NONCE_LEN = 8;
    private static final int PBKDF2_ITERATIONS = 210000;

    private final ReactApplicationContext reactContext;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ExecutorService cryptoExecutor = Executors.newSingleThreadExecutor();
    private final Object sessionLock = new Object();
    private byte[] sessionDek = null;

    public VaultCryptoModule(ReactApplicationContext context) {
        super(context);
        this.reactContext = context;
        cleanupDecryptedCacheInternal();
    }

    @NonNull
    @Override
    public String getName() {
        return MODULE_NAME;
    }

    @ReactMethod
    public void addListener(String eventName) {
        // Required for NativeEventEmitter compatibility on React Native
    }

    @ReactMethod
    public void removeListeners(Integer count) {
        // Required for NativeEventEmitter compatibility on React Native
    }

    private SharedPreferences getPrefs() {
        return reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private File getEncryptedDir() {
        File dir = new File(reactContext.getFilesDir(), ENCRYPTED_DIR);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File noMedia = new File(dir, ".nomedia");
        if (!noMedia.exists()) {
            try {
                noMedia.createNewFile();
            } catch (IOException ignored) {
            }
        }
        return dir;
    }

    private File getDecryptedCacheDir() {
        File dir = new File(reactContext.getCacheDir(), DECRYPTED_CACHE_DIR);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File noMedia = new File(dir, ".nomedia");
        if (!noMedia.exists()) {
            try {
                noMedia.createNewFile();
            } catch (IOException ignored) {
            }
        }
        return dir;
    }

    private void emitProgress(String operation, String fileId, double progress, long processed, long total) {
        if (!reactContext.hasActiveReactInstance()) {
            return;
        }
        WritableMap map = Arguments.createMap();
        map.putString("operation", operation);
        map.putString("fileId", fileId);
        map.putDouble("progress", Math.max(0.0, Math.min(1.0, progress)));
        map.putDouble("bytesProcessed", (double) processed);
        map.putDouble("totalBytes", (double) total);
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
            .emit("VaultCryptoProgress", map);
    }

    private boolean isValidPasscode(String passcode) {
        if (passcode == null || passcode.length() != 4) {
            return false;
        }
        for (int i = 0; i < 4; i++) {
            char c = passcode.charAt(i);
            if (c < '0' || c > '9') {
                return false;
            }
        }
        return true;
    }

    private SecretKey getOrCreateMasterKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(MASTER_KEY_ALIAS)) {
            return (SecretKey) ks.getKey(MASTER_KEY_ALIAS, null);
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            MASTER_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true);

        kg.init(builder.build());
        return kg.generateKey();
    }

    private SecretKey getOrCreateBiometricKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(BIO_KEY_ALIAS)) {
            return (SecretKey) ks.getKey(BIO_KEY_ALIAS, null);
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            BIO_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setRandomizedEncryptionRequired(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setInvalidatedByBiometricEnrollment(true);
        }
        kg.init(builder.build());
        return kg.generateKey();
    }

    private void deleteKeystoreAlias(String alias) {
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (ks.containsAlias(alias)) {
                ks.deleteEntry(alias);
            }
        } catch (Exception ignored) {
        }
    }

    private byte[] derivePdk(String passcode, byte[] salt, int iterations) throws Exception {
        char[] chars = passcode.toCharArray();
        try {
            PBEKeySpec spec = new PBEKeySpec(chars, salt, iterations, KEY_LEN_BYTES * 8);
            SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return skf.generateSecret(spec).getEncoded();
        } finally {
            Arrays.fill(chars, '\0');
        }
    }

    private byte[] aesGcmEncrypt(byte[] key, byte[] iv, byte[] plaintext, byte[] aad) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(GCM_TAG_BITS, iv));
        if (aad != null) {
            cipher.updateAAD(aad);
        }
        return cipher.doFinal(plaintext);
    }

    private byte[] aesGcmDecrypt(byte[] key, byte[] iv, byte[] ciphertext, byte[] aad) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(GCM_TAG_BITS, iv));
        if (aad != null) {
            cipher.updateAAD(aad);
        }
        return cipher.doFinal(ciphertext);
    }

    private void wrapAndStoreDek(byte[] dek, String passcode) throws Exception {
        byte[] salt = new byte[SALT_LEN_BYTES];
        byte[] pdkIv = new byte[GCM_IV_LEN];
        secureRandom.nextBytes(salt);
        secureRandom.nextBytes(pdkIv);

        byte[] pdk = derivePdk(passcode, salt, PBKDF2_ITERATIONS);
        byte[] innerWrapped;
        try {
            innerWrapped = aesGcmEncrypt(pdk, pdkIv, dek, salt);
        } finally {
            Arrays.fill(pdk, (byte) 0);
        }

        SecretKey masterKey = getOrCreateMasterKey();
        Cipher ksCipher = Cipher.getInstance("AES/GCM/NoPadding");
        ksCipher.init(Cipher.ENCRYPT_MODE, masterKey);
        byte[] ksIv = ksCipher.getIV();
        byte[] outerWrapped = ksCipher.doFinal(innerWrapped);
        Arrays.fill(innerWrapped, (byte) 0);

        getPrefs().edit()
            .putBoolean(PREF_ENABLED, true)
            .putString(PREF_SALT, Base64.encodeToString(salt, Base64.NO_WRAP))
            .putInt(PREF_ITERATIONS, PBKDF2_ITERATIONS)
            .putString(PREF_PDK_IV, Base64.encodeToString(pdkIv, Base64.NO_WRAP))
            .putString(PREF_KS_IV, Base64.encodeToString(ksIv, Base64.NO_WRAP))
            .putString(PREF_WRAPPED_DEK, Base64.encodeToString(outerWrapped, Base64.NO_WRAP))
            .putInt(PREF_FAILED_ATTEMPTS, 0)
            .putLong(PREF_LOCKOUT_UNTIL, 0L)
            .apply();
    }

    private byte[] unwrapDek(String passcode) throws Exception {
        SharedPreferences prefs = getPrefs();
        String saltB64 = prefs.getString(PREF_SALT, null);
        String pdkIvB64 = prefs.getString(PREF_PDK_IV, null);
        String ksIvB64 = prefs.getString(PREF_KS_IV, null);
        String wrappedB64 = prefs.getString(PREF_WRAPPED_DEK, null);
        int iterations = prefs.getInt(PREF_ITERATIONS, PBKDF2_ITERATIONS);

        if (saltB64 == null || pdkIvB64 == null || ksIvB64 == null || wrappedB64 == null) {
            throw new IllegalStateException("Vault is not initialized.");
        }

        byte[] salt = Base64.decode(saltB64, Base64.NO_WRAP);
        byte[] pdkIv = Base64.decode(pdkIvB64, Base64.NO_WRAP);
        byte[] ksIv = Base64.decode(ksIvB64, Base64.NO_WRAP);
        byte[] outerWrapped = Base64.decode(wrappedB64, Base64.NO_WRAP);

        SecretKey masterKey = getOrCreateMasterKey();
        Cipher ksCipher = Cipher.getInstance("AES/GCM/NoPadding");
        ksCipher.init(Cipher.DECRYPT_MODE, masterKey, new GCMParameterSpec(GCM_TAG_BITS, ksIv));
        byte[] innerWrapped = ksCipher.doFinal(outerWrapped);

        byte[] pdk = derivePdk(passcode, salt, iterations);
        try {
            return aesGcmDecrypt(pdk, pdkIv, innerWrapped, salt);
        } finally {
            Arrays.fill(pdk, (byte) 0);
            Arrays.fill(innerWrapped, (byte) 0);
        }
    }

    private long computeLockoutDelayMs(int failedAttempts) {
        if (failedAttempts <= 3) return 0L;
        if (failedAttempts == 4) return 5_000L;
        if (failedAttempts == 5) return 15_000L;
        if (failedAttempts == 6) return 30_000L;
        if (failedAttempts == 7) return 60_000L;
        if (failedAttempts == 8) return 5 * 60_000L;
        return 15 * 60_000L;
    }

    private byte[] requireSessionDek() {
        synchronized (sessionLock) {
            if (sessionDek == null) {
                throw new SecurityException("Vault is locked.");
            }
            return Arrays.copyOf(sessionDek, sessionDek.length);
        }
    }

    private void secureDeleteFile(File file) {
        if (file == null || !file.exists()) {
            return;
        }
        try {
            long len = file.length();
            if (len > 0 && len <= 4L * 1024L * 1024L) {
                byte[] zeros = new byte[8192];
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    long remaining = len;
                    while (remaining > 0) {
                        int writeNow = (int) Math.min(zeros.length, remaining);
                        fos.write(zeros, 0, writeNow);
                        remaining -= writeNow;
                    }
                    fos.getFD().sync();
                }
            }
        } catch (Exception ignored) {
        } finally {
            file.delete();
        }
    }

    private void cleanupDecryptedCacheInternal() {
        File dir = new File(reactContext.getCacheDir(), DECRYPTED_CACHE_DIR);
        if (!dir.exists()) {
            return;
        }
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isFile() && !".nomedia".equals(f.getName())) {
                    secureDeleteFile(f);
                }
            }
        }
    }

    private String bytesToHex(byte[] bytes) {
        char[] hexArray = "0123456789abcdef".toCharArray();
        char[] hexChars = new char[bytes.length * 2];
        for (int j = 0; j < bytes.length; j++) {
            int v = bytes[j] & 0xFF;
            hexChars[j * 2] = hexArray[v >>> 4];
            hexChars[j * 2 + 1] = hexArray[v & 0x0F];
        }
        return new String(hexChars);
    }

    private byte[] buildChunkNonce(byte[] baseNonce, int chunkIndex) {
        byte[] nonce = new byte[GCM_IV_LEN];
        System.arraycopy(baseNonce, 0, nonce, 0, BASE_NONCE_LEN);
        ByteBuffer.wrap(nonce, BASE_NONCE_LEN, 4).putInt(chunkIndex);
        return nonce;
    }

    private byte[] buildChunkAad(byte[] header, int chunkIndex, byte isFinal) {
        byte[] aad = new byte[header.length + 5];
        System.arraycopy(header, 0, aad, 0, header.length);
        ByteBuffer.wrap(aad, header.length, 4).putInt(chunkIndex);
        aad[header.length + 4] = isFinal;
        return aad;
    }

    private long getUriSize(Uri uri) {
        ContentResolver resolver = reactContext.getContentResolver();
        try (ParcelFileDescriptor pfd = resolver.openFileDescriptor(uri, "r")) {
            if (pfd != null && pfd.getStatSize() >= 0) {
                return pfd.getStatSize();
            }
        } catch (Exception ignored) {
        }
        if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
            File f = new File(uri.getPath());
            if (f.exists()) return f.length();
        }
        return 0L;
    }

    @ReactMethod
    public void getVaultStatus(Promise promise) {
        try {
            SharedPreferences prefs = getPrefs();
            boolean isSetup = prefs.getBoolean(PREF_ENABLED, false)
                && prefs.getString(PREF_WRAPPED_DEK, null) != null;
            boolean isUnlocked;
            synchronized (sessionLock) {
                isUnlocked = sessionDek != null;
            }
            int failedAttempts = prefs.getInt(PREF_FAILED_ATTEMPTS, 0);
            long lockoutUntil = prefs.getLong(PREF_LOCKOUT_UNTIL, 0L);
            long now = System.currentTimeMillis();
            long remainingMs = Math.max(0L, lockoutUntil - now);

            BiometricManager bm = BiometricManager.from(reactContext);
            int bioStatus = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
            boolean bioSupported = bioStatus == BiometricManager.BIOMETRIC_SUCCESS;
            boolean bioEnabled = bioSupported && prefs.getBoolean(PREF_BIO_ENABLED, false);

            WritableMap result = Arguments.createMap();
            result.putBoolean("isSetup", isSetup);
            result.putBoolean("isUnlocked", isUnlocked);
            result.putInt("failedAttempts", failedAttempts);
            result.putDouble("lockoutRemainingMs", (double) remainingMs);
            result.putBoolean("biometricSupported", bioSupported);
            result.putBoolean("biometricEnabled", bioEnabled);
            result.putString("encryptionAlgorithm", "AES-256-GCM");
            result.putString("kdfAlgorithm", "PBKDF2-HMAC-SHA256");
            result.putInt("kdfIterations", prefs.getInt(PREF_ITERATIONS, PBKDF2_ITERATIONS));
            result.putBoolean("hardwareKeystore", true);
            promise.resolve(result);
        } catch (Exception e) {
            promise.reject("STATUS_ERROR", "Unable to read vault status.");
        }
    }

    @ReactMethod
    public void setupPasscode(String passcode, Promise promise) {
        if (!isValidPasscode(passcode)) {
            promise.reject("INVALID_PASSCODE", "Passcode must be exactly 4 numeric digits.");
            return;
        }
        cryptoExecutor.execute(() -> {
            try {
                byte[] dek = new byte[KEY_LEN_BYTES];
                secureRandom.nextBytes(dek);
                wrapAndStoreDek(dek, passcode);
                synchronized (sessionLock) {
                    if (sessionDek != null) {
                        Arrays.fill(sessionDek, (byte) 0);
                    }
                    sessionDek = dek;
                }
                WritableMap res = Arguments.createMap();
                res.putBoolean("success", true);
                res.putBoolean("isUnlocked", true);
                promise.resolve(res);
            } catch (Exception e) {
                promise.reject("SETUP_ERROR", "Failed to initialize hardware-backed vault keys.");
            }
        });
    }

    @ReactMethod
    public void unlockWithPasscode(String passcode, Promise promise) {
        if (!isValidPasscode(passcode)) {
            promise.reject("INVALID_PASSCODE", "Passcode must be exactly 4 numeric digits.");
            return;
        }
        cryptoExecutor.execute(() -> {
            SharedPreferences prefs = getPrefs();
            long now = System.currentTimeMillis();
            long lockoutUntil = prefs.getLong(PREF_LOCKOUT_UNTIL, 0L);
            if (lockoutUntil > now) {
                WritableMap err = Arguments.createMap();
                err.putBoolean("unlocked", false);
                err.putBoolean("lockedOut", true);
                err.putDouble("remainingMs", (double) (lockoutUntil - now));
                err.putInt("failedAttempts", prefs.getInt(PREF_FAILED_ATTEMPTS, 0));
                promise.resolve(err);
                return;
            }

            try {
                byte[] dek = unwrapDek(passcode);
                synchronized (sessionLock) {
                    if (sessionDek != null) {
                        Arrays.fill(sessionDek, (byte) 0);
                    }
                    sessionDek = dek;
                }
                prefs.edit()
                    .putInt(PREF_FAILED_ATTEMPTS, 0)
                    .putLong(PREF_LOCKOUT_UNTIL, 0L)
                    .apply();

                WritableMap ok = Arguments.createMap();
                ok.putBoolean("unlocked", true);
                ok.putBoolean("lockedOut", false);
                ok.putDouble("remainingMs", 0.0);
                ok.putInt("failedAttempts", 0);
                promise.resolve(ok);
            } catch (AEADBadTagException e) {
                int attempts = prefs.getInt(PREF_FAILED_ATTEMPTS, 0) + 1;
                long delay = computeLockoutDelayMs(attempts);
                long until = delay > 0 ? System.currentTimeMillis() + delay : 0L;
                prefs.edit()
                    .putInt(PREF_FAILED_ATTEMPTS, attempts)
                    .putLong(PREF_LOCKOUT_UNTIL, until)
                    .apply();

                WritableMap fail = Arguments.createMap();
                fail.putBoolean("unlocked", false);
                fail.putBoolean("lockedOut", delay > 0);
                fail.putDouble("remainingMs", (double) delay);
                fail.putInt("failedAttempts", attempts);
                promise.resolve(fail);
            } catch (Exception e) {
                promise.reject("UNLOCK_ERROR", "Unable to verify passcode.");
            }
        });
    }

    @ReactMethod
    public void changePasscode(String currentPasscode, String newPasscode, Promise promise) {
        if (!isValidPasscode(currentPasscode) || !isValidPasscode(newPasscode)) {
            promise.reject("INVALID_PASSCODE", "Passcodes must be exactly 4 numeric digits.");
            return;
        }
        cryptoExecutor.execute(() -> {
            SharedPreferences prefs = getPrefs();
            long now = System.currentTimeMillis();
            long lockoutUntil = prefs.getLong(PREF_LOCKOUT_UNTIL, 0L);
            if (lockoutUntil > now) {
                promise.reject("LOCKED_OUT", "Too many failed attempts. Please wait before trying again.");
                return;
            }
            byte[] dek = null;
            try {
                dek = unwrapDek(currentPasscode);
                wrapAndStoreDek(dek, newPasscode);
                synchronized (sessionLock) {
                    if (sessionDek != null) {
                        Arrays.fill(sessionDek, (byte) 0);
                    }
                    sessionDek = dek;
                    dek = null;
                }
                WritableMap res = Arguments.createMap();
                res.putBoolean("success", true);
                promise.resolve(res);
            } catch (AEADBadTagException e) {
                int attempts = prefs.getInt(PREF_FAILED_ATTEMPTS, 0) + 1;
                long delay = computeLockoutDelayMs(attempts);
                long until = delay > 0 ? System.currentTimeMillis() + delay : 0L;
                prefs.edit()
                    .putInt(PREF_FAILED_ATTEMPTS, attempts)
                    .putLong(PREF_LOCKOUT_UNTIL, until)
                    .apply();
                promise.reject("WRONG_PASSCODE", "Current passcode is incorrect.");
            } catch (Exception e) {
                promise.reject("CHANGE_ERROR", "Failed to update passcode.");
            } finally {
                if (dek != null) {
                    Arrays.fill(dek, (byte) 0);
                }
            }
        });
    }

    @ReactMethod
    public void enableBiometric(boolean enabled, Promise promise) {
        if (!enabled) {
            deleteKeystoreAlias(BIO_KEY_ALIAS);
            getPrefs().edit()
                .putBoolean(PREF_BIO_ENABLED, false)
                .remove(PREF_BIO_IV)
                .remove(PREF_BIO_WRAPPED_DEK)
                .apply();
            promise.resolve(true);
            return;
        }

        Activity activity = reactContext.getCurrentActivity();
        if (!(activity instanceof FragmentActivity)) {
            promise.reject("NO_ACTIVITY", "Unable to display biometric prompt.");
            return;
        }

        byte[] dekCopy;
        try {
            dekCopy = requireSessionDek();
        } catch (SecurityException e) {
            promise.reject("VAULT_LOCKED", "Unlock vault before enabling biometric authentication.");
            return;
        }

        try {
            SecretKey bioKey = getOrCreateBiometricKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, bioKey);

            Executor executor = ContextCompat.getMainExecutor(reactContext);
            activity.runOnUiThread(() -> {
                BiometricPrompt prompt = new BiometricPrompt(
                    (FragmentActivity) activity,
                    executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            try {
                                Cipher authCipher = result.getCryptoObject().getCipher();
                                byte[] wrapped = authCipher.doFinal(dekCopy);
                                byte[] iv = authCipher.getIV();
                                getPrefs().edit()
                                    .putBoolean(PREF_BIO_ENABLED, true)
                                    .putString(PREF_BIO_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                                    .putString(PREF_BIO_WRAPPED_DEK, Base64.encodeToString(wrapped, Base64.NO_WRAP))
                                    .apply();
                                Arrays.fill(dekCopy, (byte) 0);
                                promise.resolve(true);
                            } catch (Exception ex) {
                                Arrays.fill(dekCopy, (byte) 0);
                                promise.reject("BIO_ERROR", "Failed to bind vault key to biometrics.");
                            }
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            Arrays.fill(dekCopy, (byte) 0);
                            promise.reject("BIO_CANCELLED", errString.toString());
                        }
                    }
                );

                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Enable Biometric Unlock")
                    .setSubtitle("Verify your identity to protect Secure Vault access")
                    .setNegativeButtonText("Cancel")
                    .build();

                prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
            });
        } catch (Exception e) {
            Arrays.fill(dekCopy, (byte) 0);
            promise.reject("BIO_UNAVAILABLE", "Biometric hardware key is unavailable on this device.");
        }
    }

    @ReactMethod
    public void unlockWithBiometric(Promise promise) {
        SharedPreferences prefs = getPrefs();
        String ivB64 = prefs.getString(PREF_BIO_IV, null);
        String wrappedB64 = prefs.getString(PREF_BIO_WRAPPED_DEK, null);
        if (!prefs.getBoolean(PREF_BIO_ENABLED, false) || ivB64 == null || wrappedB64 == null) {
            promise.reject("BIO_NOT_ENABLED", "Biometric unlock is not enabled.");
            return;
        }
        Activity activity = reactContext.getCurrentActivity();
        if (!(activity instanceof FragmentActivity)) {
            promise.reject("NO_ACTIVITY", "Unable to display biometric prompt.");
            return;
        }

        try {
            byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
            byte[] wrapped = Base64.decode(wrappedB64, Base64.NO_WRAP);
            SecretKey bioKey = getOrCreateBiometricKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, bioKey, new GCMParameterSpec(GCM_TAG_BITS, iv));

            Executor executor = ContextCompat.getMainExecutor(reactContext);
            activity.runOnUiThread(() -> {
                BiometricPrompt prompt = new BiometricPrompt(
                    (FragmentActivity) activity,
                    executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            try {
                                Cipher authCipher = result.getCryptoObject().getCipher();
                                byte[] dek = authCipher.doFinal(wrapped);
                                synchronized (sessionLock) {
                                    if (sessionDek != null) {
                                        Arrays.fill(sessionDek, (byte) 0);
                                    }
                                    sessionDek = dek;
                                }
                                prefs.edit()
                                    .putInt(PREF_FAILED_ATTEMPTS, 0)
                                    .putLong(PREF_LOCKOUT_UNTIL, 0L)
                                    .apply();
                                promise.resolve(true);
                            } catch (Exception ex) {
                                promise.reject("BIO_FAILED", "Biometric verification failed.");
                            }
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            promise.reject("BIO_CANCELLED", errString.toString());
                        }
                    }
                );

                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Unlock Secure Vault")
                    .setSubtitle("Authenticate to access encrypted media")
                    .setNegativeButtonText("Use Passcode")
                    .build();

                prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
            });
        } catch (Exception e) {
            // Biometric enrollment changed and invalidated the key
            deleteKeystoreAlias(BIO_KEY_ALIAS);
            prefs.edit()
                .putBoolean(PREF_BIO_ENABLED, false)
                .remove(PREF_BIO_IV)
                .remove(PREF_BIO_WRAPPED_DEK)
                .apply();
            promise.reject("BIO_INVALIDATED", "Biometric key invalidated. Please unlock with your passcode.");
        }
    }

    @ReactMethod
    public void lockVault(Promise promise) {
        synchronized (sessionLock) {
            if (sessionDek != null) {
                Arrays.fill(sessionDek, (byte) 0);
                sessionDek = null;
            }
        }
        cryptoExecutor.execute(() -> {
            cleanupDecryptedCacheInternal();
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void cleanupDecryptedFiles(Promise promise) {
        cryptoExecutor.execute(() -> {
            cleanupDecryptedCacheInternal();
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void deleteDecryptedFile(String filePath, Promise promise) {
        cryptoExecutor.execute(() -> {
            if (filePath != null && !filePath.isEmpty()) {
                String cleanPath = filePath.startsWith("file://") ? filePath.substring(7) : filePath;
                File target = new File(cleanPath);
                File cacheDir = getDecryptedCacheDir();
                try {
                    if (target.getCanonicalPath().startsWith(cacheDir.getCanonicalPath())) {
                        secureDeleteFile(target);
                    }
                } catch (IOException ignored) {
                }
            }
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void encryptFileToVault(String sourceUriString, String extension, boolean removeOriginal, Promise promise) {
        cryptoExecutor.execute(() -> {
            byte[] dek = null;
            byte[] fek = null;
            File outFile = null;
            try {
                dek = requireSessionDek();
                Uri sourceUri = Uri.parse(sourceUriString);
                long totalBytes = getUriSize(sourceUri);

                byte[] fileId = new byte[FILE_ID_LEN];
                byte[] salt = new byte[SALT_LEN_BYTES];
                byte[] baseNonce = new byte[BASE_NONCE_LEN];
                byte[] fekIv = new byte[GCM_IV_LEN];
                fek = new byte[KEY_LEN_BYTES];
                secureRandom.nextBytes(fileId);
                secureRandom.nextBytes(salt);
                secureRandom.nextBytes(baseNonce);
                secureRandom.nextBytes(fekIv);
                secureRandom.nextBytes(fek);

                String fileIdHex = bytesToHex(fileId);
                byte[] wrappedFek = aesGcmEncrypt(dek, fekIv, fek, fileId);

                ByteBuffer headerBuf = ByteBuffer.allocate(HEADER_SIZE);
                headerBuf.put(FILE_MAGIC);
                headerBuf.put(FORMAT_VERSION);
                headerBuf.putInt(CHUNK_SIZE);
                headerBuf.put(fileId);
                headerBuf.put(salt);
                headerBuf.put(baseNonce);
                headerBuf.put(fekIv);
                headerBuf.put(wrappedFek);
                byte[] headerBytes = headerBuf.array();

                outFile = new File(getEncryptedDir(), fileIdHex + ".ktv");
                long processed = 0L;
                int chunkIndex = 0;

                ContentResolver resolver = reactContext.getContentResolver();
                try (InputStream rawIn = resolver.openInputStream(sourceUri);
                     DataOutputStream dos = new DataOutputStream(new FileOutputStream(outFile))) {
                    if (rawIn == null) {
                        throw new IOException("Unable to open source file.");
                    }
                    dos.write(headerBytes);

                    byte[] readBuf = new byte[CHUNK_SIZE];
                    byte[] nextBuf = new byte[CHUNK_SIZE];
                    int readLen = readFullChunk(rawIn, readBuf);

                    while (readLen > 0) {
                        int peekLen = readFullChunk(rawIn, nextBuf);
                        byte isFinal = (peekLen <= 0) ? (byte) 1 : (byte) 0;
                        byte[] plain = (readLen == readBuf.length) ? readBuf : Arrays.copyOf(readBuf, readLen);
                        byte[] nonce = buildChunkNonce(baseNonce, chunkIndex);
                        byte[] aad = buildChunkAad(headerBytes, chunkIndex, isFinal);
                        byte[] encrypted = aesGcmEncrypt(fek, nonce, plain, aad);

                        dos.writeByte(isFinal);
                        dos.writeInt(encrypted.length);
                        dos.write(encrypted);

                        processed += readLen;
                        chunkIndex++;
                        if (totalBytes > 0) {
                            emitProgress("encrypt", fileIdHex, (double) processed / (double) totalBytes, processed, totalBytes);
                        } else {
                            emitProgress("encrypt", fileIdHex, 0.5, processed, processed);
                        }

                        if (peekLen <= 0) {
                            break;
                        }
                        System.arraycopy(nextBuf, 0, readBuf, 0, peekLen);
                        readLen = peekLen;
                    }
                    dos.flush();
                }

                // Handle empty 0-byte edge case
                if (processed == 0L) {
                    secureDeleteFile(outFile);
                    promise.reject("EMPTY_FILE", "Cannot encrypt an empty file.");
                    return;
                }

                boolean originalDeleted = false;
                if (removeOriginal) {
                    try {
                        if (DocumentsContract.isDocumentUri(reactContext, sourceUri)) {
                            originalDeleted = DocumentsContract.deleteDocument(resolver, sourceUri);
                        } else if ("content".equals(sourceUri.getScheme())) {
                            originalDeleted = resolver.delete(sourceUri, null, null) > 0;
                        } else if ("file".equals(sourceUri.getScheme()) && sourceUri.getPath() != null) {
                            File orig = new File(sourceUri.getPath());
                            originalDeleted = orig.delete();
                        }
                    } catch (Exception ignored) {
                        // Android 11+ scoped storage requires MediaStore.createDeleteRequest confirmation
                        // handled immediately afterward by MediaGalleryModule.deleteMediaItem.
                        originalDeleted = false;
                    }
                }

                emitProgress("encrypt", fileIdHex, 1.0, processed, processed);

                WritableMap res = Arguments.createMap();
                res.putString("fileId", fileIdHex);
                res.putString("encryptedPath", outFile.getAbsolutePath());
                res.putDouble("encryptedSize", (double) outFile.length());
                res.putDouble("originalSize", (double) processed);
                res.putBoolean("originalDeleted", originalDeleted);
                res.putString("extension", extension != null ? extension : "");
                promise.resolve(res);
            } catch (SecurityException e) {
                if (outFile != null) secureDeleteFile(outFile);
                if ("Vault is locked.".equals(e.getMessage())) {
                    promise.reject("VAULT_LOCKED", "Vault locked. Please unlock Secure Vault and try again.");
                } else {
                    promise.reject("READ_DENIED", "Permission denied while reading the selected file.");
                }
            } catch (Exception e) {
                if (outFile != null) secureDeleteFile(outFile);
                String errType = e.getClass().getSimpleName();
                promise.reject("ENCRYPT_ERROR", "File encryption failed (" + errType + ").");
            } finally {
                if (dek != null) Arrays.fill(dek, (byte) 0);
                if (fek != null) Arrays.fill(fek, (byte) 0);
            }
        });
    }

    private int readFullChunk(InputStream in, byte[] buffer) throws IOException {
        int total = 0;
        while (total < buffer.length) {
            int n = in.read(buffer, total, buffer.length - total);
            if (n < 0) break;
            total += n;
        }
        return total;
    }

    @ReactMethod
    public void decryptFileFromVault(String fileId, String extension, Promise promise) {
        cryptoExecutor.execute(() -> {
            byte[] dek = null;
            byte[] fek = null;
            File outFile = null;
            try {
                if (fileId == null || !fileId.matches("^[a-f0-9]{32}$")) {
                    throw new IllegalArgumentException("Invalid vault file identifier.");
                }
                dek = requireSessionDek();
                File encFile = new File(getEncryptedDir(), fileId + ".ktv");
                if (!encFile.exists()) {
                    throw new IOException("Encrypted vault file not found.");
                }
                long totalBytes = encFile.length();
                String safeExt = (extension != null && extension.matches("^[a-zA-Z0-9]{1,8}$"))
                    ? "." + extension.toLowerCase()
                    : ".tmp";
                outFile = new File(getDecryptedCacheDir(), "dec_" + fileId + "_" + System.currentTimeMillis() + safeExt);

                try (DataInputStream dis = new DataInputStream(new FileInputStream(encFile));
                     FileOutputStream fos = new FileOutputStream(outFile)) {

                    byte[] headerBytes = new byte[HEADER_SIZE];
                    dis.readFully(headerBytes);

                    ByteBuffer headerBuf = ByteBuffer.wrap(headerBytes);
                    byte[] magic = new byte[4];
                    headerBuf.get(magic);
                    if (!Arrays.equals(magic, FILE_MAGIC)) {
                        throw new SecurityException("Invalid encrypted file header.");
                    }
                    byte version = headerBuf.get();
                    if (version != FORMAT_VERSION) {
                        throw new SecurityException("Unsupported encrypted file version.");
                    }
                    headerBuf.getInt(); // chunkSize
                    byte[] hdrFileId = new byte[FILE_ID_LEN];
                    byte[] salt = new byte[SALT_LEN_BYTES];
                    byte[] baseNonce = new byte[BASE_NONCE_LEN];
                    byte[] fekIv = new byte[GCM_IV_LEN];
                    byte[] wrappedFek = new byte[KEY_LEN_BYTES + GCM_TAG_BYTES];
                    headerBuf.get(hdrFileId);
                    headerBuf.get(salt);
                    headerBuf.get(baseNonce);
                    headerBuf.get(fekIv);
                    headerBuf.get(wrappedFek);

                    fek = aesGcmDecrypt(dek, fekIv, wrappedFek, hdrFileId);

                    long processed = HEADER_SIZE;
                    int chunkIndex = 0;
                    boolean sawFinal = false;

                    while (true) {
                        int isFinalInt;
                        try {
                            isFinalInt = dis.readUnsignedByte();
                        } catch (EOFException eof) {
                            break;
                        }
                        byte isFinal = (byte) isFinalInt;
                        int cipherLen = dis.readInt();
                        if (cipherLen <= GCM_TAG_BYTES || cipherLen > CHUNK_SIZE + GCM_TAG_BYTES + 1024) {
                            throw new SecurityException("Corrupted encrypted chunk size.");
                        }
                        byte[] cipherBytes = new byte[cipherLen];
                        dis.readFully(cipherBytes);

                        byte[] nonce = buildChunkNonce(baseNonce, chunkIndex);
                        byte[] aad = buildChunkAad(headerBytes, chunkIndex, isFinal);
                        byte[] plain = aesGcmDecrypt(fek, nonce, cipherBytes, aad);
                        fos.write(plain);

                        processed += 5 + cipherLen;
                        chunkIndex++;
                        if (totalBytes > 0) {
                            emitProgress("decrypt", fileId, (double) processed / (double) totalBytes, processed, totalBytes);
                        }
                        if (isFinal == 1) {
                            sawFinal = true;
                            break;
                        }
                    }

                    if (!sawFinal) {
                        throw new SecurityException("Encrypted file appears truncated or tampered.");
                    }
                    fos.flush();
                }

                emitProgress("decrypt", fileId, 1.0, totalBytes, totalBytes);
                promise.resolve("file://" + outFile.getAbsolutePath());
            } catch (AEADBadTagException e) {
                if (outFile != null) secureDeleteFile(outFile);
                promise.reject("AUTH_TAG_FAILED", "Integrity check failed. File may be corrupted or tampered with.");
            } catch (SecurityException e) {
                if (outFile != null) secureDeleteFile(outFile);
                promise.reject("VAULT_SECURITY_ERROR", e.getMessage());
            } catch (Exception e) {
                if (outFile != null) secureDeleteFile(outFile);
                promise.reject("DECRYPT_ERROR", "File decryption failed.");
            } finally {
                if (dek != null) Arrays.fill(dek, (byte) 0);
                if (fek != null) Arrays.fill(fek, (byte) 0);
            }
        });
    }

    @ReactMethod
    public void exportDecryptedFile(String fileId, String targetPath, Promise promise) {
        // Exports a verified decrypted file back to user-accessible app export folder
        cryptoExecutor.execute(() -> {
            byte[] dek = null;
            byte[] fek = null;
            File outFile = null;
            try {
                if (fileId == null || !fileId.matches("^[a-f0-9]{32}$")) {
                    throw new IllegalArgumentException("Invalid vault file identifier.");
                }
                dek = requireSessionDek();
                File encFile = new File(getEncryptedDir(), fileId + ".ktv");
                if (!encFile.exists()) {
                    throw new IOException("Encrypted file not found.");
                }
                File exportDir = new File(reactContext.getFilesDir(), "exports");
                if (!exportDir.exists()) exportDir.mkdirs();
                String safeName = (targetPath != null && !targetPath.isEmpty())
                    ? new File(targetPath).getName().replaceAll("[^a-zA-Z0-9._-]", "_")
                    : ("export_" + fileId + ".bin");
                outFile = new File(exportDir, safeName);

                try (DataInputStream dis = new DataInputStream(new FileInputStream(encFile));
                     FileOutputStream fos = new FileOutputStream(outFile)) {
                    byte[] headerBytes = new byte[HEADER_SIZE];
                    dis.readFully(headerBytes);
                    ByteBuffer headerBuf = ByteBuffer.wrap(headerBytes);
                    byte[] magic = new byte[4];
                    headerBuf.get(magic);
                    if (!Arrays.equals(magic, FILE_MAGIC)) {
                        throw new SecurityException("Invalid encrypted header.");
                    }
                    headerBuf.get(); // version
                    headerBuf.getInt(); // chunkSize
                    byte[] hdrFileId = new byte[FILE_ID_LEN];
                    byte[] salt = new byte[SALT_LEN_BYTES];
                    byte[] baseNonce = new byte[BASE_NONCE_LEN];
                    byte[] fekIv = new byte[GCM_IV_LEN];
                    byte[] wrappedFek = new byte[KEY_LEN_BYTES + GCM_TAG_BYTES];
                    headerBuf.get(hdrFileId);
                    headerBuf.get(salt);
                    headerBuf.get(baseNonce);
                    headerBuf.get(fekIv);
                    headerBuf.get(wrappedFek);

                    fek = aesGcmDecrypt(dek, fekIv, wrappedFek, hdrFileId);

                    int chunkIndex = 0;
                    boolean sawFinal = false;
                    while (true) {
                        int isFinalInt;
                        try {
                            isFinalInt = dis.readUnsignedByte();
                        } catch (EOFException eof) {
                            break;
                        }
                        byte isFinal = (byte) isFinalInt;
                        int cipherLen = dis.readInt();
                        byte[] cipherBytes = new byte[cipherLen];
                        dis.readFully(cipherBytes);
                        byte[] nonce = buildChunkNonce(baseNonce, chunkIndex);
                        byte[] aad = buildChunkAad(headerBytes, chunkIndex, isFinal);
                        byte[] plain = aesGcmDecrypt(fek, nonce, cipherBytes, aad);
                        fos.write(plain);
                        chunkIndex++;
                        if (isFinal == 1) {
                            sawFinal = true;
                            break;
                        }
                    }
                    if (!sawFinal) {
                        throw new SecurityException("Truncated encrypted file.");
                    }
                    fos.flush();
                }
                promise.resolve("file://" + outFile.getAbsolutePath());
            } catch (Exception e) {
                if (outFile != null) secureDeleteFile(outFile);
                promise.reject("EXPORT_ERROR", "Unable to export file.");
            } finally {
                if (dek != null) Arrays.fill(dek, (byte) 0);
                if (fek != null) Arrays.fill(fek, (byte) 0);
            }
        });
    }

    @ReactMethod
    public void deleteVaultFile(String fileId, Promise promise) {
        cryptoExecutor.execute(() -> {
            if (fileId == null || !fileId.matches("^[a-f0-9]{32}$")) {
                promise.reject("INVALID_ID", "Invalid file ID.");
                return;
            }
            File encFile = new File(getEncryptedDir(), fileId + ".ktv");
            File thumbFile = new File(getEncryptedDir(), fileId + ".ktt");
            secureDeleteFile(encFile);
            secureDeleteFile(thumbFile);
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void saveEncryptedMetadata(String jsonString, Promise promise) {
        cryptoExecutor.execute(() -> {
            byte[] dek = null;
            try {
                dek = requireSessionDek();
                byte[] iv = new byte[GCM_IV_LEN];
                secureRandom.nextBytes(iv);
                byte[] plain = jsonString.getBytes(StandardCharsets.UTF_8);
                byte[] cipherBytes = aesGcmEncrypt(dek, iv, plain, FILE_MAGIC);

                File indexFile = new File(getEncryptedDir(), VAULT_INDEX_FILE);
                File tempFile = new File(getEncryptedDir(), VAULT_INDEX_FILE + ".tmp");
                try (DataOutputStream dos = new DataOutputStream(new FileOutputStream(tempFile))) {
                    dos.write(FILE_MAGIC);
                    dos.write(iv);
                    dos.writeInt(cipherBytes.length);
                    dos.write(cipherBytes);
                    dos.flush();
                }
                if (indexFile.exists()) {
                    indexFile.delete();
                }
                tempFile.renameTo(indexFile);
                promise.resolve(true);
            } catch (Exception e) {
                promise.reject("INDEX_SAVE_ERROR", "Failed to save encrypted vault index.");
            } finally {
                if (dek != null) Arrays.fill(dek, (byte) 0);
            }
        });
    }

    @ReactMethod
    public void loadEncryptedMetadata(Promise promise) {
        cryptoExecutor.execute(() -> {
            byte[] dek = null;
            try {
                dek = requireSessionDek();
                File indexFile = new File(getEncryptedDir(), VAULT_INDEX_FILE);
                if (!indexFile.exists()) {
                    promise.resolve("[]");
                    return;
                }
                try (DataInputStream dis = new DataInputStream(new FileInputStream(indexFile))) {
                    byte[] magic = new byte[4];
                    dis.readFully(magic);
                    if (!Arrays.equals(magic, FILE_MAGIC)) {
                        throw new SecurityException("Invalid vault index header.");
                    }
                    byte[] iv = new byte[GCM_IV_LEN];
                    dis.readFully(iv);
                    int len = dis.readInt();
                    byte[] cipherBytes = new byte[len];
                    dis.readFully(cipherBytes);
                    byte[] plain = aesGcmDecrypt(dek, iv, cipherBytes, FILE_MAGIC);
                    promise.resolve(new String(plain, StandardCharsets.UTF_8));
                }
            } catch (SecurityException e) {
                promise.reject("VAULT_LOCKED", "Vault must be unlocked to read metadata.");
            } catch (Exception e) {
                promise.reject("INDEX_LOAD_ERROR", "Failed to decrypt vault metadata index.");
            } finally {
                if (dek != null) Arrays.fill(dek, (byte) 0);
            }
        });
    }

    @ReactMethod
    public void getEncryptedFileBase64(String fileId, Promise promise) {
        // Used only when user explicitly triggers encrypted cloud backup upload.
        // Returns raw CIPHERTEXT bytes (.ktv) — never plaintext.
        cryptoExecutor.execute(() -> {
            try {
                if (fileId == null || !fileId.matches("^[a-f0-9]{32}$")) {
                    promise.reject("INVALID_ID", "Invalid file ID.");
                    return;
                }
                File encFile = new File(getEncryptedDir(), fileId + ".ktv");
                if (!encFile.exists()) {
                    promise.reject("NOT_FOUND", "Encrypted file not found.");
                    return;
                }
                if (encFile.length() > 25L * 1024L * 1024L) {
                    promise.reject("TOO_LARGE", "Use streaming upload endpoint for encrypted files larger than 25 MB.");
                    return;
                }
                try (FileInputStream fis = new FileInputStream(encFile);
                     ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = fis.read(buf)) > 0) {
                        baos.write(buf, 0, n);
                    }
                    promise.resolve(Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP));
                }
            } catch (Exception e) {
                promise.reject("READ_ERROR", "Unable to read encrypted backup blob.");
            }
        });
    }

    @ReactMethod
    public void resetVault(Promise promise) {
        // Explicit recovery action for forgotten passcode: destroys keys and all encrypted vault contents.
        cryptoExecutor.execute(() -> {
            synchronized (sessionLock) {
                if (sessionDek != null) {
                    Arrays.fill(sessionDek, (byte) 0);
                    sessionDek = null;
                }
            }
            cleanupDecryptedCacheInternal();

            File encDir = new File(reactContext.getFilesDir(), ENCRYPTED_DIR);
            if (encDir.exists()) {
                File[] files = encDir.listFiles();
                if (files != null) {
                    for (File f : files) {
                        secureDeleteFile(f);
                    }
                }
            }

            deleteKeystoreAlias(MASTER_KEY_ALIAS);
            deleteKeystoreAlias(BIO_KEY_ALIAS);
            getPrefs().edit().clear().apply();
            promise.resolve(true);
        });
    }
}
