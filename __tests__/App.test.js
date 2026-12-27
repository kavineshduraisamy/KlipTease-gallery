import {
  formatDuration,
  formatFileSize,
  formatLockoutTime,
  getFileExtension,
  getResolutionLabel,
  isValidNumericPasscode,
  safeJsonParse,
} from '../src/utils/helpers';
import { buildThemeColors } from '../src/theme/colors';
import { DEFAULT_SETTINGS, PLAYBACK_SPEEDS } from '../src/utils/constants';

describe('KlipTease Gallery utility helpers', () => {
  test('formats file sizes accurately', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1024 * 1024 * 25)).toBe('25.0 MB');
    expect(formatFileSize(1024 * 1024 * 1024 * 2.5)).toBe('2.5 GB');
  });

  test('formats durations for mm:ss and hh:mm:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65000)).toBe('1:05');
    expect(formatDuration(3661000)).toBe('1:01:01');
  });

  test('detects resolution labels including 4K UHD', () => {
    expect(getResolutionLabel(3840, 2160)).toBe('4K UHD');
    expect(getResolutionLabel(1920, 1080)).toBe('1080p HD');
    expect(getResolutionLabel(1280, 720)).toBe('720p HD');
    expect(getResolutionLabel(0, 0)).toBe('Unknown');
  });

  test('validates strictly 4-digit numeric passcodes', () => {
    expect(isValidNumericPasscode('1234')).toBe(true);
    expect(isValidNumericPasscode('0000')).toBe(true);
    expect(isValidNumericPasscode('123')).toBe(false);
    expect(isValidNumericPasscode('12ab')).toBe(false);
    expect(isValidNumericPasscode('12345')).toBe(false);
  });

  test('extracts extensions from filename or mime type', () => {
    expect(getFileExtension('movie.MKV', 'video/x-matroska')).toBe('mkv');
    expect(getFileExtension('photo', 'image/jpeg')).toBe('jpg');
  });

  test('formats lockout countdown timers', () => {
    expect(formatLockoutTime(5000)).toBe('5s');
    expect(formatLockoutTime(65000)).toBe('1m 5s');
  });

  test('parses json safely with fallback', () => {
    expect(safeJsonParse('{"a":1}', {})).toEqual({ a: 1 });
    expect(safeJsonParse('{bad', [])).toEqual([]);
  });

  test('builds sharp red-and-black default theme with safe defaults', () => {
    const dark = buildThemeColors('dark', 'crimson');
    expect(dark.background).toBe('#08080A');
    expect(dark.card).toBe('#141418');
    expect(dark.primary).toBe('#E50914');
    expect(dark.secondary).toBe('#FF4D58');
    expect(DEFAULT_SETTINGS.accentColor).toBe('crimson');
    expect(DEFAULT_SETTINGS.cloudBackupEnabled).toBe(false);
    expect(PLAYBACK_SPEEDS).toContain(0.25);
    expect(PLAYBACK_SPEEDS).toContain(2.0);
  });
});
