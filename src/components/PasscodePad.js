import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
];

export default function PasscodePad({
  value = '',
  onChange,
  onComplete,
  errorShakeKey = 0,
  disabled = false,
  showBiometric = false,
  onPressBiometric,
}) {
  const { colors, typography } = useTheme();
  const shakeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (errorShakeKey > 0) {
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: -12, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 12, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -8, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 8, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 55, useNativeDriver: true }),
      ]).start();
    }
  }, [errorShakeKey, shakeAnim]);

  const handleDigit = (digit) => {
    if (disabled || value.length >= 4) return;
    const next = value + digit;
    onChange?.(next);
    if (next.length === 4) {
      setTimeout(() => onComplete?.(next), 90);
    }
  };

  const handleDelete = () => {
    if (disabled || value.length === 0) return;
    onChange?.(value.slice(0, -1));
  };

  return (
    <View style={styles.container}>
      {/* Sharp architectural 4-digit passcode squares */}
      <Animated.View style={[styles.dotsRow, { transform: [{ translateX: shakeAnim }] }]}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < value.length;
          return (
            <View
              key={idx}
              style={[
                styles.dotBox,
                {
                  borderColor: filled ? colors.primary : colors.border,
                  backgroundColor: filled ? colors.primarySoft : colors.card,
                },
              ]}
            >
              {filled ? <View style={[styles.innerSquare, { backgroundColor: colors.primary }]} /> : null}
            </View>
          );
        })}
      </Animated.View>

      <View style={[styles.keypad, { borderColor: colors.borderSubtle }]}>
        {ROWS.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((key) => {
              if (key === 'bio') {
                if (!showBiometric) {
                  return (
                    <View
                      key={key}
                      style={[styles.key, styles.emptyKey, { borderColor: colors.borderSubtle, backgroundColor: colors.background }]}
                    />
                  );
                }
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={onPressBiometric}
                    disabled={disabled}
                    activeOpacity={0.7}
                    style={[styles.key, { backgroundColor: colors.primarySoft, borderColor: colors.borderSubtle }]}
                  >
                    <Icon name="fingerprint" size={26} color={colors.primary} />
                  </TouchableOpacity>
                );
              }

              if (key === 'del') {
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={handleDelete}
                    disabled={disabled}
                    activeOpacity={0.7}
                    style={[styles.key, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
                  >
                    <Icon name="backspace" size={22} color={colors.textSecondary} />
                  </TouchableOpacity>
                );
              }

              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => handleDigit(key)}
                  disabled={disabled}
                  activeOpacity={0.65}
                  style={[
                    styles.key,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderSubtle,
                    },
                    disabled && styles.keyDisabled,
                  ]}
                >
                  <Text style={[typography.display, styles.digitText, { color: colors.text }]}>
                    {key}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 30,
  },
  dotBox: {
    width: 44,
    height: 44,
    borderWidth: 1.5,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerSquare: {
    width: 12,
    height: 12,
    borderRadius: 2,
  },
  keypad: {
    width: '100%',
    maxWidth: 306,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRadius: 6,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
  },
  key: {
    flex: 1,
    height: 66,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyKey: {
    opacity: 0.5,
  },
  keyDisabled: {
    opacity: 0.45,
  },
  digitText: {
    fontWeight: '700',
    fontSize: 24,
  },
});
