import React, { useCallback, useEffect, useState } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useTheme } from '../theme/ThemeContext';
import useMedia from '../hooks/useMedia';
import SettingsService from '../services/SettingsService';
import BottomNavigation from '../components/BottomNavigation';

import HomeScreen from '../screens/HomeScreen';
import VideosScreen from '../screens/VideosScreen';
import ImagesScreen from '../screens/ImagesScreen';
import SecureVaultScreen from '../screens/SecureVaultScreen';
import SettingsScreen from '../screens/SettingsScreen';
import VideoPlayerScreen from '../screens/VideoPlayerScreen';
import ImageViewerScreen from '../screens/ImageViewerScreen';
import PasscodeSetupScreen from '../screens/PasscodeSetupScreen';
import PasscodeUnlockScreen from '../screens/PasscodeUnlockScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function renderTabBar(props) {
  return <BottomNavigation {...props} />;
}

function MainTabs({ media, playbackPositions }) {
  return (
    <Tab.Navigator
      tabBar={renderTabBar}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home">
        {(props) => (
          <HomeScreen {...props} media={media} playbackPositions={playbackPositions} />
        )}
      </Tab.Screen>
      <Tab.Screen name="Images">
        {(props) => <ImagesScreen {...props} media={media} />}
      </Tab.Screen>
      <Tab.Screen name="Videos">
        {(props) => (
          <VideosScreen {...props} media={media} playbackPositions={playbackPositions} />
        )}
      </Tab.Screen>
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { colors, isDark } = useTheme();
  const media = useMedia();
  const [playbackPositions, setPlaybackPositions] = useState({});

  useEffect(() => {
    SettingsService.loadPlaybackPositions().then(setPlaybackPositions).catch(() => {});
  }, [media.recentVideos.length]);

  const handlePositionSaved = useCallback((mediaId, positionSec, durationSec) => {
    if (!mediaId) return;
    setPlaybackPositions((prev) => {
      if (durationSec > 0 && positionSec >= durationSec - 3) {
        if (!Object.prototype.hasOwnProperty.call(prev, mediaId)) return prev;
        const next = { ...prev };
        delete next[mediaId];
        return next;
      }
      if (positionSec > 1) {
        return {
          ...prev,
          [mediaId]: { position: positionSec, duration: durationSec || 0, updatedAt: Date.now() },
        };
      }
      return prev;
    });
  }, []);

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.background,
      card: colors.card,
      text: colors.text,
      border: colors.borderSubtle,
      primary: colors.primary,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="MainTabs">
          {(props) => (
            <MainTabs {...props} media={media} playbackPositions={playbackPositions} />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="SecureVault"
          options={{ animation: 'slide_from_right' }}
        >
          {(props) => (
            <SecureVaultScreen
              {...props}
              onMediaChanged={media.refresh}
              onMediaHidden={media.removeMediaLocally}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="VideoPlayer"
          options={{ animation: 'slide_from_bottom' }}
        >
          {(props) => (
            <VideoPlayerScreen
              {...props}
              playbackPositions={playbackPositions}
              onVideoPlayed={media.markVideoPlayed}
              onPositionSaved={handlePositionSaved}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="ImageViewer"
          options={{ animation: 'fade' }}
        >
          {(props) => (
            <ImageViewerScreen
              {...props}
              favorites={media.favorites}
              onToggleFavorite={media.toggleFavorite}
              onImageViewed={media.markImageViewed}
              onDeleteLocal={media.removeMediaLocally}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="PasscodeSetup"
          component={PasscodeSetupScreen}
          options={{ animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="PasscodeUnlock"
          component={PasscodeUnlockScreen}
          options={{ animation: 'slide_from_bottom' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
