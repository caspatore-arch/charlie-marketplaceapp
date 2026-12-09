/**
 * Profile rows: "My bounties" (booked meetups and Call Dibbs requests) for every
 * signed-in student, and the staff bounties screen when the server says the
 * account is on the buying team.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, CircleDollarSign, ClipboardList } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { colors, minTouchHeight, radius, space } from '@/constants/theme';
import { trpc } from '@/lib/trpc';

function LinkRow({
  icon,
  title,
  subtitle,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {icon}
      <View style={styles.text}>
        <Text variant="heading">{title}</Text>
        <Text variant="caption" color="inkMuted">
          {subtitle}
        </Text>
      </View>
      <ChevronRight size={20} color={colors.inkFaint} />
    </Pressable>
  );
}

export function BountyLinkRows() {
  const router = useRouter();
  const staff = trpc.dibbsStaff.amI.useQuery();
  return (
    <View>
      <LinkRow
        icon={<CircleDollarSign size={22} color={colors.accent} />}
        title="My bounties"
        subtitle="Booked meetups and your Call Dibbs requests"
        label="My bounties, open your booked meetups and Call Dibbs requests"
        onPress={() => router.push('/bounties/claims')}
      />
      {staff.data?.isStaff ? (
        <LinkRow
          icon={<ClipboardList size={22} color={colors.accent} />}
          title="Bounties (staff)"
          subtitle="Meetups, bounties, your hours and custom offers"
          label="Bounties, staff only"
          onPress={() => router.push('/staff/bounties')}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: minTouchHeight + 8,
    padding: space.lg,
    marginBottom: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pressed: { opacity: 0.85 },
  text: { flex: 1, gap: 2 },
});
