import React, { useEffect, useRef } from 'react';
import { Animated, Image, StatusBar, StyleSheet, Text, View } from 'react-native';

const SPLASH_ART = require('../assets/splash_art.jpg');
const APP_ICON = require('../assets/app_icon.png');

export default function SplashScreen({ onFinish }) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const iconScale = useRef(new Animated.Value(0.86)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const footerOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(iconOpacity, {
          toValue: 1,
          duration: 360,
          useNativeDriver: true,
        }),
        Animated.spring(iconScale, {
          toValue: 1,
          friction: 6,
          tension: 70,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(footerOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.delay(650),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onFinish?.();
    });
  }, [containerOpacity, footerOpacity, iconOpacity, iconScale, onFinish]);

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]} pointerEvents="auto">
      <StatusBar backgroundColor="#FAFAFC" barStyle="dark-content" translucent />

      <Image source={SPLASH_ART} resizeMode="cover" style={styles.bgArt} />

      <View style={styles.center}>
        <Animated.View
          style={[
            styles.iconShadow,
            {
              opacity: iconOpacity,
              transform: [{ scale: iconScale }],
            },
          ]}
        >
          <Image source={APP_ICON} style={styles.iconImg} resizeMode="contain" />
        </Animated.View>
      </View>

      <Animated.View style={[styles.footer, { opacity: footerOpacity }]}>
        <Text style={styles.brandFooter}>
          KLIP<Text style={styles.brandRed}>TEASE</Text>
        </Text>
        <Text style={styles.subFooter}>4K MEDIA &amp; VAULT</Text>
        <Text style={styles.devFooter}>DEVELOPED BY KAVINESH</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FAFAFC',
    zIndex: 999,
  },
  bgArt: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconShadow: {
    width: 108,
    height: 108,
    shadowColor: '#E50914',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 8,
  },
  iconImg: {
    width: '100%',
    height: '100%',
  },
  footer: {
    alignItems: 'center',
    paddingBottom: 46,
    gap: 4,
  },
  brandFooter: {
    color: '#18181B',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 4,
  },
  brandRed: {
    color: '#E50914',
  },
  subFooter: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2.6,
  },
  devFooter: {
    color: '#A1A1AA',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.8,
    marginTop: 6,
  },
});
