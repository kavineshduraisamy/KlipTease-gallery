package com.klipteasegallery;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RecoverableSecurityException;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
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
import android.os.ParcelFileDescriptor;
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

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONObject;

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
                try {
                    p.resolve(readDocumentInfo(uri));
                } catch (Exception e) {
                    p.reject("PICK_ERROR", "Unable to read selected file (" + e.getClass().getSimpleName() + ").");
                }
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

    private String inferMimeFromName(String fileName) {
        if (fileName == null || !fileName.contains(".")) return null;
        String ext = fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase().trim();
        switch (ext) {
            case "mp4":
            case "m4v":
                return "video/mp4";
            case "mkv":
                return "video/x-matroska";
            case "mov":
                return "video/quicktime";
            case "avi":
                return "video/x-msvideo";
            case "webm":
                return "video/webm";
            case "3gp":
                return "video/3gpp";
            case "ts":
                return "video/mp2t";
            case "flv":
                return "video/x-flv";
            case "wmv":
                return "video/x-ms-wmv";
            case "jpg":
            case "jpeg":
                return "image/jpeg";
            case "png":
                return "image/png";
            case "webp":
                return "image/webp";
            case "gif":
                return "image/gif";
            case "bmp":
                return "image/bmp";
            case "heic":
                return "image/heic";
            case "heif":
                return "image/heif";
            case "avif":
                return "image/avif";
            default:
                return null;
        }
    }

    private WritableMap readDocumentInfo(Uri uri) {
        WritableMap map = Arguments.createMap();
        ContentResolver resolver = reactContext.getContentResolver();
        String name = null;
        long size = 0L;
        String mimeType = null;

        try {
            mimeType = resolver.getType(uri);
        } catch (Exception ignored) {
        }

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

        if (name == null || name.trim().isEmpty()) {
            String last = uri.getLastPathSegment();
            if (last != null && !last.trim().isEmpty()) {
                int slash = last.lastIndexOf('/');
                name = slash >= 0 ? last.substring(slash + 1) : last;
                int colon = name.lastIndexOf(':');
                if (colon >= 0 && colon < name.length() - 1) {
                    name = name.substring(colon + 1);
                }
            } else {
                name = "media_file";
            }
        }

        if (mimeType == null || mimeType.isEmpty() || "application/octet-stream".equals(mimeType)) {
            String inferred = inferMimeFromName(name);
            if (inferred != null) {
                mimeType = inferred;
            }
        }

        boolean isVideo = mimeType != null && mimeType.startsWith("video/");
        map.putString("uri", uri.toString());
        map.putString("fileName", name);
        map.putString("mimeType", mimeType != null && !mimeType.isEmpty() ? mimeType : (isVideo ? "video/mp4" : "image/jpeg"));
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
                long durMs = cursor.getLong(durCol);
                int width = cursor.getInt(wCol);
                int height = cursor.getInt(hCol);
                if (durMs <= 0 || width <= 0 || height <= 0) {
                    MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                    try {
                        mmr.setDataSource(reactContext, uri);
                        if (durMs <= 0) {
                            String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                            if (d != null) durMs = (long) Double.parseDouble(d);
                        }
                        if (width <= 0) {
                            String w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
                            if (w != null) width = Integer.parseInt(w);
                        }
                        if (height <= 0) {
                            String h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
                            if (h != null) height = Integer.parseInt(h);
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        try {
                            mmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                }
                WritableMap item = Arguments.createMap();
                item.putString("id", "vid_" + id);
                item.putString("uri", uri.toString());
                item.putString("fileName", cursor.getString(nameCol) != null ? cursor.getString(nameCol) : ("video_" + id));
                item.putDouble("size", (double) cursor.getLong(sizeCol));
                item.putDouble("duration", (double) Math.max(0L, durMs));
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
                long vaultBytes = dirSize(new File(reactContext.getFilesDir(), "vault_encrypted"))
                    + dirSize(new File(reactContext.getFilesDir(), "hidden_media"));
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
        activity.runOnUiThread(() -> {
            try {
                activity.startActivityForResult(intent, REQUEST_PICK_MEDIA);
            } catch (Exception e) {
                pickPromise = null;
                promise.reject("PICK_ERROR", "Unable to open file picker (" + e.getClass().getSimpleName() + ").");
            }
        });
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

    private Uri findMediaStoreByPathOrMeta(ContentResolver resolver, String filePath, String displayName, long fileSize) {
        // 1. Lookup by exact file path (_DATA) on Images then Video
        if (filePath != null && !filePath.isEmpty()) {
            Uri[] collections = new Uri[]{
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            };
            for (Uri col : collections) {
                try (Cursor c = resolver.query(
                    col,
                    new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.DATA + "=?",
                    new String[]{filePath},
                    null
                )) {
                    if (c != null && c.moveToFirst()) {
                        long id = c.getLong(0);
                        return ContentUris.withAppendedId(col, id);
                    }
                } catch (Exception ignored) {
                }
            }
        }

        // 2. Fallback lookup by DISPLAY_NAME + SIZE
        if (displayName != null && !displayName.isEmpty() && fileSize > 0) {
            Uri[] collections = new Uri[]{
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            };
            for (Uri col : collections) {
                try (Cursor c = resolver.query(
                    col,
                    new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.SIZE + "=?",
                    new String[]{displayName, String.valueOf(fileSize)},
                    null
                )) {
                    if (c != null && c.moveToFirst()) {
                        long id = c.getLong(0);
                        return ContentUris.withAppendedId(col, id);
                    }
                } catch (Exception ignored) {
                }
            }
        }
        return null;
    }

    private Uri resolveMediaStoreUri(Uri uri) {
        if (uri == null) return null;
        ContentResolver resolver = reactContext.getContentResolver();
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
            String authority = uri.getAuthority();
            String docId = null;
            try {
                docId = DocumentsContract.getDocumentId(uri);
            } catch (Exception ignored) {
            }

            if ("com.android.providers.media.documents".equals(authority) && docId != null) {
                try {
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
            } else if ("com.android.providers.downloads.documents".equals(authority) && docId != null) {
                if (docId.startsWith("raw:")) {
                    String rawPath = docId.substring(4);
                    Uri found = findMediaStoreByPathOrMeta(resolver, rawPath, null, 0);
                    if (found != null) return found;
                } else if (docId.startsWith("msf:")) {
                    try {
                        long id = Long.parseLong(docId.substring(4));
                        Uri imgUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
                        try (Cursor c = resolver.query(imgUri, new String[]{MediaStore.MediaColumns._ID}, null, null, null)) {
                            if (c != null && c.moveToFirst()) return imgUri;
                        } catch (Exception ignored) {
                        }
                        Uri vidUri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id);
                        try (Cursor c = resolver.query(vidUri, new String[]{MediaStore.MediaColumns._ID}, null, null, null)) {
                            if (c != null && c.moveToFirst()) return vidUri;
                        } catch (Exception ignored) {
                        }
                    } catch (Exception ignored) {
                    }
                }
            }
        }

        // Last-resort lookup by DISPLAY_NAME + SIZE (handles OEM galleries / Google Photos / File Managers)
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                String name = nameIdx >= 0 && !cursor.isNull(nameIdx) ? cursor.getString(nameIdx) : null;
                long size = sizeIdx >= 0 && !cursor.isNull(sizeIdx) ? cursor.getLong(sizeIdx) : 0L;
                Uri found = findMediaStoreByPathOrMeta(resolver, null, name, size);
                if (found != null) return found;
            }
        } catch (Exception ignored) {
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

            // 2. Try MediaStore.createDeleteRequest on Android 11+ (handles MediaStore, media.documents, downloads, & OEM URIs)
            Uri mediaUri = resolveMediaStoreUri(uri);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && mediaUri != null) {
                Activity activity = reactContext.getCurrentActivity();
                if (activity != null) {
                    try {
                        PendingIntent pi = MediaStore.createDeleteRequest(resolver, Collections.singletonList(mediaUri));
                        if (deletePromise != null) {
                            deletePromise.resolve(false);
                        }
                        deletePromise = promise;
                        activity.runOnUiThread(() -> {
                            try {
                                activity.startIntentSenderForResult(
                                    pi.getIntentSender(),
                                    REQUEST_DELETE_MEDIA,
                                    null, 0, 0, 0, null
                                );
                            } catch (Exception e) {
                                if (deletePromise != null) {
                                    Promise p = deletePromise;
                                    deletePromise = null;
                                    p.reject("DELETE_ERROR", "Unable to open delete confirmation (" + e.getClass().getSimpleName() + ").");
                                }
                            }
                        });
                        return;
                    } catch (Exception ignored) {
                        // Fall through to DocumentsContract / ContentResolver delete
                    }
                }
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

    // -------------------------------------------------------------------------
    // Hidden Album (OriginOS-style Private Space: separate Photos & Videos)
    // Stores media inside app-private filesDir/hidden_media/ with .nomedia so
    // gallery apps & file managers never index hidden files. Zero encryption
    // overhead — instant for large 4K videos and high-res photos.
    // -------------------------------------------------------------------------

    private final Object hiddenIndexLock = new Object();

    private File getHiddenRootDir() {
        File root = new File(reactContext.getFilesDir(), "hidden_media");
        if (!root.exists()) root.mkdirs();
        ensureNoMedia(root);
        return root;
    }

    private File getHiddenSubDir(String sub) {
        File dir = new File(getHiddenRootDir(), sub);
        if (!dir.exists()) dir.mkdirs();
        ensureNoMedia(dir);
        return dir;
    }

    private void ensureNoMedia(File dir) {
        File nomedia = new File(dir, ".nomedia");
        if (!nomedia.exists()) {
            try {
                nomedia.createNewFile();
            } catch (IOException ignored) {
            }
        }
    }

    private File getHiddenIndexFile() {
        return new File(getHiddenRootDir(), "hidden_index.json");
    }

    private JSONArray readHiddenIndex() {
        File indexFile = getHiddenIndexFile();
        if (!indexFile.exists()) return new JSONArray();
        try (FileInputStream fis = new FileInputStream(indexFile);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) > 0) {
                baos.write(buf, 0, n);
            }
            return new JSONArray(new String(baos.toByteArray(), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private void writeHiddenIndex(JSONArray arr) throws IOException {
        File indexFile = getHiddenIndexFile();
        File tmpFile = new File(getHiddenRootDir(), "hidden_index.json.tmp");
        try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
            fos.write(arr.toString().getBytes(StandardCharsets.UTF_8));
            fos.flush();
        }
        if (indexFile.exists()) indexFile.delete();
        if (!tmpFile.renameTo(indexFile)) {
            try (InputStream in = new FileInputStream(tmpFile);
                 OutputStream out = new FileOutputStream(indexFile)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }
            tmpFile.delete();
        }
    }

    private String sanitizeExtension(String fileName, String mimeType) {
        if (fileName != null && fileName.contains(".")) {
            String ext = fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase().trim();
            if (ext.matches("^[a-z0-9]{1,8}$")) {
                return ext;
            }
        }
        if (mimeType != null && mimeType.contains("/")) {
            String sub = mimeType.substring(mimeType.indexOf('/') + 1).toLowerCase().split(";")[0].trim();
            if ("jpeg".equals(sub)) return "jpg";
            if ("quicktime".equals(sub)) return "mov";
            if ("x-matroska".equals(sub)) return "mkv";
            if (sub.matches("^[a-z0-9]{1,8}$")) return sub;
        }
        return "bin";
    }

    private File generateHiddenThumb(File hiddenFile, String id, boolean isVideo) {
        File thumbFile = new File(getHiddenSubDir("thumbs"), id + ".jpg");
        Bitmap bmp = null;
        try {
            if (isVideo) {
                MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                try {
                    retriever.setDataSource(hiddenFile.getAbsolutePath());
                    bmp = retriever.getFrameAtTime(500_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                } catch (Exception ignored) {
                } finally {
                    try {
                        retriever.release();
                    } catch (Exception ignored) {
                    }
                }
            } else {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(hiddenFile.getAbsolutePath(), bounds);
                int sample = 1;
                while (Math.max(bounds.outWidth / sample, bounds.outHeight / sample) > 640) {
                    sample *= 2;
                }
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = sample;
                bmp = BitmapFactory.decodeFile(hiddenFile.getAbsolutePath(), opts);
            }
            if (bmp == null) return null;
            try (FileOutputStream fos = new FileOutputStream(thumbFile)) {
                bmp.compress(Bitmap.CompressFormat.JPEG, 80, fos);
                fos.flush();
            }
            return thumbFile;
        } catch (Throwable ignored) {
            return null;
        } finally {
            if (bmp != null && !bmp.isRecycled()) bmp.recycle();
        }
    }

    private WritableMap jsonToWritableMap(JSONObject obj) {
        WritableMap map = Arguments.createMap();
        map.putString("id", obj.optString("id"));
        map.putString("fileName", obj.optString("fileName"));
        map.putString("mediaType", obj.optString("mediaType"));
        map.putString("mimeType", obj.optString("mimeType"));
        map.putString("uri", obj.optString("uri"));
        map.putString("path", obj.optString("path"));
        map.putString("thumbnail", obj.optString("thumbnail", null));
        map.putDouble("size", obj.optDouble("size", 0));
        map.putDouble("duration", obj.optDouble("duration", 0));
        map.putInt("width", obj.optInt("width", 0));
        map.putInt("height", obj.optInt("height", 0));
        map.putBoolean("is4K", obj.optBoolean("is4K", false));
        map.putDouble("addedAt", obj.optDouble("addedAt", 0));
        map.putString("originalRelativePath", obj.optString("originalRelativePath", ""));
        return map;
    }

    private String normalizeRelativePath(String rawRel) {
        if (rawRel == null) return "";
        String clean = rawRel.replace('\\', '/').trim();
        while (clean.startsWith("/")) clean = clean.substring(1);
        if (clean.isEmpty()) return "";
        if (!clean.endsWith("/")) clean = clean + "/";
        return clean;
    }

    private String relativePathFromAbsolutePath(String absPath) {
        if (absPath == null || absPath.isEmpty()) return "";
        try {
            File f = new File(absPath);
            File parent = f.getParentFile();
            if (parent == null) return "";
            String parentPath = parent.getAbsolutePath().replace('\\', '/');
            String extRoot = Environment.getExternalStorageDirectory().getAbsolutePath().replace('\\', '/');
            if (parentPath.equals(extRoot)) return "";
            if (parentPath.startsWith(extRoot + "/")) {
                return normalizeRelativePath(parentPath.substring(extRoot.length() + 1));
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private void captureOriginalLocation(
        ContentResolver resolver,
        Uri sourceUri,
        String fileName,
        long fileSize,
        JSONObject entry
    ) {
        String origPath = "";
        String origRel = "";
        long origDateAdded = 0L;
        long origDateModified = 0L;

        if ("file".equals(sourceUri.getScheme()) && sourceUri.getPath() != null) {
            origPath = sourceUri.getPath();
            origRel = relativePathFromAbsolutePath(origPath);
        } else if (DocumentsContract.isDocumentUri(reactContext, sourceUri)
            && "com.android.providers.downloads.documents".equals(sourceUri.getAuthority())) {
            try {
                String docId = DocumentsContract.getDocumentId(sourceUri);
                if (docId != null && docId.startsWith("raw:")) {
                    origPath = docId.substring(4);
                    origRel = relativePathFromAbsolutePath(origPath);
                }
            } catch (Exception ignored) {
            }
        }

        Uri mediaUri = resolveMediaStoreUri(sourceUri);
        if (mediaUri == null && !origPath.isEmpty()) {
            mediaUri = findMediaStoreByPathOrMeta(resolver, origPath, fileName, fileSize);
        }
        if (mediaUri == null) {
            mediaUri = findMediaStoreByPathOrMeta(resolver, null, fileName, fileSize);
        }

        if (mediaUri != null) {
            String[] cols = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? new String[]{
                    MediaStore.MediaColumns.RELATIVE_PATH,
                    MediaStore.MediaColumns.DATA,
                    MediaStore.MediaColumns.DATE_ADDED,
                    MediaStore.MediaColumns.DATE_MODIFIED,
                }
                : new String[]{
                    MediaStore.MediaColumns.DATA,
                    MediaStore.MediaColumns.DATE_ADDED,
                    MediaStore.MediaColumns.DATE_MODIFIED,
                };
            try (Cursor c = resolver.query(mediaUri, cols, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        int relIdx = c.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH);
                        if (relIdx >= 0 && !c.isNull(relIdx)) {
                            origRel = normalizeRelativePath(c.getString(relIdx));
                        }
                    }
                    int dataIdx = c.getColumnIndex(MediaStore.MediaColumns.DATA);
                    if (dataIdx >= 0 && !c.isNull(dataIdx)) {
                        origPath = c.getString(dataIdx);
                        if (origRel.isEmpty()) {
                            origRel = relativePathFromAbsolutePath(origPath);
                        }
                    }
                    int addedIdx = c.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED);
                    if (addedIdx >= 0 && !c.isNull(addedIdx)) {
                        origDateAdded = c.getLong(addedIdx);
                    }
                    int modIdx = c.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED);
                    if (modIdx >= 0 && !c.isNull(modIdx)) {
                        origDateModified = c.getLong(modIdx);
                    }
                }
            } catch (Exception ignored) {
            }
        }

        try {
            if (!origRel.isEmpty()) entry.put("originalRelativePath", origRel);
            if (!origPath.isEmpty()) entry.put("originalPath", origPath);
            if (origDateAdded > 0) entry.put("originalDateAdded", origDateAdded);
            if (origDateModified > 0) entry.put("originalDateModified", origDateModified);
        } catch (Exception ignored) {
        }
    }

    private String queryDataPath(ContentResolver resolver, Uri uri) {
        try (Cursor c = resolver.query(uri, new String[]{MediaStore.MediaColumns.DATA}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) {
                return c.getString(0);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private InputStream openSourceStream(ContentResolver resolver, Uri sourceUri) throws IOException {
        if ("file".equals(sourceUri.getScheme()) && sourceUri.getPath() != null) {
            return new FileInputStream(new File(sourceUri.getPath()));
        }
        try {
            InputStream in = resolver.openInputStream(sourceUri);
            if (in != null) return in;
        } catch (Exception ignored) {
        }
        ParcelFileDescriptor pfd = resolver.openFileDescriptor(sourceUri, "r");
        if (pfd != null) {
            return new ParcelFileDescriptor.AutoCloseInputStream(pfd);
        }
        throw new IOException("Unable to open selected file.");
    }

    @ReactMethod
    public void hideMediaFile(
        String sourceUriString,
        String fileName,
        String mediaType,
        String mimeType,
        double duration,
        int width,
        int height,
        boolean removeOriginal,
        Promise promise
    ) {
        ioExecutor.execute(() -> {
            File destFile = null;
            File thumbFile = null;
            try {
                Uri sourceUri = Uri.parse(sourceUriString);
                ContentResolver resolver = reactContext.getContentResolver();
                boolean isVideo = "video".equals(mediaType)
                    || (mimeType != null && mimeType.startsWith("video/"));
                String safeType = isVideo ? "video" : "image";
                String safeMime = (mimeType != null && !mimeType.isEmpty())
                    ? mimeType
                    : (isVideo ? "video/mp4" : "image/jpeg");
                String safeName = (fileName != null && !fileName.trim().isEmpty())
                    ? fileName.trim()
                    : ((isVideo ? "video_" : "image_") + System.currentTimeMillis());
                String ext = sanitizeExtension(safeName, safeMime);
                String id = UUID.randomUUID().toString().replace("-", "");

                File targetDir = getHiddenSubDir(isVideo ? "videos" : "images");
                destFile = new File(targetDir, id + "." + ext);

                long copiedBytes = 0L;
                try (InputStream in = openSourceStream(resolver, sourceUri);
                     OutputStream out = new FileOutputStream(destFile)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        copiedBytes += n;
                    }
                    out.flush();
                }

                if (copiedBytes == 0L) {
                    destFile.delete();
                    promise.reject("EMPTY_FILE", "Selected file is empty.");
                    return;
                }

                // Read real dimensions/duration if missing (e.g., picked from document picker)
                int finalW = width;
                int finalH = height;
                double finalDur = duration;
                if (isVideo && (finalDur <= 0 || finalW <= 0 || finalH <= 0)) {
                    MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                    try {
                        mmr.setDataSource(destFile.getAbsolutePath());
                        if (finalDur <= 0) {
                            String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                            if (d != null) finalDur = Double.parseDouble(d);
                        }
                        if (finalW <= 0) {
                            String w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
                            if (w != null) finalW = Integer.parseInt(w);
                        }
                        if (finalH <= 0) {
                            String h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
                            if (h != null) finalH = Integer.parseInt(h);
                        }
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            mmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                } else if (!isVideo && (finalW <= 0 || finalH <= 0)) {
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(destFile.getAbsolutePath(), bounds);
                    if (bounds.outWidth > 0) finalW = bounds.outWidth;
                    if (bounds.outHeight > 0) finalH = bounds.outHeight;
                }

                thumbFile = generateHiddenThumb(destFile, id, isVideo);
                boolean is4K = Math.max(finalW, finalH) >= 3840 || Math.min(finalW, finalH) >= 2160;

                JSONObject entry = new JSONObject();
                entry.put("id", id);
                entry.put("fileName", safeName);
                entry.put("mediaType", safeType);
                entry.put("mimeType", safeMime);
                entry.put("path", destFile.getAbsolutePath());
                entry.put("uri", "file://" + destFile.getAbsolutePath());
                if (thumbFile != null && thumbFile.exists()) {
                    entry.put("thumbnail", "file://" + thumbFile.getAbsolutePath());
                }
                if (Double.isNaN(finalDur) || Double.isInfinite(finalDur) || finalDur < 0) {
                    finalDur = 0;
                }
                entry.put("size", copiedBytes);
                entry.put("duration", finalDur);
                entry.put("width", finalW);
                entry.put("height", finalH);
                entry.put("is4K", is4K);
                entry.put("addedAt", System.currentTimeMillis());
                captureOriginalLocation(resolver, sourceUri, safeName, copiedBytes, entry);

                synchronized (hiddenIndexLock) {
                    JSONArray arr = readHiddenIndex();
                    JSONArray next = new JSONArray();
                    next.put(entry);
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject existing = arr.optJSONObject(i);
                        if (existing != null && !id.equals(existing.optString("id"))) {
                            next.put(existing);
                        }
                    }
                    writeHiddenIndex(next);
                }

                boolean originalDeleted = false;
                if (removeOriginal) {
                    try {
                        if ("file".equals(sourceUri.getScheme()) && sourceUri.getPath() != null) {
                            File orig = new File(sourceUri.getPath());
                            originalDeleted = orig.delete();
                            if (originalDeleted) notifyMediaRemoved(orig.getAbsolutePath());
                        } else if (DocumentsContract.isDocumentUri(reactContext, sourceUri)) {
                            originalDeleted = DocumentsContract.deleteDocument(resolver, sourceUri);
                        } else if ("content".equals(sourceUri.getScheme())) {
                            originalDeleted = resolver.delete(sourceUri, null, null) > 0;
                        }
                    } catch (Exception ignored) {
                        // Android 11+ scoped storage triggers MediaStore.createDeleteRequest in JS
                        originalDeleted = false;
                    }
                }

                WritableMap res = Arguments.createMap();
                res.putMap("item", jsonToWritableMap(entry));
                res.putBoolean("originalDeleted", originalDeleted);
                promise.resolve(res);
            } catch (Exception e) {
                if (destFile != null && destFile.exists()) destFile.delete();
                if (thumbFile != null && thumbFile.exists()) thumbFile.delete();
                promise.reject(
                    "HIDE_ERROR",
                    "Unable to move file to Hidden Album (" + e.getClass().getSimpleName()
                        + (e.getMessage() != null && !e.getMessage().isEmpty() ? ": " + e.getMessage() : "")
                        + ")."
                );
            }
        });
    }

    @ReactMethod
    public void listHiddenMedia(Promise promise) {
        ioExecutor.execute(() -> {
            try {
                WritableArray all = Arguments.createArray();
                WritableArray images = Arguments.createArray();
                WritableArray videos = Arguments.createArray();
                synchronized (hiddenIndexLock) {
                    JSONArray arr = readHiddenIndex();
                    JSONArray cleaned = new JSONArray();
                    boolean dirty = false;
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject obj = arr.optJSONObject(i);
                        if (obj == null) continue;
                        File f = new File(obj.optString("path", ""));
                        if (!f.exists()) {
                            dirty = true;
                            continue;
                        }
                        cleaned.put(obj);
                        all.pushMap(jsonToWritableMap(obj));
                        if ("video".equals(obj.optString("mediaType"))) {
                            videos.pushMap(jsonToWritableMap(obj));
                        } else {
                            images.pushMap(jsonToWritableMap(obj));
                        }
                    }
                    if (dirty) {
                        writeHiddenIndex(cleaned);
                    }
                }
                WritableMap res = Arguments.createMap();
                res.putArray("items", all);
                res.putArray("images", images);
                res.putArray("videos", videos);
                promise.resolve(res);
            } catch (Exception e) {
                promise.reject("LIST_HIDDEN_ERROR", "Unable to read Hidden Album.");
            }
        });
    }

    @ReactMethod
    public void unhideMediaFile(String id, Promise promise) {
        ioExecutor.execute(() -> {
            try {
                JSONObject target = null;
                JSONArray remaining = new JSONArray();
                synchronized (hiddenIndexLock) {
                    JSONArray arr = readHiddenIndex();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject obj = arr.optJSONObject(i);
                        if (obj == null) continue;
                        if (id.equals(obj.optString("id"))) {
                            target = obj;
                        } else {
                            remaining.put(obj);
                        }
                    }
                }
                if (target == null) {
                    promise.reject("NOT_FOUND", "Hidden file not found.");
                    return;
                }
                File hiddenFile = new File(target.optString("path", ""));
                if (!hiddenFile.exists()) {
                    promise.reject("NOT_FOUND", "Hidden file is missing on disk.");
                    return;
                }

                boolean isVideo = "video".equals(target.optString("mediaType"));
                String fileName = target.optString("fileName", (isVideo ? "video_" : "image_") + System.currentTimeMillis());
                String mimeType = target.optString("mimeType", isVideo ? "video/mp4" : "image/jpeg");
                long durMs = (long) Math.max(0, target.optDouble("duration", 0));
                int width = Math.max(0, target.optInt("width", 0));
                int height = Math.max(0, target.optInt("height", 0));
                long origDateModified = target.optLong("originalDateModified", 0L);
                String origRelPath = normalizeRelativePath(target.optString("originalRelativePath", ""));
                String origPath = target.optString("originalPath", "");
                if (origRelPath.isEmpty() && !origPath.isEmpty()) {
                    origRelPath = relativePathFromAbsolutePath(origPath);
                }

                // Ensure real duration & dimensions are extracted before publishing back to MediaStore
                if (isVideo && (durMs <= 0 || width <= 0 || height <= 0)) {
                    MediaMetadataRetriever mmr = new MediaMetadataRetriever();
                    try {
                        mmr.setDataSource(hiddenFile.getAbsolutePath());
                        if (durMs <= 0) {
                            String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                            if (d != null) durMs = (long) Double.parseDouble(d);
                        }
                        if (width <= 0) {
                            String w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
                            if (w != null) width = Integer.parseInt(w);
                        }
                        if (height <= 0) {
                            String h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
                            if (h != null) height = Integer.parseInt(h);
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        try {
                            mmr.release();
                        } catch (Exception ignored) {
                        }
                    }
                } else if (!isVideo && (width <= 0 || height <= 0)) {
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(hiddenFile.getAbsolutePath(), bounds);
                    if (bounds.outWidth > 0) width = bounds.outWidth;
                    if (bounds.outHeight > 0) height = bounds.outHeight;
                }

                ContentResolver resolver = reactContext.getContentResolver();
                String fallbackRelPath = (isVideo ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/KlipTease/";
                String restoredAbsPath = null;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Uri inserted = null;
                    String[] relCandidates = (!origRelPath.isEmpty() && !origRelPath.equalsIgnoreCase(fallbackRelPath))
                        ? new String[]{origRelPath, fallbackRelPath}
                        : new String[]{fallbackRelPath};

                    for (String relCandidate : relCandidates) {
                        boolean isDownloadFolder = relCandidate.toLowerCase().startsWith("download");
                        Uri[] collections;
                        if (isDownloadFolder) {
                            collections = new Uri[]{
                                MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
                                isVideo
                                    ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                                    : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
                            };
                        } else {
                            collections = new Uri[]{
                                isVideo
                                    ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                                    : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
                            };
                        }

                        for (Uri col : collections) {
                            try {
                                ContentValues values = new ContentValues();
                                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relCandidate);
                                values.put(MediaStore.MediaColumns.SIZE, hiddenFile.length());
                                if (width > 0) values.put(MediaStore.MediaColumns.WIDTH, width);
                                if (height > 0) values.put(MediaStore.MediaColumns.HEIGHT, height);
                                if (isVideo && durMs > 0) values.put(MediaStore.Video.Media.DURATION, durMs);
                                if (origDateModified > 0) values.put(MediaStore.MediaColumns.DATE_MODIFIED, origDateModified);
                                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                                Uri attempt = resolver.insert(col, values);
                                if (attempt != null) {
                                    inserted = attempt;
                                    break;
                                }
                            } catch (Exception ignored) {
                            }
                        }
                        if (inserted != null) break;
                    }

                    if (inserted == null) {
                        throw new IOException("Unable to create gallery entry.");
                    }

                    try (InputStream in = new FileInputStream(hiddenFile);
                         OutputStream out = resolver.openOutputStream(inserted)) {
                        if (out == null) throw new IOException("Unable to write restored file.");
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                        }
                        out.flush();
                    }

                    ContentValues publish = new ContentValues();
                    publish.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    publish.put(MediaStore.MediaColumns.SIZE, hiddenFile.length());
                    if (width > 0) publish.put(MediaStore.MediaColumns.WIDTH, width);
                    if (height > 0) publish.put(MediaStore.MediaColumns.HEIGHT, height);
                    if (isVideo && durMs > 0) publish.put(MediaStore.Video.Media.DURATION, durMs);
                    if (origDateModified > 0) publish.put(MediaStore.MediaColumns.DATE_MODIFIED, origDateModified);
                    try {
                        resolver.update(inserted, publish, null, null);
                    } catch (Exception ignored) {
                        ContentValues minimal = new ContentValues();
                        minimal.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        resolver.update(inserted, minimal, null, null);
                    }
                    restoredAbsPath = queryDataPath(resolver, inserted);
                } else {
                    File pubDir = null;
                    if (!origPath.isEmpty()) {
                        File origParent = new File(origPath).getParentFile();
                        if (origParent != null && (origParent.exists() || origParent.mkdirs()) && origParent.canWrite()) {
                            pubDir = origParent;
                        }
                    }
                    if (pubDir == null) {
                        pubDir = new File(
                            Environment.getExternalStoragePublicDirectory(
                                isVideo ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES
                            ),
                            "KlipTease"
                        );
                    }
                    if (!pubDir.exists()) pubDir.mkdirs();
                    File dest = new File(pubDir, fileName);
                    if (dest.exists()) {
                        dest = new File(pubDir, System.currentTimeMillis() + "_" + fileName);
                    }
                    try (InputStream in = new FileInputStream(hiddenFile);
                         OutputStream out = new FileOutputStream(dest)) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                        }
                        out.flush();
                    }
                    if (origDateModified > 0) {
                        dest.setLastModified(origDateModified * 1000L);
                    }
                    restoredAbsPath = dest.getAbsolutePath();
                }

                // Force MediaStore to index duration/resolution/thumbnail for the restored file
                if (restoredAbsPath != null && !restoredAbsPath.isEmpty()) {
                    try {
                        MediaScannerConnection.scanFile(
                            reactContext,
                            new String[]{restoredAbsPath},
                            new String[]{mimeType},
                            null
                        );
                    } catch (Exception ignored) {
                    }
                }

                // Remove hidden copy & thumbnail after successful restore
                hiddenFile.delete();
                File thumb = new File(getHiddenSubDir("thumbs"), id + ".jpg");
                if (thumb.exists()) thumb.delete();

                synchronized (hiddenIndexLock) {
                    writeHiddenIndex(remaining);
                }
                promise.resolve(true);
            } catch (Exception e) {
                promise.reject("UNHIDE_ERROR", "Unable to restore file (" + e.getClass().getSimpleName() + ").");
            }
        });
    }

    @ReactMethod
    public void deleteHiddenMedia(String id, Promise promise) {
        ioExecutor.execute(() -> {
            try {
                synchronized (hiddenIndexLock) {
                    JSONArray arr = readHiddenIndex();
                    JSONArray remaining = new JSONArray();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject obj = arr.optJSONObject(i);
                        if (obj == null) continue;
                        if (id.equals(obj.optString("id"))) {
                            File f = new File(obj.optString("path", ""));
                            if (f.exists()) f.delete();
                            File thumb = new File(getHiddenSubDir("thumbs"), id + ".jpg");
                            if (thumb.exists()) thumb.delete();
                        } else {
                            remaining.put(obj);
                        }
                    }
                    writeHiddenIndex(remaining);
                }
                promise.resolve(true);
            } catch (Exception e) {
                promise.reject("DELETE_HIDDEN_ERROR", "Unable to delete hidden file.");
            }
        });
    }
}
