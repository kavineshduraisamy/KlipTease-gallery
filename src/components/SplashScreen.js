import React, { useEffect, useRef } from 'react';
import { Animated, Image, StatusBar, StyleSheet, Text, View } from 'react-native';

const SPLASH_ART = require('../assets/splash_art.jpg');
const APP_ICON = require('../assets/app_icon.png');

export default function SplashScreen({ onFinish }) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const iconScale = useRef(new Animated.Value(0.86)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const nameOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(iconOpacity, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        }),
        Animated.spring(iconScale, {
          toValue: 1,
          friction: 6,
          tension: 70,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(nameOpacity, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.delay(750),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onFinish?.();
    });
  }, [containerOpacity, iconOpacity, iconScale, nameOpacity, onFinish]);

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

        <Animated.View style={[styles.titleBlock, { opacity: nameOpacity }]}>
          <Text style={styles.brandName}>
            KLIP<Text style={styles.brandRed}>TEASE</Text>
          </Text>
          <Text style={styles.subLabel}>4K MEDIA &amp; VAULT</Text>
        </Animated.View>
      </View>

      <Animated.View style={[styles.footer, { opacity: nameOpacity }]}>
        <Text style={styles.developedLabel}>Developed by</Text>
        <Text style={styles.developerName}>Kavinesh</Text>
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
  titleBlock: {
    alignItems: 'center',
    marginTop: 22,
  },
  brandName: {
    color: '#18181B',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 5,
  },
  brandRed: {
    color: '#E50914',
  },
  subLabel: {
    color: '#71717A',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 3,
    marginTop: 6,
  },
  footer: {
    alignItems: 'center',
    paddingBottom: 46,
    gap: 2,
  },
  developedLabel: {
    color: '#71717A',
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.6,
  },
  developerName: {
    color: '#18181B',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
});
