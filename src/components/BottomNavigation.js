import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';

const TAB_CONFIG = {
  Home: { label: 'HOME', icon: 'home' },
  Videos: { label: 'VIDEOS', icon: 'video' },
  Images: { label: 'IMAGES', icon: 'image' },
  Settings: { label: 'SETTINGS', icon: 'settings' },
};

export default function BottomNavigation({ state, navigation }) {
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'android' ? 10 : 12);

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.borderSubtle,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const cfg = TAB_CONFIG[route.name] || { label: route.name.toUpperCase(), icon: 'home' };

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            onPress={onPress}
            activeOpacity={0.75}
            style={styles.tab}
          >
            <View
              style={[
                styles.activeIndicator,
                { backgroundColor: isFocused ? colors.primary : 'transparent' },
              ]}
            />
            <View style={[styles.iconWrap, isFocused && { backgroundColor: colors.primarySoft }]}>
              <Icon
                name={cfg.icon}
                size={20}
                color={isFocused ? colors.primary : colors.textMuted}
                filled={isFocused}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                typography.micro,
                styles.label,
                { color: isFocused ? colors.text : colors.textMuted },
              ]}
            >
              {cfg.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingHorizontal: 0,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  activeIndicator: {
    width: '100%',
    height: 2,
    marginBottom: 7,
  },
  iconWrap: {
    width: 42,
    height: 28,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    marginTop: 4,
    fontSize: 9,
    letterSpacing: 1.1,
  },
});
