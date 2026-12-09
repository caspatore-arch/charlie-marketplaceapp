/**
 * Profile rows: "My bounties" for every signed-in student, and the staff
 * bounties screen when the server says the account is on the buying team.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { CircleDollarSign, ClipboardList } from 'lucide-react-native';
import { LinkRow } from '@/components/dibbs/DibbsOfferLinkRows';
import { colors } from '@/constants/theme';
import { trpc } from '@/lib/trpc';

export function BountyLinkRows() {
  const router = useRouter();
  const staff = trpc.dibbsStaff.amI.useQuery();
  return (
    <View>
      <LinkRow
        icon={<CircleDollarSign size={22} color={colors.accent} />}
        title="My bounties"
        subtitle="Meetups you booked to sell to Dibbs"
        label="My bounties, open the meetups you booked to sell to Dibbs"
        onPress={() => router.push('/bounties/claims')}
      />
      {staff.data?.isStaff ? (
        <LinkRow
          icon={<ClipboardList size={22} color={colors.accent} />}
          title="Bounties (staff)"
          subtitle="Booked meetups, bounties and your hours"
          label="Bounties, staff only"
          onPress={() => router.push('/staff/bounties')}
        />
      ) : null}
    </View>
  );
}
