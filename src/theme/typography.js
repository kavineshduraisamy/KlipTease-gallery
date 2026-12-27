import { Platform } from 'react-native';

const fontFamily = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

export const typography = {
  display: {
    fontFamily,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 33,
  },
  title: {
    fontFamily,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.4,
    lineHeight: 27,
  },
  heading: {
    fontFamily,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
    lineHeight: 21,
  },
  subtitle: {
    fontFamily,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.15,
    lineHeight: 19,
  },
  body: {
    fontFamily,
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
  },
  bodyMedium: {
    fontFamily,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  caption: {
    fontFamily,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
    lineHeight: 16,
  },
  micro: {
    fontFamily,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    lineHeight: 13,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

// Slightly rounded modern architectural geometry across the entire app
export const radii = {
  sm: 3,
  md: 4,
  lg: 6,
  xl: 6,
  pill: 5,
};
