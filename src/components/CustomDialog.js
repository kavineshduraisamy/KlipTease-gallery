import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';

const DialogContext = createContext({
  showDialog: () => {},
  hideDialog: () => {},
});

function inferIcon(title = '', hasDestructive = false) {
  const t = String(title).toLowerCase();
  if (hasDestructive || t.includes('delete') || t.includes('reset') || t.includes('destroy')) {
    return 'trash';
  }
  if (t.includes('encrypt') || t.includes('vault') || t.includes('security') || t.includes('privacy')) {
    return 'shield';
  }
  if (t.includes('passcode') || t.includes('lock') || t.includes('biometric')) {
    return 'lock';
  }
  if (t.includes('cloud') || t.includes('backup') || t.includes('retry')) {
    return 'cloud';
  }
  if (t.includes('video') || t.includes('4k') || t.includes('codec') || t.includes('picture')) {
    return 'video';
  }
  if (t.includes('cleared') || t.includes('complete') || t.includes('updated') || t.includes('success')) {
    return 'check';
  }
  if (t.includes('fail') || t.includes('error')) {
    return 'info';
  }
  return 'info';
}

export function DialogProvider({ children }) {
  const { colors, typography, radii } = useTheme();
  const [dialog, setDialog] = useState(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.94)).current;

  const hideDialog = useCallback(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.96, duration: 140, useNativeDriver: true }),
    ]).start(() => {
      setDialog(null);
    });
  }, [fadeAnim, scaleAnim]);

  const showDialog = useCallback(
    (title, message = '', buttons = null, options = {}) => {
      const normalizedButtons =
        Array.isArray(buttons) && buttons.length > 0
          ? buttons
          : [{ text: 'OK' }];
      setDialog({
        title: title || '',
        message: message || '',
        buttons: normalizedButtons,
        options: options || {},
      });
      fadeAnim.setValue(0);
      scaleAnim.setValue(0.94);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 7,
          tension: 90,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [fadeAnim, scaleAnim],
  );

  const handlePressButton = (btn) => {
    const callback = btn?.onPress;
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 120, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.96, duration: 120, useNativeDriver: true }),
    ]).start(() => {
      setDialog(null);
      if (typeof callback === 'function') {
        setTimeout(() => callback(), 20);
      }
    });
  };

  const buttons = dialog?.buttons || [];
  const hasDestructive = buttons.some((b) => b.style === 'destructive');
  const cancelBtn = buttons.find((b) => b.style === 'cancel');
  const isStacked = buttons.length >= 3;
  const iconName = dialog?.options?.icon || inferIcon(dialog?.title, hasDestructive);
  const accentColor = hasDestructive ? colors.danger : colors.primary;
  const accentSoft = hasDestructive ? colors.dangerSoft : colors.primarySoft;

  return (
    <DialogContext.Provider value={{ showDialog, hideDialog }}>
      {children}
      <Modal
        visible={Boolean(dialog)}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => {
          if (dialog?.options?.dismissable !== false) {
            if (cancelBtn) {
              handlePressButton(cancelBtn);
            } else {
              hideDialog();
            }
          }
        }}
      >
        <Animated.View
          style={[
            styles.backdrop,
            { backgroundColor: colors.scrim, opacity: fadeAnim },
          ]}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              if (dialog?.options?.dismissable !== false) {
                if (cancelBtn) {
                  handlePressButton(cancelBtn);
                } else {
                  hideDialog();
                }
              }
            }}
          />

          {dialog ? (
            <Animated.View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderTopColor: accentColor,
                  borderRadius: radii.lg,
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              <View style={styles.headerRow}>
                <View style={[styles.iconBox, { backgroundColor: accentSoft, borderRadius: radii.md }]}>
                  <Icon name={iconName} size={18} color={accentColor} />
                </View>
                <Text numberOfLines={2} style={[typography.heading, styles.titleText, { color: colors.text }]}>
                  {dialog.title}
                </Text>
              </View>

              {dialog.message ? (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  style={styles.messageScroll}
                >
                  <Text style={[typography.body, styles.messageText, { color: colors.textSecondary }]}>
                    {dialog.message}
                  </Text>
                </ScrollView>
              ) : null}

              {isStacked ? (
                <ScrollView showsVerticalScrollIndicator={false} style={styles.stackScroll}>
                  <View style={styles.stackWrap}>
                    {buttons.map((btn, idx) => {
                      const isCancel = btn.style === 'cancel';
                      const isDestructive = btn.style === 'destructive';
                      return (
                        <TouchableOpacity
                          key={`${btn.text}_${idx}`}
                          activeOpacity={0.78}
                          onPress={() => handlePressButton(btn)}
                          style={[
                            styles.stackBtn,
                            {
                              borderRadius: radii.md,
                              backgroundColor: isDestructive
                                ? colors.dangerSoft
                                : isCancel
                                ? colors.background
                                : colors.cardElevated,
                              borderColor: isDestructive
                                ? colors.danger
                                : isCancel
                                ? colors.borderSubtle
                                : colors.border,
                            },
                            isCancel && styles.stackCancelSpacing,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.subtitle,
                              {
                                color: isDestructive
                                  ? colors.danger
                                  : isCancel
                                  ? colors.textMuted
                                  : colors.text,
                              },
                            ]}
                          >
                            {btn.text}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              ) : (
                <View style={styles.rowWrap}>
                  {buttons.map((btn, idx) => {
                    const isCancel = btn.style === 'cancel';
                    const isDestructive = btn.style === 'destructive';
                    const isPrimary = !isCancel && !isDestructive;
                    return (
                      <TouchableOpacity
                        key={`${btn.text}_${idx}`}
                        activeOpacity={0.82}
                        onPress={() => handlePressButton(btn)}
                        style={[
                          styles.rowBtn,
                          {
                            borderRadius: radii.md,
                            backgroundColor: isDestructive
                              ? colors.danger
                              : isPrimary
                              ? colors.primary
                              : colors.cardElevated,
                            borderColor: isCancel ? colors.border : 'transparent',
                            borderWidth: isCancel ? 1 : 0,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.micro,
                            styles.rowBtnText,
                            {
                              color: isCancel ? colors.textSecondary : '#FFFFFF',
                            },
                          ]}
                        >
                          {String(btn.text || 'OK').toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </Animated.View>
          ) : null}
        </Animated.View>
      </Modal>
    </DialogContext.Provider>
  );
}

export function useDialog() {
  return useContext(DialogContext);
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 370,
    maxHeight: '80%',
    borderWidth: 1,
    borderTopWidth: 3,
    padding: 18,
    elevation: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    flex: 1,
    letterSpacing: 0.3,
  },
  messageScroll: {
    maxHeight: 260,
    marginTop: 12,
  },
  messageText: {
    lineHeight: 21,
  },
  rowWrap: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  rowBtn: {
    flex: 1,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  rowBtnText: {
    fontSize: 11,
    letterSpacing: 1.1,
  },
  stackScroll: {
    maxHeight: 310,
    marginTop: 16,
  },
  stackWrap: {
    gap: 8,
  },
  stackBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackCancelSpacing: {
    marginTop: 4,
  },
});
