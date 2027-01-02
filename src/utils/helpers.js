export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0 || Number.isNaN(bytes)) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatDuration(ms) {
  if (!ms || ms <= 0 || Number.isNaN(ms)) {
    return '0:00';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function formatSeconds(sec) {
  return formatDuration((sec || 0) * 1000);
}

export function formatDate(timestampMs) {
  if (!timestampMs) {
    return 'Unknown';
  }
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getResolutionLabel(width, height) {
  if (!width || !height) {
    return 'Unknown';
  }
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 7680 || minDim >= 4320) {
    return '8K UHD';
  }
  if (maxDim >= 3840 || minDim >= 2160) {
    return '4K UHD';
  }
  if (maxDim >= 2560 || minDim >= 1440) {
    return '2K QHD';
  }
  if (maxDim >= 1920 || minDim >= 1080) {
    return '1080p HD';
  }
  if (maxDim >= 1280 || minDim >= 720) {
    return '720p HD';
  }
  return `${width}×${height}`;
}

export function getFileExtension(fileName = '', mimeType = '') {
  const parts = fileName.split('.');
  if (parts.length > 1) {
    const ext = parts.pop().toLowerCase().trim();
    if (ext && /^[a-z0-9]{1,8}$/.test(ext)) {
      return ext;
    }
  }
  if (mimeType && mimeType.includes('/')) {
    const sub = mimeType.split('/')[1].toLowerCase().split(';')[0].trim();
    if (sub === 'jpeg') return 'jpg';
    if (/^[a-z0-9]{1,8}$/.test(sub)) return sub;
  }
  return 'bin';
}

export function formatLockoutTime(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  if (totalSec < 60) {
    return `${totalSec}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function isValidNumericPasscode(pin) {
  return typeof pin === 'string' && /^[0-9]{4}$/.test(pin);
}

export function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') {
    return fallback;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function groupMediaByFolder(items = [], fallbackName = 'Other') {
  const map = new Map();
  items.forEach((item) => {
    const rawName = typeof item?.bucketName === 'string' ? item.bucketName.trim() : '';
    const folderName = rawName || fallbackName;
    const key = folderName.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        id: `folder_${key.replace(/[^a-z0-9]+/g, '_')}`,
        name: folderName,
        items: [],
        totalSize: 0,
        totalDuration: 0,
        latestAdded: 0,
        coverItem: null,
        has4K: false,
      });
    }
    const folder = map.get(key);
    folder.items.push(item);
    folder.totalSize += item.size || 0;
    folder.totalDuration += item.duration || 0;
    if (item.is4K) folder.has4K = true;
    const added = item.dateAdded || item.dateModified || 0;
    if (!folder.coverItem || added > folder.latestAdded) {
      folder.latestAdded = added;
      folder.coverItem = item;
    }
  });
  return Array.from(map.values()).sort((a, b) => b.latestAdded - a.latestAdded || b.items.length - a.items.length);
}

export function classifyHomeAlbums(videos = [], images = []) {
  // Deduplicate by id and group strictly by each file's actual folder location
  // so no image or video is ever repeated across multiple Home tiles.
  const seen = new Set();
  const unique = [];
  [...videos, ...images].forEach((item) => {
    if (!item) return;
    const key = item.id || item.uri;
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    unique.push(item);
  });

  if (unique.length === 0) return [];

  const folders = groupMediaByFolder(unique, 'Other');
  return folders.map((folder, index) => {
    const sorted = [...folder.items].sort(
      (a, b) => (b.dateAdded || b.dateModified || 0) - (a.dateAdded || a.dateModified || 0),
    );
    return {
      id: folder.id,
      name: folder.name,
      items: sorted,
      count: sorted.length,
      coverItems: sorted.slice(0, 4),
      useCollage: index === 0 && sorted.length >= 2,
    };
  });
}
