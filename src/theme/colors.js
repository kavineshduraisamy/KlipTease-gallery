export const ACCENT_PRESETS = [
  { id: 'crimson', name: 'Crimson Red', primary: '#E50914', secondary: '#FF4D58' },
  { id: 'scarlet', name: 'Blood Scarlet', primary: '#DC2626', secondary: '#F97316' },
  { id: 'amber', name: 'Cinema Gold', primary: '#F59E0B', secondary: '#FDE047' },
  { id: 'cyan', name: 'Laser Cyan', primary: '#00D4FF', secondary: '#38BDF8' },
  { id: 'emerald', name: 'Signal Green', primary: '#10B981', secondary: '#34D399' },
  { id: 'violet', name: 'Electric Violet', primary: '#7C5CFF', secondary: '#00D4FF' },
];

export const DARK_COLORS = {
  mode: 'dark',
  background: '#08080A',
  surface: '#0E0E12',
  card: '#141418',
  cardElevated: '#1C1C22',
  border: '#2B2B35',
  borderSubtle: '#1E1E26',
  primary: '#E50914',
  secondary: '#FF4D58',
  primarySoft: 'rgba(229, 9, 20, 0.16)',
  secondarySoft: 'rgba(255, 77, 88, 0.14)',
  text: '#F7F7F9',
  textSecondary: '#A3A3B2',
  textMuted: '#6A6A7A',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.14)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  danger: '#FF2A36',
  dangerSoft: 'rgba(255, 42, 54, 0.16)',
  overlay: 'rgba(6, 6, 8, 0.92)',
  scrim: 'rgba(0, 0, 0, 0.65)',
  tabBar: '#0B0B0F',
  badge4k: '#E50914',
  white: '#FFFFFF',
  black: '#000000',
};

export const LIGHT_COLORS = {
  mode: 'light',
  background: '#F5F5F7',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  cardElevated: '#ECECEF',
  border: '#D4D4DC',
  borderSubtle: '#E4E4EA',
  primary: '#E50914',
  secondary: '#B91C1C',
  primarySoft: 'rgba(229, 9, 20, 0.10)',
  secondarySoft: 'rgba(185, 28, 28, 0.10)',
  text: '#09090B',
  textSecondary: '#4B4B57',
  textMuted: '#7B7B8A',
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.10)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.10)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  overlay: 'rgba(245, 245, 247, 0.94)',
  scrim: 'rgba(0, 0, 0, 0.5)',
  tabBar: '#FFFFFF',
  badge4k: '#E50914',
  white: '#FFFFFF',
  black: '#000000',
};

export function buildThemeColors(themeMode = 'dark', accentId = 'crimson') {
  const base = themeMode === 'light' ? LIGHT_COLORS : DARK_COLORS;
  const preset = ACCENT_PRESETS.find((p) => p.id === accentId) || ACCENT_PRESETS[0];
  return {
    ...base,
    primary: preset.primary,
    secondary: preset.secondary,
    primarySoft: hexToRgba(preset.primary, themeMode === 'light' ? 0.10 : 0.16),
    secondarySoft: hexToRgba(preset.secondary, themeMode === 'light' ? 0.10 : 0.14),
    badge4k: preset.primary,
  };
}

export function hexToRgba(hex, alpha) {
  const cleaned = hex.replace('#', '');
  const r = parseInt(cleaned.substring(0, 2), 16);
  const g = parseInt(cleaned.substring(2, 4), 16);
  const b = parseInt(cleaned.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
