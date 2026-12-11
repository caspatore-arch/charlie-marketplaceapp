/**
 * Non-blocking banner shown under the safe-area top when the app can't
 * reach the backend, or is waiting for a sleeping one to wake up. Mount once
 * near the root (see app/_layout.tsx) — otherwise it renders nothing, so it
 * never covers the tab bar or blocks taps.
 *
 * Usage: <ConnectionBanner />
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFetching, useIsMutating, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Hourglass, RotateCw } from 'lucide-react-native';
import { Text } from './Text';
import { colors, radius, space, minTouchHeight } from '@/constants/theme';
import { useConnection } from '@/hooks/useConnection';

const SLOW_REQUEST_MS = 5_000;
/** A real wake-up is over by now. Past it, show the offline card and its Retry. */
const WAKE_LIMIT_MS = 60_000;
const WAKING_MESSAGE = 'Waking up the server. This can take up to a minute.';

export function ConnectionBanner() {
  const { status, apiBaseUrl, retry } = useConnection();
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const visible = status === 'offline';
  const queryClient = useQueryClient();
  const wasOffline = useRef(false);

  // When the server comes back, every query that was in flight or had failed
  // needs to start over. resetQueries() is the blunt instrument that actually
  // works here: refetchQueries() skips queries with no successful data yet, and
  // onlineManager's pause/resume left them stuck in 'pending'. Resetting clears
  // their state and refetches everything currently on screen.
  useEffect(() => {
    if (status === 'offline') {
      wasOffline.current = true;
    } else if (status === 'online' && wasOffline.current) {
      wasOffline.current = false;
      void queryClient.resetQueries();
    }
  }, [status, queryClient]);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(setReduceMotion)
      .catch(() => {});
  }, []);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? 0 : 200,
      useNativeDriver: true,
    }).start();
  }, [visible, reduceMotion, opacity]);

  // The hosted API sleeps when idle, so the first request after a quiet spell
  // can take most of a minute. The health check gives up after 5s and reports
  // "offline" long before that, so while a request is still waiting say what is
  // really happening. Only for a hosted (https) API: a Mac on the LAN doesn't
  // sleep this way, and there the offline hints are what help.
  const inFlight = useIsFetching() + useIsMutating();
  const waiting = inFlight > 0 && status !== 'online' && apiBaseUrl.startsWith('https://');
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const show = setTimeout(() => setWaking(true), SLOW_REQUEST_MS);
    // Retries and polling can keep something in flight forever.
    const giveUp = setTimeout(() => setWaking(false), WAKE_LIMIT_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
      setWaking(false);
    };
  }, [waiting]);

  if (waking) {
    return (
      <View style={[styles.wrap, { top: insets.top }]} pointerEvents="box-none">
        <View
          style={styles.card}
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityLabel={WAKING_MESSAGE}
        >
          <View style={styles.headerRow}>
            <Hourglass size={16} color={colors.warning} />
            <Text variant="label" color="warning" style={styles.title}>
              {WAKING_MESSAGE}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (!visible) return null;

  return (
    <Animated.View
      style={[styles.wrap, { top: insets.top, opacity }]}
      pointerEvents="box-none"
    >
      <View
        style={styles.card}
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Can't reach the server. Trying ${apiBaseUrl}.`}
      >
        <View style={styles.headerRow}>
          <AlertTriangle size={16} color={colors.warning} />
          <Text variant="label" color="warning" style={styles.title}>
            Can&apos;t reach the server
          </Text>
        </View>
        <Text variant="caption" color="inkMuted" style={styles.url} numberOfLines={1}>
          Trying {apiBaseUrl}
        </Text>
        <Text variant="caption" color="inkMuted" style={styles.hint}>
          Make sure your phone is on the same Wi-Fi as your Mac, the backend is running
          (npm run backend), and re-run npm run env:lan if the Mac&apos;s IP changed.
        </Text>
        <Pressable
          onPress={retry}
          accessibilityRole="button"
          accessibilityLabel="Retry connecting to the server"
          hitSlop={8}
          style={({ pressed }) => [styles.retryBtn, pressed && styles.retryBtnPressed]}
        >
          <RotateCw size={14} color={colors.warning} />
          <Text variant="label" color="warning" style={styles.retryText}>
            Retry
          </Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1000,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
  },
  card: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: space.md,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  title: { flexShrink: 1 },
  url: { marginTop: 2 },
  hint: { marginTop: space.xs, lineHeight: 16 },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: space.xs,
    marginTop: space.sm,
    minHeight: minTouchHeight,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  retryBtnPressed: { opacity: 0.6 },
  retryText: {},
});

export default ConnectionBanner;
