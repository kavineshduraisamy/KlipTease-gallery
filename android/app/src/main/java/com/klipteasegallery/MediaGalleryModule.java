package com.klipteasegallery;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RecoverableSecurityException;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Rational;
import android.util.Size;
import android.view.Window;
import android.view.WindowManager;

import androidx.annotation.NonNull;
import androidx.core.content.FileProvider;

import com.facebook.react.bridge.ActivityEventListener;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.BaseActivityEventListener;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Android module for MediaStore indexing, thumbnails, document picking,
 * storage analytics, brightness/volume control, orientation, PiP, secure screen flag,
 * and honest hardware 4K codec capability detection.
 */
public class MediaGalleryModule extends ReactContextBaseJavaModule {

    private static final String MODULE_NAME = "MediaGalleryModule";
    private static final int REQUEST_PICK_MEDIA = 4101;
    private static final int REQUEST_DELETE_MEDIA = 4102;

    private final ReactApplicationContext reactContext;
    private final ExecutorService ioExecutor = Executors.newFixedThreadPool(2);
    private Promise pickPromise = null;
    private Promise deletePromise = null;

    private final ActivityEventListener activityEventListener = new BaseActivityEventListener() {
        @Override
        public void onActivityResult(Activity activity, int requestCode, int resultCode, Intent data) {
            if (requestCode == REQUEST_PICK_MEDIA && pickPromise != null) {
                Promise p = pickPromise;
                pickPromise = null;
                if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
                    p.resolve(null);
                    return;
                }
                Uri uri = data.getData();
                int grantedFlags = data.getFlags();
                if ((grantedFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) {
                    try {
                        reactContext.getContentResolver().takePersistableUriPermission(
                            uri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                        );
                    } catch (Exception ignored) {
                    }
                }
                if ((grantedFlags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
                    try {
                        reactContext.getContentResolver().takePersistableUriPermission(
                            uri,
                            Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        );
                    } catch (Exception ignored) {
                    }
                }
                p.resolve(readDocumentInfo(uri));
            } else if (requestCode == REQUEST_DELETE_MEDIA && deletePromise != null) {
                Promise p = deletePromise;
                deletePromise = null;
                p.resolve(resultCode == Activity.RESULT_OK);
            }
        }
    };

    public MediaGalleryModule(ReactApplicationContext context) {
        super(context);
        this.reactContext = context;
        this.reactContext.addActivityEventListener(activityEventListener);
    }

    @NonNull
    @Override
    public String getName() {
        return MODULE_NAME;
    }

    private WritableMap readDocumentInfo(Uri uri) {
        WritableMap map = Arguments.createMap();
        ContentResolver resolver = reactContext.getContentResolver();
        String name = "media_file";
        long size = 0L;
        String mimeType = resolver.getType(uri);

        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                    name = cursor.getString(nameIdx);
                }
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                    size = cursor.getLong(sizeIdx);
                }
            }
        } catch (Exception ignored) {
        }

        boolean isVideo = mimeType != null && mimeType.startsWith("video/");
        map.putString("uri", uri.toString());
        map.putString("fileName", name);
        map.putString("mimeType", mimeType != null ? mimeType : (isVideo ? "video/mp4" : "image/jpeg"));
        map.putDouble("size", (double) size);
        map.putString("mediaType", isVideo ? "video" : "image");
        return map;
    }

    @ReactMethod
    public void scanMedia(Promise promise) {
        ioExecutor.execute(() -> {
            try {
                WritableArray videos = queryVideos();
                WritableArray images = queryImages();
                WritableMap result = Arguments.createMap();
                result.putArray("videos", videos);
                result.putArray("images", images);
                promise.resolve(result);
            } catch (Exception e) {
                promise.reject("SCAN_ERROR", "Unable to index device media.");
            }
        });
    }

    private WritableArray queryVideos() {
        WritableArray list = Arguments.createArray();
        ContentResolver resolver = reactContext.getContentResolver();
        Uri collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            : MediaStore.Video.Media.EXTERNAL_CONTENT_URI;

        String[] projection = new String[]{
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.WIDTH,
            MediaStore.Video.Media.HEIGHT,
            MediaStore.Video.Media.MIME_TYPE,
            MediaStore.Video.Media.DATE_ADDED,
            MediaStore.Video.Media.DATE_MODIFIED,
            MediaStore.Video.Media.BUCKET_DISPLAY_NAME,
        };

        String sortOrder = MediaStore.Video.Media.DATE_ADDED + " DESC";
        try (Cursor cursor = resolver.query(collection, projection, null, null, sortOrder)) {
            if (cursor == null) {
                return list;
            }
            int idCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID);
            int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME);
            int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE);
            int durCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION);
            int wCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.WIDTH);
            int hCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.HEIGHT);
            int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.MIME_TYPE);
            int addedCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_ADDED);
            int modCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_MODIFIED);
            int bucketCol = cursor.getColumnIndex(MediaStore.Video.Media.BUCKET_DISPLAY_NAME);

            int count = 0;
            while (cursor.moveToNext() && count < 500) {
                long id = cursor.getLong(idCol);
                Uri uri = ContentUris.withAppendedId(collection, id);
                int width = cursor.getInt(wCol);
                int height = cursor.getInt(hCol);
                WritableMap item = Arguments.createMap();
                item.putString("id", "vid_" + id);
                item.putString("uri", uri.toString());
                item.putString("fileName", cursor.getString(nameCol) != null ? cursor.getString(nameCol) : ("video_" + id));
                item.putDouble("size", (double) cursor.getLong(sizeCol));
                item.putDouble("duration", (double) cursor.getLong(durCol));
                item.putInt("width", width);
                item.putInt("height", height);
                item.putBoolean("is4K", Math.max(width, height) >= 3840 || Math.min(width, height) >= 2160);
                item.putString("mimeType", cursor.getString(mimeCol) != null ? cursor.getString(mimeCol) : "video/mp4");
                item.putDouble("dateAdded", (double) cursor.getLong(addedCol) * 1000.0);
                item.putDouble("dateModified", (double) cursor.getLong(modCol) * 1000.0);
                item.putString("bucketName", bucketCol >= 0 && cursor.getString(bucketCol) != null ? cursor.getString(bucketCol) : "Videos");
                item.putString("mediaType", "video");
                list.pushMap(item);
                count++;
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    private WritableArray queryImages() {
        WritableArray list = Arguments.createArray();
        ContentResolver resolver = reactContext.getContentResolver();
        Uri collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;

        String[] projection = new String[]{
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.MIME_TYPE,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.DATE_MODIFIED,
            MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
        };

        String sortOrder = MediaStore.Images.Media.DATE_ADDED + " DESC";
        try (Cursor cursor = resolver.query(collection, projection, null, null, sortOrder)) {
            if (cursor == null) {
                return list;
            }
            int idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID);
            int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME);
            int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE);
            int wCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH);
            int hCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT);
            int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE);
            int addedCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED);
            int modCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED);
            int bucketCol = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_DISPLAY_NAME);

            int count = 0;
            while (cursor.moveToNext() && count < 800) {
                long id = cursor.getLong(idCol);
                Uri uri = ContentUris.withAppendedId(collection, id);
                int width = cursor.getInt(wCol);
                int height = cursor.getInt(hCol);
                WritableMap item = Arguments.createMap();
                item.putString("id", "img_" + id);
                item.putString("uri", uri.toString());
                item.putString("fileName", cursor.getString(nameCol) != null ? cursor.getString(nameCol) : ("image_" + id));
                item.putDouble("size", (double) cursor.getLong(sizeCol));
                item.putDouble("duration", 0.0);
                item.putInt("width", width);
                item.putInt("height", height);
                item.putBoolean("is4K", Math.max(width, height) >= 3840 || Math.min(width, height) >= 2160);
                item.putString("mimeType", cursor.getString(mimeCol) != null ? cursor.getString(mimeCol) : "image/jpeg");
                item.putDouble("dateAdded", (double) cursor.getLong(addedCol) * 1000.0);
                item.putDouble("dateModified", (double) cursor.getLong(modCol) * 1000.0);
                item.putString("bucketName", bucketCol >= 0 && cursor.getString(bucketCol) != null ? cursor.getString(bucketCol) : "Photos");
                item.putString("mediaType", "image");
                list.pushMap(item);
                count++;
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    @ReactMethod
    public void getThumbnail(String uriString, String mediaId, boolean isVideo, Promise promise) {
        ioExecutor.execute(() -> {
            try {
                File thumbDir = new File(reactContext.getCacheDir(), "thumbs");
                if (!thumbDir.exists()) thumbDir.mkdirs();
                String safeId = mediaId.replaceAll("[^a-zA-Z0-9_-]", "_");
                File outFile = new File(thumbDir, safeId + ".jpg");
                if (outFile.exists() && outFile.length() > 0) {
                    promise.resolve("file://" + outFile.getAbsolutePath());
                    return;
                }

                Uri uri = Uri.parse(uriString);
                Bitmap bmp = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        bmp = reactContext.getContentResolver().loadThumbnail(uri, new Size(480, 320), null);
                    } catch (Exception ignored) {
                    }
                }
                if (bmp == null && isVideo) {
                    MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                    try {
                        retriever.setDataSource(reactContext, uri);
                        bmp = retriever.getFrameAtTime(1_000_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            retriever.release();
                        } catch (Exception ignored) {
                        }
                    }
                }
                if (bmp == null && !isVideo) {
                    try (InputStream is = reactContext.getContentResolver().openInputStream(uri)) {
                        BitmapFactory.Options opts = new BitmapFactory.Options();
                        opts.inSampleSize = 4;
                        bmp = BitmapFactory.decodeStream(is, null, opts);
                    } catch (Exception ignored) {
                    }
                }

                if (bmp == null) {
                    promise.resolve(null);
                    return;
                }
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    bmp.compress(Bitmap.CompressFormat.JPEG, 78, fos);
                    fos.flush();
                }
                bmp.recycle();
                promise.resolve("file://" + outFile.getAbsolutePath());
            } catch (Exception e) {
                promise.resolve(null);
            }
        });
    }

    @ReactMethod
    public void getStorageStats(Promise promise) {
        ioExecutor.execute(() -> {
            try {
                StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
                long totalDevice = stat.getTotalBytes();
                long freeDevice = stat.getAvailableBytes();
                long usedDevice = Math.max(0L, totalDevice - freeDevice);

                long appFiles = dirSize(reactContext.getFilesDir());
                long cacheBytes = dirSize(reactContext.getCacheDir());
                long vaultBytes = dirSize(new File(reactContext.getFilesDir(), "vault_encrypted"));
                long tempDecryptedBytes = dirSize(new File(reactContext.getCacheDir(), "vault_decrypted"));

                WritableMap res = Arguments.createMap();
                res.putDouble("totalDeviceBytes", (double) totalDevice);
                res.putDouble("freeDeviceBytes", (double) freeDevice);
                res.putDouble("usedDeviceBytes", (double) usedDevice);
                res.putDouble("appStorageBytes", (double) (appFiles + cacheBytes));
                res.putDouble("cacheBytes", (double) cacheBytes);
                res.putDouble("vaultBytes", (double) vaultBytes);
                res.putDouble("tempDecryptedBytes", (double) tempDecryptedBytes);
                promise.resolve(res);
            } catch (Exception e) {
                promise.reject("STORAGE_ERROR", "Unable to read storage stats.");
            }
        });
    }

    private long dirSize(File dir) {
        if (dir == null || !dir.exists()) return 0L;
        if (dir.isFile()) return dir.length();
        long sum = 0L;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File child : children) {
                sum += dirSize(child);
            }
        }
        return sum;
    }

    private void clearDirContents(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File child : children) {
                if (child.isDirectory()) {
                    clearDirContents(child);
                }
                if (!".nomedia".equals(child.getName())) {
                    child.delete();
                }
            }
        }
    }

    @ReactMethod
    public void clearCache(Promise promise) {
        ioExecutor.execute(() -> {
            clearDirContents(new File(reactContext.getCacheDir(), "thumbs"));
            clearDirContents(new File(reactContext.getCacheDir(), "vault_decrypted"));
            clearDirContents(new File(reactContext.getFilesDir(), "exports"));
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void pickMediaFile(String mimeFilter, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active screen available for file picker.");
            return;
        }
        if (pickPromise != null) {
            pickPromise.resolve(null);
        }
        pickPromise = promise;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeFilter != null && !mimeFilter.isEmpty() ? mimeFilter : "*/*");
        if (mimeFilter == null || "*/*".equals(mimeFilter)) {
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
        }
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        activity.startActivityForResult(intent, REQUEST_PICK_MEDIA);
    }

    @ReactMethod
    public void shareFile(String uriString, String mimeType, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No active screen available.");
            return;
        }
        try {
            Uri uri = Uri.parse(uriString);
            if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
                File f = new File(uri.getPath());
                uri = FileProvider.getUriForFile(
                    reactContext,
                    reactContext.getPackageName() + ".fileprovider",
                    f
                );
            }
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType(mimeType != null ? mimeType : "*/*");
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(share, "Share Media");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(chooser);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("SHARE_ERROR", "Unable to share this file.");
        }
    }

    private Uri resolveMediaStoreUri(Uri uri) {
        if (uri == null) return null;
        if ("content".equals(uri.getScheme()) && "media".equals(uri.getAuthority())) {
            return uri;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && DocumentsContract.isDocumentUri(reactContext, uri)) {
            try {
                Uri mediaUri = MediaStore.getMediaUri(reactContext, uri);
                if (mediaUri != null) {
                    return mediaUri;
                }
            } catch (Exception ignored) {
            }
            // Fallback manual mapping for com.android.providers.media.documents URIs
            if ("com.android.providers.media.documents".equals(uri.getAuthority())) {
                try {
                    String docId = DocumentsContract.getDocumentId(uri);
                    String[] parts = docId.split(":");
                    if (parts.length == 2) {
                        String type = parts[0];
                        long id = Long.parseLong(parts[1]);
                        if ("image".equals(type)) {
                            return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
                        } else if ("video".equals(type)) {
                            return ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id);
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        }
        return null;
    }

    private void notifyMediaRemoved(String path) {
        if (path == null || path.isEmpty()) return;
        try {
            MediaScannerConnection.scanFile(reactContext, new String[]{path}, null, null);
        } catch (Exception ignored) {
        }
    }

    @ReactMethod
    public void deleteMediaItem(String uriString, Promise promise) {
        try {
            Uri uri = Uri.parse(uriString);
            ContentResolver resolver = reactContext.getContentResolver();

            // 1. Direct file:// path deletion
            if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
                File f = new File(uri.getPath());
                boolean deleted = f.exists() && f.delete();
                if (deleted) {
                    notifyMediaRemoved(f.getAbsolutePath());
                }
                promise.resolve(deleted);
                return;
            }

            // 2. Try MediaStore.createDeleteRequest on Android 11+ (handles MediaStore & media.documents URIs)
            Uri mediaUri = resolveMediaStoreUri(uri);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && mediaUri != null) {
                Activity activity = reactContext.getCurrentActivity();
                if (activity == null) {
                    promise.reject("NO_ACTIVITY", "No activity available for delete confirmation.");
                    return;
                }
                if (deletePromise != null) {
                    deletePromise.resolve(false);
                }
                deletePromise = promise;
                PendingIntent pi = MediaStore.createDeleteRequest(resolver, Collections.singletonList(mediaUri));
                activity.startIntentSenderForResult(
                    pi.getIntentSender(),
                    REQUEST_DELETE_MEDIA,
                    null, 0, 0, 0, null
                );
                return;
            }

            // 3. Try DocumentsContract.deleteDocument for SAF/Downloads/File Manager URIs
            if (DocumentsContract.isDocumentUri(reactContext, uri)) {
                try {
                    if (DocumentsContract.deleteDocument(resolver, uri)) {
                        promise.resolve(true);
                        return;
                    }
                } catch (Exception ignored) {
                }
            }

            // 4. Legacy / direct ContentResolver delete
            Uri target = mediaUri != null ? mediaUri : uri;
            int deleted = resolver.delete(target, null, null);
            promise.resolve(deleted > 0);
        } catch (RecoverableSecurityException e) {
            promise.reject("NEEDS_PERMISSION", "System permission required to delete this file.");
        } catch (Exception e) {
            promise.reject("DELETE_ERROR", "Unable to delete this media file.");
        }
    }

    @ReactMethod
    public void getBrightness(Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.resolve(0.7);
            return;
        }
        activity.runOnUiThread(() -> {
            WindowManager.LayoutParams lp = activity.getWindow().getAttributes();
            float b = lp.screenBrightness;
            promise.resolve(b < 0 ? 0.7 : (double) b);
        });
    }

    @ReactMethod
    public void setBrightness(double value, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.resolve(false);
            return;
        }
        float clamped = value < 0 ? -1.0f : (float) Math.max(0.05, Math.min(1.0, value));
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.screenBrightness = clamped;
            window.setAttributes(lp);
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void getVolume(Promise promise) {
        AudioManager am = (AudioManager) reactContext.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) {
            promise.resolve(0.5);
            return;
        }
        int current = am.getStreamVolume(AudioManager.STREAM_MUSIC);
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        promise.resolve(max > 0 ? (double) current / (double) max : 0.5);
    }

    @ReactMethod
    public void setVolume(double value, Promise promise) {
        AudioManager am = (AudioManager) reactContext.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) {
            promise.resolve(false);
            return;
        }
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        int target = (int) Math.round(Math.max(0.0, Math.min(1.0, value)) * max);
        am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0);
        promise.resolve(true);
    }

    @ReactMethod
    public void setOrientation(String mode, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.resolve(false);
            return;
        }
        activity.runOnUiThread(() -> {
            int orient = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
            if ("landscape".equals(mode)) {
                orient = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
            } else if ("portrait".equals(mode)) {
                orient = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
            } else if ("sensor".equals(mode)) {
                orient = ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR;
            }
            activity.setRequestedOrientation(orient);
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void enterPictureInPicture(int width, int height, Promise promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(false);
            return;
        }
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.resolve(false);
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                int w = Math.max(1, width > 0 ? width : 16);
                int h = Math.max(1, height > 0 ? height : 9);
                double ratio = (double) w / (double) h;
                if (ratio < 0.42) {
                    w = 42; h = 100;
                } else if (ratio > 2.38) {
                    w = 238; h = 100;
                }
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(w, h))
                    .build();
                promise.resolve(activity.enterPictureInPictureMode(params));
            } catch (Exception e) {
                promise.resolve(false);
            }
        });
    }

    @ReactMethod
    public void setSecureScreen(boolean enabled, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.resolve(false);
            return;
        }
        activity.runOnUiThread(() -> {
            if (enabled) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            promise.resolve(true);
        });
    }

    @ReactMethod
    public void getVideoCodecCapabilities(Promise promise) {
        ioExecutor.execute(() -> {
            try {
                boolean h2644k = false;
                boolean hevc4k = false;
                boolean vp94k = false;
                boolean av14k = false;
                MediaCodecList list = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
                for (MediaCodecInfo info : list.getCodecInfos()) {
                    if (info.isEncoder()) continue;
                    boolean isHardware = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? info.isHardwareAccelerated()
                        : !info.getName().toLowerCase().startsWith("omx.google.");
                    if (!isHardware) continue;
                    for (String type : info.getSupportedTypes()) {
                        try {
                            MediaCodecInfo.VideoCapabilities vc = info.getCapabilitiesForType(type).getVideoCapabilities();
                            if (vc != null && vc.isSizeSupported(3840, 2160)) {
                                if ("video/avc".equalsIgnoreCase(type)) h2644k = true;
                                if ("video/hevc".equalsIgnoreCase(type)) hevc4k = true;
                                if ("video/x-vnd.on2.vp9".equalsIgnoreCase(type)) vp94k = true;
                                if ("video/av01".equalsIgnoreCase(type)) av14k = true;
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
                WritableMap res = Arguments.createMap();
                res.putBoolean("h264_4k", h2644k);
                res.putBoolean("hevc_4k", hevc4k);
                res.putBoolean("vp9_4k", vp94k);
                res.putBoolean("av1_4k", av14k);
                res.putBoolean("any4kHardware", h2644k || hevc4k || vp94k || av14k);
                res.putInt("androidSdkInt", Build.VERSION.SDK_INT);
                promise.resolve(res);
            } catch (Exception e) {
                promise.reject("CODEC_ERROR", "Unable to inspect hardware video decoders.");
            }
        });
    }

    @ReactMethod
    public void isOnline(Promise promise) {
        try {
            ConnectivityManager cm = (ConnectivityManager) reactContext.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) {
                promise.resolve(false);
                return;
            }
            Network network = cm.getActiveNetwork();
            if (network == null) {
                promise.resolve(false);
                return;
            }
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            boolean connected = caps != null
                && (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED));
            promise.resolve(connected);
        } catch (Exception e) {
            promise.resolve(false);
        }
    }
}
