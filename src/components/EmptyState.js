import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';

export default function EmptyState({ icon = 'folder', title, description, actionLabel, onAction }) {
  const { colors, typography } = useTheme();

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.iconBadge,
          { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary },
        ]}
      >
        <Icon name={icon} size={30} color={colors.primary} />
      </View>
      <Text style={[typography.heading, styles.title, { color: colors.text }]}>
        {(title || '').toUpperCase()}
      </Text>
      {description ? (
        <Text style={[typography.body, styles.description, { color: colors.textSecondary }]}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onAction}
          style={[styles.button, { backgroundColor: colors.primary }]}
        >
          <Text style={[typography.micro, styles.buttonLabel]}>{actionLabel.toUpperCase()}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 28,
  },
  iconBadge: {
    width: 68,
    height: 68,
    borderWidth: 1,
    borderTopWidth: 3,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 18,
    textAlign: 'center',
    letterSpacing: 1.1,
  },
  description: {
    marginTop: 8,
    textAlign: 'center',
    maxWidth: 290,
  },
  button: {
    marginTop: 22,
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 5,
  },
  buttonLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    letterSpacing: 1.4,
  },
});
