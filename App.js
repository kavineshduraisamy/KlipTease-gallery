import React, { useCallback, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsProvider, useSettings } from './src/hooks/useSettings';
import { VaultProvider } from './src/hooks/usePasscode';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import AppNavigator from './src/navigation/AppNavigator';
import SplashScreen from './src/components/SplashScreen';
import { DialogProvider } from './src/components/CustomDialog';

function ThemedShell() {
  const { settings } = useSettings();
  return (
    <ThemeProvider themeMode={settings.themeMode} accentColor={settings.accentColor}>
      <DialogProvider>
        <StatusShell />
      </DialogProvider>
    </ThemeProvider>
  );
}

function StatusShell() {
  const { colors, isDark } = useTheme();
  const [showSplash, setShowSplash] = useState(true);
  const handleFinish = useCallback(() => setShowSplash(false), []);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <AppNavigator />
      {showSplash ? <SplashScreen onFinish={handleFinish} /> : null}
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SettingsProvider>
          <VaultProvider>
            <ThemedShell />
          </VaultProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
