import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export default function LoadingIndicator({ message = 'LOADING...', progress = null, compact = false }) {
  const { colors, typography } = useTheme();
  const showBar = typeof progress === 'number' && !Number.isNaN(progress);
  const clamped = showBar ? Math.max(0, Math.min(1, progress)) : 0;

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <ActivityIndicator size={compact ? 'small' : 'large'} color={colors.primary} />
      {message ? (
        <Text style={[typography.caption, styles.msg, { color: colors.textSecondary }]}>
          {message.toUpperCase()}
        </Text>
      ) : null}
      {showBar ? (
        <View style={[styles.barWrap, { backgroundColor: colors.cardElevated }]}>
          <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${Math.round(clamped * 100)}%` }]} />
        </View>
      ) : null}
      {showBar ? (
        <Text style={[typography.micro, styles.pct, { color: colors.primary }]}>
          {Math.round(clamped * 100)}%
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  compact: {
    flex: 0,
    paddingVertical: 16,
  },
  msg: {
    marginTop: 14,
    textAlign: 'center',
    letterSpacing: 1,
  },
  barWrap: {
    width: '80%',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 14,
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
  },
  pct: {
    marginTop: 8,
  },
});
