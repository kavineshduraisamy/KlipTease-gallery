import React, { createContext, useContext, useMemo } from 'react';
import { buildThemeColors } from './colors';
import { typography, spacing, radii } from './typography';

const ThemeContext = createContext({
  colors: buildThemeColors('dark', 'crimson'),
  typography,
  spacing,
  radii,
  isDark: true,
});

export function ThemeProvider({ themeMode = 'dark', accentColor = 'crimson', children }) {
  const value = useMemo(() => {
    const colors = buildThemeColors(themeMode, accentColor);
    return {
      colors,
      typography,
      spacing,
      radii,
      isDark: themeMode !== 'light',
    };
  }, [themeMode, accentColor]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
