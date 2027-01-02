import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import Slider from '@react-native-community/slider';
import { useTheme } from '../theme/ThemeContext';
import Icon from './Icon';
import { formatDuration, formatFileSize, formatSeconds, getResolutionLabel } from '../utils/helpers';

const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export default function HiddenMediaViewer({
  visible,
  items = [],
  initialIndex = 0,
  mediaType = 'image', // 'image' | 'video'
  onClose,
  onRestore,
  onShare,
  onDelete,
}) {
  const { colors, typography, radii } = useTheme();
  const insets = useSafeAreaInsets();
  const videoRef = useRef(null);
  const hideTimerRef = useRef(null);
  const pausedRef = useRef(false);
  const isSeekingRef = useRef(false);
  const seekOriginRef = useRef(0);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [paused, setPaused] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [speedIndex, setSpeedIndex] = useState(2); // 1.0x
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [videoError, setVideoError] = useState('');
  const [showInfo, setShowInfo] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [seekPreview, setSeekPreview] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  // Image zoom & swipe state
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scaleRef = useRef(1);
  const lastPinchRef = useRef(null);
  const lastTapRef = useRef(0);
  const indexRef = useRef(0);
  const countRef = useRef(0);

  const currentItem = items[currentIndex] || null;
  const isVideo = mediaType === 'video' || currentItem?.mediaType === 'video';
  const playbackRate = SPEEDS[speedIndex] || 1.0;

  useEffect(() => {
    if (visible) {
      const clamped = Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1));
      setCurrentIndex(clamped);
      setControlsVisible(true);
      setShowInfo(false);
      setShowDeleteConfirm(false);
      setActionBusy(false);
      setSpeedIndex(2);
      isSeekingRef.current = false;
    } else {
      isSeekingRef.current = false;
    }
  }, [visible, initialIndex, items.length]);

  useEffect(() => {
    indexRef.current = currentIndex;
    countRef.current = items.length;
  }, [currentIndex, items.length]);

  useEffect(() => {
    if (visible && items.length === 0) {
      onClose?.();
    } else if (visible && currentIndex >= items.length && items.length > 0) {
      setCurrentIndex(items.length - 1);
    }
  }, [visible, items.length, currentIndex, onClose]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    setRotation(0);
    scaleRef.current = 1;
    scaleAnim.setValue(1);
    translateX.setValue(0);
    translateY.setValue(0);
    isSeekingRef.current = false;
    setSeekPreview(null);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setDuration((currentItem?.duration || 0) / 1000);
    durationRef.current = (currentItem?.duration || 0) / 1000;
    setNaturalSize({ width: currentItem?.width || 0, height: currentItem?.height || 0 });
    setPaused(false);
    setBuffering(true);
    setVideoError('');
    setShowInfo(false);
    setShowDeleteConfirm(false);
  }, [currentItem?.id, scaleAnim, translateX, translateY, currentItem?.duration, currentItem?.width, currentItem?.height]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!isVideo || pausedRef.current || showInfo || showDeleteConfirm) return;
    hideTimerRef.current = setTimeout(() => {
      if (!pausedRef.current && !showInfo && !showDeleteConfirm) {
        setControlsVisible(false);
      }
    }, 4000);
  }, [clearHideTimer, isVideo, showInfo, showDeleteConfirm]);

  useEffect(() => {
    if (!visible) {
      clearHideTimer();
      return;
    }
    if (isVideo && controlsVisible && !paused && !showInfo && !showDeleteConfirm) {
      scheduleHide();
    } else {
      clearHideTimer();
    }
    return clearHideTimer;
  }, [visible, isVideo, controlsVisible, paused, showInfo, showDeleteConfirm, scheduleHide, clearHideTimer]);

  const animateZoom = (targetScale) => {
    scaleRef.current = targetScale;
    Animated.parallel([
      Animated.spring(scaleAnim, { toValue: targetScale, useNativeDriver: true }),
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true }),
    ]).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 10 || Math.abs(gs.dy) > 10 || gs.numberActiveTouches >= 2,
      onPanResponderGrant: (evt) => {
        if (evt.nativeEvent.touches.length >= 2) {
          const [t1, t2] = evt.nativeEvent.touches;
          lastPinchRef.current = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
        }
      },
      onPanResponderMove: (evt, gs) => {
        if (evt.nativeEvent.touches.length >= 2) {
          const [t1, t2] = evt.nativeEvent.touches;
          const dist = Math.hypot(t1.pageX - t2.pageX, t1.pageY - t2.pageY);
          if (lastPinchRef.current && lastPinchRef.current > 0) {
            const next = Math.min(4, Math.max(1, scaleRef.current * (dist / lastPinchRef.current)));
            scaleRef.current = next;
            scaleAnim.setValue(next);
          }
          lastPinchRef.current = dist;
        } else if (scaleRef.current > 1.05) {
          translateX.setValue(gs.dx);
          translateY.setValue(gs.dy);
        } else {
          translateX.setValue(gs.dx * 0.35);
        }
      },
      onPanResponderRelease: (_, gs) => {
        lastPinchRef.current = null;
        if (scaleRef.current <= 1.05) {
          if (gs.dx < -60 && indexRef.current < countRef.current - 1) {
            setCurrentIndex((i) => i + 1);
          } else if (gs.dx > 60 && indexRef.current > 0) {
            setCurrentIndex((i) => i - 1);
          }
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    }),
  ).current;

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      animateZoom(scaleRef.current > 1.2 ? 1 : 2.5);
    } else {
      setControlsVisible((v) => !v);
    }
    lastTapRef.current = now;
  };

  const handlePrev = () => {
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  };

  const handleNext = () => {
    if (currentIndex < items.length - 1) setCurrentIndex((i) => i + 1);
  };

  const seekTo = (sec) => {
    const maxSec = durationRef.current > 0 ? durationRef.current : Math.max(sec, currentTimeRef.current);
    const target = Math.max(0, Math.min(sec, maxSec));
    videoRef.current?.seek(target);
    currentTimeRef.current = target;
    setCurrentTime(target);
    scheduleHide();
  };

  const handleCycleSpeed = () => {
    setSpeedIndex((idx) => (idx + 1) % SPEEDS.length);
    scheduleHide();
  };

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2200);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const handleRestorePress = async () => {
    if (!currentItem || actionBusy) return;
    setActionBusy(true);
    setPaused(true);
    try {
      const ok = await onRestore?.(currentItem, { silent: true });
      if (ok !== false) {
        showToast('Restored to Gallery');
      } else {
        showToast('Unable to restore file');
      }
    } catch {
      showToast('Unable to restore file');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSharePress = () => {
    if (!currentItem) return;
    setPaused(true);
    onShare?.(currentItem);
  };

  const handleConfirmDelete = async () => {
    if (!currentItem || actionBusy) return;
    setActionBusy(true);
    setPaused(true);
    try {
      setShowDeleteConfirm(false);
      await onDelete?.(currentItem);
    } finally {
      setActionBusy(false);
    }
  };

  const resLabel = getResolutionLabel(
    naturalSize.width || currentItem?.width || 0,
    naturalSize.height || currentItem?.height || 0,
  );
  const sliderMax = duration > 0 ? duration : Math.max(currentTime, 1);
  const sliderValue = Math.max(0, Math.min(currentTime, sliderMax));

  return (
    <Modal
      visible={visible && Boolean(currentItem)}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={() => {
        if (showDeleteConfirm) {
          setShowDeleteConfirm(false);
        } else if (showInfo) {
          setShowInfo(false);
        } else {
          onClose?.();
        }
      }}
    >
      <View style={styles.root}>
        <StatusBar hidden={!controlsVisible} backgroundColor="#000000" barStyle="light-content" />

        {/* Media Canvas */}
        {currentItem ? (
          isVideo ? (
            <View style={styles.mediaArea}>
              <Video
                key={currentItem.id}
                ref={videoRef}
                source={{ uri: currentItem.uri }}
                style={StyleSheet.absoluteFill}
                resizeMode="contain"
                paused={paused || !visible}
                rate={playbackRate}
                progressUpdateInterval={250}
                playInBackground={false}
                ignoreSilentSwitch="ignore"
                onLoad={(data) => {
                  const dur = data.duration > 0 ? data.duration : durationRef.current;
                  if (dur > 0) {
                    setDuration(dur);
                    durationRef.current = dur;
                  }
                  if (data.naturalSize?.width && data.naturalSize?.height) {
                    setNaturalSize({
                      width: data.naturalSize.width,
                      height: data.naturalSize.height,
                    });
                  }
                  setBuffering(false);
                  setVideoError('');
                  scheduleHide();
                }}
                onProgress={(data) => {
                  if (
                    durationRef.current <= 0 &&
                    (data.seekableDuration > 0 || data.playableDuration > 0)
                  ) {
                    const inferredDur =
                      data.seekableDuration > 0 ? data.seekableDuration : data.playableDuration;
                    durationRef.current = inferredDur;
                    setDuration(inferredDur);
                  }
                  if (!isSeekingRef.current && typeof data.currentTime === 'number') {
                    currentTimeRef.current = data.currentTime;
                    setCurrentTime(data.currentTime);
                  }
                }}
                onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
                onEnd={() => {
                  if (currentIndex < items.length - 1) {
                    handleNext();
                  } else {
                    setPaused(true);
                    setControlsVisible(true);
                  }
                }}
                onError={() => {
                  setBuffering(false);
                  setVideoError('Unable to play this video format on this device.');
                }}
              />
              <TouchableOpacity
                activeOpacity={1}
                style={StyleSheet.absoluteFill}
                onPress={() => {
                  setControlsVisible((v) => {
                    const next = !v;
                    if (next) scheduleHide();
                    return next;
                  });
                }}
              />
              {buffering && !videoError ? (
                <View style={styles.centerOverlay} pointerEvents="none">
                  <ActivityIndicator size="large" color={colors.primary} />
                </View>
              ) : null}
              {videoError ? (
                <View style={styles.errorBox}>
                  <Icon name="info" size={24} color={colors.primary} />
                  <Text style={[typography.body, styles.errorText]}>{videoError}</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.mediaArea} {...panResponder.panHandlers}>
              <TouchableOpacity
                activeOpacity={1}
                onPress={handleImageTap}
                style={styles.mediaArea}
              >
                <Animated.Image
                  source={{ uri: currentItem.uri }}
                  resizeMode="contain"
                  style={[
                    styles.fullImage,
                    {
                      transform: [
                        { translateX },
                        { translateY },
                        { scale: scaleAnim },
                        { rotate: `${rotation}deg` },
                      ],
                    },
                  ]}
                />
              </TouchableOpacity>
            </View>
          )
        ) : null}

        {/* Top Bar */}
        {controlsVisible && currentItem ? (
          <View
            style={[
              styles.topBar,
              { paddingTop: Math.max(insets.top, 10) + 6 },
            ]}
          >
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              style={styles.iconBtn}
            >
              <Icon name="back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={styles.titleWrap}>
              <Text numberOfLines={1} style={[typography.subtitle, styles.whiteText]}>
                {currentItem.fileName}
              </Text>
              <Text style={[typography.micro, styles.subText]}>
                {items.length > 1 ? `${currentIndex + 1} / ${items.length} · ` : ''}
                {isVideo ? `${resLabel} · ` : ''}
                HIDDEN ALBUM
              </Text>
            </View>
            {!isVideo ? (
              <TouchableOpacity
                onPress={() => setRotation((r) => (r + 90) % 360)}
                activeOpacity={0.75}
                style={styles.iconBtn}
              >
                <Icon name="rotate" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                clearHideTimer();
                setShowInfo(true);
              }}
              activeOpacity={0.75}
              style={styles.iconBtn}
            >
              <Icon name="info" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Bottom Controls */}
        {controlsVisible && currentItem ? (
          <View
            style={[
              styles.bottomBar,
              { paddingBottom: Math.max(insets.bottom, 12) + 6 },
            ]}
          >
            {isVideo ? (
              <>
                {/* Row 1: Timeline */}
                <View style={styles.sliderRow}>
                  <Text style={styles.timeText}>{formatSeconds(currentTime)}</Text>
                  <Slider
                    style={styles.slider}
                    minimumValue={0}
                    maximumValue={sliderMax}
                    value={sliderValue}
                    minimumTrackTintColor={colors.primary}
                    maximumTrackTintColor="rgba(255,255,255,0.28)"
                    thumbTintColor={colors.primary}
                    onSlidingStart={() => {
                      isSeekingRef.current = true;
                      seekOriginRef.current = currentTimeRef.current;
                      setSeekPreview({ time: currentTimeRef.current, delta: 0 });
                      clearHideTimer();
                    }}
                    onValueChange={(val) => {
                      currentTimeRef.current = val;
                      setCurrentTime(val);
                      setSeekPreview({ time: val, delta: val - seekOriginRef.current });
                    }}
                    onSlidingComplete={(val) => {
                      isSeekingRef.current = false;
                      setSeekPreview(null);
                      seekTo(val);
                    }}
                  />
                  <Text style={styles.timeText}>{formatSeconds(duration)}</Text>
                </View>

                {/* Row 2: Transport */}
                <View style={styles.transportRow}>
                  <TouchableOpacity
                    onPress={handlePrev}
                    disabled={currentIndex === 0}
                    style={[styles.ctrlBtn, currentIndex === 0 && styles.disabledBtn]}
                  >
                    <Icon name="prev" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => seekTo(currentTimeRef.current - 10)}
                    style={styles.seekChip}
                  >
                    <Text style={styles.seekChipText}>-10s</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setPaused((p) => !p);
                    }}
                    activeOpacity={0.85}
                    style={[styles.playBtn, { backgroundColor: colors.primary, borderRadius: radii.md }]}
                  >
                    <Icon name={paused ? 'play' : 'pause'} size={24} color="#FFFFFF" filled />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => seekTo(currentTimeRef.current + 10)}
                    style={styles.seekChip}
                  >
                    <Text style={styles.seekChipText}>+10s</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleNext}
                    disabled={currentIndex >= items.length - 1}
                    style={[styles.ctrlBtn, currentIndex >= items.length - 1 && styles.disabledBtn]}
                  >
                    <Icon name="next" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                {/* Row 3: Actions */}
                <View style={styles.actionRow}>
                  <TouchableOpacity onPress={handleCycleSpeed} style={styles.actionBtn}>
                    <Icon name="speed" size={16} color="#FFFFFF" />
                    <Text style={styles.actionLabel}>{`${playbackRate}x`}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleRestorePress} disabled={actionBusy} style={styles.actionBtn}>
                    <Icon name="download" size={16} color="#FFFFFF" />
                    <Text style={styles.actionLabel}>Unhide</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleSharePress} style={styles.actionBtn}>
                    <Icon name="share" size={16} color="#FFFFFF" />
                    <Text style={styles.actionLabel}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      clearHideTimer();
                      setPaused(true);
                      setShowDeleteConfirm(true);
                    }}
                    style={styles.actionBtn}
                  >
                    <Icon name="trash" size={16} color={colors.danger} />
                    <Text style={[styles.actionLabel, { color: colors.danger }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  onPress={handlePrev}
                  disabled={currentIndex === 0}
                  style={[styles.actionBtn, currentIndex === 0 && styles.disabledBtn]}
                >
                  <Icon name="prev" size={18} color="#FFFFFF" />
                  <Text style={styles.actionLabel}>Prev</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleRestorePress} disabled={actionBusy} style={styles.actionBtn}>
                  <Icon name="download" size={18} color="#FFFFFF" />
                  <Text style={styles.actionLabel}>Unhide</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSharePress} style={styles.actionBtn}>
                  <Icon name="share" size={18} color="#FFFFFF" />
                  <Text style={styles.actionLabel}>Share</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setShowDeleteConfirm(true)}
                  style={styles.actionBtn}
                >
                  <Icon name="trash" size={18} color={colors.danger} />
                  <Text style={[styles.actionLabel, { color: colors.danger }]}>Delete</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleNext}
                  disabled={currentIndex >= items.length - 1}
                  style={[styles.actionBtn, currentIndex >= items.length - 1 && styles.disabledBtn]}
                >
                  <Icon name="next" size={18} color="#FFFFFF" />
                  <Text style={styles.actionLabel}>Next</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ) : null}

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

        {/* In-modal feedback toast */}
        {toastMsg ? (
          <View style={styles.toastWrap} pointerEvents="none">
            <View style={[styles.toastPill, { backgroundColor: colors.card, borderColor: colors.primary, borderRadius: radii.md }]}>
              <Icon name="check" size={14} color={colors.primary} strokeWidth={2.4} />
              <Text style={[typography.caption, styles.toastText, { color: colors.text }]}>
                {toastMsg}
              </Text>
            </View>
          </View>
        ) : null}

        {/* In-modal Info Panel */}
        {showInfo && currentItem ? (
          <View style={styles.overlayBackdrop}>
            <View
              style={[
                styles.dialogCard,
                { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl },
              ]}
            >
              <View style={styles.dialogHeader}>
                <Text style={[typography.heading, { color: colors.text }]}>FILE DETAILS</Text>
                <TouchableOpacity onPress={() => setShowInfo(false)}>
                  <Icon name="close" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
              <DetailLine label="Name" value={currentItem.fileName} colors={colors} typography={typography} />
              <DetailLine label="Type" value={isVideo ? 'Hidden Video' : 'Hidden Photo'} colors={colors} typography={typography} />
              <DetailLine label="Resolution" value={resLabel} colors={colors} typography={typography} />
              {isVideo ? (
                <DetailLine
                  label="Duration"
                  value={formatDuration(currentItem.duration || duration * 1000)}
                  colors={colors}
                  typography={typography}
                />
              ) : null}
              <DetailLine label="Size" value={formatFileSize(currentItem.size)} colors={colors} typography={typography} />
              <DetailLine label="Storage" value="Hidden Album (.nomedia)" colors={colors} typography={typography} />
              <TouchableOpacity
                onPress={() => setShowInfo(false)}
                style={[styles.dialogBtn, { backgroundColor: colors.primary, borderRadius: radii.md }]}
              >
                <Text style={[typography.micro, styles.whiteText]}>CLOSE</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* In-modal Delete Confirmation */}
        {showDeleteConfirm && currentItem ? (
          <View style={styles.overlayBackdrop}>
            <View
              style={[
                styles.dialogCard,
                { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: colors.primary, borderRadius: radii.xl },
              ]}
            >
              <Text style={[typography.heading, { color: colors.text }]}>DELETE PERMANENTLY?</Text>
              <Text style={[typography.body, styles.confirmMsg, { color: colors.textSecondary }]}>
                {`Permanently delete "${currentItem.fileName}" from your Hidden Album?`}
              </Text>
              <View style={styles.confirmRow}>
                <TouchableOpacity
                  onPress={() => setShowDeleteConfirm(false)}
                  style={[styles.confirmBtn, { borderColor: colors.border, backgroundColor: colors.cardElevated, borderRadius: radii.md }]}
                >
                  <Text style={[typography.micro, { color: colors.text }]}>CANCEL</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleConfirmDelete}
                  style={[styles.confirmBtn, { backgroundColor: colors.danger, borderColor: colors.danger, borderRadius: radii.md }]}
                >
                  <Text style={[typography.micro, styles.whiteText]}>DELETE</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function DetailLine({ label, value, colors, typography }) {
  return (
    <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text numberOfLines={2} style={[typography.caption, styles.detailVal, { color: colors.text }]}>
        {value || '—'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  mediaArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  centerOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  errorText: {
    color: '#FFFFFF',
    textAlign: 'center',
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
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.68)',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    paddingHorizontal: 4,
  },
  whiteText: {
    color: '#FFFFFF',
  },
  subText: {
    color: 'rgba(255,255,255,0.65)',
    marginTop: 2,
    fontSize: 9,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 20,
    paddingHorizontal: 14,
    paddingTop: 12,
    backgroundColor: 'rgba(0,0,0,0.74)',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  slider: {
    flex: 1,
    height: 32,
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    minWidth: 38,
    textAlign: 'center',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginBottom: 12,
  },
  ctrlBtn: {
    width: 40,
    height: 40,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekChip: {
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  playBtn: {
    width: 54,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.35,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 4,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  seekHudWrap: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    elevation: 30,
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
  toastWrap: {
    position: 'absolute',
    bottom: 156,
    left: 0,
    right: 0,
    zIndex: 35,
    elevation: 35,
    alignItems: 'center',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
  },
  toastText: {
    fontWeight: '700',
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    elevation: 40,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: '100%',
    borderWidth: 1,
    borderTopWidth: 3,
    padding: 18,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 12,
  },
  detailVal: {
    flex: 1,
    textAlign: 'right',
    fontWeight: '600',
  },
  dialogBtn: {
    marginTop: 16,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmMsg: {
    marginTop: 10,
    lineHeight: 20,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  confirmBtn: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
