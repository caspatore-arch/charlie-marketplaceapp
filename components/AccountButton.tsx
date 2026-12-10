/**
 * The way into Profile: an account icon in the top-right corner of every bottom
 * tab screen. It carries the badge the old Profile tab had: unread
 * conversations + actionable reservations + pending offers received (shown as
 * "9+" past nine), polled every ~15s while signed in. Signed out, Profile shows
 * its own sign-in prompt.
 */
import React from 'react';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { useRouter } from 'expo-router';
import { User } from 'lucide-react-native';
import { colors, minTouchHeight, radius } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';

const POLL_MS = 15_000;

export function AccountButton() {
  const router = useRouter();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const polling = { refetchInterval: signedIn ? POLL_MS : (false as const), enabled: signedIn };
  const unread = trpc.conversation.unreadTotal.useQuery(undefined, polling);
  const offers = trpc.offer.mine.useQuery({ role: 'seller' }, polling);

  const total = signedIn
    ? (unread.data?.conversations ?? 0) +
      (unread.data?.actionableReservations ?? 0) +
      (offers.data ?? []).filter((o) => o.status === 'pending').length
    : 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={total > 0 ? `Profile, ${total} ${total === 1 ? 'item needs' : 'items need'} attention` : 'Profile'}
      onPress={() => router.navigate('/profile')}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <User size={20} color={colors.accent} />
      {total > 0 ? (
        <View style={styles.badge}>
          <RNText style={styles.badgeText}>{total > 9 ? '9+' : total}</RNText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: minTouchHeight,
    height: minTouchHeight,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    // Soft navy icon button (docs/DESIGN.md): pale blue circle, navy icon.
    // The border stays at 1px but transparent so the size does not change.
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.accentSoft,
  },
  pressed: { opacity: 0.85 },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.white, fontSize: 10, fontWeight: '700' },
});
