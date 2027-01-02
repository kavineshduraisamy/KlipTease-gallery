import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Dimensions,
  Modal,
  PanResponder,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import Slider from '@react-native-community/slider';
import { useTheme } from '../theme/ThemeContext';
import { useSettings } from '../hooks/useSettings';
import { useDialog } from '../components/CustomDialog';
import MediaService from '../services/MediaService';
import SettingsService from '../services/SettingsService';
import EncryptionService from '../services/EncryptionService';
import Icon from '../components/Icon';
import { PLAYBACK_SPEEDS } from '../utils/constants';
import { formatFileSize, formatSeconds, getResolutionLabel } from '../utils/helpers';

export default function VideoPlayerScreen({
  route,
  navigation,
  playbackPositions = {},
  onVideoPlayed,
  onPositionSaved,
}) {
  const {
    item: initialItem,
    playlist = [],
    initialIndex = 0,
    isVaultItem = false,
    tempDecryptedPath = null,
  } = route.params || {};

  const { colors, typography, radii } = useTheme();
  const { settings } = useSettings();
  const { showDialog } = useDialog();
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isLandscape = winWidth > winHeight;
  const videoRef = useRef(null);
  const hideTimerRef = useRef(null);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const lastSavedAtRef = useRef(0);
  const currentItemRef = useRef(null);
  const hasResumedRef = useRef(false);
  const pendingResumeRef = useRef(null);
  const playbackPositionsRef = useRef(playbackPositions);
  const seekOriginRef = useRef(0);

  useEffect(() => {
    playbackPositionsRef.current = playbackPositions;
  }, [playbackPositions]);

  const items = playlist.length > 0 ? playlist : initialItem ? [initialItem] : [];
  const [currentIndex, setCurrentIndex] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)),
  );
  const currentItem = items[currentIndex] || initialItem;

  const getSavedSecSync = (item, map) => {
    if (!item?.id || isVaultItem || !settings.rememberPlaybackPosition) return 0;
    const saved = map?.[item.id];
    if (!saved || saved.position <= 1) return 0;
    const knownDur = (item.duration || 0) > 0 ? item.duration / 1000 : saved.duration || 0;
    if (knownDur > 0 && saved.position >= knownDur - 3) return 0;
    return saved.position;
  };

  const initialStartSec = getSavedSecSync(currentItem, playbackPositions);
  const [activeStartMs, setActiveStartMs] = useState(
    initialStartSec > 1 ? Math.floor(initialStartSec * 1000) : 0,
  );
  const [seekPreview, setSeekPreview] = useState(null); // { time, delta }
  const activeItemIdRef = useRef(currentItem?.id || null);

  const [paused, setPaused] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialStartSec);
  const [duration, setDuration] = useState((currentItem?.duration || 0) / 1000);
  const [isSeeking, setIsSeeking] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(settings.defaultPlaybackSpeed || 1.0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [naturalSize, setNaturalSize] = useState({ width: currentItem?.width || 0, height: currentItem?.height || 0 });
  const [audioTracks, setAudioTracks] = useState([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState({ type: 'system' });
  const [textTracks, setTextTracks] = useState([]);
  const [selectedTextTrack, setSelectedTextTrack] = useState({
    type: settings.subtitlesEnabled ? 'system' : 'disabled',
  });
  const [brightness, setBrightness] = useState(0.75);
  const [volume, setVolume] = useState(0.8);
  const [gestureHud, setGestureHud] = useState(null);
  const [activeModal, setActiveModal] = useState(null); // 'speed' | 'audio' | 'subtitles' | 'info'
  const [errorMsg, setErrorMsg] = useState(null);
  const [codecCaps, setCodecCaps] = useState(null);

  const brightnessStartRef = useRef(0.75);
  const volumeStartRef = useRef(0.8);
  const brightnessRef = useRef(0.75);
  const volumeRef = useRef(0.8);

  useEffect(() => {
    brightnessRef.current = brightness;
  }, [brightness]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  const pausedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (pausedRef.current || activeModal) {
      return;
    }
    hideTimerRef.current = setTimeout(() => {
      if (!activeModal && !pausedRef.current) setControlsVisible(false);
    }, 4500);
  }, [activeModal]);

  useEffect(() => {
    MediaService.getBrightness().then(setBrightness).catch(() => {});
    MediaService.getVolume().then(setVolume).catch(() => {});
    MediaService.getVideoCodecCapabilities().then(setCodecCaps).catch(() => {});
    if (settings.autoRotate) {
      MediaService.setOrientation('sensor').catch(() => {});
    }
    if (isVaultItem) {
      MediaService.setSecureScreen(true).catch(() => {});
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      MediaService.setOrientation('portrait').catch(() => {});
      MediaService.setBrightness(-1).catch(() => {});
      if (isVaultItem) {
        MediaService.setSecureScreen(false).catch(() => {});
        if (tempDecryptedPath) {
          EncryptionService.deleteDecryptedFile(tempDecryptedPath).catch(() => {});
        }
      }
    };
  }, [isVaultItem, tempDecryptedPath, settings.autoRotate]);

  useEffect(() => {
    currentItemRef.current = currentItem;
  }, [currentItem]);

  const persistPosition = useCallback(
    (force = false) => {
      const item = currentItemRef.current;
      if (isVaultItem || !settings.rememberPlaybackPosition || !item?.id) {
        return;
      }
      const pos = currentTimeRef.current;
      const dur = durationRef.current;
      if (pos <= 1 && !(dur > 0 && pos >= dur - 3)) {
        return;
      }
      const now = Date.now();
      if (!force && now - lastSavedAtRef.current < 1000) {
        return;
      }
      lastSavedAtRef.current = now;
      SettingsService.savePlaybackPosition(item.id, pos, dur)
        .then(() => {
          onPositionSaved?.(item.id, pos, dur);
        })
        .catch(() => {});
    },
    [isVaultItem, settings.rememberPlaybackPosition, onPositionSaved],
  );

  // Save playback position immediately if app goes to background or is closed
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        persistPosition(true);
      }
    });
    return () => sub.remove();
  }, [persistPosition]);

  useEffect(() => {
    if (!currentItem) return;
    setErrorMsg(null);
    setBuffering(true);
    setSeekPreview(null);
    lastSavedAtRef.current = 0;

    const isSameInitialMount = activeItemIdRef.current === currentItem.id && activeStartMs > 0;
    const syncStartSec = isSameInitialMount
      ? activeStartMs / 1000
      : getSavedSecSync(currentItem, playbackPositionsRef.current);

    activeItemIdRef.current = currentItem.id;
    const nextStartMs = syncStartSec > 1 ? Math.floor(syncStartSec * 1000) : 0;
    if (nextStartMs !== activeStartMs) {
      setActiveStartMs(nextStartMs);
    }

    currentTimeRef.current = syncStartSec;
    setCurrentTime(syncStartSec);
    durationRef.current = (currentItem.duration || 0) / 1000;
    setDuration(durationRef.current);

    if (syncStartSec > 1) {
      pendingResumeRef.current = { position: syncStartSec, duration: durationRef.current };
      hasResumedRef.current = false;
    } else {
      pendingResumeRef.current = null;
      hasResumedRef.current = false;
      if (!isVaultItem && settings.rememberPlaybackPosition && currentItem?.id) {
        SettingsService.loadPlaybackPositions()
          .then((positions) => {
            const saved = positions[currentItem.id];
            if (saved && saved.position > 1) {
              pendingResumeRef.current = saved;
            }
          })
          .catch(() => {});
      }
    }

    if (!isVaultItem && onVideoPlayed) {
      onVideoPlayed(currentItem);
    }
    return () => {
      persistPosition(true);
    };
  }, [currentItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    scheduleHide();
  }, [controlsVisible, paused, scheduleHide]);

  // Vertical swipe gestures: Left side = Brightness, Right side = Volume
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dy) > 14 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.4,
      onPanResponderGrant: (evt) => {
        const { width } = Dimensions.get('window');
        const touchX = evt.nativeEvent.locationX;
        if (touchX < width / 2) {
          brightnessStartRef.current = brightnessRef.current;
        } else {
          volumeStartRef.current = volumeRef.current;
        }
      },
      onPanResponderMove: (evt, gs) => {
        const { width, height } = Dimensions.get('window');
        const isLeft = evt.nativeEvent.pageX < width / 2;
        const delta = -gs.dy / Math.max(220, height * 0.55);
        if (isLeft) {
          const next = Math.max(0.05, Math.min(1, brightnessStartRef.current + delta));
          setBrightness(next);
          MediaService.setBrightness(next).catch(() => {});
          setGestureHud({ label: 'Brightness', value: Math.round(next * 100), icon: 'sun' });
        } else {
          const next = Math.max(0, Math.min(1, volumeStartRef.current + delta));
          setVolume(next);
          MediaService.setVolume(next).catch(() => {});
          setGestureHud({ label: 'Volume', value: Math.round(next * 100), icon: 'volume' });
        }
      },
      onPanResponderRelease: () => {
        setTimeout(() => setGestureHud(null), 650);
      },
      onPanResponderTerminate: () => {
        setGestureHud(null);
      },
    }),
  ).current;

  const handleLoad = async (meta) => {
    setBuffering(false);
    const loadedDur = meta.duration > 0 ? meta.duration : durationRef.current;
    if (loadedDur > 0) {
      setDuration(loadedDur);
      durationRef.current = loadedDur;
    }
    if (meta.naturalSize?.width && meta.naturalSize?.height) {
      setNaturalSize({
        width: meta.naturalSize.width,
        height: meta.naturalSize.height,
      });
    }
    setAudioTracks(Array.isArray(meta.audioTracks) ? meta.audioTracks : []);
    setTextTracks(Array.isArray(meta.textTracks) ? meta.textTracks : []);

    // Fast resume safety net (ExoPlayer already receives startPosition in source)
    if (!isVaultItem && settings.rememberPlaybackPosition && currentItem?.id && !hasResumedRef.current) {
      hasResumedRef.current = true;
      let saved = pendingResumeRef.current;
      if (!saved && activeStartMs <= 0) {
        const positions = await SettingsService.loadPlaybackPositions();
        saved = positions[currentItem.id];
      }
      pendingResumeRef.current = null;
      const knownDur = loadedDur > 0 ? loadedDur : (saved?.duration || 0);
      if (saved && saved.position > 1 && (knownDur <= 0 || saved.position < knownDur - 3)) {
        const currentPos = typeof meta.currentPosition === 'number' ? meta.currentPosition : -1;
        // Only seek manually if startPosition was ignored by the container/codec
        if (activeStartMs <= 0 || (currentPos >= 0 && Math.abs(currentPos - saved.position) > 2.5)) {
          videoRef.current?.seek(saved.position);
        }
        setCurrentTime(saved.position);
        currentTimeRef.current = saved.position;
      }
    }
  };

  const handleProgress = (data) => {
    if (durationRef.current <= 0 && (data.seekableDuration > 0 || data.playableDuration > 0)) {
      const inferred = data.seekableDuration > 0 ? data.seekableDuration : data.playableDuration;
      durationRef.current = inferred;
      setDuration(inferred);
    }
    if (!isSeeking && typeof data.currentTime === 'number') {
      setCurrentTime(data.currentTime);
      currentTimeRef.current = data.currentTime;
      persistPosition(false);
    }
  };

  const seekBy = (deltaSec) => {
    const next = Math.max(0, Math.min(duration || 0, currentTimeRef.current + deltaSec));
    videoRef.current?.seek(next);
    setCurrentTime(next);
    currentTimeRef.current = next;
    persistPosition(true);
    scheduleHide();
  };

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    MediaService.setOrientation(next ? 'landscape' : 'portrait').catch(() => {});
  };

  const enterPiP = async () => {
    const ok = await MediaService.enterPictureInPicture(
      naturalSize.width || 16,
      naturalSize.height || 9,
    );
    if (!ok) {
      showDialog('Picture-in-Picture', 'Picture-in-Picture is not supported on this device.');
    }
  };

  const goPrev = () => {
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  };

  const goNext = () => {
    if (currentIndex < items.length - 1) setCurrentIndex((i) => i + 1);
  };

  const videoUri = isVaultItem && tempDecryptedPath ? tempDecryptedPath : currentItem?.uri;
  const videoSource = useMemo(() => {
    if (!videoUri) return null;
    const src = { uri: videoUri };
    if (activeStartMs > 0) {
      src.startPosition = activeStartMs;
    }
    return src;
  }, [videoUri, activeStartMs]);

  if (!currentItem) {
    return (
      <View style={[styles.container, { backgroundColor: '#000' }]}>
        <Text style={[typography.body, { color: '#fff' }]}>No video selected.</Text>
      </View>
    );
  }

  const resText = getResolutionLabel(naturalSize.width, naturalSize.height);
  const is4KVideo =
    Math.max(naturalSize.width || 0, naturalSize.height || 0) >= 3840 ||
    Math.min(naturalSize.width || 0, naturalSize.height || 0) >= 2160;

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <StatusBar hidden={isFullscreen || !controlsVisible} backgroundColor="#000000" barStyle="light-content" />

      <Video
        key={currentItem.id}
        ref={videoRef}
        source={videoSource}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        paused={paused}
        rate={playbackRate}
        volume={volume}
        progressUpdateInterval={250}
        selectedAudioTrack={selectedAudioTrack}
        selectedTextTrack={selectedTextTrack}
        subtitleStyle={{
          fontSize: settings.subtitleSize || 18,
          paddingBottom: 42,
        }}
        playInBackground={false}
        ignoreSilentSwitch="ignore"
        onLoad={handleLoad}
        onProgress={handleProgress}
        onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
        onEnd={() => {
          currentTimeRef.current = durationRef.current;
          persistPosition(true);
          if (currentIndex < items.length - 1) {
            goNext();
          } else {
            setPaused(true);
          }
        }}
        onError={() => {
          setBuffering(false);
          setErrorMsg(
            'Unable to decode this video format on this device. Hardware 4K codecs vary by chipset.',
          );
        }}
      />

      {/* Tap layer to toggle HUD */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={() => setControlsVisible((v) => !v)}
        style={StyleSheet.absoluteFill}
      />

      {/* VLC-style Live Seek Seconds HUD */}
      {seekPreview ? (
        <View style={styles.seekHudWrap} pointerEvents="none">
          <View style={[styles.seekHudCard, { borderColor: colors.primary, borderRadius: radii.md }]}>
            <View style={styles.seekHudTop}>
              <Text style={styles.seekHudTime}>{formatSeconds(seekPreview.time)}</Text>
              {Math.abs(seekPreview.delta) >= 1 ? (
                <Text style={[styles.seekHudDelta, { color: colors.primary }]}>
                  {`[${seekPreview.delta > 0 ? '+' : '-'}${formatSeconds(Math.abs(seekPreview.delta))}]`}
                </Text>
              ) : null}
            </View>
            {duration > 0 ? (
              <Text style={styles.seekHudTotal}>
                {`${formatSeconds(seekPreview.time)} / ${formatSeconds(duration)}`}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Gesture HUD (Brightness / Volume) */}
      {gestureHud ? (
        <View style={styles.gestureHud}>
          <Icon name={gestureHud.icon} size={24} color={colors.secondary} />
          <Text style={[typography.subtitle, { color: '#FFFFFF', marginTop: 4 }]}>
            {gestureHud.label} {gestureHud.value}%
          </Text>
          <View style={styles.hudBar}>
            <View style={[styles.hudBarFill, { width: `${gestureHud.value}%`, backgroundColor: colors.secondary }]} />
          </View>
        </View>
      ) : null}

      {buffering && !errorMsg ? (
        <View style={styles.centerOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Icon name="info" size={28} color={colors.danger} />
          <Text style={[typography.body, { color: '#FFFFFF', textAlign: 'center', marginTop: 10 }]}>
            {errorMsg}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.errBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[typography.subtitle, { color: '#FFFFFF' }]}>Go Back</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Controls Overlay — rendered directly above Video with explicit zIndex/elevation */}
      {controlsVisible && !errorMsg ? (
        <>
          {/* Top Bar: Back, File Name, Info (i), Mini screen (PiP) */}
          <View
            style={[
              styles.topBar,
              {
                paddingTop: Math.max(insets.top, isLandscape ? 8 : 12),
                paddingLeft: Math.max(insets.left, 12),
                paddingRight: Math.max(insets.right, 12),
              },
            ]}
          >
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.ctrlIcon}>
              <Icon name="back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={styles.titleWrap}>
              <Text numberOfLines={1} style={[typography.subtitle, { color: '#FFFFFF' }]}>
                {currentItem.fileName}
              </Text>
              <View style={styles.metaRow}>
                {isVaultItem ? (
                  <View style={[styles.miniPill, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[typography.micro, { color: colors.primary }]}>VAULT</Text>
                  </View>
                ) : null}
                {is4KVideo ? (
                  <View style={[styles.miniPill, { backgroundColor: colors.secondary }]}>
                    <Text style={[typography.micro, { color: '#081018' }]}>4K UHD</Text>
                  </View>
                ) : null}
                <Text style={[typography.caption, { color: '#CBD5E1' }]}>{resText}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => setActiveModal('info')} style={styles.ctrlIcon}>
              <Icon name="info" size={19} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity onPress={enterPiP} style={styles.ctrlIcon}>
              <Icon name="pip" size={19} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Bottom Controls: Slider + Transport + Tools pinned flush to bottom edge */}
          <View
            style={[
              styles.bottomBar,
              {
                paddingBottom: Math.max(insets.bottom, isLandscape ? 10 : 18),
                paddingLeft: Math.max(insets.left, 14),
                paddingRight: Math.max(insets.right, 14),
              },
            ]}
          >
            {/* Row 1: Timeline Slider */}
            <View style={styles.sliderRow}>
              <Text style={styles.timeText}>{formatSeconds(currentTime)}</Text>
              <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={Math.max(1, duration)}
                value={duration > 0 ? Math.min(currentTime, duration) : 0}
                minimumTrackTintColor={colors.primary}
                maximumTrackTintColor="rgba(255,255,255,0.32)"
                thumbTintColor={colors.primary}
                onSlidingStart={() => {
                  setIsSeeking(true);
                  seekOriginRef.current = currentTimeRef.current;
                  setSeekPreview({ time: currentTimeRef.current, delta: 0 });
                  if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
                }}
                onValueChange={(val) => {
                  currentTimeRef.current = val;
                  setCurrentTime(val);
                  setSeekPreview({ time: val, delta: val - seekOriginRef.current });
                }}
                onSlidingComplete={(val) => {
                  setIsSeeking(false);
                  setSeekPreview(null);
                  videoRef.current?.seek(val);
                  setCurrentTime(val);
                  currentTimeRef.current = val;
                  persistPosition(true);
                  scheduleHide();
                }}
              />
              <Text style={styles.timeText}>{formatSeconds(duration)}</Text>
            </View>

            {/* Row 2: Prev / -10s / Play-Pause / +10s / Next */}
            <View style={styles.transportRow}>
              <TouchableOpacity
                onPress={goPrev}
                disabled={currentIndex <= 0}
                style={[styles.vlcTransportBtn, currentIndex <= 0 && styles.disabledBtn]}
              >
                <Icon name="prev" size={22} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => seekBy(-10)} style={styles.vlcSkipBtn}>
                <Text style={styles.seekLabel}>-10s</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setPaused((p) => {
                    if (!p) persistPosition(true);
                    return !p;
                  });
                  scheduleHide();
                }}
                style={[styles.playBig, { backgroundColor: colors.primary }]}
              >
                <Icon name={paused ? 'play' : 'pause'} size={24} color="#FFFFFF" filled />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => seekBy(10)} style={styles.vlcSkipBtn}>
                <Text style={styles.seekLabel}>+10s</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={goNext}
                disabled={currentIndex >= items.length - 1}
                style={[styles.vlcTransportBtn, currentIndex >= items.length - 1 && styles.disabledBtn]}
              >
                <Icon name="next" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Row 3: Speed / CC / Audio / Full */}
            <View style={styles.toolRow}>
              <TouchableOpacity onPress={() => setActiveModal('speed')} style={styles.vlcIconBtn}>
                <Icon name="speed" size={18} color="#FFFFFF" />
                <Text style={styles.vlcLabel}>{playbackRate}x</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setActiveModal('subtitles')} style={styles.vlcIconBtn}>
                <Icon
                  name="subtitles"
                  size={18}
                  color={selectedTextTrack.type === 'disabled' ? '#CBD5E1' : colors.primary}
                />
                <Text style={styles.vlcLabel}>CC</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setActiveModal('audio')} style={styles.vlcIconBtn}>
                <Icon name="audio" size={18} color="#FFFFFF" />
                <Text style={styles.vlcLabel}>Audio</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={toggleFullscreen} style={styles.vlcIconBtn}>
                <Icon name="fullscreen" size={18} color={isFullscreen ? colors.primary : '#FFFFFF'} />
                <Text style={styles.vlcLabel}>{isFullscreen ? 'Exit' : 'Full'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      ) : null}

      {/* Modal Sheets */}
      <Modal
        visible={Boolean(activeModal)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setActiveModal(null)}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl },
            ]}
          >
            {activeModal === 'speed' ? (
              <>
                <Text style={[typography.heading, { color: colors.text, marginBottom: 12 }]}>
                  Playback Speed
                </Text>
                <View style={styles.speedGrid}>
                  {PLAYBACK_SPEEDS.map((spd) => {
                    const active = playbackRate === spd;
                    return (
                      <TouchableOpacity
                        key={spd}
                        onPress={() => {
                          setPlaybackRate(spd);
                          setActiveModal(null);
                        }}
                        style={[
                          styles.speedPill,
                          {
                            backgroundColor: active ? colors.primary : colors.cardElevated,
                            borderRadius: radii.md,
                          },
                        ]}
                      >
                        <Text style={[typography.subtitle, { color: active ? '#FFFFFF' : colors.text }]}>
                          {spd}x
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            {activeModal === 'subtitles' ? (
              <>
                <Text style={[typography.heading, { color: colors.text, marginBottom: 12 }]}>
                  Subtitles
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedTextTrack({ type: 'disabled' });
                    setActiveModal(null);
                  }}
                  style={[styles.optionRow, { borderBottomColor: colors.borderSubtle }]}
                >
                  <Text style={[typography.bodyMedium, { color: colors.text }]}>Off</Text>
                  {selectedTextTrack.type === 'disabled' ? (
                    <Icon name="check" size={18} color={colors.primary} />
                  ) : null}
                </TouchableOpacity>
                {textTracks.length === 0 ? (
                  <Text style={[typography.caption, { color: colors.textMuted, paddingVertical: 12 }]}>
                    No embedded subtitle tracks detected in this video file.
                  </Text>
                ) : (
                  textTracks.map((t, idx) => (
                    <TouchableOpacity
                      key={`sub_${idx}`}
                      onPress={() => {
                        setSelectedTextTrack({ type: 'index', value: idx });
                        setActiveModal(null);
                      }}
                      style={[styles.optionRow, { borderBottomColor: colors.borderSubtle }]}
                    >
                      <Text style={[typography.bodyMedium, { color: colors.text }]}>
                        {t.title || t.language || `Track ${idx + 1}`}
                      </Text>
                      {selectedTextTrack.type === 'index' && selectedTextTrack.value === idx ? (
                        <Icon name="check" size={18} color={colors.primary} />
                      ) : null}
                    </TouchableOpacity>
                  ))
                )}
              </>
            ) : null}

            {activeModal === 'audio' ? (
              <>
                <Text style={[typography.heading, { color: colors.text, marginBottom: 12 }]}>
                  Audio Track
                </Text>
                {audioTracks.length === 0 ? (
                  <Text style={[typography.caption, { color: colors.textMuted, paddingVertical: 12 }]}>
                    Default system audio track active.
                  </Text>
                ) : (
                  audioTracks.map((t, idx) => (
                    <TouchableOpacity
                      key={`aud_${idx}`}
                      onPress={() => {
                        setSelectedAudioTrack({ type: 'index', value: idx });
                        setActiveModal(null);
                      }}
                      style={[styles.optionRow, { borderBottomColor: colors.borderSubtle }]}
                    >
                      <Text style={[typography.bodyMedium, { color: colors.text }]}>
                        {t.title || t.language || `Audio Track ${idx + 1}`}
                      </Text>
                      {selectedAudioTrack.type === 'index' && selectedAudioTrack.value === idx ? (
                        <Icon name="check" size={18} color={colors.primary} />
                      ) : null}
                    </TouchableOpacity>
                  ))
                )}
              </>
            ) : null}

            {activeModal === 'info' ? (
              <>
                <Text style={[typography.heading, { color: colors.text, marginBottom: 12 }]}>
                  Video Information
                </Text>
                <InfoLine label="File" value={currentItem.fileName} colors={colors} typography={typography} />
                <InfoLine label="Resolution" value={`${naturalSize.width || '?'} × ${naturalSize.height || '?'} (${resText})`} colors={colors} typography={typography} />
                <InfoLine label="File Size" value={formatFileSize(currentItem.originalSize || currentItem.size)} colors={colors} typography={typography} />
                <InfoLine label="Duration" value={formatSeconds(duration)} colors={colors} typography={typography} />
                <InfoLine label="Format" value={currentItem.mimeType || 'video/*'} colors={colors} typography={typography} />
                <InfoLine
                  label="Device 4K HW"
                  value={
                    codecCaps
                      ? [
                          codecCaps.hevc_4k ? 'HEVC' : null,
                          codecCaps.h264_4k ? 'H.264' : null,
                          codecCaps.vp9_4k ? 'VP9' : null,
                          codecCaps.av1_4k ? 'AV1' : null,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'Not reported'
                      : 'Checking...'
                  }
                  colors={colors}
                  typography={typography}
                />
                {isVaultItem ? (
                  <InfoLine label="Security" value="AES-256-GCM Encrypted Vault" colors={colors} typography={typography} />
                ) : null}
              </>
            ) : null}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function InfoLine({ label, value, colors, typography }) {
  return (
    <View style={[styles.infoLine, { borderBottomColor: colors.borderSubtle }]}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text numberOfLines={2} style={[typography.bodyMedium, { color: colors.text, flex: 1, textAlign: 'right' }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  seekHudWrap: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 25,
    elevation: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekHudCard: {
    backgroundColor: 'rgba(10,10,14,0.88)',
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 4,
  },
  seekHudTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  seekHudTime: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1,
  },
  seekHudDelta: {
    fontSize: 16,
    fontWeight: '800',
  },
  seekHudTotal: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  ctrlIcon: {
    width: 36,
    height: 36,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  titleWrap: {
    flex: 1,
    paddingHorizontal: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  miniPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 3,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 20,
    paddingTop: 10,
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
  },
  slider: {
    flex: 1,
    height: 26,
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    minWidth: 38,
    textAlign: 'center',
  },
  vlcIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  vlcLabel: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  vlcTransportBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vlcSkipBtn: {
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginTop: 4,
    marginBottom: 4,
  },
  playBig: {
    width: 48,
    height: 48,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.35,
  },
  toolRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 2,
  },
  gestureHud: {
    position: 'absolute',
    alignSelf: 'center',
    top: '36%',
    backgroundColor: 'rgba(8,8,10,0.9)',
    borderWidth: 1,
    borderColor: '#2B2B35',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    minWidth: 148,
  },
  hudBar: {
    width: 104,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
    marginTop: 8,
  },
  hudBarFill: {
    height: '100%',
  },
  centerOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: 'rgba(0,0,0,0.88)',
  },
  errBtn: {
    marginTop: 18,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    borderWidth: 1,
    borderTopWidth: 3,
  },
  speedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  speedPill: {
    width: '22%',
    paddingVertical: 12,
    alignItems: 'center',
  },
  optionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  infoLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
