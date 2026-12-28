import React from 'react';
import { Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';

const APP_ICON = require('../assets/app_icon.png');

export default function CustomHeader({
  title,
  subtitle,
  showBrandMark = false,
  icon = null,
  onBack,
  rightActions = [],
  showSearch = false,
  searchValue = '',
  onChangeSearch,
  searchPlaceholder = 'SEARCH MEDIA BY FILENAME...',
}) {
  const { colors, typography } = useTheme();

  return (
    <View style={[styles.wrap, { backgroundColor: colors.background, borderBottomColor: colors.borderSubtle }]}>
      <View style={styles.topRow}>
        <View style={styles.leftRow}>
          {onBack ? (
            <TouchableOpacity
              onPress={onBack}
              style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              activeOpacity={0.75}
            >
              <Icon name="back" size={20} color={colors.text} />
            </TouchableOpacity>
          ) : showBrandMark ? (
            <View style={styles.brandBox}>
              <Image source={APP_ICON} style={styles.brandImg} resizeMode="contain" />
            </View>
          ) : icon ? (
            <View style={styles.headerIconWrap}>
              <Icon name={icon} size={22} color={colors.primary} strokeWidth={2} />
            </View>
          ) : null}

          <View style={styles.titleBlock}>
            <Text style={[typography.title, styles.titleText, { color: colors.text }]} numberOfLines={1}>
              {title.toUpperCase()}
            </Text>
            {subtitle ? (
              <Text style={[typography.micro, styles.subText, { color: colors.textMuted }]} numberOfLines={1}>
                {subtitle.toUpperCase()}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={styles.actionsRow}>
          {rightActions.map((action) => (
            <TouchableOpacity
              key={action.key}
              onPress={action.onPress}
              activeOpacity={0.75}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: action.active ? colors.primary : colors.card,
                  borderColor: action.active ? colors.primary : colors.border,
                },
              ]}
            >
              <Icon
                name={action.icon}
                size={18}
                color={action.active ? '#FFFFFF' : colors.text}
              />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {showSearch ? (
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.card, borderColor: colors.primary },
          ]}
        >
          <Icon name="search" size={16} color={colors.primary} />
          <TextInput
            value={searchValue}
            onChangeText={onChangeSearch}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            style={[typography.body, styles.searchInput, { color: colors.text }]}
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchValue ? (
            <TouchableOpacity onPress={() => onChangeSearch?.('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Icon name="close" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  brandBox: {
    width: 40,
    height: 40,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandImg: {
    width: '100%',
    height: '100%',
  },
  headerIconWrap: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  titleText: {
    fontSize: 19,
    letterSpacing: 1.6,
  },
  subText: {
    marginTop: 2,
    fontSize: 9,
    letterSpacing: 1.2,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderRadius: 5,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
    fontSize: 13,
  },
});
