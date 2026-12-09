/** Browse header card pointing sellers at the Bounties tab. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, CircleDollarSign } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { colors, minTouchHeight, radius, space } from '@/constants/theme';

export function BountiesBrowseCard() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Bounties. See the prices Dibbs will pay for specific items."
      onPress={() => router.navigate('/bounties')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <CircleDollarSign size={22} color={colors.accentInk} />
      <View style={styles.text}>
        <Text variant="label" weight="600" color="accentInk">
          Bounties
        </Text>
        <Text variant="caption" color="accentInk">
          See the prices Dibbs will pay for specific items
        </Text>
      </View>
      <ChevronRight size={20} color={colors.accentInk} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: minTouchHeight,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  pressed: { opacity: 0.85 },
  text: { flex: 1 },
});
